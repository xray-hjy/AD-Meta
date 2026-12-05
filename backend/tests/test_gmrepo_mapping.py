import json
from dataclasses import replace
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from test_analysis_projections import _manifest, _seed_taxonomy_dataset

from app.core import database
from app.core.migrations import upgrade_database
from app.main import app
from app.services import gmrepo_mapping_service as mappings
from app.services import gmrepo_service as reference
from app.services.analysis_run_service import sync_analysis_runs_from_manifest


@pytest.fixture
def mapping_db(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_ENGINE", "sqlite")
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "mapping.sqlite3")
    upgrade_database()
    yield
    database.dispose_engine()


@pytest.fixture
def snapshot(monkeypatch):
    data = reference.ReferenceDataset("b" * 64, {}, {}, {}, (), {
        "NCBI:816": {"featureId": "NCBI:816", "name": "Bacteroides", "domain": "Bacteria", "sourceNames": []},
    }, {})
    monkeypatch.setattr(reference, "load_reference_dataset", lambda: data)
    return data


def test_species_api_keeps_pending_separate_and_pins_source_and_reference(mapping_db, snapshot, tmp_path, monkeypatch):
    with database.connect() as conn:
        _seed_taxonomy_dataset(conn)
        conn.execute("UPDATE taxon_anno SET kingdom = 'Bacteria', genus = 'Bacteroides' WHERE taxon_id = 1")
        conn.execute("UPDATE taxon_anno SET kingdom = 'Bacteria', genus = 'GGB_27' WHERE taxon_id = 2")
    sync_analysis_runs_from_manifest(_manifest(tmp_path / "run.json"))
    client = TestClient(app)
    path = "/api/references/gmrepo/species-mappings"
    body = {"runKey": "run-projection", "artifactKey": "species", "sourceRevision": "species-r1", "subjectIds": ["1", "2", "1", "99"]}

    pending = client.post(path, json=body).json()
    assert [item["status"] for item in pending["items"].values()] == ["pending", "pending", "source_unavailable"]
    assert mappings.refresh_published_mappings("species", "species-r1")["indexedObjects"] == 2
    assert mappings.refresh_published_mappings("species", "species-r1")["indexedObjects"] == 0
    indexed = client.post(path, json=body).json()
    assert indexed["referenceRevision"] == snapshot.fingerprint
    assert indexed["items"]["1"]["genusId"] == "NCBI:816"
    assert indexed["items"]["2"]["status"] == "needs_review"
    assert indexed["items"]["99"]["status"] == "source_unavailable"
    assert client.post(path, json={**body, "sourceRevision": "wrong"}).status_code == 409
    with pytest.raises(ValueError, match="源发布版本"):
        mappings.refresh_published_mappings("species", "wrong")

    new_snapshot = replace(snapshot, fingerprint="c" * 64, genera={})
    monkeypatch.setattr(reference, "load_reference_dataset", lambda: new_snapshot)
    assert client.post(path, params={"revision": snapshot.fingerprint}, json=body).status_code == 409
    assert client.post(path, json=body).json()["items"]["1"]["status"] == "pending"
    assert mappings.refresh_published_mappings()["speciesBatches"] == 1
    assert client.post(path, json=body).json()["items"]["1"]["status"] == "no_reference_match"
    with database.connect() as conn:
        assert conn.execute("SELECT COUNT(*) AS total FROM gmrepo_subject_mappings").fetchone()["total"] == 4


def test_species_feature_filter_uses_the_index_before_pagination(mapping_db, snapshot, tmp_path, monkeypatch):
    with database.connect() as conn:
        _seed_taxonomy_dataset(conn)
        conn.execute("UPDATE dataset_revisions SET revision_key = 'species-filter-r1', source_sha256 = ?", ("d" * 64,))
        conn.execute("UPDATE taxon_anno SET kingdom = 'Bacteria', genus = 'Bacteroides' WHERE taxon_id = 1")
        conn.execute("UPDATE taxon_anno SET kingdom = 'Bacteria', genus = 'GGB_27' WHERE taxon_id = 2")
        for index, (name, genus, value) in enumerate((("Species C", "UnknownInReference", 3), ("Species D", "Bacteroides", 2)), start=3):
            taxon = conn.execute("""INSERT INTO taxon_anno (species, full_taxonomy, canonical_name, taxonomy_hash, kingdom, genus)
                                   VALUES (?, ?, ?, ?, 'Bacteria', ?)""",
                                 (name, f"k__Bacteria|s__{name}", name, f"{index:064d}", genus)).lastrowid
            conn.execute("""INSERT INTO revision_species_abundance (revision_id, dataset_id, sample_id, taxon_id, abundance)
                            SELECT revision_id, dataset_id, sample_id, ?, ? FROM revision_sample_info WHERE sample_code = 'S1'""",
                         (taxon, value))
    sync_analysis_runs_from_manifest(_manifest(tmp_path / "filter-run.json"))
    client = TestClient(app)
    path = "/api/analysis-runs/run-projection/artifacts/species/features/query"

    def features(**body):
        response = client.post(path, json=body)
        assert response.status_code == 200, response.text
        return response.json()

    pending = client.post(path, json={"gmrepoReferenceStatus": "no_reference_match"})
    assert pending.status_code == 503
    assert pending.json()["code"] == "gmrepo_mapping_pending"
    assert features(gmrepoReferenceStatus="mapped", query="no text match")["total"] == 0
    unfiltered = features()
    assert unfiltered["total"] == 4 and "gmrepoMappings" not in unfiltered
    assert client.post(path, json={"gmrepoReferenceStatus": "pending"}).status_code == 422
    assert mappings.refresh_published_mappings("species", "species-filter-r1")["indexedObjects"] == 4

    assert features(gmrepoReferenceStatus="mapped", limit=1)["items"][0]["featureId"] == "1"
    after_first = features(gmrepoReferenceStatus="mapped", limit=1, offset=1)
    assert after_first["total"] == 2 and after_first["sourceFeatureCount"] == 4
    assert [item["featureId"] for item in after_first["items"]] == ["4"]
    assert after_first["gmrepoMappings"] == {"referenceRevision": snapshot.fingerprint, "items": {
        "4": {"status": "mapped", "genusId": "NCBI:816", "genusName": "Bacteroides", "reason": ""},
    }}
    review = features(gmrepoReferenceStatus="needs_review", query="Species B", includeFeatureIds=["2", "3"])
    assert [item["featureId"] for item in review["items"]] == ["2"]
    assert review["gmrepoMappings"]["items"]["2"]["genusId"] is None
    assert features(gmrepoReferenceStatus="needs_review", query="Species B", excludeFeatureIds=["2"])["total"] == 0
    assert [item["featureId"] for item in features(gmrepoReferenceStatus="no_reference_match")["items"]] == ["3"]

    # Retain the prior index but require the current snapshot's classification.
    new_snapshot = replace(snapshot, fingerprint="e" * 64)
    monkeypatch.setattr(reference, "load_reference_dataset", lambda: new_snapshot)
    assert client.post(path, json={"gmrepoReferenceStatus": "mapped"}).status_code == 503

    def unavailable():
        raise reference.GmrepoDataError("GMrepo 参考数据暂不可用。")

    monkeypatch.setattr(reference, "load_reference_dataset", unavailable)
    failure = client.post(path, json={"gmrepoReferenceStatus": "mapped"})
    assert failure.status_code == 503 and failure.json()["code"] == "gmrepo_unavailable"
    assert features()["total"] == 4


def test_mag_index_has_only_representatives_and_keeps_cohort_releases_separate(mapping_db, snapshot, monkeypatch):
    with database.connect() as conn:
        for key in ("a", "b"):
            conn.execute("INSERT INTO cohorts (cohort_key, name, project_accession, study_accession, created_at) VALUES (?, ?, '', '', '')", (key, key))
            conn.execute("""INSERT INTO cohort_artifact_revisions (revision_key, cohort_key, module, parser_version, status,
                             sources_json, report_json, created_at) VALUES (?, ?, 'abundance', '', 'ready', '[]', '{}', '')""", (key, key))
            conn.execute("INSERT INTO cohort_releases (release_key, cohort_key, artifacts_json, community_json, created_at) VALUES (?, ?, ?, '{}', '')",
                         (key, key, json.dumps({"abundance": key})))

    def source(revision):
        genus = "Bacteroides" if revision == "a" else "OtherGenus"
        return SimpleNamespace(version=revision, fingerprint=revision, mag_ids=("MAG1", "MAG2"),
                               lineage=({"memberMag": "MEMBER", "representativeMag": "MAG1"},), crosswalk=(
                                   {"magId": "MAG1", "mappingStatus": "matched_exact_ncbi_species_taxid",
                                    "ncbiTaxonomy": f"k__Bacteria;g__{genus}"},
                               ))

    monkeypatch.setattr(mappings, "load_mag_dataset", source)
    assert mappings.refresh_published_mappings()["indexedObjects"] == 4
    client = TestClient(app)
    path = "/api/references/gmrepo/mag-mapping"
    linked = client.get(path, params={"subjectId": "MEMBER", "sourceRevision": "a"}).json()
    assert linked["representativeMag"] == "MAG1" and linked["genus"]["featureId"] == "NCBI:816"
    assert client.get(path, params={"subjectId": "MAG1", "sourceRevision": "b"}).json()["status"] == "no_reference_match"
    assert client.get(path, params={"subjectId": "MAG2", "sourceRevision": "a"}).json()["status"] == "needs_review"
    with database.connect() as conn:
        assert conn.execute("SELECT 1 FROM gmrepo_subject_mappings WHERE subject_id = 'MEMBER'").fetchone() is None
