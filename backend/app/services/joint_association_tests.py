from __future__ import annotations

from collections import defaultdict

import numpy as np
from scipy.stats import false_discovery_control, rankdata

from app.services.joint_analysis_service import (
    MIN_CORRELATION_SAMPLES,
    MIN_DETECTED_SAMPLES,
    _catalog,
    _co_detected,
    _counts,
    _unit_vectors,
)
from app.services.joint_sources import JointSnapshot

METHOD_VERSION = "stratified-ranks-by-v1"
TOP_FEATURES = 100
PERMUTATIONS = 49_999
SEED = 20261204
FDR_THRESHOLD = 0.05


def _strata(snapshot, age_band_years):
    groups = defaultdict(list)
    missing = 0
    for index, sample in enumerate(snapshot.samples):
        if sample.batch is None or sample.sex is None or sample.age is None:
            missing += 1
            continue
        band = int(sample.age // age_band_years)
        groups[sample.group, sample.batch, sample.sex, band].append(index)

    blocks = [np.asarray(groups[key], dtype=int) for key in sorted(groups) if len(groups[key]) > 1]
    singletons = len(groups) - len(blocks)
    return blocks, missing, singletons


def _within_stratum_ranks(values, boundaries):
    ranks = rankdata(values, axis=0)
    for start, end in zip(boundaries[:-1], boundaries[1:], strict=True):
        block = ranks[start:end]
        block -= block.mean(axis=0)
    units, varying = _unit_vectors(ranks)
    detected = np.count_nonzero(values > 0, axis=0) >= MIN_DETECTED_SAMPLES
    return units, varying & detected


def _permutation_exceedances(left, right, boundaries, observed, permutations, seed):
    rng = np.random.default_rng(seed)
    absolute = np.maximum(0, np.abs(observed) - 1e-12)
    exceedances = np.zeros(observed.shape, dtype=np.int32)
    positions = np.arange(len(left))
    batch_size = 128

    for offset in range(0, permutations, batch_size):
        batch = min(batch_size, permutations - offset)
        orders = np.broadcast_to(positions, (batch, len(left))).copy()
        for start, end in zip(boundaries[:-1], boundaries[1:], strict=True):
            orders[:, start:end] = rng.permuted(orders[:, start:end], axis=1)
        # Permute the complete KO row together within strata, preserving KO dependence.
        null = (left.T @ right[orders])
        exceedances += np.count_nonzero(np.abs(null) >= absolute, axis=0)
    return exceedances


def _test_family(snapshot, species, kos, age_band_years, permutations, seed):
    blocks, missing, singletons = _strata(snapshot, age_band_years)
    included = np.concatenate(blocks) if blocks else np.empty(0, dtype=int)
    samples = [snapshot.samples[index] for index in included]
    boundaries = np.cumsum([0, *(len(block) for block in blocks)])

    left_values = snapshot.species.values[np.ix_(included, [snapshot.species.index[f.id] for f in species])]
    right_values = snapshot.ko.values[np.ix_(included, [snapshot.ko.index[f.id] for f in kos])]
    left, valid_left = _within_stratum_ranks(left_values, boundaries)
    right, valid_right = _within_stratum_ranks(right_values, boundaries)
    observed = np.clip(left.T @ right, -1, 1)
    valid = valid_left[:, None] & valid_right[None, :] & (len(samples) >= MIN_CORRELATION_SAMPLES)
    co_detected = _co_detected(left_values, right_values)

    # Keep the nominated family fixed. An untestable pair contributes p=1 to the correction.
    p_values = np.ones(observed.shape)
    exceedances = np.zeros(observed.shape, dtype=np.int32)
    if valid.any():
        exceedances = _permutation_exceedances(left, right, boundaries, observed, permutations, seed)
        p_values[valid] = (exceedances[valid] + 1) / (permutations + 1)
    q_values = false_discovery_control(p_values.ravel(), method="by").reshape(observed.shape)
    ranked_rows = [
        {
            "speciesId": species[i].id, "koId": kos[j].id, "coDetected": int(co_detected[i, j]),
            "coefficient": float(observed[i, j]) if valid[i, j] else None,
            "exceedances": int(exceedances[i, j]) if valid[i, j] else None,
            "pValue": float(p_values[i, j]) if valid[i, j] else None,
            "qValue": float(q_values[i, j]) if valid[i, j] else None,
        }
        for i in range(len(species)) for j in range(len(kos))
    ]
    ranked_rows.sort(key=lambda row: (row["qValue"] is None, row["qValue"] or 1,
                                    -abs(row["coefficient"] or 0), row["speciesId"], row["koId"]))
    return {
        "ageBandYears": age_band_years,
        "sampleCount": len(samples), "groupCounts": _counts(samples), "sampleCodes": [sample.sampleCode for sample in samples],
        "missingCovariateCount": missing, "singletonCount": singletons, "stratumCount": len(blocks),
        "testedCount": int(valid.sum()),
        "passedCount": int(np.count_nonzero(valid & (q_values <= FDR_THRESHOLD))),
        "rows": ranked_rows,
    }


def association_tests(snapshot: JointSnapshot, *, permutations=PERMUTATIONS, seed=SEED):
    # Both analyses use the same marginal feature family, unchanged by permuting the pairs.
    species, kos = (_catalog(layer)[:TOP_FEATURES] for layer in (snapshot.species, snapshot.ko))
    return {
        **_test_family(snapshot, species, kos, 10, permutations, seed),
        "sensitivity": _test_family(snapshot, species, kos, 5, permutations, seed),
        "runKey": snapshot.run_key, "cohortKey": snapshot.cohort_key, "sources": snapshot.sources,
        "covariateSource": snapshot.covariate_source, "methodVersion": METHOD_VERSION,
        "pairedSampleCount": len(snapshot.samples), "species": species, "kos": kos,
        "familySize": len(species) * len(kos), "permutations": permutations, "seed": seed, "fdrThreshold": FDR_THRESHOLD,
    }
