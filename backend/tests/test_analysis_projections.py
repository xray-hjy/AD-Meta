from __future__ import annotations

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import pandas as pd
import pytest

from app.api.models import ProjectionAuditOptionsResponse
from app.compute.charts.detection import compute_detection_heatmap
from app.compute.charts.heatmap import compute_heatmap
from app.compute.charts.lda import compute_ko_differential
from app.core import database
from app.core.migrations import upgrade_database
from app.domain.analysis_scope import (
    AbundanceProjectionRequest,
    AnalysisScope,
    BoxplotReviewRequest,
    ChartProjectionRequest,
    FeatureSelection,
    ProjectionAuditRequest,
    RankedDisplayPage,
    ScopedFeatureRequest,
)
from app.services.analysis_projection_service import (
    AnalysisScopeError,
    _compute_abundance_projection,
    list_analysis_samples,
    list_scoped_analysis_samples,
    project_abundance,
)
from app.services.analysis_run_service import get_analysis_run, sync_analysis_runs_from_manifest
from app.services.boxplot_review_service import BoxplotReviewMismatch, get_boxplot_review_data
from app.services.chart_projection_service import (
    RevisionMatrixSnapshot,
    _compute_chart_projection,
    _compute_composition,
    _read_revision_matrix_cache,
    _write_revision_matrix_cache,
    project_chart,
    query_scoped_features,
)
from app.services.full_result_service import (
    query_complete_results,
    species_result_dataset,
    stream_complete_results_csv,
)
from app.services.projection_audit_repository import (
    AuditArtifactIdentity,
    begin_audit_artifact,
    cleanup_expired_audit_artifacts,
    complete_audit_artifact,
    find_audit_artifact,
)
from app.services.projection_audit_service import (
    ProjectionAuditMismatch,
    _columns_for_section,
    _section_title,
    get_projection_audit,
    get_projection_audit_options,
)


def _seed_taxonomy_dataset(conn) -> None:
    now = "2026-07-29T00:00:00+00:00"
    dataset = conn.execute(
        """
        INSERT INTO datasets (
          slug, name, description, status, sample_count, species_count,
          feature_count, feature_kind, feature_label, group_counts_json,
          import_warnings_json, created_at, updated_at, published_at
        ) VALUES (
          'species', 'Species abundance', '', 'published', 3, 2,
          2, 'taxonomy', '物种', '{"AD":2,"NC":1}', '[]', ?, ?, ?
        )
        """,
        (now, now, now),
    )
    dataset_id = int(dataset.lastrowid)
    revision = conn.execute(
        """
        INSERT INTO dataset_revisions (
          dataset_id, revision_key, status, source_sha256, source_file_size,
          compute_version, params_hash, created_at, published_at
        ) VALUES (?, 'species-r1', 'published', ?, 1, 'test', ?, ?, ?)
        """,
        (dataset_id, "a" * 64, "b" * 64, now, now),
    )
    revision_id = int(revision.lastrowid)
    conn.execute(
        "UPDATE datasets SET current_revision_id = ? WHERE id = ?",
        (revision_id, dataset_id),
    )
    sample_ids: dict[str, int] = {}
    for code, phenotype in (("S1", "AD"), ("S2", "AD"), ("S3", "NC")):
        cursor = conn.execute(
            """
            INSERT INTO revision_sample_info (
              revision_id, dataset_id, sample_code, phenotype
            ) VALUES (?, ?, ?, ?)
            """,
            (revision_id, dataset_id, code, phenotype),
        )
        sample_ids[code] = int(cursor.lastrowid)

    taxon_ids: dict[str, int] = {}
    for index, feature in enumerate(("Species A", "Species B"), start=1):
        cursor = conn.execute(
            """
            INSERT INTO taxon_anno (
              species, full_taxonomy, canonical_name, taxonomy_hash
            ) VALUES (?, ?, ?, ?)
            """,
            (feature, f"k__Bacteria|s__{feature}", feature, f"{index:064d}"),
        )
        taxon_ids[feature] = int(cursor.lastrowid)

    # Missing sparse rows are real zeroes and must still contribute to group statistics.
    conn.executemany(
        """
        INSERT INTO revision_species_abundance (
          revision_id, dataset_id, sample_id, taxon_id, abundance
        ) VALUES (?, ?, ?, ?, ?)
        """,
        [
            (revision_id, dataset_id, sample_ids["S1"], taxon_ids["Species A"], 10.0),
            (revision_id, dataset_id, sample_ids["S2"], taxon_ids["Species B"], 8.0),
            (revision_id, dataset_id, sample_ids["S3"], taxon_ids["Species A"], 4.0),
        ],
    )


def _manifest(path: Path) -> Path:
    path.write_text(
        json.dumps(
            {
                "manifestVersion": "1.0",
                "analysisRuns": [
                    {
                        "key": "run-projection",
                        "name": "Projection test",
                        "pipeline": {"name": "test", "version": "1"},
                        "artifacts": [
                            {
                                "key": "species",
                                "type": "species_abundance",
                                "datasetSlug": "species",
                            }
                        ],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    return path


def test_abundance_projection_preserves_scope_and_sparse_zero_semantics() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
                conn.execute("UPDATE datasets SET feature_count = 99 WHERE slug = 'species'")
                conn.execute(
                    "UPDATE dataset_revisions SET validation_json = ? WHERE revision_key = 'species-r1'",
                    (json.dumps({"featureCount": 3}),),
                )
            sync_analysis_runs_from_manifest(manifest)

            run = get_analysis_run("run-projection")
            assert run is not None
            assert run["artifacts"][0]["featureCount"] == 2
            assert run["artifacts"][0]["importedFeatureCount"] == 3
            cohort = project_abundance(
                "run-projection",
                "species",
                AbundanceProjectionRequest(topN=1),
            )
            ad_group = project_abundance(
                "run-projection",
                "species",
                AbundanceProjectionRequest(
                    scope=AnalysisScope(mode="group", groups=["AD"]),
                    topN=2,
                ),
            )
            sample = project_abundance(
                "run-projection",
                "species",
                AbundanceProjectionRequest(
                    scope=AnalysisScope(mode="sample", sampleCodes=["S2"]),
                    topN=2,
                ),
            )
            selected_id = cohort["items"][0]["featureId"]
            explicit_sample = project_abundance(
                "run-projection",
                "species",
                AbundanceProjectionRequest(
                    scope=AnalysisScope(mode="sample", sampleCodes=["S2"]),
                    topN=1,
                    selection=FeatureSelection(mode="explicit", featureIds=[selected_id]),
                ),
            )
            audit = get_projection_audit(
                "run-projection", "species", "abundance",
                ProjectionAuditRequest(
                    **explicit_sample["projectionRequest"], projectionKey=explicit_sample["projectionKey"],
                ),
            )
            sample_page = list_analysis_samples("run-projection", artifact_key="species", phenotype="AD")
            database.dispose_engine()
            _compute_abundance_projection.cache_clear()

    assert cohort["items"][0]["feature"] == "Species A"
    assert cohort["projection"] == {
        "kind": "top_n_abundance",
        "ranking": "mean_abundance",
        "aggregation": "mean_by_group",
        "sampleCount": 3,
        "groupCounts": {"AD": 2, "NC": 1},
        "sourceFeatureCount": 2,
        "nonzeroFeatureCount": 2,
        "returnedFeatureCount": 1,
        "truncatedFeatureCount": 1,
        "mergedFeatureCount": 0,
        "filters": [],
        "topN": 1,
        "isComplete": False,
    }

    species_a = next(item for item in ad_group["items"] if item["feature"] == "Species A")
    assert sample["projection"]["sourceFeatureCount"] == 2
    assert species_a["values"]["AD"]["mean"] == pytest.approx(5.0)
    assert species_a["values"]["AD"]["std"] == pytest.approx(7.0710678119)
    assert [series["key"] for series in ad_group["series"]] == ["AD"]

    assert sample["series"][0]["key"] == "S2"
    assert sample["items"][0]["feature"] == "Species B"
    assert sample["items"][0]["values"]["S2"]["mean"] == pytest.approx(8.0)
    assert sample["projectionKey"] != explicit_sample["projectionKey"]
    assert [item["featureId"] for item in explicit_sample["items"]] == [selected_id]
    assert explicit_sample["items"][0]["values"]["S2"]["mean"] == 0
    assert explicit_sample["projection"]["featureSelection"]["selectedCount"] == 1
    assert {row["feature"]: row["reason"] for row in audit["items"]} == {
        "Species_B": "not_selected", "Species_A": "explicit_selection",
    }
    assert sample_page["total"] == 2
    assert {item["sampleCode"] for item in sample_page["items"]} == {"S1", "S2"}


@pytest.mark.parametrize(("count", "max_top"), [(0, 0), (4, 4), (1400, 1000), (3353, 3000), (9537, 9000), (12300, 10000)])
def test_ranked_display_bounds(count, max_top):
    assert RankedDisplayPage(limit=10_000).bounds(count)["selectedCount"] == max_top
    assert RankedDisplayPage(mode="all").bounds(count)["selectedCount"] == count


def test_ranked_pages_keep_global_rank_and_exact_export_identity():
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "ranked.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            _compute_abundance_projection.cache_clear()
            _compute_chart_projection.cache_clear()
            try:
                upgrade_database()
                with database.connect() as conn:
                    _seed_taxonomy_dataset(conn)
                sync_analysis_runs_from_manifest(manifest)
                args = ("run-projection", "species")
                ranked = RankedDisplayPage(mode="all", page=2, pageSize=1)
                abundance = project_abundance(*args, AbundanceProjectionRequest(rankedDisplay=ranked))
                assert abundance["projection"]["rankedDisplay"]["selectedCount"] == 2
                assert abundance["items"][0]["rank"] == 2
                matched = query_scoped_features(*args, ScopedFeatureRequest(query="Species B", rankBasis="abundance_comparison"))
                assert matched["items"][0]["featureId"] == abundance["items"][0]["featureId"]
                assert matched["items"][0]["rank"] == 2
                audit = get_projection_audit(*args, "abundance", ProjectionAuditRequest(
                    **abundance["projectionRequest"], projectionKey=abundance["projectionKey"],
                ))
                assert {row["reason"] for row in audit["items"]} == {"ranked_current_page", "ranked_other_page"}
                boxplot = project_chart(*args, "boxplot", ChartProjectionRequest(rankedDisplay=ranked))
                assert [item["rank"] for item in boxplot["payload"]["items"]] == [2]
                review = get_boxplot_review_data(*args, BoxplotReviewRequest(
                    **boxplot["projectionRequest"], projectionKey=boxplot["projectionKey"],
                ))
                assert [item["featureId"] for item in review["items"]] == [boxplot["payload"]["items"][0]["featureId"]]
            finally:
                database.dispose_engine()
                _compute_abundance_projection.cache_clear()
                _compute_chart_projection.cache_clear()


def test_explicit_statistical_display_keeps_the_full_test_family():
    features = ["Strong", "Also strong", "Equal", "Sparse"]
    frame = pd.DataFrame({
        "Sample": [f"S{index}" for index in range(16)],
        "Group": ["AD"] * 8 + ["NC"] * 8,
        "Strong": [20.0] * 8 + [1.0] * 8,
        "Also strong": [10.0] * 8 + [1.0] * 8,
        "Equal": [2.0] * 16,
        "Sparse": [1.0] + [0.0] * 15,
    })
    frame.attrs["feature_id_by_name"] = dict(zip(features, ["101", "102", "103", "104"], strict=True))
    heatmap = compute_heatmap(frame, features, top_n=4, prefilter="prevalence", include_audit=True)
    selected_heatmap = compute_heatmap(
        frame, features, top_n=1, prefilter="prevalence", include_audit=True,
        explicit_features={"Strong", "Also strong", "Equal", "Sparse"},
    )
    assert selected_heatmap["featureIds"] == heatmap["featureIds"]
    assert len(selected_heatmap["featureIds"]) == 2
    assert selected_heatmap["analysisRecord"] == heatmap["analysisRecord"]
    assert selected_heatmap["summary"]["testedFeatureCount"] == heatmap["summary"]["testedFeatureCount"] == 3
    assert {row["featureId"]: row["reason"] for row in selected_heatmap["featureSelection"]["notDisplayed"]} == {
        "103": "q_value_threshold", "104": "below_pooled_prevalence",
    }
    assert [row["qValue"] for row in selected_heatmap["stats"]] == [row["qValue"] for row in heatmap["stats"]]
    exploratory = compute_heatmap(frame, features, top_n=1, prefilter="prevalence", view_mode="exploratory", explicit_features={"Equal"})
    assert exploratory["featureIds"] == ["103"]

    ranked_ko = compute_ko_differential(frame, features, top_n=4)
    selected_ko = compute_ko_differential(
        frame, features, top_n=1, include_audit=True, explicit_features={"Strong", "Also strong", "Equal", "Sparse"},
    )
    assert selected_ko["items"] == ranked_ko["items"]
    assert selected_ko["summary"]["testedCount"] == ranked_ko["summary"]["testedCount"] == 3
    assert {row["featureId"]: row["reason"] for row in selected_ko["featureSelection"]["notDisplayed"]} == {
        "Equal": "q_value_threshold", "Sparse": "below_prevalence_threshold",
    }

    second = RankedDisplayPage(mode="all", page=2, pageSize=1)
    paged_heatmap = compute_heatmap(frame, features, prefilter="prevalence", ranked_display=second, include_audit=True)
    assert paged_heatmap["featureIds"] == heatmap["featureIds"][1:2]
    assert paged_heatmap["analysisRecord"] == heatmap["analysisRecord"]
    assert paged_heatmap["featureRanks"][heatmap["featureIds"][1]] == 2
    assert {row["reason"] for row in paged_heatmap["_auditRows"] if row["rank"]} == {"ranked_current_page", "ranked_other_page"}
    full_heatmap = compute_heatmap(frame, features, prefilter="prevalence",
                                   ranked_display=RankedDisplayPage(mode="all", page=2, pageSize=1, unpaged=True))
    assert full_heatmap["featureIds"] == heatmap["featureIds"]
    assert full_heatmap["analysisRecord"] == paged_heatmap["analysisRecord"]
    assert full_heatmap["rankedDisplay"]["unpaged"] is True
    assert full_heatmap["rankedDisplay"]["page"] == full_heatmap["rankedDisplay"]["pageCount"] == 1

    paged_ko = compute_ko_differential(frame, features, ranked_display=second, include_audit=True)
    assert paged_ko["summary"]["testedCount"] == selected_ko["summary"]["testedCount"]
    assert paged_ko["rankedDisplay"]["selectedCount"] == 2
    assert paged_ko["items"] == ranked_ko["items"][1:2]
    assert {row["reason"] for row in paged_ko["_auditRows"] if row.get("rank")} == {"ranked_current_page", "ranked_other_page"}


def test_projection_rejects_samples_not_covered_by_artifact() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            with pytest.raises(AnalysisScopeError, match="not covered"):
                project_abundance(
                    "run-projection",
                    "species",
                    AbundanceProjectionRequest(scope=AnalysisScope(mode="sample", sampleCodes=["S999"])),
                )
            database.dispose_engine()
            _compute_abundance_projection.cache_clear()


def test_projection_audit_is_bound_to_the_visible_projection_and_paginates() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            projection = project_abundance(
                "run-projection",
                "species",
                AbundanceProjectionRequest(topN=1),
            )
            audit = get_projection_audit(
                "run-projection",
                "species",
                "abundance",
                ProjectionAuditRequest(
                    projectionKey=projection["projectionKey"],
                    topN=1,
                    section="selection",
                    limit=1,
                ),
            )
            filtered_audit = get_projection_audit(
                "run-projection",
                "species",
                "abundance",
                ProjectionAuditRequest(
                    projectionKey=projection["projectionKey"],
                    topN=1,
                    section="selection",
                    filters={
                        "feature": "Species_B",
                        "sample": "S2",
                        "status": "excluded",
                        "reason": "outside_top_n",
                    },
                ),
            )
            sorted_audit = get_projection_audit(
                "run-projection",
                "species",
                "abundance",
                ProjectionAuditRequest(
                    projectionKey=projection["projectionKey"],
                    topN=1,
                    section="selection",
                    sortBy="rank",
                    sortDirection="desc",
                    limit=1,
                ),
            )
            feature_options = get_projection_audit_options(
                "run-projection",
                "species",
                "abundance",
                ProjectionAuditRequest(
                    projectionKey=projection["projectionKey"],
                    topN=1,
                    section="selection",
                ),
                "feature",
                limit=10,
            )
            with pytest.raises(ProjectionAuditMismatch):
                get_projection_audit(
                    "run-projection",
                    "species",
                    "abundance",
                    ProjectionAuditRequest(
                        projectionKey="0" * 64,
                        topN=1,
                        section="selection",
                    ),
                )
            with database.connect() as conn:
                artifact_count = conn.execute("SELECT COUNT(*) AS value FROM projection_audit_artifacts").fetchone()[
                    "value"
                ]
                row_count = conn.execute("SELECT COUNT(*) AS value FROM projection_audit_rows").fetchone()["value"]
            database.dispose_engine()
            _compute_abundance_projection.cache_clear()

    assert audit["projectionKey"] == projection["projectionKey"]
    assert audit["section"] == "selection"
    assert audit["total"] == 2
    assert audit["limit"] == 1
    assert len(audit["items"]) == 1
    assert audit["items"][0]["status"] == "displayed"
    assert audit["filterOptions"] == {
        "feature": [
            {"value": "Species_A", "label": "Species_A"},
            {"value": "Species_B", "label": "Species_B"},
        ],
        "sample": [
            {"value": "S1", "label": "S1", "group": "AD"},
            {"value": "S2", "label": "S2", "group": "AD"},
            {"value": "S3", "label": "S3", "group": "NC"},
        ],
        "status": [
            {"value": "displayed", "label": "displayed"},
            {"value": "excluded", "label": "excluded"},
        ],
        "reason": [
            {"value": "outside_top_n", "label": "outside_top_n"},
            {"value": "within_top_n", "label": "within_top_n"},
        ],
    }
    assert filtered_audit["total"] == 1
    assert filtered_audit["items"][0]["feature"] == "Species_B"
    assert sorted_audit["items"][0]["rank"] == 2
    assert [item["value"] for item in feature_options["items"]] == ["Species_A"]
    assert feature_options["total"] == 1
    assert feature_options["mode"] == "recommended"
    assert feature_options["initialOrder"] == "displayed_then_rank"
    assert feature_options["sourceFeatureCount"] == 2
    assert (
        ProjectionAuditOptionsResponse.model_validate(feature_options).model_dump()["initialOrder"]
        == "displayed_then_rank"
    )
    assert artifact_count == 1
    assert row_count == 2
    assert audit["sections"] == [
        {"key": "selection", "title": "展示与未展示物种", "total": 2},
    ]
    assert audit["sampleScope"] == {
        "mode": "cohort",
        "sampleCount": 3,
        "groupCounts": {"AD": 2, "NC": 1},
    }


def test_audit_metadata_uses_the_artifact_feature_label_for_generic_feature_columns() -> None:
    species_projection = {"featureLabel": "物种"}
    pca_projection = {"featureLabel": "物种", "projection": {"kind": "pca"}}
    ko_projection = {"featureLabel": "KO"}

    assert _section_title("feature_selection", species_projection) == "计算物种选择"
    assert _section_title("ordination_filter", species_projection) == "PCoA 物种过滤"
    assert _section_title("contribution_selection", ko_projection) == "展示与未展示 KO"
    assert _columns_for_section("feature_selection", species_projection)[1]["label"] == "物种"
    assert [column["key"] for column in _columns_for_section("feature_selection", pca_projection)] == [
        "rank",
        "feature",
        "meanRelativeAbundance",
        "status",
        "reason",
    ]
    assert _columns_for_section("statistical_filter", ko_projection)[0]["label"] == "KO"
    assert _columns_for_section("aggregation", species_projection)[1]["label"] == "类别"
    assert _columns_for_section("hierarchy_aggregation", species_projection)[0]["label"] == "原始物种"


def test_scoped_sample_page_matches_the_projection_scope() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        scope = AnalysisScope(mode="subset", sampleCodes=["S1", "S3"])
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            page = list_scoped_analysis_samples(
                "run-projection",
                "species",
                scope,
                limit=1,
                offset=1,
            )
            database.dispose_engine()

    assert page["total"] == 2
    assert page["groupCounts"] == {"AD": 1, "NC": 1}
    assert page["availableFields"] == ["sampleCode", "phenotype"]
    assert [item["sampleCode"] for item in page["items"]] == ["S3"]


def test_composition_audit_uses_the_visible_series_as_value_columns() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        scope = AnalysisScope(mode="sample", sampleCodes=["S2"])
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            projection = project_chart(
                "run-projection",
                "species",
                "composition",
                ChartProjectionRequest(scope=scope, topN=1),
            )
            audit = get_projection_audit(
                "run-projection",
                "species",
                "composition",
                ProjectionAuditRequest(
                    projectionKey=projection["projectionKey"],
                    scope=scope,
                    topN=1,
                    section="aggregation",
                ),
            )
            database.dispose_engine()
            _compute_chart_projection.cache_clear()

    assert [column["label"] for column in audit["columns"]] == [
        "排序",
        "类别",
        "S2",
        "处理结果",
        "合并至",
    ]
    assert audit["items"][0]["series_0"] == pytest.approx(8.0)
    assert audit["columns"][2]["format"] == "number"


def test_chart_projection_uses_selected_sample_and_reports_scope() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            result = project_chart(
                "run-projection",
                "species",
                "composition",
                ChartProjectionRequest(
                    scope=AnalysisScope(mode="sample", sampleCodes=["S2"]),
                    topN=8,
                ),
            )
            database.dispose_engine()
            _compute_chart_projection.cache_clear()

    assert result["scope"] == {
        "mode": "sample",
        "groups": [],
        "sampleCodes": ["S2"],
    }
    assert result["projection"]["sampleCount"] == 1
    assert result["projection"]["groupCounts"] == {"AD": 1}
    assert result["projection"]["analysisFamily"] == "descriptive_composition"
    assert result["projection"]["topNRole"] == "not_applicable"
    assert result["dataSemantics"] == {
        "abundanceScale": "unknown",
        "normalization": "unknown",
    }
    assert result["payload"]["series"][0]["key"] == "S2"
    assert sum(item["values"]["S2"] for item in result["payload"]["items"]) == pytest.approx(8.0)


def test_taxonomy_projection_preserves_tree_array_payload() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            result = project_chart(
                "run-projection",
                "species",
                "taxonomy",
                ChartProjectionRequest(scope=AnalysisScope()),
            )
            audit = get_projection_audit(
                "run-projection",
                "species",
                "taxonomy",
                ProjectionAuditRequest(
                    projectionKey=result["projectionKey"], section="hierarchy_aggregation", limit=1,
                ),
            )
            database.dispose_engine()
            _compute_chart_projection.cache_clear()

    assert isinstance(result["payload"], list)
    assert audit["total"] == 2
    assert len(audit["items"]) == 1
    assert audit["projectionKey"] == result["projectionKey"]
    assert result["projection"]["analysisFamily"] == "taxonomy_hierarchy"
    assert result["projection"]["topNRole"] == "not_applicable"
    assert result["projection"]["featureSelection"] is None


def test_chart_projection_rejects_scientifically_invalid_scope() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            with pytest.raises(AnalysisScopeError, match="does not support sample"):
                project_chart(
                    "run-projection",
                    "species",
                    "boxplot",
                    ChartProjectionRequest(
                        scope=AnalysisScope(mode="sample", sampleCodes=["S1"]),
                    ),
                )
            with pytest.raises(AnalysisScopeError, match="at least 3 samples"):
                project_chart(
                    "run-projection",
                    "species",
                    "pca",
                    ChartProjectionRequest(
                        scope=AnalysisScope(mode="group", groups=["AD"]),
                    ),
                )
            database.dispose_engine()
            _compute_chart_projection.cache_clear()


def test_composition_honors_requested_top_n_before_explicit_other_bucket() -> None:
    features = [f"K{index:05d}" for index in range(15)]
    frame = pd.DataFrame(
        [
            {"Sample": "S1", "Group": "AD", **{feature: 20 - index for index, feature in enumerate(features)}},
            {"Sample": "S2", "Group": "NC", **{feature: 19 - index for index, feature in enumerate(features)}},
        ]
    )
    frame.attrs["feature_kind"] = "ko"
    payload = _compute_composition(
        frame,
        features,
        AnalysisScope(),
        top_n=14,
    )

    assert payload["sourceCategoryCount"] == 15
    assert payload["displayedCategoryCount"] == 15
    assert payload["mergedCategoryCount"] == 1
    assert payload["items"][-1]["feature"] == "Other"


def test_detection_threshold_is_part_of_the_scientific_filter() -> None:
    frame = pd.DataFrame(
        {
            "Sample": ["A1", "A2", "N1", "N2"],
            "Group": ["AD", "AD", "NC", "NC"],
            "K00001": [0.2, 0.8, 0.4, 1.2],
        }
    )
    frame.attrs["feature_label"] = "KO"

    payload = compute_detection_heatmap(
        frame,
        ["K00001"],
        abundance_threshold=0.5,
    )

    assert payload["detectionRule"] == "abundance > 0.5"
    assert payload["filter"]["abundanceThreshold"] == 0.5
    assert payload["items"][0]["adDetectedSamples"] == 1
    assert payload["items"][0]["ncDetectedSamples"] == 1


def test_revision_matrix_snapshot_round_trip_preserves_complete_matrix(tmp_path: Path) -> None:
    matrix = pd.DataFrame(
        [[1.25, 0.0], [2.5, 3.75]],
        index=[11, 12],
        columns=["Feature A", "Feature B"],
        dtype=float,
    )
    snapshot = RevisionMatrixSnapshot(
        matrix=matrix,
        sample_by_id={11: ("S11", "AD"), 12: ("S12", "NC")},
        features=("Feature A", "Feature B"),
    )
    cache_path = tmp_path / "revision-matrix.npz"

    _write_revision_matrix_cache(cache_path, snapshot)
    restored = _read_revision_matrix_cache(cache_path)

    assert restored is not None
    assert restored.features == snapshot.features
    assert restored.sample_by_id == snapshot.sample_by_id
    pd.testing.assert_frame_equal(restored.matrix, snapshot.matrix)


def test_complete_results_query_reads_immutable_sparse_rows_without_projection() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "complete-results.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)

            page = query_complete_results(
                "run-projection",
                "species",
                query="species a",
                sort_by="abundance",
                sort_direction="desc",
                limit=1,
            )
            ad_page = query_complete_results(
                "run-projection",
                "species",
                phenotype="AD",
            )
            csv_payload = b"".join(
                stream_complete_results_csv(
                    "run-projection",
                    "species",
                    feature_id=str(page["items"][0]["featureId"]),
                )
            ).decode("utf-8-sig")
            feature_id = str(page["items"][0]["featureId"])
            assert species_result_dataset("run-projection", "species", "species-r1", feature_id) == "species"
            assert species_result_dataset("run-projection", "species", "wrong-revision", feature_id) is None
            assert species_result_dataset("run-projection", "species", "species-r1", "9999") is None
            species_b = str(next(row["featureId"] for row in ad_page["items"] if row["featureName"] == "Species B"))
            with database.connect() as conn:
                conn.execute("""DELETE FROM analysis_artifact_samples WHERE run_sample_id IN
                                (SELECT id FROM analysis_run_samples WHERE sample_code = 'S2')""")
            assert species_result_dataset("run-projection", "species", "species-r1", species_b) is None
            database.dispose_engine()

    assert page["total"] == 2
    assert page["items"] == [
        {
            "sampleCode": "S1",
            "phenotype": "AD",
            "featureId": page["items"][0]["featureId"],
            "featureName": "Species A",
            "taxonRank": "species",
            "kingdom": "",
            "phylum": "",
            "class": "",
            "taxOrder": "",
            "family": "",
            "genus": "",
            "species": "Species A",
            "fullTaxonomy": "k__Bacteria|s__Species A",
            "abundance": 10.0,
        }
    ]
    assert ad_page["total"] == 2
    assert page["storageSemantics"] == {
        "matrix": "sparse",
        "storedRowsOnly": True,
        "absentPairsSynthesized": False,
        "projectionApplied": False,
    }
    assert "sampleCode,phenotype,featureId,featureName" in csv_payload
    assert "Species A" in csv_payload


def test_cleanup_deletes_only_expired_temporary_projection_read_models() -> None:
    with TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "projection-retention.sqlite3"
        manifest = _manifest(Path(tmpdir) / "manifest.json")
        with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
            database.dispose_engine()
            upgrade_database()
            with database.connect() as conn:
                _seed_taxonomy_dataset(conn)
            sync_analysis_runs_from_manifest(manifest)
            with database.connect() as conn:
                context = conn.execute(
                    """
                    SELECT run.id AS run_id, artifact.id AS artifact_id,
                           revision.revision_key AS revision_key
                    FROM analysis_runs run
                    JOIN analysis_artifacts artifact ON artifact.analysis_run_id = run.id
                    JOIN dataset_revisions revision ON revision.id = artifact.dataset_revision_id
                    WHERE run.run_key = 'run-projection' AND artifact.artifact_key = 'species'
                    """
                ).fetchone()

            expired = AuditArtifactIdentity(
                run_id=int(context["run_id"]),
                source_artifact_id=int(context["artifact_id"]),
                projection_key="expired-key",
                projection_kind="composition",
                section_key="source",
                source_revision_key=context["revision_key"],
                compute_version="test",
            )
            retained = AuditArtifactIdentity(
                run_id=int(context["run_id"]),
                source_artifact_id=int(context["artifact_id"]),
                projection_key="default-key",
                projection_kind="composition",
                section_key="source",
                source_revision_key=context["revision_key"],
                compute_version="test",
            )
            expired_id = begin_audit_artifact(
                expired,
                retention_class="temporary",
                expires_at="2026-08-19T00:00:00+00:00",
            )
            retained_id = begin_audit_artifact(
                retained,
                retention_class="default",
                expires_at=None,
            )
            for artifact_id in (expired_id, retained_id):
                complete_audit_artifact(
                    artifact_id,
                    rows=[{"feature": "Species A", "status": "displayed"}],
                    metadata={},
                    sha256="a" * 64,
                )

            deleted = cleanup_expired_audit_artifacts(now="2026-08-20T00:00:00+00:00")
            expired_result = find_audit_artifact(expired)
            retained_result = find_audit_artifact(retained)
            with database.connect() as conn:
                remaining_child_rows = conn.execute("SELECT COUNT(*) AS value FROM projection_audit_rows").fetchone()[
                    "value"
                ]
            database.dispose_engine()

    assert deleted == 1
    assert expired_result is None
    assert retained_result is not None
    assert retained_result["retention_class"] == "default"
    assert remaining_child_rows == 1


def test_boxplot_review_matches_scoped_immutable_samples_and_retains_sparse_zeros(tmp_path):
    manifest = _manifest(tmp_path / "manifest.json")
    with patch.object(database, "DB_PATH", tmp_path / "review.sqlite3"), patch.object(database, "DB_ENGINE", "sqlite"):
        database.dispose_engine()
        upgrade_database()
        with database.connect() as conn:
            _seed_taxonomy_dataset(conn)
        sync_analysis_runs_from_manifest(manifest)
        try:
            request = ChartProjectionRequest(scope=AnalysisScope(mode="group", groups=["AD"]), topN=2)
            projection = project_chart("run-projection", "species", "boxplot", request)
            species_a = next(item for item in projection["payload"]["items"] if item["shortName"] == "Species_A")
            assert species_a["groupStats"]["AD"]["detectionRate"] == 0.5
            assert species_a["values"]["AD"]["raw"]["box"][2] == 5
            assert projection["projectionRequest"]["scope"]["groups"] == ["AD"]
            review_request = BoxplotReviewRequest(
                **projection["projectionRequest"], projectionKey=projection["projectionKey"]
            )
            review = get_boxplot_review_data("run-projection", "species", review_request)
            assert {sample["group"] for sample in review["samples"]} == {"AD"}
            item = next(item for item in review["items"] if item["featureId"] == species_a["featureId"])
            values = dict(
                zip([sample["sampleCode"] for sample in review["samples"]], item["storedValues"], strict=True)
            )
            assert values == {"S1": 10, "S2": 0}
            assert review["displayMultiplier"] == 1  # unknown units remain input units
            with pytest.raises(BoxplotReviewMismatch):
                get_boxplot_review_data(
                    "run-projection", "species", review_request.model_copy(update={"projectionKey": "0" * 64})
                )
            # Explicit selection and a subset must export only their displayed feature and exact samples.
            subset = project_chart(
                "run-projection",
                "species",
                "boxplot",
                ChartProjectionRequest(
                    scope=AnalysisScope(mode="subset", sampleCodes=["S2", "S3"]),
                    selection=FeatureSelection(mode="explicit", featureIds=[species_a["featureId"]]),
                ),
            )
            exported = get_boxplot_review_data(
                "run-projection",
                "species",
                BoxplotReviewRequest(
                    **subset["projectionRequest"],
                    projectionKey=subset["projectionKey"],
                ),
            )
            assert {sample["sampleCode"] for sample in exported["samples"]} == {"S2", "S3"}
            assert [item["featureId"] for item in exported["items"]] == [species_a["featureId"]]
        finally:
            database.dispose_engine()
            _compute_chart_projection.cache_clear()


def test_heatmap_analysis_rows_are_persisted_and_reused_across_display_requests(tmp_path):
    from app.services.heatmap_analysis_record_service import get_heatmap_analysis

    db_path = tmp_path / "heatmap-record.sqlite3"
    with patch.object(database, "DB_PATH", db_path), patch.object(database, "DB_ENGINE", "sqlite"):
        database.dispose_engine()
        upgrade_database()
        with database.connect() as conn:
            _seed_taxonomy_dataset(conn)
        sync_analysis_runs_from_manifest(_manifest(tmp_path / "manifest.json"))
        with database.connect() as conn:
            run_id = int(conn.execute("SELECT id FROM analysis_runs").fetchone()["id"])
            artifact_id = int(conn.execute("SELECT id FROM analysis_artifacts").fetchone()["id"])
        frame = pd.DataFrame(
            {
                "Sample": ["S1", "S2", "S3"],
                "Group": ["AD", "AD", "NC"],
                "Species A": [0.0, 1.0, 3.0],
                "Species B": [0.0, 0.0, 0.0],
            }
        )
        parameters = {"prefilter": "none", "minimumPrevalence": 0.1, "detectionThreshold": 0.0001}
        first, rows = get_heatmap_analysis(
            run_id, artifact_id, "species-r1", frame, ["Species A", "Species B"], parameters
        )
        with patch(
            "app.services.heatmap_analysis_record_service.analyze_heatmap",
            side_effect=AssertionError("Must reuse saved statistics"),
        ):
            second, restored = get_heatmap_analysis(
                run_id, artifact_id, "species-r1", frame, ["Species A", "Species B"], parameters
            )
        assert first == second and rows == restored
        with database.connect() as conn:
            artifact = conn.execute(
                "SELECT * FROM projection_audit_artifacts WHERE id = ?", (first["storageId"],)
            ).fetchone()
            assert artifact["row_count"] == 2 and artifact["retention_class"] == "analysis_record"
            assert artifact["expires_at"] is None
        assert first["statisticsSha256"]
        database.dispose_engine()
