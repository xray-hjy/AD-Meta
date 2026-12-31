import json
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from test_analysis_runs import _manifest, _seed_dataset

from app.core import database
from app.core.migrations import upgrade_database
from app.domain.analysis_scope import AbundanceProjectionRequest, AnalysisScope
from app.main import app
from app.services import analysis_projection_service as projections
from app.services import analysis_run_service as runs
from app.services import dataset_service


@pytest.fixture
def bound_revisions(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_ENGINE", "sqlite")
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "counts.sqlite3")
    upgrade_database()
    projections._compute_abundance_projection.cache_clear()
    with database.connect() as conn:
        for slug in ("species", "ko"):
            _seed_dataset(conn, slug, f"{slug}-r1", [("S1", "AD"), ("S2", "NC")])
        conn.execute(
            "UPDATE dataset_revisions SET validation_json = ?",
            (json.dumps({"status": "valid", "featureCount": 1, "sampleCount": 2}),),
        )
        # A partially populated historical matrix. Sampling just its first row
        # would agree with the import count but miss the second stored KO.
        for sample, feature in (("S1", "K00001"), ("S2", "K00002")):
            conn.execute("INSERT INTO ko_anno (ko_id) VALUES (?)", (feature,))
            conn.execute(
                """
                INSERT INTO revision_ko_abundance (revision_id, dataset_id, sample_id, ko_id, abundance)
                SELECT s.revision_id, s.dataset_id, s.sample_id, ?, 0
                FROM revision_sample_info s JOIN dataset_revisions r ON r.id = s.revision_id
                WHERE s.sample_code = ? AND r.revision_key = 'ko-r1'
                """,
                (feature, sample),
            )
    runs.sync_analysis_runs_from_manifest(_manifest(tmp_path / "first.json", "first"))
    runs.sync_analysis_runs_from_manifest(_manifest(tmp_path / "second.json", "second"))
    yield
    projections._compute_abundance_projection.cache_clear()
    dataset_service._published_count.cache_clear()
    database.dispose_engine()


def test_navigation_omits_counts_and_full_catalog_batches_distinct_revisions(bound_revisions, monkeypatch):
    statements = []
    original = database.PooledConnection.execute

    def track(self, statement, parameters=()):
        statements.append((statement, parameters))
        return original(self, statement, parameters)

    monkeypatch.setattr(database.PooledConnection, "execute", track)
    client = TestClient(app)
    thin = client.get("/api/analysis-runs?includeFeatureCounts=false")
    assert thin.status_code == 200
    assert not any("revision_ko_abundance" in sql or "revision_species_abundance" in sql for sql, _ in statements)
    for run in thin.json():
        for artifact in run["artifacts"]:
            assert "featureCount" not in artifact
            assert artifact["importedFeatureCount"] == 1
    full = client.get("/api/analysis-runs")
    assert full.status_code == 200
    distinct = [args for sql, args in statements if "COUNT(DISTINCT" in sql]
    assert len(distinct) == 1 and len(distinct[0]) == 2
    assert len(full.json()) == 2
    for run in full.json():
        assert {a["key"]: a["featureCount"] for a in run["artifacts"]} == {"species": 0, "ko": 2}
    description = client.get("/api/datasets/ko/revisions/ko-r1/description").json()
    assert description["featureCount"] == 1
    assert description["availableFeatureCount"] == 2


def test_full_aggregate_skips_recount_but_limited_membership_keeps_revision_total(bound_revisions):
    with patch.object(projections, "revision_feature_counts", side_effect=AssertionError("redundant scan")):
        for artifact, count in (("species", 0), ("ko", 2)):
            result = projections.project_abundance("first", artifact, AbundanceProjectionRequest())
            assert result["projection"]["sourceFeatureCount"] == count
    with database.connect() as conn:
        conn.execute(
            """
            DELETE FROM analysis_artifact_samples WHERE run_sample_id IN (
                SELECT s.id FROM analysis_run_samples s JOIN analysis_runs r ON r.id = s.analysis_run_id
                WHERE r.run_key = 'second' AND s.sample_code = 'S2'
            )
            """
        )
    for run_key, scope in (("second", AnalysisScope()), ("first", AnalysisScope(mode="sample", sampleCodes=["S1"]))):
        result = projections.project_abundance(run_key, "ko", AbundanceProjectionRequest(scope=scope))
        assert len(result["items"]) == 1
        assert result["projection"]["sourceFeatureCount"] == 2


def test_fresh_complete_aggregate_prepares_scoped_counts_and_catalog(bound_revisions, monkeypatch):
    slots = {}

    def shared_slot(row):
        return slots.setdefault(row["revision_key"], dataset_service._FeatureCount())

    monkeypatch.setattr(dataset_service, "_feature_count_slot", shared_slot)
    for artifact in ("species", "ko"):
        projections.project_abundance("first", artifact, AbundanceProjectionRequest())
    assert {key: slot.value for key, slot in slots.items()} == {"species-r1": 0, "ko-r1": 2}

    original = database.PooledConnection.execute

    def avoid_second_scan(self, statement, parameters=()):
        assert "COUNT(DISTINCT" not in statement
        return original(self, statement, parameters)

    monkeypatch.setattr(database.PooledConnection, "execute", avoid_second_scan)
    request = AbundanceProjectionRequest(scope=AnalysisScope(mode="group", groups=["AD"]))
    result = projections.project_abundance("second", "ko", request)
    assert result["projection"]["sourceFeatureCount"] == 2
    artifacts = runs.get_analysis_run("second")["artifacts"]
    assert {a["key"]: a["featureCount"] for a in artifacts} == {"species": 0, "ko": 2}


def test_count_cache_is_bound_to_database_release_and_kind(bound_revisions):
    with database.connect() as conn:
        row = dict(conn.execute(
            """
            SELECT id AS dataset_revision_id, revision_key, status AS revision_status,
                   published_at AS revision_published_at, 'taxonomy' AS feature_kind
            FROM dataset_revisions WHERE revision_key = 'species-r1'
            """
        ).fetchone())
        revision_id = row["dataset_revision_id"]
        # Exercise the published MySQL cache using only this isolated SQLite connection.
        with (
            patch.object(database, "is_mysql", return_value=True),
            patch.object(database, "get_engine", return_value=object()) as engine,
            patch.object(conn, "execute", wraps=conn.execute) as execute,
        ):
            assert dataset_service.revision_feature_counts(conn, [row, row]) == {revision_id: 0}
            assert dataset_service.revision_feature_counts(conn, [row]) == {revision_id: 0}
            assert execute.call_count == 1
            for change in ({"revision_key": "new"}, {"revision_published_at": "later"}, {"feature_kind": "ko"}):
                dataset_service.revision_feature_counts(conn, [{**row, **change}])
            assert execute.call_count == 4
            engine.return_value = object()
            dataset_service.revision_feature_counts(conn, [row])
            assert execute.call_count == 5
            for _ in range(2):
                dataset_service.revision_feature_counts(conn, [{**row, "revision_status": "computing"}])
            assert execute.call_count == 7
