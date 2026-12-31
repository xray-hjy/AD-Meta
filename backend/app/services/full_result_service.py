"""Query and export immutable, artifact-scoped analysis results.

This module deliberately reads revision tables directly.  It must not call a
chart projection, because chart projections may rank, aggregate, or otherwise
reduce data for interactive rendering.
"""

from __future__ import annotations

import io
from collections.abc import Iterator
from itertools import islice
from typing import Any

from app.core.database import connect
from app.services.analysis_projection_service import (
    _resolve_artifact,
    _resolve_run,
)
from app.services.csv_export import SpreadsheetSafeDictWriter


class FullResultError(ValueError):
    pass


SUPPORTED_ARTIFACT_TYPES = {
    "species_abundance": "species",
    "ko_abundance": "ko",
}

SORT_DIRECTIONS = {"asc": "ASC", "desc": "DESC"}

_CSV_QUERY_ROWS = 10_000

_ARTIFACT_SAMPLES = """
    revision_sample_info sample_info
    JOIN analysis_run_samples run_sample
      ON run_sample.analysis_run_id = ?
     AND run_sample.sample_code = sample_info.sample_code
    JOIN analysis_artifact_samples artifact_sample
      ON artifact_sample.artifact_id = ?
     AND artifact_sample.run_sample_id = run_sample.id
"""


def _escape_like(value: str) -> str:
    return value.replace("!", "!!").replace("%", "!%").replace("_", "!_")


def _result_definition(artifact_type: str) -> dict[str, Any]:
    kind = SUPPORTED_ARTIFACT_TYPES.get(artifact_type)
    if kind == "species":
        return {
            "kind": kind,
            "from": """
                revision_species_abundance abundance
                JOIN revision_sample_info sample_info
                  ON sample_info.sample_id = abundance.sample_id
                 AND sample_info.revision_id = abundance.revision_id
                JOIN analysis_run_samples run_sample
                  ON run_sample.analysis_run_id = ?
                 AND run_sample.sample_code = sample_info.sample_code
                JOIN analysis_artifact_samples artifact_sample
                  ON artifact_sample.artifact_id = ?
                 AND artifact_sample.run_sample_id = run_sample.id
                LEFT JOIN taxon_anno annotation
                  ON annotation.taxon_id = abundance.taxon_id
            """,
            "revision_column": "abundance.revision_id",
            "feature_id": "abundance.taxon_id",
            "feature_name": "annotation.canonical_name",
            "search_columns": (
                "sample_info.sample_code",
                "sample_info.phenotype",
                "abundance.taxon_id",
                "annotation.canonical_name",
                "annotation.full_taxonomy",
                "annotation.kingdom",
                "annotation.phylum",
                "annotation.class",
                "annotation.tax_order",
                "annotation.family",
                "annotation.genus",
                "annotation.species",
            ),
            "select": """
                sample_info.sample_code AS sampleCode,
                sample_info.phenotype AS phenotype,
                abundance.taxon_id AS featureId,
                COALESCE(annotation.canonical_name, '') AS featureName,
                COALESCE(annotation.taxon_rank, '') AS taxonRank,
                COALESCE(annotation.kingdom, '') AS kingdom,
                COALESCE(annotation.phylum, '') AS phylum,
                COALESCE(annotation.class, '') AS class,
                COALESCE(annotation.tax_order, '') AS taxOrder,
                COALESCE(annotation.family, '') AS family,
                COALESCE(annotation.genus, '') AS genus,
                COALESCE(annotation.species, '') AS species,
                COALESCE(annotation.full_taxonomy, '') AS fullTaxonomy,
                abundance.abundance AS abundance
            """,
            "columns": [
                "sampleCode", "phenotype", "featureId", "featureName",
                "taxonRank", "kingdom", "phylum", "class", "taxOrder",
                "family", "genus", "species", "fullTaxonomy", "abundance",
            ],
        }
    if kind == "ko":
        return {
            "kind": kind,
            "from": f"""
                {_ARTIFACT_SAMPLES}
                JOIN revision_ko_abundance abundance
                  ON abundance.sample_id = sample_info.sample_id
                 AND abundance.revision_id = sample_info.revision_id
                LEFT JOIN ko_anno annotation ON annotation.ko_id = abundance.ko_id
            """,
            "revision_column": "abundance.revision_id",
            "feature_id": "abundance.ko_id",
            "feature_name": "annotation.ko_name",
            "search_columns": (
                "sample_info.sample_code",
                "sample_info.phenotype",
                "abundance.ko_id",
                "annotation.ko_name",
                "annotation.pathway",
                "annotation.module",
            ),
            "select": """
                sample_info.sample_code AS sampleCode,
                sample_info.phenotype AS phenotype,
                abundance.ko_id AS featureId,
                COALESCE(annotation.ko_name, '') AS featureName,
                COALESCE(annotation.pathway, '') AS pathway,
                COALESCE(annotation.module, '') AS module,
                abundance.abundance AS abundance
            """,
            "columns": [
                "sampleCode", "phenotype", "featureId", "featureName",
                "pathway", "module", "abundance",
            ],
        }
    raise FullResultError(
        "The selected artifact does not expose a complete abundance result."
    )


def _build_query(
    *,
    revision_id: int,
    definition: dict[str, Any],
    query: str = "",
    sample_code: str = "",
    phenotype: str = "",
    feature_id: str = "",
) -> tuple[str, list[Any]]:
    where = [f"{definition['revision_column']} = ?"]
    params: list[Any] = [revision_id]
    if sample_code.strip():
        where.append("sample_info.sample_code = ?")
        params.append(sample_code.strip())
    if phenotype.strip():
        where.append("sample_info.phenotype = ?")
        params.append(phenotype.strip())
    if feature_id.strip():
        feature = definition["feature_id"]
        # KO IDs are already text. Keep the composite (revision, sample, KO) key searchable.
        where.append(f"{feature} = ?" if definition["kind"] == "ko" else f"CAST({feature} AS CHAR) = ?")
        params.append(feature_id.strip())
    if query.strip():
        pattern = f"%{_escape_like(query.strip().casefold())}%"
        expressions = []
        annotation_matches = []
        for column in definition["search_columns"]:
            expression = f"LOWER(COALESCE(CAST({column} AS CHAR), '')) LIKE ? ESCAPE '!'"
            if definition["kind"] == "ko" and column.startswith("annotation."):
                annotation_matches.append(expression)
            else:
                expressions.append(expression)
        if annotation_matches:
            # Match annotation text once per KO, not once per sample x KO pair.
            expressions.append(
                "abundance.ko_id IN (SELECT annotation.ko_id FROM ko_anno annotation "
                f"WHERE {' OR '.join(annotation_matches)})"
            )
        where.append(f"({' OR '.join(expressions)})")
        params.extend([pattern] * len(definition["search_columns"]))
    return " AND ".join(where), params


def _sort_column(definition: dict[str, Any], sort_by: str, direction: str) -> str:
    sort_columns = {
        "sampleCode": "sample_info.sample_code",
        "phenotype": "sample_info.phenotype",
        "featureId": definition["feature_id"],
        "featureName": definition["feature_name"],
        "abundance": "abundance.abundance",
    }
    column = sort_columns.get(sort_by or "sampleCode")
    if column is None:
        raise FullResultError(f"Unsupported sort field: {sort_by}")
    sql_direction = SORT_DIRECTIONS.get(direction.casefold())
    if sql_direction is None:
        raise FullResultError(f"Unsupported sort direction: {direction}")
    return f"{column} {sql_direction}"


def _ko_sample_rows(conn, samples, sql: str, params: list[Any], limit: int | None, offset: int) -> Iterator[Any]:
    """Slice the globally ordered sequence of samples, then page only within each overlap."""
    for sample in samples:
        if limit == 0:
            return
        size = int(sample["matched"])
        if offset >= size:
            offset -= size
            continue
        # A MySQL DictCursor buffers the result. Bound even a full CSV export.
        while offset < size and limit != 0:
            take = min(size - offset, limit if limit is not None else _CSV_QUERY_ROWS)
            yield from conn.execute(
                f"{sql} AND abundance.sample_id = ? ORDER BY abundance.ko_id ASC LIMIT ? OFFSET ?",
                [*params, sample["sample_id"], take, offset],
            )
            offset += take
            if limit is not None:
                limit -= take
        offset = 0


def _select_results(
    conn,
    run,
    artifact,
    definition: dict[str, Any],
    *,
    query: str,
    sample_code: str,
    phenotype: str,
    feature_id: str,
    sort_by: str,
    sort_direction: str,
    limit: int | None = None,
    offset: int = 0,
) -> tuple[dict[str, int], Iterator[Any]]:
    """Share filters, stable ordering and sample boundaries between the table and CSV."""
    membership = [int(run["id"]), int(artifact["id"])]
    revision_id = int(artifact["dataset_revision_id"])
    where, filters = _build_query(
        revision_id=revision_id,
        definition=definition,
        query=query,
        sample_code=sample_code,
        phenotype=phenotype,
        feature_id=feature_id,
    )
    params = [*membership, *filters]
    sql = f"SELECT {definition['select']} FROM {definition['from']} WHERE {where}"
    sort_by = sort_by or "sampleCode"
    order = _sort_column(definition, sort_by, sort_direction)
    if sort_by != "sampleCode":
        order += ", sample_info.sample_code ASC"
    counts = {"AD": 0, "NC": 0}
    sample_major = sort_by in ("sampleCode", "phenotype")
    if definition["kind"] == "ko" and (sample_major or limit is not None):
        # An ordered scan over the denormalized result joins millions of annotations
        # before LIMIT. Count stored rows per eligible sample via the covering
        # (revision_id, sample_id, ko_id) index. Never assume a rectangular matrix.
        sample_order = f"ORDER BY {order}" if sample_major else ""
        samples = conn.execute(
            f"""
            SELECT sample_info.sample_id, sample_info.phenotype,
                   (SELECT COUNT(*) FROM revision_ko_abundance abundance
                    WHERE abundance.sample_id = sample_info.sample_id AND {where}) AS matched
            FROM {_ARTIFACT_SAMPLES}
            WHERE sample_info.revision_id = ?
            {sample_order}
            """,
            [*filters, *membership, revision_id],
        ).fetchall()
        for sample in samples:
            counts[sample["phenotype"]] += int(sample["matched"])
        if sample_major:
            return counts, _ko_sample_rows(conn, samples, sql, params, limit, offset)
    elif limit is not None:
        for group in conn.execute(
            f"""SELECT sample_info.phenotype, COUNT(*) AS matched
                FROM {definition['from']} WHERE {where} GROUP BY sample_info.phenotype""",
            params,
        ):
            counts[group["phenotype"]] = int(group["matched"])

    sql += f" ORDER BY {order}"
    if sort_by != "featureId":
        sql += f", {definition['feature_id']} ASC"
    if limit is not None:
        sql += " LIMIT ? OFFSET ?"
        params.extend([limit, offset])
    return counts, iter(conn.execute(sql, params))


def _resolve_context(conn, run_key: str, artifact_key: str):
    run = _resolve_run(conn, run_key)
    artifact = _resolve_artifact(conn, int(run["id"]), artifact_key)
    definition = _result_definition(str(artifact["artifact_type"]))
    if artifact["dataset_revision_id"] is None:
        raise FullResultError("The selected artifact has no immutable dataset revision.")
    return run, artifact, definition


def species_result_dataset(run_key: str, artifact_key: str, revision: str, feature_id: str) -> str | None:
    """Find a species in the fixed artifact's stored rows without paging its results."""
    if str(int(feature_id)) != feature_id:
        return None
    with connect() as conn:
        run, artifact, definition = _resolve_context(conn, run_key, artifact_key)
        if definition["kind"] != "species" or artifact["revision_key"] != revision:
            return None
        row = conn.execute(
            f"""SELECT 1 FROM {definition['from']}
                WHERE {definition['revision_column']} = ? AND {definition['feature_id']} = ?
                LIMIT 1""",
            (run["id"], artifact["id"], artifact["dataset_revision_id"], feature_id),
        ).fetchone()
        return artifact["dataset_slug"] if row is not None else None


def query_complete_results(
    run_key: str,
    artifact_key: str,
    *,
    query: str = "",
    sample_code: str = "",
    phenotype: str = "",
    feature_id: str = "",
    sort_by: str = "sampleCode",
    sort_direction: str = "asc",
    limit: int = 100,
    offset: int = 0,
) -> dict[str, Any]:
    safe_limit = max(1, min(500, int(limit)))
    safe_offset = max(0, int(offset))
    with connect() as conn:
        run, artifact, definition = _resolve_context(conn, run_key, artifact_key)
        group_counts, rows = _select_results(
            conn,
            run,
            artifact,
            definition,
            query=query,
            sample_code=sample_code,
            phenotype=phenotype,
            feature_id=feature_id,
            sort_by=sort_by,
            sort_direction=sort_direction,
            limit=safe_limit,
            offset=safe_offset,
        )
        items = [dict(row) for row in rows]
    return {
        "runKey": run_key,
        "artifactKey": artifact_key,
        "datasetSlug": artifact["dataset_slug"],
        "datasetRevision": artifact["revision_key"],
        "featureKind": definition["kind"],
        "featureLabel": artifact["feature_label"],
        "abundanceScale": artifact["abundance_scale"],
        "normalization": artifact["normalization"],
        "columns": definition["columns"],
        "items": items,
        "total": sum(group_counts.values()),
        "groupCounts": group_counts,
        "limit": safe_limit,
        "offset": safe_offset,
        "filters": {
            "query": query,
            "sampleCode": sample_code,
            "phenotype": phenotype,
            "featureId": feature_id,
        },
        "sort": {"by": sort_by, "direction": sort_direction},
        "storageSemantics": {
            "matrix": "sparse",
            "storedRowsOnly": True,
            "absentPairsSynthesized": False,
            "projectionApplied": False,
        },
    }


def stream_complete_results_csv(
    run_key: str,
    artifact_key: str,
    **filters: Any,
) -> Iterator[bytes]:
    """Stream the same filtered result set used by the paginated endpoint."""

    with connect() as conn:
        run, artifact, definition = _resolve_context(conn, run_key, artifact_key)
        _, rows = _select_results(
            conn,
            run,
            artifact,
            definition,
            query=str(filters.get("query") or ""),
            sample_code=str(filters.get("sample_code") or ""),
            phenotype=str(filters.get("phenotype") or ""),
            feature_id=str(filters.get("feature_id") or ""),
            sort_by=str(filters.get("sort_by") or "sampleCode"),
            sort_direction=str(filters.get("sort_direction") or "asc"),
        )
        buffer = io.StringIO()
        writer = SpreadsheetSafeDictWriter(buffer, definition["columns"])
        writer.writeheader()
        yield ("\ufeff" + buffer.getvalue()).encode("utf-8")
        while batch := list(islice(rows, 1000)):
            buffer.seek(0)
            buffer.truncate(0)
            for row in batch:
                writer.writerow(dict(row))
            yield buffer.getvalue().encode("utf-8")
