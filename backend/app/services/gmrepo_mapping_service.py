"""Durable classification index keyed by immutable source and reference releases."""

from app.core.database import connect, is_mysql
from app.domain.gmrepo import MappingStatus
from app.domain.mag import MagDataError
from app.services import cohort_repository, gmrepo_primary_evidence, gmrepo_service
from app.services.full_result_service import FullResultError, _resolve_context, _result_definition
from app.services.gmrepo_mapping_rules import MAPPING_RULE_VERSION, REASONS, match_genus, match_mag, representative_mag
from app.services.mag_analysis_service import load_mag_dataset
from app.services.mag_crosswalk_import import ncbi_genus_path

_BATCH = "source_kind = ? AND source_release_key = ? AND reference_fingerprint = ? AND mapping_rule_version = ?"
_SPECIES = """SELECT r.id, r.revision_key, r.source_sha256
              FROM dataset_revisions r JOIN datasets d ON d.id = r.dataset_id
              WHERE r.status = 'published' AND d.status = 'published' AND d.feature_kind IN ('species', 'taxonomy')"""


def _batch_key(kind, revision, data):
    return kind, revision, data.fingerprint, MAPPING_RULE_VERSION


def _indexed(key) -> bool:
    with connect() as conn:
        return conn.execute(f"SELECT 1 FROM gmrepo_subject_mappings WHERE {_BATCH} LIMIT 1", key).fetchone() is not None


def _store(key, mappings) -> None:
    # Concurrent builders for the same immutable inputs produce the same rows.
    conflict = "ON DUPLICATE KEY UPDATE mapping_status = mapping_status" if is_mysql() else "ON CONFLICT DO NOTHING"
    with connect() as conn:
        conn.executemany(
            f"""INSERT INTO gmrepo_subject_mappings
                    (source_kind, source_release_key, reference_fingerprint, mapping_rule_version, subject_id,
                     mapping_status, reference_genus_id, reason_code)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) {conflict}""",
            ((*key, subject, result.status, result.genus_id, result.reason_code) for subject, result in mappings.items()),
        )


def _species_index(data, release):
    by_classification = {}
    mappings = {}
    for row in gmrepo_primary_evidence._taxonomy(release["id"], release["source_sha256"]):
        classification = row["genus"], row["kingdom"]
        if classification not in by_classification:
            by_classification[classification] = match_genus(data, *classification)
        mappings[str(row["taxon_id"])] = by_classification[classification]
    return mappings


def _mag_index(data, release):
    source = load_mag_dataset(revision=release["release_key"])
    crosswalk = {row["magId"]: row for row in source.crosswalk}
    return {subject: match_mag(data, crosswalk.get(subject), has_crosswalk=bool(crosswalk)) for subject in source.mag_ids}


def refresh_published_mappings(source_kind: str = "", source_revision: str = "") -> dict[str, int]:
    """Populate the missing complete batches for the installed reference snapshot."""
    if (source_kind, bool(source_revision)) not in {("", False), ("species", True), ("mag", True)}:
        raise ValueError("映射回填需要同时指定对象类型和源发布版本。")
    data = gmrepo_service.load_reference_dataset()
    with connect() as conn:
        species = conn.execute(_SPECIES + (" AND r.revision_key = ?" if source_revision else ""),
                               (source_revision,) if source_revision else ()).fetchall() if source_kind != "mag" else []
        releases = conn.execute("SELECT release_key, artifacts_json FROM cohort_releases"
                                + (" WHERE release_key = ?" if source_revision else ""),
                                (source_revision,) if source_revision else ()).fetchall() if source_kind != "species" else []
        complete_mag = {row["revision_key"] for row in conn.execute(
            "SELECT revision_key FROM cohort_artifact_revisions WHERE module = 'abundance' AND status = 'ready'",
        ).fetchall()} if releases else set()
    if (source_kind == "species" and not species) or (source_kind == "mag" and not releases):
        raise ValueError("指定的源发布版本不可读取或尚未发布。")
    mag = [row for row in releases if cohort_repository.decode(row["artifacts_json"]).get("abundance") in complete_mag]
    counts = {"speciesBatches": 0, "magBatches": 0, "indexedObjects": 0}
    for kind, revision_column, rows, build in (
        ("species", "revision_key", species, _species_index),
        ("mag", "release_key", mag, _mag_index),
    ):
        for row in rows:
            key = _batch_key(kind, row[revision_column], data)
            if not _indexed(key) and (mappings := build(data, row)):
                _store(key, mappings)
                counts[f"{kind}Batches"] += 1
                counts["indexedObjects"] += len(mappings)
    return counts


def _read_batch(conn, key, ids=None):
    id_filter = ""
    if ids is not None:
        if not ids:
            return {}
        placeholders = ",".join("?" for _ in ids)
        id_filter = f" AND subject_id IN ({placeholders})"
    rows = conn.execute(
        f"""SELECT subject_id, mapping_status, reference_genus_id, reason_code FROM gmrepo_subject_mappings
            WHERE {_BATCH}{id_filter}""", (*key, *(ids or ())),
    ).fetchall()
    return {row["subject_id"]: row for row in rows}


def _status(row, data):
    if row is None:
        return {"status": "pending", "genusId": None, "genusName": None, "reason": "当前版本的分类索引待生成。"}
    genus = data.genera.get(row["reference_genus_id"])
    return {"status": row["mapping_status"], "genusId": row["reference_genus_id"],
            "genusName": genus["name"] if genus else None, "reason": REASONS.get(row["reason_code"], "")}


def _is_published_species_release(conn, revision_id: int) -> bool:
    return conn.execute(_SPECIES + " AND r.id = ?", (revision_id,)).fetchone() is not None


def _species_members(conn, run_id: int, artifact_id: int, revision_id: int, ids: tuple[str, ...] | None = None) -> set[str]:
    definition = _result_definition("species_abundance")
    id_filter = ""
    if ids is not None:
        placeholders = ",".join("?" for _ in ids)
        id_filter = f" AND {definition['feature_id']} IN ({placeholders})"
    members = conn.execute(
        f"""SELECT DISTINCT {definition['feature_id']} AS subject_id FROM {definition['from']}
            WHERE {definition['revision_column']} = ?{id_filter}""",
        (run_id, artifact_id, revision_id, *(ids or ())),
    ).fetchall()
    return {str(row["subject_id"]) for row in members}


def matching_species_mappings(run_id: int, artifact, subject_ids: set[str], status: MappingStatus) -> tuple[str, dict]:
    """Check the full candidate set against one reference release before pagination."""
    data = gmrepo_service.load_reference_dataset()
    with connect() as conn:
        revision_id = int(artifact["dataset_revision_id"])
        if not _is_published_species_release(conn, revision_id):
            raise gmrepo_service.GmrepoDataError("所选分析版本的 GMrepo 参考状态暂不可用。")
        members = _species_members(conn, run_id, int(artifact["id"]), revision_id)
        candidates = members.intersection(subject_ids)
        rows = _read_batch(conn, _batch_key("species", artifact["revision_key"], data))
    if not candidates.issubset(rows):
        raise gmrepo_service.GmrepoDataError("当前分析版本的 GMrepo 参考状态尚在准备，请稍后重试。", "gmrepo_mapping_pending")
    return data.fingerprint, {
        subject_id: _status(rows[subject_id], data) for subject_id in candidates if rows[subject_id]["mapping_status"] == status
    }


def species_mappings(data, run_key: str, artifact_key: str, source_revision: str, subject_ids: list[str]) -> dict:
    ids = tuple(dict.fromkeys(subject_ids))
    with connect() as conn:
        run, artifact, definition = _resolve_context(conn, run_key, artifact_key)
        if definition["kind"] != "species" or artifact["revision_key"] != source_revision:
            raise FullResultError("物种产物与所选主数据版本不一致。")
        revision_id = artifact["dataset_revision_id"]
        if not _is_published_species_release(conn, revision_id):
            raise FullResultError("所选主数据版本当前不可读取。")
        available = _species_members(conn, run["id"], artifact["id"], revision_id, ids)
        rows = _read_batch(conn, _batch_key("species", source_revision, data), tuple(available))
    missing = {"status": "source_unavailable", "genusId": None, "genusName": None, "reason": "所选产物没有该物种记录。"}
    return {"referenceRevision": data.fingerprint, "items": {
        subject_id: _status(rows.get(subject_id), data) if subject_id in available else missing for subject_id in ids
    }}


def mag_mapping(data, subject_id: str, source_revision: str) -> dict:
    result = {"subjectType": "mag", "subjectId": subject_id, "subjectName": subject_id, "sourceRevision": source_revision,
              "referenceRevision": data.fingerprint, "datasetSlug": "", "runKey": "", "artifactKey": "", "genus": None,
              "representativeMag": None, "mappingLevel": "none", "mappingMethod": "", "status": "source_unavailable"}
    try:
        source = load_mag_dataset(revision=source_revision)
    except MagDataError:
        return {**result, "reasons": ["指定版本的 MAG 数据当前不可读取。"]}
    if source.fingerprint != source_revision:
        return {**result, "status": "source_version_mismatch", "reasons": ["MAG 数据版本已变化，请刷新后重新选择。"]}
    representative = representative_mag(source, subject_id)
    if representative is None:
        return {**result, "reasons": ["该 MAG 不属于固定版本。"]}
    result.update(datasetSlug=source.version, representativeMag=representative)
    with connect() as conn:
        rows = _read_batch(conn, _batch_key("mag", source_revision, data), (representative,))
    row = rows.get(representative)
    mapping = _status(row, data)
    genus = data.genera.get(mapping["genusId"])
    if row and (genus or row["reason_code"] in {"no_reference_genus", "ambiguous_genus"}):
        crosswalk = next((item for item in source.crosswalk if item["magId"] == representative), None)
        if crosswalk:
            domain, source_genus = ncbi_genus_path(crosswalk.get("ncbiTaxonomy"))
            result.update(sourceGenus=source_genus, sourceDomain=domain)
    return {**result, "status": mapping["status"], "genus": genus, "mappingLevel": "genus_background" if genus else "none",
            "reasons": [mapping["reason"]] if mapping["reason"] else []}
