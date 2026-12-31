from __future__ import annotations

import csv
import io
import sqlite3
from collections.abc import Iterator
from contextlib import closing, nullcontext

import pytest

from app.api.models import CompleteResultPageResponse
from app.core.database import SQLITE_ANALYSIS_SCHEMA, SQLITE_SCHEMA
from app.services import full_result_service as results


@pytest.fixture(autouse=True)
def sparse_artifacts(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    # Sample IDs intentionally differ from sample-code order. B is empty,
    # E is outside the artifact, and revision 2 repeats A with another KO.
    with closing(sqlite3.connect(":memory:")) as conn:
        conn.row_factory = sqlite3.Row
        conn.executescript("PRAGMA foreign_keys=ON;" + SQLITE_SCHEMA + SQLITE_ANALYSIS_SCHEMA)
        conn.executescript("""
            INSERT INTO datasets (id, slug, name, created_at, updated_at)
                VALUES (1, 'sample', 'sample', '', '');
            INSERT INTO dataset_revisions
                (id, dataset_id, revision_key, source_sha256, source_file_size, compute_version, params_hash, created_at)
                VALUES (1, 1, 'v1', '', 0, '', '', ''), (2, 1, 'v2', '', 0, '', '', '');
            INSERT INTO analysis_runs (id, run_key, name, manifest_version, manifest_sha256, created_at)
                VALUES (1, 'run', 'run', '', '', '');
            INSERT INTO analysis_artifacts
                (id, analysis_run_id, artifact_key, artifact_type, dataset_id, dataset_revision_id, created_at)
                VALUES (1, 1, 'ko', 'ko_abundance', 1, 1, ''), (2, 1, 'species', 'species_abundance', 1, 1, '');
            INSERT INTO revision_sample_info (sample_id, revision_id, dataset_id, sample_code, phenotype)
                VALUES (1, 1, 1, 'D', 'AD'), (2, 1, 1, 'A', 'NC'), (3, 1, 1, 'C', 'AD'),
                       (4, 1, 1, 'B', 'NC'), (5, 1, 1, 'E', 'AD'), (6, 2, 1, 'A', 'NC');
            INSERT INTO analysis_run_samples (id, analysis_run_id, sample_code, phenotype)
                SELECT sample_id, 1, sample_code, phenotype FROM revision_sample_info WHERE revision_id = 1;
            INSERT INTO analysis_artifact_samples (artifact_id, run_sample_id)
                VALUES (1, 1), (1, 2), (1, 3), (1, 4), (2, 1), (2, 2);
            INSERT INTO ko_anno (ko_id, ko_name, pathway, module)
                VALUES ('K1', 'first', 'path%_!', ''), ('K2', 'second', 'pathxab', 'mod'), ('K3', 'first', '', '');
            INSERT INTO revision_ko_abundance (revision_id, dataset_id, sample_id, ko_id, abundance)
                VALUES (1, 1, 1, 'K3', 4), (1, 1, 2, 'K2', 1), (1, 1, 2, 'K1', 0),
                       (1, 1, 3, 'K2', 1), (1, 1, 3, 'K1', 3), (1, 1, 5, 'K1', 6), (2, 1, 6, 'K3', 5);
            INSERT INTO taxon_anno (taxon_id, full_taxonomy, canonical_name, taxonomy_hash)
                VALUES (1, 'ad', 'ad', '1'), (2, 'other', 'other', '2');
            INSERT INTO revision_species_abundance (revision_id, dataset_id, sample_id, taxon_id, abundance)
                VALUES (1, 1, 1, 2, 2), (1, 1, 2, 1, 1), (1, 1, 2, 2, 0);
        """)
        monkeypatch.setattr(results, "connect", lambda: nullcontext(conn))
        yield


@pytest.mark.parametrize(
    ("sort_by", "direction", "expected"),
    [
        ("sampleCode", "asc", "AK1 AK2 CK1 CK2 DK3"),
        ("sampleCode", "desc", "DK3 CK1 CK2 AK1 AK2"),
        ("phenotype", "asc", "CK1 CK2 DK3 AK1 AK2"),
        ("phenotype", "desc", "AK1 AK2 CK1 CK2 DK3"),
        ("featureId", "asc", "AK1 CK1 AK2 CK2 DK3"),
        ("featureId", "desc", "DK3 AK2 CK2 AK1 CK1"),
        ("featureName", "asc", "AK1 CK1 DK3 AK2 CK2"),
        ("abundance", "desc", "DK3 CK1 AK2 CK2 AK1"),
    ],
)
def test_ko_csv_and_pages_have_identical_stable_order(sort_by: str, direction: str, expected: str) -> None:
    sort = {"sort_by": sort_by, "sort_direction": direction}
    items = []
    for offset in range(0, 7, 2):
        page = results.query_complete_results("run", "ko", limit=2, offset=offset, **sort)
        CompleteResultPageResponse.model_validate(page)
        assert page["groupCounts"] == {"AD": 3, "NC": 2}
        assert page["total"] == 5
        assert len(page["items"]) == min(2, max(5 - offset, 0))
        items.extend(page["items"])
    assert [row["sampleCode"] + row["featureId"] for row in items] == expected.split()
    assert sum(row["abundance"] == 0 for row in items) == 1
    data = b"".join(results.stream_complete_results_csv("run", "ko", **sort))
    assert list(csv.DictReader(io.StringIO(data.decode("utf-8-sig")))) == [
        {key: str(value) for key, value in row.items()} for row in items
    ]


def test_ko_export_resumes_within_large_samples(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(results, "_CSV_QUERY_ROWS", 1)
    data = b"".join(results.stream_complete_results_csv("run", "ko"))
    rows = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
    assert [row["sampleCode"] + row["featureId"] for row in rows] == ["AK1", "AK2", "CK1", "CK2", "DK3"]


@pytest.mark.parametrize("sort", [{"sort_by": "sampleCode DESC"}, {"sort_direction": "ORDER"}])
def test_invalid_sort_rejected_before_export_and_pagination(sort: dict) -> None:
    with pytest.raises(results.FullResultError, match="Unsupported sort"):
        results.query_complete_results("run", "ko", **sort)
    with pytest.raises(results.FullResultError, match="Unsupported sort"):
        next(results.stream_complete_results_csv("run", "ko", **sort))


@pytest.mark.parametrize(
    ("filters", "expected", "ad", "nc"),
    [
        ({"query": "first"}, "AK1 CK1 DK3", 2, 1),
        ({"query": "PATH%_!"}, "AK1 CK1", 1, 1),
        ({"query": "mod", "phenotype": "NC"}, "AK2", 0, 1),
        ({"query": "k1", "sample_code": "C"}, "CK1", 1, 0),
        ({"feature_id": "K2"}, "AK2 CK2", 1, 1),
        ({"query": "AD"}, "CK1 CK2 DK3", 3, 0),
        ({"sample_code": "B"}, "", 0, 0),
        ({"phenotype": "NC", "feature_id": "K3"}, "", 0, 0),
    ],
)
def test_ko_filters_apply_before_paging_and_group_counting(filters: dict, expected: str, ad: int, nc: int) -> None:
    page = results.query_complete_results("run", "ko", offset=1, limit=1, **filters)
    assert page["total"] == ad + nc
    assert page["groupCounts"] == {"AD": ad, "NC": nc}
    assert [row["sampleCode"] + row["featureId"] for row in page["items"]] == expected.split()[1:2]
    data = b"".join(results.stream_complete_results_csv("run", "ko", **filters))
    rows = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
    assert [row["sampleCode"] + row["featureId"] for row in rows] == expected.split()


def test_species_keyword_can_match_other_group_but_phenotype_is_exact() -> None:
    query = results.query_complete_results("run", "species", query="AD", limit=1)
    assert query["total"] == 2
    assert query["groupCounts"] == {"AD": 1, "NC": 1}
    ad = results.query_complete_results("run", "species", phenotype="AD", limit=1)
    assert ad["total"] == 1
    assert ad["groupCounts"] == {"AD": 1, "NC": 0}
