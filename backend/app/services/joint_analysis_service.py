from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.stats import rankdata

from app.domain.joint import (
    CORRELATION_OVERVIEW_BINS,
    MatrixRankedRequest,
    MatrixRasterRequest,
    MatrixRequest,
    MatrixSlopePreviewRequest,
    PairRequest,
    RankingRequest,
    Sample,
)
from app.services.joint_sources import METHODS, JointSelectionError, JointSnapshot, Layer

MIN_CORRELATION_SAMPLES = 4
MIN_DETECTED_SAMPLES = 3
MIN_ADJUSTED_FREE_DIMENSIONS = 3
SUGGESTED_FEATURE_COUNT = 16
RASTER_MAX_CELLS = 25_000_000
RASTER_MISSING = -32768
SLOPE_PREVIEW_PAIRS = 10
CORRELATION_OVERVIEW_BLOCK_CELLS = 262_144


def _counts(samples: list[Sample] | tuple[Sample, ...]):
    ad = sum(sample.group == "AD" for sample in samples)
    return {"AD": ad, "NC": len(samples) - ad}


def _catalog(layer: Layer):
    detected = np.count_nonzero(layer.values > 0, axis=0)
    means = layer.values.mean(axis=0)
    order = np.lexsort((-means, -detected))
    return [layer.features[i] for i in order]


def context(snapshot: JointSnapshot):
    species = _catalog(snapshot.species)
    kos = _catalog(snapshot.ko)
    return {
        "runKey": snapshot.run_key, "runName": snapshot.run_name,
        "cohortKey": snapshot.cohort_key, "cohortName": snapshot.cohort_name,
        "species": species, "kos": kos,
        "suggestedSpeciesIds": [feature.id for feature in species[:SUGGESTED_FEATURE_COUNT]],
        "suggestedKoIds": [feature.id for feature in kos[:SUGGESTED_FEATURE_COUNT]],
        "samples": snapshot.samples, "groupCounts": _counts(snapshot.samples),
        "sources": snapshot.sources, "coverage": snapshot.coverage,
        "covariateSource": snapshot.covariate_source,
        "methods": {
            **METHODS,
            "estimability": f"每项统计至少需要 {MIN_CORRELATION_SAMPLES} 个样本，"
                            f"物种和 KO 各自在其中至少检出 {MIN_DETECTED_SAMPLES} 次，并具有丰度变化。",
            "groupDifference": "组间差值为当前范围内 AD 组 Spearman ρ 减去 NC 组 Spearman ρ。",
        },
    }


def _positions(values: list[str], index: dict[str, int], label: str) -> list[int]:
    if len(set(values)) != len(values):
        raise JointSelectionError(f"{label}包含重复编号。")
    try:
        return [index[value] for value in values]
    except KeyError as exc:
        raise JointSelectionError(f"{label}中存在当前版本未收录的编号。") from exc


def _scope(snapshot: JointSnapshot, codes: list[str]):
    if codes:
        index = {sample.sampleCode: i for i, sample in enumerate(snapshot.samples)}
        positions = np.asarray(sorted(_positions(codes, index, "样本范围")), dtype=int)
    else:
        positions = np.arange(len(snapshot.samples))
    samples = [snapshot.samples[i] for i in positions]
    return positions, samples, {
        "runKey": snapshot.run_key, "sampleCount": len(samples), "groupCounts": _counts(samples),
    }


def _detected_features(layer: Layer, sample_position: int):
    abundances = layer.values[sample_position]
    detected = np.flatnonzero(abundances > 0)
    order = detected[np.argsort(-abundances[detected], kind="stable")]
    return [
        {"id": layer.features[i].id, "name": layer.features[i].name, "abundance": float(abundances[i])}
        for i in order
    ]


def sample_features(snapshot: JointSnapshot, sample_code: str):
    positions, samples, _ = _scope(snapshot, [sample_code])
    position = int(positions[0])
    return {
        "runKey": snapshot.run_key,
        "sample": samples[0],
        "species": _detected_features(snapshot.species, position),
        "kos": _detected_features(snapshot.ko, position),
    }


def _unit_vectors(values: np.ndarray):
    norms = np.linalg.norm(values, axis=0)
    varying = norms > 1e-10
    unit = np.divide(values, norms, out=np.zeros_like(values), where=varying)
    return unit, varying


def _ranked_units(values: np.ndarray, basis: np.ndarray | None):
    if len(values) < MIN_CORRELATION_SAMPLES:
        return np.zeros_like(values), np.zeros(values.shape[1], dtype=bool)
    ranks = rankdata(values, axis=0)
    ranks -= ranks.mean(axis=0)
    if basis is not None:
        ranks -= basis @ (basis.T @ ranks)
    unit, varying = _unit_vectors(ranks)
    detected = np.count_nonzero(values > 0, axis=0) >= MIN_DETECTED_SAMPLES
    return unit, varying & detected


def _correlation_block(a, valid_a, b, valid_b):
    result = np.clip(a.T @ b, -1, 1)
    result[~valid_a, :] = np.nan
    result[:, ~valid_b] = np.nan
    return result


def _correlations(left: np.ndarray, right: np.ndarray, basis: np.ndarray | None = None):
    return _correlation_block(*_ranked_units(left, basis), *_ranked_units(right, basis))


def _adjustment(samples: list[Sample]):
    complete = np.asarray([
        i for i, sample in enumerate(samples)
        if sample.age is not None and sample.sex is not None and sample.batch is not None
    ], dtype=int)
    if len(complete) < MIN_CORRELATION_SAMPLES:
        return complete, None

    records = [samples[i] for i in complete]
    columns = [np.ones(len(records))]
    age = np.array([sample.age for sample in records], dtype=float)
    if age.std() > 0:
        columns.append((age - age.mean()) / age.std())
    for attribute in ("group", "batch", "sex"):
        values = [getattr(sample, attribute) for sample in records]
        for value in sorted(set(values))[1:]:
            columns.append(np.array([item == value for item in values], dtype=float))

    design = np.column_stack(columns)
    vectors, singular_values, _ = np.linalg.svd(design, full_matrices=False)
    threshold = max(design.shape) * np.finfo(float).eps * singular_values[0]
    rank = np.count_nonzero(singular_values > threshold)
    # A rank-deficient design can still project out the span of the observed covariates.
    basis = vectors[:, :rank] if len(records) - rank >= MIN_ADJUSTED_FREE_DIMENSIONS else None
    return complete, basis


def _effects(left: np.ndarray, right: np.ndarray, samples: list[Sample]):
    ad = np.asarray([sample.group == "AD" for sample in samples], dtype=bool)
    complete, basis = _adjustment(samples)
    ad_effect = _correlations(left[ad], right[ad])
    nc_effect = _correlations(left[~ad], right[~ad])
    return {
        "overall": _correlations(left, right),
        "ad": ad_effect,
        "nc": nc_effect,
        "groupDifference": ad_effect - nc_effect,
        "adjusted": (_correlations(left[complete], right[complete], basis) if basis is not None
                     else np.full((left.shape[1], right.shape[1]), np.nan)),
    }, len(complete)


def _values(effects: dict[str, np.ndarray], i: int, j: int):
    return {metric: float(grid[i, j]) if np.isfinite(grid[i, j]) else None
            for metric, grid in effects.items()}


def _feature_positions(layer: Layer, ids: list[str], label: str):
    return _positions(ids, layer.index, label)


def _co_detected(left: np.ndarray, right: np.ndarray):
    return (left > 0).astype(np.int32).T @ (right > 0).astype(np.int32)


def matrix(snapshot: JointSnapshot, request: MatrixRequest):
    rows, samples, result_scope = _scope(snapshot, request.sampleCodes)
    species = _feature_positions(snapshot.species, request.speciesIds, "物种")
    kos = _feature_positions(snapshot.ko, request.koIds, "KO")
    left = snapshot.species.values[np.ix_(rows, species)]
    right = snapshot.ko.values[np.ix_(rows, kos)]
    effects, complete = _effects(left, right, samples)
    co_detected = _co_detected(left, right)
    cells = [
        {"speciesId": species_id, "koId": ko_id, "coDetected": int(co_detected[i, j]), **_values(effects, i, j)}
        for i, species_id in enumerate(request.speciesIds) for j, ko_id in enumerate(request.koIds)
    ]
    return {
        **result_scope, "adjustedSampleCount": complete, "cells": cells,
        "species": [snapshot.species.features[i] for i in species],
        "kos": [snapshot.ko.features[i] for i in kos],
    }


@dataclass(frozen=True)
class MatrixRankOrder:
    order: np.ndarray
    species: np.ndarray
    kos: np.ndarray
    values: np.ndarray


def matrix_rank_order(snapshot: JointSnapshot, request: MatrixRasterRequest) -> MatrixRankOrder:
    if len(request.speciesIds) * len(request.koIds) > RASTER_MAX_CELLS:
        raise JointSelectionError("候选范围超过 2,500 万对，请缩小物种或 KO 的匹配范围。")
    rows, samples, _ = _scope(snapshot, request.sampleCodes)
    species = np.asarray(_feature_positions(snapshot.species, request.speciesIds, "物种"))
    kos = np.asarray(_feature_positions(snapshot.ko, request.koIds, "KO"))
    left = snapshot.species.values[np.ix_(rows, species)]
    right = snapshot.ko.values[np.ix_(rows, kos)]
    empty = np.empty(0, dtype=np.int32)
    ad = np.asarray([sample.group == "AD" for sample in samples], dtype=bool)
    metric = request.metric
    basis = None
    mask: np.ndarray | slice
    secondary = None
    if metric == "adjusted":
        mask, basis = _adjustment(samples)
        if basis is None:
            return MatrixRankOrder(empty, empty, empty, empty)
    else:
        mask = ad if metric in ("ad", "groupDifference") else ~ad if metric == "nc" else slice(None)
    a, valid_a = _ranked_units(left[mask], basis)
    b, valid_b = _ranked_units(right[mask], basis)
    if metric == "groupDifference":
        nc_a, valid_nc_a = _ranked_units(left[~ad], None)
        nc_b, valid_nc_b = _ranked_units(right[~ad], None)
        secondary = nc_a, nc_b
        valid_a &= valid_nc_a
        valid_b &= valid_nc_b
    if not valid_a.any() or not valid_b.any():
        return MatrixRankOrder(empty, empty, empty, empty)
    scores = a[:, valid_a].T @ b[:, valid_b]
    np.clip(scores, -1, 1, out=scores)
    if secondary is not None:
        nc_a, nc_b = secondary
        nc_scores = nc_a[:, valid_a].T @ nc_b[:, valid_b]
        np.clip(nc_scores, -1, 1, out=nc_scores)
        scores -= nc_scores
        del nc_scores
    signed_scores = scores.astype(np.float32)
    np.abs(scores, out=scores)
    # Treat roundoff from different BLAS block sizes as a tie without rounding exported effects.
    np.round(scores, decimals=12, out=scores)
    np.negative(scores, out=scores)
    # BLAS computes these integer counts exactly in float32 for up to 500 samples.
    detections = (left[:, valid_a] > 0).astype(np.float32).T @ (right[:, valid_b] > 0).astype(np.float32)
    np.negative(detections, out=detections)
    order = np.lexsort((detections.ravel(), scores.ravel())).astype(np.int32)
    return MatrixRankOrder(order, species[valid_a], kos[valid_b], signed_scores.ravel()[order])


def _ranked_pair_positions(ranking: MatrixRankOrder, selected: np.ndarray):
    species, kos = np.divmod(selected, len(ranking.kos))
    return ranking.species[species], ranking.kos[kos]


def matrix_slope_preview(snapshot: JointSnapshot, request: MatrixSlopePreviewRequest, ranking: MatrixRankOrder):
    total = len(ranking.order)
    if not total:
        return {"estimableCount": 0, "pairs": []}

    # Sample the middle rank of each equal-width band, using every rank for small selections.
    count = min(total, SLOPE_PREVIEW_PAIRS)
    edges = np.arange(count + 1, dtype=np.int64) * total // count
    indexes = (edges[:-1] + edges[1:] - 1) // 2
    species, kos = _ranked_pair_positions(ranking, ranking.order[indexes])
    rows, samples, _ = _scope(snapshot, request.sampleCodes)
    left = snapshot.species.values[np.ix_(rows, species)]
    right = snapshot.ko.values[np.ix_(rows, kos)]
    ad = np.asarray([sample.group == "AD" for sample in samples], dtype=bool)
    ad_values = _correlations(left[ad], right[ad]).diagonal()
    nc_values = _correlations(left[~ad], right[~ad]).diagonal()
    pairs = [
        {"rank": int(index) + 1, "speciesId": snapshot.species.features[i].id, "koId": snapshot.ko.features[j].id,
         "ad": float(ad_value), "nc": float(nc_value)}
        for index, i, j, ad_value, nc_value in zip(indexes, species, kos, ad_values, nc_values, strict=True)
    ]
    return {"estimableCount": total, "pairs": pairs}


def _correlation_bins(values: np.ndarray, bins: int):
    scaled = (values + 1) * (bins / 2)
    # Keep exact boundary values such as zero in the same bin across BLAS block sizes.
    np.round(scaled, decimals=12, out=scaled)
    np.clip(scaled, 0, bins - 1, out=scaled)
    return scaled.astype(np.uint16)


def matrix_correlation_codes(snapshot: JointSnapshot, request: MatrixRasterRequest, ranking: MatrixRankOrder):
    bins = CORRELATION_OVERVIEW_BINS
    if not ranking.order.size:
        return np.empty(0, dtype=np.uint16)

    # The ranked order already restricts both axes to columns estimable in both groups.
    rows, samples, _ = _scope(snapshot, request.sampleCodes)
    ad = np.asarray([sample.group == "AD" for sample in samples], dtype=bool)
    ad_left, _ = _ranked_units(snapshot.species.values[np.ix_(rows[ad], ranking.species)], None)
    ad_right, _ = _ranked_units(snapshot.ko.values[np.ix_(rows[ad], ranking.kos)], None)
    nc_left, _ = _ranked_units(snapshot.species.values[np.ix_(rows[~ad], ranking.species)], None)
    nc_right, _ = _ranked_units(snapshot.ko.values[np.ix_(rows[~ad], ranking.kos)], None)
    codes = np.empty((len(ranking.species), len(ranking.kos)), dtype=np.uint16)
    block_rows = max(1, CORRELATION_OVERVIEW_BLOCK_CELLS // len(ranking.kos))
    for start in range(0, len(ranking.species), block_rows):
        block = slice(start, start + block_rows)
        ad_bins = _correlation_bins(ad_left[:, block].T @ ad_right, bins)
        nc_bins = _correlation_bins(nc_left[:, block].T @ nc_right, bins)
        codes[block] = ad_bins * bins + nc_bins

    return codes.ravel()[ranking.order]


def matrix_correlation_overview(codes: np.ndarray):
    bins = CORRELATION_OVERVIEW_BINS
    total = len(codes)
    counts = np.zeros(bins * bins, dtype=np.int64)
    first_ranks = np.full(bins * bins, total + 1, dtype=np.int32)
    for start in range(0, total, CORRELATION_OVERVIEW_BLOCK_CELLS):
        ranked_codes = codes[start:start + CORRELATION_OVERVIEW_BLOCK_CELLS]
        counts += np.bincount(ranked_codes, minlength=bins * bins)
        ranks = np.arange(start + 1, start + len(ranked_codes) + 1, dtype=np.int32)
        np.minimum.at(first_ranks, ranked_codes, ranks)

    return {"estimableCount": total, "bins": bins, "cells": [
        {"adBin": int(code // bins), "ncBin": int(code % bins),
         "count": int(counts[code]), "firstRank": int(first_ranks[code])}
        for code in np.flatnonzero(counts)
    ]}


def _matrix_rank_density(values: np.ndarray, extent: int):
    bands = min(160, len(values))
    bins = 96
    counts = []
    for band in range(bands):
        chunk = values[len(values) * band // bands:len(values) * (band + 1) // bands]
        columns = np.clip(((chunk + extent) * (bins / (2 * extent))).astype(np.int32), 0, bins - 1)
        counts.extend(np.bincount(columns, minlength=bins).tolist())
    return {"bands": bands, "bins": bins, "counts": counts}


def matrix_ranked(snapshot: JointSnapshot, request: MatrixRankedRequest, ranking: MatrixRankOrder,
                  correlation_codes: np.ndarray | None = None):
    rows, samples, result_scope = _scope(snapshot, request.sampleCodes)
    members = None
    total = len(ranking.order)
    if request.correlationBin is not None:
        if correlation_codes is None:
            correlation_codes = matrix_correlation_codes(snapshot, request, ranking)
        code = request.correlationBin.adBin * CORRELATION_OVERVIEW_BINS + request.correlationBin.ncBin
        members = np.flatnonzero(correlation_codes == code)
        total = len(members)
    requested_span = total if request.span == 0 else request.span if request.span is not None else request.limit
    offset = min(request.offset, max(0, total - requested_span)) if request.span is not None else request.offset
    span = max(0, min(requested_span, total - offset))
    window = slice(offset, offset + span)
    indices = members[window] if members is not None else window
    density = None
    if request.span is not None and span > request.limit:
        density = _matrix_rank_density(ranking.values[indices], 2 if request.metric == "groupDifference" else 1)
    selected = ranking.order[indices] if density is None else ranking.order[:0]
    cells = []
    species = []
    kos = []
    complete = sum(sample.age is not None and sample.sex is not None and sample.batch is not None for sample in samples)
    if selected.size:
        pair_species, pair_kos = _ranked_pair_positions(ranking, selected)
        species_idx, row_indices = np.unique(pair_species, return_inverse=True)
        ko_idx, col_indices = np.unique(pair_kos, return_inverse=True)
        left = snapshot.species.values[np.ix_(rows, species_idx)]
        right = snapshot.ko.values[np.ix_(rows, ko_idx)]
        effects, complete = _effects(left, right, samples)
        detections = _co_detected(left, right)
        species = [snapshot.species.features[pos] for pos in species_idx]
        kos = [snapshot.ko.features[pos] for pos in ko_idx]
        cells = [{"speciesId": species[i].id, "koId": kos[j].id,
                  "coDetected": int(detections[i, j]), **_values(effects, i, j)}
                 for i, j in zip(row_indices, col_indices, strict=True)]
    return {**result_scope, "adjustedSampleCount": complete, "metric": request.metric,
            "candidateCount": len(request.speciesIds) * len(request.koIds),
            "estimableCount": total, "offset": offset, "span": span, "density": density,
            "cells": cells, "species": species, "kos": kos}


def matrix_raster(snapshot: JointSnapshot, request: MatrixRasterRequest):
    height, width = len(request.speciesIds), len(request.koIds)
    if height * width > RASTER_MAX_CELLS:
        raise JointSelectionError("整张热图超过 2,500 万格，请缩小物种或 KO 的匹配范围。")
    rows, samples, _ = _scope(snapshot, request.sampleCodes)
    species = _feature_positions(snapshot.species, request.speciesIds, "物种")
    kos = _feature_positions(snapshot.ko, request.koIds, "KO")
    ad = np.asarray([sample.group == "AD" for sample in samples], dtype=bool)

    def units(mask, basis=None):
        selected = rows[mask]
        return (_ranked_units(snapshot.species.values[np.ix_(selected, species)], basis),
                _ranked_units(snapshot.ko.values[np.ix_(selected, kos)], basis))

    def chunks():
        metric = request.metric
        if metric == "adjusted":
            complete, basis = _adjustment(samples)
            primary = units(complete, basis) if basis is not None else None
        else:
            mask = ad if metric in ("ad", "groupDifference") else ~ad if metric == "nc" else slice(None)
            primary = units(mask)
        secondary = units(~ad) if metric == "groupDifference" else None

        def block(ranked, part):
            (left, valid_left), right = ranked
            return _correlation_block(left[:, part], valid_left[part], *right)

        for start in range(0, height, 128):
            part = slice(start, start + 128)
            encoded = np.full((min(128, height - start), width), RASTER_MISSING, dtype="<i2")
            if primary is not None:
                values = block(primary, part)
                if secondary is not None:
                    values -= block(secondary, part)
                valid = np.isfinite(values)
                encoded[valid] = np.rint(values[valid] * 10_000).astype("<i2")
            yield encoded.tobytes()

    return chunks()


def _pair_sensitivity(left: np.ndarray, right: np.ndarray, samples: list[Sample], keep: np.ndarray):
    kept = [sample for sample, include in zip(samples, keep, strict=True) if include]
    a, b = left[keep], right[keep]
    effects, complete = _effects(a[:, None], b[:, None], kept)
    return {
        **_values(effects, 0, 0), "sampleCount": len(kept), "groupCounts": _counts(kept),
        "adjustedSampleCount": complete, "coDetected": int(np.count_nonzero((a > 0) & (b > 0))),
    }


def _pair_diagnostics(left: np.ndarray, right: np.ndarray, samples: list[Sample]):
    batches = np.asarray([sample.batch for sample in samples], dtype=object)
    known_batches = sorted({sample.batch for sample in samples if sample.batch is not None})
    return {
        "removeDoubleZeros": _pair_sensitivity(left, right, samples, (left > 0) | (right > 0)),
        "bothDetectedOnly": _pair_sensitivity(left, right, samples, (left > 0) & (right > 0)),
        "leaveOneBatchOut": [
            {"batch": batch, "omittedSampleCount": int(np.count_nonzero(batches == batch)),
             **_pair_sensitivity(left, right, samples, batches != batch)}
            for batch in known_batches
        ],
        "withinBatch": [
            {"batch": batch, **_pair_sensitivity(left, right, samples, batches == batch)}
            for batch in known_batches
        ],
        "unknownBatchCount": sum(sample.batch is None for sample in samples),
    }


def pair(snapshot: JointSnapshot, request: PairRequest):
    rows, samples, result_scope = _scope(snapshot, request.sampleCodes)
    i, = _feature_positions(snapshot.species, [request.speciesId], "物种")
    j, = _feature_positions(snapshot.ko, [request.koId], "KO")
    left, right = snapshot.species.values[rows, i], snapshot.ko.values[rows, j]
    effects, complete = _effects(left[:, None], right[:, None], samples)
    species_seen, ko_seen = left > 0, right > 0
    return {
        **result_scope, **_values(effects, 0, 0), "adjustedSampleCount": complete,
        "species": snapshot.species.features[i], "ko": snapshot.ko.features[j],
        "points": [
            {**sample.model_dump(), "speciesValue": float(a), "koValue": float(b)}
            for sample, a, b in zip(samples, left, right, strict=True)
        ],
        "detection": {
            "both": int(np.count_nonzero(species_seen & ko_seen)),
            "speciesOnly": int(np.count_nonzero(species_seen & ~ko_seen)),
            "koOnly": int(np.count_nonzero(~species_seen & ko_seen)),
            "neither": int(np.count_nonzero(~species_seen & ~ko_seen)),
        },
        "diagnostics": _pair_diagnostics(left, right, samples),
    }


def ranking(snapshot: JointSnapshot, request: RankingRequest):
    rows, samples, result_scope = _scope(snapshot, request.sampleCodes)
    by_species = request.axis == "species"
    anchor, other = (snapshot.species, snapshot.ko) if by_species else (snapshot.ko, snapshot.species)
    anchor_position, = _feature_positions(anchor, [request.id], request.axis)
    keyword = request.query.strip().casefold()
    candidates = [
        i for i, feature in enumerate(other.features) if keyword in feature.name.casefold() or keyword in feature.id.casefold()
    ]
    left = anchor.values[rows, anchor_position, None]
    right = other.values[np.ix_(rows, candidates)]
    co_detected = _co_detected(left, right)[0]
    eligible = co_detected >= request.minCoDetected
    candidates = np.asarray(candidates, dtype=int)[eligible]
    co_detected = co_detected[eligible]
    effects, complete = _effects(left, right[:, eligible], samples)
    scores = effects[request.metric][0]
    order = sorted(range(len(candidates)), key=lambda i: (
        -abs(scores[i]) if np.isfinite(scores[i]) else float("inf"),
        other.features[candidates[i]].id,
    ))
    items = []
    for i in order[request.offset:request.offset + request.limit]:
        feature = other.features[candidates[i]]
        species_id, ko_id = (request.id, feature.id) if by_species else (feature.id, request.id)
        items.append({
            **feature.model_dump(), **_values(effects, 0, i), "speciesId": species_id, "koId": ko_id,
            "coDetected": int(co_detected[i]),
        })
    return {
        **result_scope, "axis": request.axis, "id": request.id, "metric": request.metric,
        "anchor": anchor.features[anchor_position], "adjustedSampleCount": complete,
        "offset": request.offset, "limit": request.limit, "total": len(candidates), "items": items,
    }


def _projection(values: np.ndarray):
    values -= values.mean(axis=0)
    eigenvalues, eigenvectors = np.linalg.eigh(values @ values.T)
    eigenvalues = np.maximum(eigenvalues, 0)
    total = eigenvalues.sum()
    scores = np.zeros((len(values), 2))
    fractions = np.zeros(2)
    for axis, index in enumerate(range(len(eigenvalues) - 1, max(-1, len(eigenvalues) - 3), -1)):
        variance = eigenvalues[index]
        if variance <= max(total * 1e-12, np.finfo(float).tiny):
            continue
        direction = eigenvectors[:, index] * np.sqrt(variance)
        scores[:, axis] = direction * np.sign(direction[np.argmax(np.abs(direction))])
        fractions[axis] = variance / total
    return scores, fractions.tolist()


def _projection_points(samples: list[Sample], coordinates: np.ndarray):
    return [
        {**sample.model_dump(), "x": float(x), "y": float(y)}
        for sample, (x, y) in zip(samples, coordinates, strict=True)
    ]


def ordination(snapshot: JointSnapshot, codes: list[str]):
    rows, samples, result_scope = _scope(snapshot, codes)
    species, species_var = _projection(np.sqrt(snapshot.species.values[rows]))
    ko, ko_var = _projection(np.log1p(snapshot.ko.values[rows]))
    aligned = alignment = None
    if species_var[1] > 0 and ko_var[1] > 0:
        u, singular, vt = np.linalg.svd(ko.T @ species)
        aligned = _projection_points(samples, ko @ (u @ vt))
        alignment = float(np.clip(singular.sum() / (np.linalg.norm(species) * np.linalg.norm(ko)), 0, 1))
    return {
        **result_scope, "alignment": alignment, "alignedKo": aligned,
        "species": {"points": _projection_points(samples, species), "explainedVariance": species_var},
        "ko": {"points": _projection_points(samples, ko), "explainedVariance": ko_var},
    }
