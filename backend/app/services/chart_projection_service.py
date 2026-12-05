from __future__ import annotations

import hashlib
import json
import uuid
from collections import Counter, OrderedDict
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from threading import Lock, RLock
from typing import Any

import numpy as np
import pandas as pd

from app.compute.charts.boxplot import (
    BOXPLOT_STATISTICAL_METHODS,
    boxplot_display,
    describe_boxplot_group,
)
from app.compute.charts.composition import compute_phylum_composition
from app.compute.charts.detection import compute_detection_heatmap
from app.compute.charts.heatmap import compute_heatmap
from app.compute.charts.ko_contribution import compute_ko_contribution
from app.compute.charts.lda import compute_ko_differential
from app.compute.charts.ordination import (
    ORDINATION_METHOD_VERSION,
    PCA_FEATURE_SELECTION_METHOD,
    compute_pca,
    compute_pcoa,
)
from app.compute.charts.taxonomy.hierarchy import compute_taxonomy_hierarchy
from app.compute.charts.taxonomy.projections import SANKEY_PROJECTION_VERSION, compute_taxonomy_sankey_projection
from app.compute.charts.taxonomy.pruning import TAXONOMY_TREE_PRUNE_RULES
from app.compute.taxonomy import get_level, short_name
from app.core import database
from app.core.config import CACHE_ROOT, COMPUTE_VERSION
from app.core.database import connect
from app.domain.analysis_scope import (
    AnalysisScope,
    ChartProjectionRequest,
    FeatureSelection,
    ProjectionKind,
    RankedDisplayPage,
    ScopedFeatureRequest,
)
from app.domain.projection_policy import PROJECTION_POLICIES, ProjectionPolicy
from app.services.analysis_projection_service import (
    SERIES_COLORS,
    AnalysisScopeError,
    _artifact_samples,
    _resolve_artifact,
    _resolve_run,
    _revision_series_sample_ids,
    _select_scope_samples,
    abundance_ranks,
)
from app.services.heatmap_analysis_record_service import get_heatmap_analysis
from app.services.projection_file_cache import read_json as read_cached_json
from app.services.projection_file_cache import write_json as write_cached_json
from app.services.scoped_feature_catalog_service import (
    ScopedFeatureCatalog,
    ScopedFeatureEntry,
    get_scoped_feature_catalog,
    search_scoped_feature_catalog,
)

# Kept as a read-only compatibility view for callers that still inspect the old
# dictionary shape.  Validation below uses the typed policy objects.
PROJECTION_RULES: dict[str, dict[str, Any]] = {
    key: policy.as_legacy_rule() for key, policy in PROJECTION_POLICIES.items()
}

CHART_PROJECTION_CACHE_SCHEMA = "2.0"
OBJECT_DISPLAY_CACHE_SCHEMA = "2.1"
HEATMAP_DISPLAY_CACHE_VERSION = "1"
OBJECT_DISPLAY_KINDS = frozenset({"heatmap", "differential_ko"})
REVISION_MATRIX_CACHE_SCHEMA = "1.1"
REVISION_MATRIX_CACHE_SIZE = 4


@dataclass(frozen=True)
class RevisionMatrixSnapshot:
    matrix: pd.DataFrame
    sample_by_id: dict[int, tuple[str, str]]
    features: tuple[str, ...]
    feature_ids: tuple[str, ...] = ()


_revision_matrix_cache: OrderedDict[tuple[int, str, str], RevisionMatrixSnapshot] = OrderedDict()
_revision_matrix_cache_lock = RLock()


@lru_cache(maxsize=128)
def _revision_matrix_build_lock(cache_key: tuple[int, str, str]) -> Lock:
    return Lock()


@lru_cache(maxsize=256)
def _projection_build_lock(cache_key: tuple[Any, ...]) -> Lock:
    return Lock()


def _projection_cache_path(identity: dict[str, Any]) -> Path | None:
    if database.DB_ENGINE != "mysql":
        return None
    digest = hashlib.sha256(
        json.dumps(identity, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()
    return CACHE_ROOT / "projections" / "charts" / f"{digest}.json"


def _revision_matrix_cache_path(cache_key: tuple[int, str, str]) -> Path | None:
    if database.DB_ENGINE != "mysql":
        return None
    identity = {
        "schemaVersion": REVISION_MATRIX_CACHE_SCHEMA,
        "revisionId": cache_key[0],
        "revisionKey": cache_key[1],
        "featureKind": cache_key[2],
    }
    digest = hashlib.sha256(
        json.dumps(identity, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()
    return CACHE_ROOT / "projections" / "matrices" / f"{digest}.npz"


def _read_revision_matrix_cache(path: Path | None) -> RevisionMatrixSnapshot | None:
    if path is None:
        return None
    try:
        with np.load(path, allow_pickle=False) as payload:
            sample_ids = payload["sample_ids"].astype(np.int64).tolist()
            sample_codes = payload["sample_codes"].astype(str).tolist()
            phenotypes = payload["phenotypes"].astype(str).tolist()
            features = tuple(payload["features"].astype(str).tolist())
            feature_ids = tuple(payload["feature_ids"].astype(str).tolist())
            values = payload["values"].astype(float, copy=False)
    except (FileNotFoundError, OSError, ValueError, KeyError):
        return None
    if values.shape != (len(sample_ids), len(features)) or len(feature_ids) != len(features):
        return None
    matrix = pd.DataFrame(values, index=sample_ids, columns=list(features))
    return RevisionMatrixSnapshot(
        matrix=matrix,
        sample_by_id={
            int(sample_id): (str(sample_code), str(phenotype))
            for sample_id, sample_code, phenotype in zip(
                sample_ids, sample_codes, phenotypes, strict=True
            )
        },
        features=features,
        feature_ids=feature_ids,
    )


def _write_revision_matrix_cache(
    path: Path | None,
    snapshot: RevisionMatrixSnapshot,
) -> None:
    if path is None:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f"{path.stem}.{uuid.uuid4().hex}.tmp.npz")
    sample_ids = np.asarray(snapshot.matrix.index, dtype=np.int64)
    try:
        with temporary.open("wb") as handle:
            np.savez(
                handle,
                sample_ids=sample_ids,
                sample_codes=np.asarray(
                    [snapshot.sample_by_id[int(sample_id)][0] for sample_id in sample_ids]
                ),
                phenotypes=np.asarray(
                    [snapshot.sample_by_id[int(sample_id)][1] for sample_id in sample_ids]
                ),
                features=np.asarray(snapshot.features),
                feature_ids=np.asarray(snapshot.feature_ids or snapshot.features),
                values=snapshot.matrix.to_numpy(dtype=float, copy=False),
            )
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def _read_projection_cache(path: Path | None) -> dict[str, Any] | None:
    if path is None:
        return None
    cached = read_cached_json(path)
    if not isinstance(cached, dict):
        return None
    if cached.get("schemaVersion") != CHART_PROJECTION_CACHE_SCHEMA:
        return None
    payload = cached.get("projection")
    return payload if isinstance(payload, dict) else None


def _write_projection_cache(path: Path | None, payload: dict[str, Any]) -> None:
    if path is None:
        return
    write_cached_json(
        path,
        {"schemaVersion": CHART_PROJECTION_CACHE_SCHEMA, "projection": payload},
    )


def _validate_projection(
    projection_kind: str,
    feature_kind: str,
    selected: list[dict[str, Any]],
    scope: AnalysisScope,
) -> dict[str, int]:
    policy = PROJECTION_POLICIES[projection_kind]
    if scope.mode not in policy.scopes:
        allowed = ", ".join(sorted(policy.scopes))
        raise AnalysisScopeError(
            f"{projection_kind} does not support {scope.mode} scope; allowed scopes: {allowed}"
        )
    expected_kind = policy.feature_kind
    if expected_kind and feature_kind != expected_kind:
        raise AnalysisScopeError(
            f"{projection_kind} requires a {expected_kind} artifact"
        )
    group_counts = Counter(str(sample["phenotype"]) for sample in selected)
    minimum = policy.min_per_group
    if minimum:
        missing = [group for group in ("AD", "NC") if group_counts.get(group, 0) < minimum]
        if missing:
            raise AnalysisScopeError(
                f"{projection_kind} requires at least {minimum} AD and {minimum} NC samples"
            )
    if len(selected) < policy.min_samples:
        raise AnalysisScopeError(
            f"{projection_kind} requires at least {policy.min_samples} samples"
        )
    return dict(sorted(group_counts.items()))


def _build_revision_matrix(artifact) -> RevisionMatrixSnapshot:
    revision_id = int(artifact["dataset_revision_id"])
    feature_kind = str(artifact["feature_kind"])
    with connect() as conn:
        if feature_kind == "ko":
            from app.services.diting_matrix import revision_diting_matrix

            replay = revision_diting_matrix(conn, artifact)
            if replay is not None:
                matrix, samples = replay
                features = tuple(str(column) for column in matrix.columns)
                return RevisionMatrixSnapshot(matrix=matrix, sample_by_id=samples,
                                              features=features, feature_ids=features)
        if feature_kind == "taxonomy":
            rows = conn.execute(
                """
                SELECT revision_species_abundance.sample_id,
                       revision_species_abundance.taxon_id AS feature_id,
                       taxon_anno.full_taxonomy AS feature,
                       revision_species_abundance.abundance
                FROM revision_species_abundance
                JOIN taxon_anno ON taxon_anno.taxon_id = revision_species_abundance.taxon_id
                WHERE revision_species_abundance.revision_id = ?
                """,
                (revision_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT sample_id, ko_id AS feature_id, ko_id AS feature, abundance
                FROM revision_ko_abundance
                WHERE revision_id = ?
                """,
                (revision_id,),
            ).fetchall()

        revision_rows = conn.execute(
            """
            SELECT sample_id, sample_code, phenotype
            FROM revision_sample_info
            WHERE revision_id = ?
            ORDER BY sample_id
            """,
            (revision_id,),
        ).fetchall()

    sample_by_id = {
        int(row["sample_id"]): (str(row["sample_code"]), str(row["phenotype"]))
        for row in revision_rows
    }
    all_sample_ids = list(sample_by_id)
    if rows:
        long_frame = pd.DataFrame(
            [
                (int(row["sample_id"]), str(row["feature_id"]), str(row["feature"]), float(row["abundance"]))
                for row in rows
            ],
            columns=["sample_id", "feature_id", "feature", "abundance"],
        )
        feature_id_by_name = (
            long_frame[["feature", "feature_id"]]
            .drop_duplicates(subset=["feature"], keep="first")
            .set_index("feature")["feature_id"]
            .astype(str)
            .to_dict()
        )
        matrix = long_frame.pivot_table(
            index="sample_id",
            columns="feature",
            values="abundance",
            aggfunc="sum",
            fill_value=0.0,
        )
    else:
        matrix = pd.DataFrame(index=all_sample_ids)
        feature_id_by_name = {}
    matrix = matrix.reindex(all_sample_ids, fill_value=0.0)
    return RevisionMatrixSnapshot(
        matrix=matrix,
        sample_by_id=sample_by_id,
        features=tuple(str(column) for column in matrix.columns),
        feature_ids=tuple(feature_id_by_name[str(column)] for column in matrix.columns),
    )


def _revision_matrix(artifact) -> RevisionMatrixSnapshot:
    cache_key = (
        int(artifact["dataset_revision_id"]),
        str(artifact["revision_key"]),
        str(artifact["feature_kind"]),
    )
    with _revision_matrix_cache_lock:
        cached = _revision_matrix_cache.get(cache_key)
        if cached is not None:
            _revision_matrix_cache.move_to_end(cache_key)
            return cached

    # Revision matrices are immutable. Serializing only identical cold builds
    # prevents duplicate multi-million-row reads without blocking other revisions.
    with _revision_matrix_build_lock(cache_key):
        with _revision_matrix_cache_lock:
            cached = _revision_matrix_cache.get(cache_key)
            if cached is not None:
                _revision_matrix_cache.move_to_end(cache_key)
                return cached
        cache_path = _revision_matrix_cache_path(cache_key)
        snapshot = _read_revision_matrix_cache(cache_path)
        if snapshot is None:
            snapshot = _build_revision_matrix(artifact)
            _write_revision_matrix_cache(cache_path, snapshot)
        with _revision_matrix_cache_lock:
            _revision_matrix_cache[cache_key] = snapshot
            _revision_matrix_cache.move_to_end(cache_key)
            while len(_revision_matrix_cache) > REVISION_MATRIX_CACHE_SIZE:
                _revision_matrix_cache.popitem(last=False)
        return snapshot


def _clear_revision_matrix_cache() -> None:
    with _revision_matrix_cache_lock:
        _revision_matrix_cache.clear()
    _revision_matrix_build_lock.cache_clear()


def warm_revision_matrix_cache(run_key: str, artifact_key: str) -> dict[str, int | str]:
    with connect() as conn:
        run = _resolve_run(conn, run_key)
        artifact = _resolve_artifact(conn, int(run["id"]), artifact_key)
        available = _artifact_samples(conn, int(run["id"]), int(artifact["id"]))
        snapshot = _revision_matrix(artifact)
        warmed_catalogs = 0
        for scope in (
            AnalysisScope(mode="cohort"),
            AnalysisScope(mode="group", groups=["AD"]),
            AnalysisScope(mode="group", groups=["NC"]),
        ):
            try:
                selected = _select_scope_samples(available, scope)
            except AnalysisScopeError:
                continue
            _scoped_feature_catalog(conn, artifact, selected, scope)
            warmed_catalogs += 1
    return {
        "runKey": run_key,
        "artifactKey": artifact_key,
        "sampleCount": len(snapshot.matrix.index),
        "featureCount": len(snapshot.features),
        "warmedFeatureCatalogCount": warmed_catalogs,
    }


def _scope_sample_ids(conn, artifact, selected, scope: AnalysisScope) -> list[int]:
    series_sample_ids = _revision_series_sample_ids(conn, artifact, selected, scope)
    return [sample_id for ids in series_sample_ids.values() for sample_id in ids]


def _load_scoped_dataframe(
    conn,
    artifact,
    selected,
    scope: AnalysisScope,
    selected_features: list[str] | None = None,
) -> tuple[pd.DataFrame, list[str]]:
    sample_ids = _scope_sample_ids(conn, artifact, selected, scope)
    snapshot = _revision_matrix(artifact)
    missing = [sample_id for sample_id in sample_ids if sample_id not in snapshot.sample_by_id]
    if missing:
        raise AnalysisScopeError("Selected samples are missing from the dataset revision matrix")
    features = selected_features if selected_features is not None else list(snapshot.features)
    matrix = snapshot.matrix.reindex(index=sample_ids, columns=features, fill_value=0.0)
    frame = matrix.reset_index(drop=True)
    frame.insert(0, "Group", [snapshot.sample_by_id[sample_id][1] for sample_id in sample_ids])
    frame.insert(0, "Sample", [snapshot.sample_by_id[sample_id][0] for sample_id in sample_ids])
    frame.attrs["feature_kind"] = str(artifact["feature_kind"])
    frame.attrs["feature_label"] = str(artifact["feature_label"])
    frame.attrs["abundance_scale"] = str(artifact["abundance_scale"] or "unknown")
    frame.attrs["normalization"] = str(artifact["normalization"] or "unknown")
    frame.attrs["feature_id_by_name"] = dict(zip(snapshot.features, snapshot.feature_ids, strict=True))
    frame.attrs["feature_name_by_id"] = dict(zip(snapshot.feature_ids, snapshot.features, strict=True))
    return frame, features


def _scoped_feature_catalog(
    conn,
    artifact,
    selected,
    scope: AnalysisScope,
) -> ScopedFeatureCatalog:
    sample_ids = _scope_sample_ids(conn, artifact, selected, scope)
    snapshot = _revision_matrix(artifact)
    return get_scoped_feature_catalog(
        revision_id=int(artifact["dataset_revision_id"]),
        revision_key=str(artifact["revision_key"]),
        feature_kind=str(artifact["feature_kind"]),
        sample_ids=sample_ids,
        matrix=snapshot.matrix,
        feature_names=snapshot.features,
        feature_ids=snapshot.feature_ids or snapshot.features,
        display_names=[short_name(feature) for feature in snapshot.features],
        persistent=scope.mode in {"cohort", "group"},
    )


def _scope_series(df: pd.DataFrame, scope: AnalysisScope) -> list[dict[str, Any]]:
    if scope.mode == "sample":
        sample = str(df.iloc[0]["Sample"])
        group = str(df.iloc[0]["Group"])
        return [{"key": sample, "label": sample, "group": group, "color": SERIES_COLORS[group]}]
    return [
        {"key": group, "label": f"{group} 均值", "group": group, "color": SERIES_COLORS[group]}
        for group in ("AD", "NC")
        if bool((df["Group"] == group).any())
    ]


def _series_values(df: pd.DataFrame, features: list[str], scope: AnalysisScope) -> tuple[list[dict[str, Any]], dict[str, pd.Series]]:
    series = _scope_series(df, scope)
    values: dict[str, pd.Series] = {}
    for item in series:
        if scope.mode == "sample":
            values[item["key"]] = df.iloc[0][features].astype(float)
        else:
            values[item["key"]] = df.loc[df["Group"] == item["group"], features].mean(axis=0)
    return series, values


def _compute_composition(df: pd.DataFrame, features: list[str], scope: AnalysisScope, top_n: int, merge_below: float = 0) -> dict[str, Any]:
    series, series_values = _series_values(df, features, scope)
    if df.attrs.get("feature_kind") == "taxonomy":
        payload = compute_phylum_composition(df, features, series, merge_below)
        payload.pop("_aggregationRows", None)
        return payload
    buckets: dict[str, dict[str, float]] = {}
    for feature in features:
        label = short_name(feature) if df.attrs["feature_kind"] == "ko" else (get_level(feature, "p") or "Unclassified").replace("_", " ")
        target = buckets.setdefault(label, {item["key"]: 0.0 for item in series})
        for item in series:
            target[item["key"]] += float(series_values[item["key"]].get(feature, 0.0))

    for item in series:
        total = sum(bucket[item["key"]] for bucket in buckets.values()) or 1.0
        for bucket in buckets.values():
            bucket[item["key"]] /= total
    ordered = sorted(buckets, key=lambda label: (-sum(buckets[label].values()), label))
    keep_count = min(top_n, len(ordered))
    kept = ordered[:keep_count]
    rows: list[dict[str, Any]] = [{"feature": label, "values": buckets[label]} for label in kept]
    if len(ordered) > keep_count:
        rows.append({
            "feature": "Other",
            "values": {item["key"]: sum(buckets[label][item["key"]] for label in ordered[keep_count:]) for item in series},
            "mergedCount": len(ordered) - keep_count,
        })
    return {
        "series": series,
        "items": rows,
        "sourceCategoryCount": len(ordered),
        "displayedCategoryCount": len(rows),
        "mergedCategoryCount": max(0, len(ordered) - keep_count),
    }


def _compute_boxplot(
    df: pd.DataFrame,
    features: list[str],
    scope: AnalysisScope,
    top_n: int,
    selection: FeatureSelection | None = None,
    catalog: ScopedFeatureCatalog | None = None,
    ranked_entries: tuple[ScopedFeatureEntry, ...] | None = None,
) -> dict[str, Any]:
    resolved = selection or FeatureSelection(limit=top_n)
    if catalog is None:
        means = df[features].mean(axis=0).sort_values(ascending=False, kind="stable")
        ranks = {str(feature): rank for rank, feature in enumerate(means.index, start=1)}
        catalog_entries = None
    else:
        means = pd.Series({entry.full_name: entry.mean_abundance for entry in catalog.entries})
        ranks = {entry.full_name: entry.rank for entry in catalog.entries}
        catalog_entries = catalog.by_id
    feature_id_by_name = df.attrs.get("feature_id_by_name") or {}
    feature_name_by_id = df.attrs.get("feature_name_by_id") or {}
    if resolved.mode == "explicit":
        missing_ids = [feature_id for feature_id in resolved.featureIds if feature_id not in feature_name_by_id]
        if missing_ids:
            preview = ", ".join(missing_ids[:5])
            raise AnalysisScopeError(f"Selected feature IDs are unavailable in this artifact: {preview}")
        selected_features = [feature_name_by_id[feature_id] for feature_id in resolved.featureIds]
    else:
        selected_features = (
            [entry.full_name for entry in (catalog.ranked[:resolved.limit] if ranked_entries is None else ranked_entries)]
            if catalog is not None
            else means.head(resolved.limit).index.tolist()
        )
    series = _scope_series(df, scope)
    items = []
    display_scale, display = boxplot_display(df.attrs.get("abundance_scale", "unknown"))
    abundance = df[selected_features]
    totals = abundance.sum(axis=0).to_numpy()
    detected_counts = (abundance > 0).sum(axis=0).to_numpy()
    values = abundance.to_numpy(dtype=float) * display_scale
    groups = df["Group"].to_numpy()
    samples = df["Sample"].astype(str).to_numpy()
    group_data = []
    for series_item in series:
        mask = slice(None) if scope.mode == "sample" else groups == series_item["group"]
        group_data.append((series_item["key"], values[mask], samples[mask]))
    for index, feature in enumerate(selected_features):
        values_by_series = {}
        group_stats = {}
        for key, group_values, group_samples in group_data:
            counts, summaries = describe_boxplot_group(group_values[:, index], group_samples)
            group_stats[key] = counts
            values_by_series[key] = summaries
        entry = catalog_entries.get(str(feature_id_by_name.get(feature, feature))) if catalog_entries else None
        has_valid = any(stats["validCount"] for stats in group_stats.values())
        detected_count = int(detected_counts[index])
        items.append({
            "featureId": str(feature_id_by_name.get(feature, feature)),
            "fullName": feature,
            "shortName": short_name(feature),
            "rank": int(ranks[feature]),
            "meanAbundance": float(means[feature]) if np.isfinite(means[feature]) else None,
            "total": float(totals[index]) if has_valid else None,
            "detectedSampleCount": entry.detected_sample_count if entry else detected_count,
            "prevalence": (entry.prevalence if entry else detected_count / len(df)) if has_valid else None,
            "detectedInScope": detected_count > 0 if has_valid else None,
            "values": values_by_series,
            "groupStats": group_stats,
        })
    return {
        "series": series,
        "items": items,
        "statisticalMethods": BOXPLOT_STATISTICAL_METHODS,
        "featureSelection": {
            "mode": resolved.mode,
            "ranking": resolved.ranking,
            "limit": resolved.limit if resolved.mode == "ranked" else None,
            "requestedCount": resolved.limit if resolved.mode == "ranked" else len(resolved.featureIds),
            "selectedCount": len(items),
        },
        **display,
    }


def _tree_stats(items: list[dict[str, Any]]) -> dict[str, int]:
    nodes = 0
    terminal_nodes = 0
    aggregate_nodes = 0
    merged_categories = 0
    stack = list(items)
    while stack:
        item = stack.pop()
        nodes += 1
        children = item.get("children") or []
        if not children:
            terminal_nodes += 1
        merged_count = int(item.get("mergedCount", 0) or 0)
        if merged_count:
            aggregate_nodes += 1
            merged_categories += merged_count
        stack.extend(children)
    return {
        "displayedNodeCount": nodes,
        "terminalNodeCount": terminal_nodes,
        "aggregateNodeCount": aggregate_nodes,
        "mergedCategoryCount": merged_categories,
    }


def _policy_parameter(
    policy: ProjectionPolicy,
    parameters: dict[str, Any],
    key: str,
) -> Any:
    try:
        return policy.resolve_parameter(parameters, key)
    except ValueError as exc:
        raise AnalysisScopeError(str(exc)) from exc


def _validate_projection_parameters(
    projection_kind: str,
    top_n: int,
    parameters: dict[str, Any],
) -> None:
    policy = PROJECTION_POLICIES[projection_kind]
    if not policy.top_n_minimum <= top_n <= policy.top_n_maximum:
        raise AnalysisScopeError(
            f"topN must be between {policy.top_n_minimum} and {policy.top_n_maximum} "
            f"for {projection_kind}"
        )
    unknown = sorted(set(parameters) - set(policy.parameters))
    if unknown:
        raise AnalysisScopeError(
            f"Unsupported parameters for {projection_kind}: {', '.join(unknown)}"
        )
    for key in policy.parameters:
        _policy_parameter(policy, parameters, key)


def _resolve_projection_parameters(
    projection_kind: str,
    parameters: dict[str, Any],
) -> dict[str, Any]:
    policy = PROJECTION_POLICIES[projection_kind]
    try:
        return policy.resolve_parameters(parameters)
    except ValueError as exc:
        raise AnalysisScopeError(str(exc)) from exc


def _explicit_display_features(frame: pd.DataFrame, selection: FeatureSelection | None) -> set[str] | None:
    if selection is None or selection.mode != "explicit":
        return None
    names_by_id = frame.attrs.get("feature_name_by_id") or {}
    missing = [feature_id for feature_id in selection.featureIds if feature_id not in names_by_id]
    if missing:
        preview = ", ".join(missing[:5])
        raise AnalysisScopeError(f"Selected feature IDs are unavailable in this artifact: {preview}")
    return {str(names_by_id[feature_id]) for feature_id in selection.featureIds}


def _compute_payload(
    kind: str,
    df: pd.DataFrame,
    features: list[str],
    scope: AnalysisScope,
    top_n: int,
    parameters: dict[str, Any],
    selection: FeatureSelection | None = None,
    catalog: ScopedFeatureCatalog | None = None,
    include_audit: bool = False,
    ranked_display: RankedDisplayPage | None = None,
):
    policy = PROJECTION_POLICIES[kind]
    if kind == "composition":
        try:
            return _compute_composition(df, features, scope, top_n, _policy_parameter(policy, parameters, "mergeBelow"))
        except ValueError as exc:
            raise AnalysisScopeError(str(exc)) from exc
    if kind == "ko_contribution":
        return compute_ko_contribution(
            df,
            features,
            _scope_series(df, scope),
            sample_mode=scope.mode == "sample",
            top_n=top_n,
            ranked_display=ranked_display,
        )
    if kind == "boxplot":
        return _compute_boxplot(df, features, scope, top_n, selection, catalog)
    if kind == "taxonomy":
        return compute_taxonomy_hierarchy(df, features)
    if kind == "taxonomy_sankey":
        return compute_taxonomy_sankey_projection(compute_taxonomy_hierarchy(df, features))
    if kind == "pca":
        parameters = _resolve_projection_parameters(kind, parameters)
        try:
            return compute_pca(df, features, top_n=top_n, include_audit=include_audit,
                filter_preset=parameters["filterPreset"],
                minimum_relative_abundance=parameters["minimumRelativeAbundance"],
                minimum_prevalence=parameters["minimumPrevalence"])
        except ValueError as exc:
            raise AnalysisScopeError(str(exc)) from exc
    if kind == "pcoa":
        parameters = _resolve_projection_parameters(kind, parameters)
        try:
            return compute_pcoa(
                df,
                features,
                filter_preset=str(_policy_parameter(policy, parameters, "filterPreset")),
                minimum_relative_abundance=parameters["minimumRelativeAbundance"],
                minimum_prevalence=parameters["minimumPrevalence"],
                top_n=top_n,
                inference_min_per_group=policy.inference_min_per_group,
                include_audit=include_audit,
            )
        except ValueError as exc:
            raise AnalysisScopeError(str(exc)) from exc
    if kind == "heatmap":
        return compute_heatmap(
            df,
            features,
            top_n=top_n,
            q_value_max=_policy_parameter(policy, parameters, "qValueMax"),
            log2_fc_min_abs=_policy_parameter(policy, parameters, "log2FcMinAbs"),
            include_audit=include_audit,
            prefilter=str(_policy_parameter(policy, parameters, "prefilter")),
            minimum_prevalence=_policy_parameter(policy, parameters, "minimumPrevalence"),
            detection_threshold=_policy_parameter(policy, parameters, "detectionThreshold"),
            view_mode=str(_policy_parameter(policy, parameters, "viewMode")),
            exploration_ranking=str(_policy_parameter(policy, parameters, "explorationRanking")),
            visual_transform=str(_policy_parameter(policy, parameters, "visualTransform")),
            visual_pseudocount=_policy_parameter(policy, parameters, "visualPseudocount"),
            clustering=str(_policy_parameter(policy, parameters, "clustering")),
            explicit_features=_explicit_display_features(df, selection),
            ranked_display=ranked_display,
        )
    if kind == "detection":
        return compute_detection_heatmap(
            df,
            features,
            top_n=top_n,
            abundance_threshold=_policy_parameter(policy, parameters, "abundanceThreshold"),
            include_audit=include_audit,
            ranked_display=ranked_display,
        )
    if kind == "differential_ko":
        return compute_ko_differential(
            df,
            features,
            top_n=top_n,
            q_value_max=_policy_parameter(policy, parameters, "qValueMax"),
            prevalence_min=_policy_parameter(policy, parameters, "prevalenceMin"),
            include_audit=include_audit,
            explicit_features=_explicit_display_features(df, selection),
            ranked_display=ranked_display,
        )
    raise AnalysisScopeError(f"Unsupported projection kind: {kind}")


def _payload_filter_entries(payload: dict[str, Any]) -> list[dict[str, Any]]:
    filter_payload = payload.get("filter")
    if not isinstance(filter_payload, dict):
        return []
    return [
        {"type": key, "value": value}
        for key, value in filter_payload.items()
        if value is not None
    ]


def _projection_metadata(
    projection_kind: str,
    payload: Any,
    source_feature_count: int,
    top_n: int,
) -> dict[str, Any]:
    metadata: dict[str, Any] = {
        "sourceFeatureCount": source_feature_count,
        "returnedFeatureCount": 0,
        "truncatedFeatureCount": 0,
        "mergedFeatureCount": 0,
        "filters": [],
        "topN": top_n,
        "isComplete": False,
        "projectionUnit": "features",
    }

    if projection_kind == "composition":
        source_categories = int(payload.get("sourceCategoryCount", 0))
        displayed_categories = int(payload.get("displayedCategoryCount", 0))
        merged_categories = int(payload.get("mergedCategoryCount", 0))
        metadata.update({
            "returnedFeatureCount": displayed_categories,
            "truncatedFeatureCount": 0,
            "mergedFeatureCount": merged_categories,
            "sourceCategoryCount": source_categories,
            "displayedCategoryCount": displayed_categories,
            "projectionUnit": "categories",
            "filters": [{"type": "explicit_low_abundance_merge", "value": payload.get("merge")}],
            "isComplete": merged_categories == 0,
        })
        return metadata

    if projection_kind == "ko_contribution":
        displayed = int(payload.get("displayedFeatureCount", 0))
        omitted = int(payload.get("omittedFeatureCount", 0))
        metadata.update({
            "returnedFeatureCount": displayed,
            "truncatedFeatureCount": omitted,
            "mergedFeatureCount": 0,
            "projectionUnit": "ko_features",
            "filters": [{"type": "shared_top_n_display_cap", "value": top_n}],
            "isComplete": omitted == 0,
            "coverageBySeries": payload.get("coverageBySeries") or {},
            "zeroTotalSampleCount": int(payload.get("zeroTotalSampleCount", 0)),
            "normalizationMethod": payload.get("normalizationMethod"),
            "aggregationMethod": payload.get("aggregationMethod"),
            "rankingMethod": payload.get("rankingMethod"),
        })
        return metadata

    if projection_kind == "taxonomy":
        stats = _tree_stats(payload)
        metadata.update({
            **stats,
            "returnedFeatureCount": stats["terminalNodeCount"],
            "mergedFeatureCount": stats["mergedCategoryCount"],
            "projectionUnit": "taxonomy_nodes",
            "filters": [{
                "type": "taxonomy_long_tail_aggregation",
                "value": TAXONOMY_TREE_PRUNE_RULES,
            }],
            "isComplete": stats["mergedCategoryCount"] == 0,
        })
        return metadata

    if projection_kind == "taxonomy_sankey":
        nodes = payload.get("nodes") or []
        source_ids = {link.get("source") for link in payload.get("links") or []}
        terminal_count = sum(
            1
            for node in nodes
            if (node.get("id") or node.get("name")) not in source_ids
        )
        merged_categories = sum(int(node.get("mergedCount", 0) or 0) for node in nodes)
        metadata.update({
            "returnedFeatureCount": terminal_count,
            "displayedNodeCount": len(nodes),
            "terminalNodeCount": terminal_count,
            "mergedFeatureCount": merged_categories,
            "mergedCategoryCount": merged_categories,
            "projectionUnit": "taxonomy_nodes",
            "filters": [
                {"type": "taxonomy_long_tail_aggregation", "value": TAXONOMY_TREE_PRUNE_RULES},
            ],
            "isComplete": merged_categories == 0,
        })
        return metadata

    if projection_kind == "pca":
        returned = int(payload.get("featureCount", 0))
        metadata.update({
            "returnedFeatureCount": returned,
            "truncatedFeatureCount": max(0, source_feature_count - returned),
            "samplePointCount": len(payload.get("points") or []),
            "filters": [{"type": (payload.get("featureSelection") or {}).get("method", PCA_FEATURE_SELECTION_METHOD), "value": payload.get("featureSelection")}],
            "isComplete": returned >= source_feature_count,
        })
        return metadata

    if projection_kind == "pcoa":
        selection = payload.get("featureSelection") or {}
        returned = int(selection.get("selectedCount", payload.get("featureCount", 0)) or 0)
        excluded = int(selection.get("excludedCount", max(0, source_feature_count - returned)) or 0)
        metadata.update({
            "returnedFeatureCount": returned,
            "truncatedFeatureCount": excluded,
            "samplePointCount": len(payload.get("points") or []),
            "filters": [{
                "type": "relative_abundance_prevalence_filter",
                "value": {
                    "preset": selection.get("preset"),
                    "minimumRelativeAbundance": selection.get("minimumRelativeAbundance"),
                    "minimumPrevalence": selection.get("minimumPrevalence"),
                },
            }],
            "isComplete": excluded == 0,
            "retainedMass": selection.get("retainedMass"),
            "distanceFingerprint": payload.get("distanceFingerprint"),
        })
        return metadata

    if projection_kind == "heatmap":
        filter_payload = payload.get("filter") or {}
        significant = int(filter_payload.get("significantCount", 0) or 0)
        displayed = int(filter_payload.get("displayedCount", 0) or 0)
        metadata.update({
            "returnedFeatureCount": displayed,
            "truncatedFeatureCount": max(0, significant - displayed),
            "eligibleFeatureCount": significant,
            "selectionMode": "fdr_effect_filter_then_ranked_display_cap",
            "filters": _payload_filter_entries(payload),
            "isComplete": displayed >= significant,
        })
        if (payload.get("display") or {}).get("viewMode") == "exploratory":
            tested = int((payload.get("summary") or {}).get("testedFeatureCount", 0))
            metadata.update(selectionMode="explicit_exploratory_ranking_not_significance",
                eligibleFeatureCount=tested, truncatedFeatureCount=max(0, tested - displayed), isComplete=displayed >= tested)
        if (payload.get("featureSelection") or {}).get("mode") == "explicit":
            metadata["selectionMode"] = "explicit_feature_selection"
        return metadata

    if projection_kind == "detection":
        summary = payload.get("summary") or {}
        eligible = int(summary.get("detectedFeatureCount", 0) or 0)
        displayed = int(summary.get("displayedCount", 0) or 0)
        metadata.update({
            "returnedFeatureCount": displayed,
            "truncatedFeatureCount": max(0, eligible - displayed),
            "eligibleFeatureCount": eligible,
            "selectionMode": "largest_detection_rate_gap",
            "filters": _payload_filter_entries(payload),
            "isComplete": displayed >= eligible,
        })
        return metadata

    if projection_kind == "differential_ko":
        summary = payload.get("summary") or {}
        significant = int(summary.get("significantCount", 0) or 0)
        displayed = int(summary.get("displayedCount", 0) or 0)
        metadata.update({
            "returnedFeatureCount": displayed,
            "truncatedFeatureCount": max(0, significant - displayed),
            "testedFeatureCount": int(summary.get("testedCount", 0) or 0),
            "eligibleFeatureCount": significant,
            "selectionMode": (payload.get("filter") or {}).get("selectionMode", "balanced_fdr_significant_by_group"),
            "filters": _payload_filter_entries(payload),
            "isComplete": displayed >= significant,
        })
        return metadata

    returned = len(payload.get("items") or payload.get("colLabels") or [])
    metadata.update({
        "returnedFeatureCount": returned,
        "truncatedFeatureCount": max(0, source_feature_count - returned),
        "filters": _payload_filter_entries(payload)
        or [{"type": "top_n", "value": top_n}],
        "isComplete": returned >= source_feature_count,
    })
    return metadata


@lru_cache(maxsize=32)
def _compute_chart_projection(
    run_key: str,
    artifact_key: str,
    projection_kind: str,
    mode: str,
    groups: tuple[str, ...],
    sample_codes: tuple[str, ...],
    top_n: int,
    parameters_json: str,
    selection_json: str,
    ranked_display_json: str = "",
) -> dict[str, Any]:
    policy = PROJECTION_POLICIES[projection_kind]
    scope = AnalysisScope(mode=mode, groups=list(groups), sampleCodes=list(sample_codes))
    parameters = json.loads(parameters_json)
    selection_payload = json.loads(selection_json) if selection_json else None
    selection = FeatureSelection.model_validate(selection_payload) if selection_payload else None
    ranked_display = RankedDisplayPage.model_validate_json(ranked_display_json) if ranked_display_json else None
    _validate_projection_parameters(projection_kind, top_n, parameters)
    with connect() as conn:
        run = _resolve_run(conn, run_key)
        artifact = _resolve_artifact(conn, int(run["id"]), artifact_key)
        available = _artifact_samples(conn, int(run["id"]), int(artifact["id"]))
        selected = _select_scope_samples(available, scope)
        group_counts = _validate_projection(projection_kind, str(artifact["feature_kind"]), selected, scope)
        identity = {
            "cacheSchema": CHART_PROJECTION_CACHE_SCHEMA,
            "computeVersion": COMPUTE_VERSION,
            **({"ordinationMethodVersion": ORDINATION_METHOD_VERSION} if projection_kind in {"pca", "pcoa"} else {}),
            "runKey": run_key,
            "artifactKey": artifact_key,
            "revision": artifact["revision_key"],
            "kind": projection_kind,
            "scope": scope.model_dump(),
            "topN": top_n,
            "parameters": parameters,
            "selection": selection.model_dump() if selection else None,
        }
        if projection_kind == "taxonomy_sankey":
            identity["sankeyProjectionVersion"] = SANKEY_PROJECTION_VERSION
        if ranked_display:
            identity["rankedDisplay"] = ranked_display.model_dump()
        cache_identity = {**identity, "cacheSchema": OBJECT_DISPLAY_CACHE_SCHEMA} if projection_kind in OBJECT_DISPLAY_KINDS else identity
        if projection_kind == "heatmap":
            cache_identity["heatmapDisplayVersion"] = HEATMAP_DISPLAY_CACHE_VERSION
        cache_path = _projection_cache_path(cache_identity)
        cached = _read_projection_cache(cache_path)
        if cached is not None:
            return cached
        catalog = None
        source_feature_count = None
        selected_features = None
        ranked_entries = None
        display = None
        if projection_kind == "boxplot":
            catalog = _scoped_feature_catalog(conn, artifact, selected, scope)
            source_feature_count = len(catalog.entries)
            resolved_selection = selection or FeatureSelection(limit=top_n)
            if resolved_selection.mode == "explicit":
                by_id = catalog.by_id
                missing_ids = [
                    feature_id
                    for feature_id in resolved_selection.featureIds
                    if feature_id not in by_id
                ]
                if missing_ids:
                    preview = ", ".join(missing_ids[:5])
                    raise AnalysisScopeError(
                        f"Selected feature IDs are unavailable in this artifact: {preview}"
                    )
                selected_features = [
                    by_id[feature_id].full_name
                    for feature_id in resolved_selection.featureIds
                ]
            else:
                if ranked_display:
                    display = ranked_display.bounds(source_feature_count)
                    offset = display["offset"]
                    ranked_entries = catalog.ranked[offset:min(offset + display["pageSize"], display["selectedCount"])]
                selected_features = [
                    entry.full_name
                    for entry in (catalog.ranked[:resolved_selection.limit] if ranked_entries is None else ranked_entries)
                ]
        frame, features = _load_scoped_dataframe(
            conn,
            artifact,
            selected,
            scope,
            selected_features=selected_features,
        )
        if source_feature_count is None:
            source_feature_count = len(features)

    if projection_kind == "heatmap":
        try:
            analysis = get_heatmap_analysis(int(run["id"]), int(artifact["id"]), str(artifact["revision_key"]), frame, features, parameters)
            payload = compute_heatmap(frame, features, top_n=top_n,
                q_value_max=parameters["qValueMax"], log2_fc_min_abs=parameters["log2FcMinAbs"],
                view_mode=parameters["viewMode"], exploration_ranking=parameters["explorationRanking"],
                visual_transform=parameters["visualTransform"], visual_pseudocount=parameters["visualPseudocount"],
                clustering=parameters["clustering"], analysis=analysis,
                explicit_features=_explicit_display_features(frame, selection), ranked_display=ranked_display)
        except ValueError as exc:
            raise AnalysisScopeError(str(exc)) from exc
    elif display:
        payload = _compute_boxplot(frame, features, scope, top_n, selection, catalog, ranked_entries)
        payload["featureSelection"].update(limit=display["limit"], requestedCount=display["selectedCount"])
    else:
        payload = _compute_payload(
            projection_kind,
            frame,
            features,
            scope,
            top_n,
            parameters,
            selection,
            catalog,
            ranked_display=ranked_display,
        )
    projection_metadata = _projection_metadata(
        projection_kind,
        payload,
        source_feature_count,
        top_n,
    )
    payload_metadata = payload if isinstance(payload, dict) else {}

    projection_key = hashlib.sha256(json.dumps(identity, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()
    data_semantics = {
        "abundanceScale": artifact["abundance_scale"] or "unknown",
        "normalization": artifact["normalization"] or "unknown",
    }
    if projection_kind == "boxplot":
        data_semantics.update(
            {
                "computeVersion": COMPUTE_VERSION,
                "visualTransforms": payload_metadata.get("valueTransforms"),
                "visualTransformNote": payload_metadata.get("valueTransformNote"),
            }
        )

    result = {
        "projectionKey": projection_key,
        "runKey": run_key,
        "artifactKey": artifact_key,
        "datasetSlug": artifact["dataset_slug"],
        "datasetRevision": artifact["revision_key"],
        "featureKind": artifact["feature_kind"],
        "featureLabel": artifact["feature_label"],
        "dataSemantics": data_semantics,
        "scope": scope.model_dump(),
        "payload": payload,
        "projection": {
            "kind": projection_kind,
            "analysisFamily": policy.analysis_family,
            "sampleCount": len(selected),
            "groupCounts": group_counts,
            "parameters": parameters,
            "topNRole": policy.top_n_role,
            **projection_metadata,
            "featureSelection": payload_metadata.get("featureSelection"),
            "preprocessing": payload_metadata.get("preprocessing"),
            "projectionStatus": payload_metadata.get("projectionStatus"),
            "inference": {
                "permanovaStatus": payload_metadata.get("permanovaStatus"),
                "permdispStatus": payload_metadata.get("permdispStatus"),
                "minimumPerGroup": payload_metadata.get("inferenceMinimumPerGroup"),
                "context": payload_metadata.get("inferenceContext"),
                "distanceFingerprint": payload_metadata.get("distanceFingerprint"),
            } if projection_kind == "pcoa" else None,
        },
    }
    if projection_kind == "boxplot":
        result["projectionRequest"] = {
            "scope": scope.model_dump(), "topN": top_n, "parameters": parameters,
            "selection": selection.model_dump() if selection else None,
        }
    if projection_kind == "heatmap" or (projection_kind == "differential_ko" and selection is not None):
        result["projectionRequest"] = {"scope": scope.model_dump(), "topN": top_n, "parameters": parameters}
        if selection is not None:
            result["projectionRequest"]["selection"] = selection.model_dump()
    display = display or payload_metadata.get("rankedDisplay")
    if ranked_display is not None and display is not None:
        result["projection"]["rankedDisplay"] = display
        result.setdefault("projectionRequest", {"scope": scope.model_dump(), "topN": top_n, "parameters": parameters})
        result["projectionRequest"]["rankedDisplay"] = ranked_display.model_dump()
    _write_projection_cache(cache_path, result)
    return result


def project_chart(
    run_key: str,
    artifact_key: str,
    projection_kind: ProjectionKind,
    request: ChartProjectionRequest,
) -> dict[str, Any]:
    scope = request.scope
    policy = PROJECTION_POLICIES[projection_kind]
    top_n = (
        policy.top_n_default
        if policy.top_n_role == "not_applicable"
        else request.topN if "topN" in request.model_fields_set else policy.top_n_default
    )
    _validate_projection_parameters(projection_kind, top_n, request.parameters)
    parameters = _resolve_projection_parameters(projection_kind, request.parameters)
    selection = request.selection if projection_kind == "boxplot" else None
    if projection_kind in OBJECT_DISPLAY_KINDS and request.selection and request.selection.mode == "explicit":
        selection = request.selection
        if len(selection.featureIds) > policy.top_n_maximum:
            raise AnalysisScopeError(f"当前图表一次最多绘制 {policy.top_n_maximum} 个对象。")
    if projection_kind == "boxplot" and selection is None:
        selection = FeatureSelection(limit=top_n)
    ranked_display = (
        request.rankedDisplay
        if projection_kind in {"boxplot", "heatmap", "ko_contribution", "detection", "differential_ko"}
        and (selection is None or selection.mode == "ranked") else None
    )
    cache_key = (
        run_key,
        artifact_key,
        projection_kind,
        scope.mode,
        tuple(scope.groups),
        tuple(scope.sampleCodes),
        top_n,
        json.dumps(parameters, sort_keys=True, ensure_ascii=False),
        json.dumps(selection.model_dump(), sort_keys=True, ensure_ascii=False) if selection else "",
        ranked_display.model_dump_json() if ranked_display else "",
    )
    with _projection_build_lock(cache_key):
        return _compute_chart_projection(*cache_key)


def query_scoped_features(
    run_key: str,
    artifact_key: str,
    request: ScopedFeatureRequest,
) -> dict[str, Any]:
    with connect() as conn:
        run = _resolve_run(conn, run_key)
        artifact = _resolve_artifact(conn, int(run["id"]), artifact_key)
        if request.gmrepoReferenceStatus and artifact["artifact_type"] != "species_abundance":
            raise AnalysisScopeError("GMrepo 参考状态筛选仅适用于物种丰度产物。")
        available = _artifact_samples(conn, int(run["id"]), int(artifact["id"]))
        selected = _select_scope_samples(available, request.scope)
        catalog = _scoped_feature_catalog(conn, artifact, selected, request.scope)

    matched = search_scoped_feature_catalog(
        catalog,
        query=request.query,
        feature_ids=request.featureIds,
    )
    if request.includeFeatureIds is not None or request.excludeFeatureIds:
        included = None if request.includeFeatureIds is None else set(request.includeFeatureIds)
        excluded = set(request.excludeFeatureIds)
        matched = [entry for entry in matched
                   if (included is None or entry.feature_id in included) and entry.feature_id not in excluded]
    reference_revision = None
    if matched and request.gmrepoReferenceStatus:
        from app.services.gmrepo_mapping_service import matching_species_mappings

        reference_revision, mappings = matching_species_mappings(
            int(run["id"]), artifact, {entry.feature_id for entry in matched}, request.gmrepoReferenceStatus,
        )
        matched = [entry for entry in matched if entry.feature_id in mappings]
    total = len(matched)
    ranks = abundance_ranks(run_key, artifact_key, request.scope) if request.rankBasis == "abundance_comparison" else None
    if ranks is not None and not request.query and not request.featureIds:
        matched.sort(key=lambda entry: (ranks.get(entry.feature_id, len(ranks) + 1), entry.rank))
    page = matched[request.offset:request.offset + request.limit]
    result = {
        "runKey": run_key,
        "artifactKey": artifact_key,
        "featureKind": str(artifact["feature_kind"]),
        "featureLabel": str(artifact["feature_label"]),
        "items": [entry.as_payload() if ranks is None else {**entry.as_payload(), "rank": ranks.get(entry.feature_id, 0)} for entry in page],
        "total": total,
        "limit": request.limit,
        "offset": request.offset,
        "query": request.query,
        "sourceFeatureCount": len(catalog.entries),
    }
    if reference_revision is not None:
        result["gmrepoMappings"] = {
            "referenceRevision": reference_revision,
            "items": {entry.feature_id: mappings[entry.feature_id] for entry in page},
        }
    return result


__all__ = ["PROJECTION_RULES", "project_chart", "query_scoped_features", "warm_revision_matrix_cache"]
