"""PCA 和 PCoA 排序图数据计算。

这两个图都把高维特征矩阵降到二维，给前端散点图使用：
- PCA 使用组成数据闭合、零值替换和 CLR 变换后的 Top N 特征矩阵。
- PCoA 使用 Bray-Curtis 距离矩阵，并在分组条件满足时计算 PERMANOVA
  与 PERMDISP。
"""

from __future__ import annotations

import hashlib
import math

import numpy as np
import pandas as pd
from scipy.spatial.distance import pdist, squareform
from sklearn.decomposition import PCA

from app.compute.common import FEATURE_META

PCOA_FILTER_PRESETS = {
    "unfiltered": {"minimumRelativeAbundance": 0.0, "minimumPrevalence": 0.0},
    "inclusive": {"minimumRelativeAbundance": 0.00001, "minimumPrevalence": 0.05},
    "standard": {"minimumRelativeAbundance": 0.0001, "minimumPrevalence": 0.10},
    "robust": {"minimumRelativeAbundance": 0.0005, "minimumPrevalence": 0.20},
}
PCOA_DISTANCE = "bray_curtis"
PCOA_PERMUTATIONS = 999
PCOA_PERMANOVA_SEED = 20240514
PCOA_PERMDISP_SEED = 20240515
ORDINATION_METHOD_VERSION = "2026-11-28-ordination-filter-v3"
PCA_MAX_COMPONENTS = 20
ORDINATION_MIN_SAMPLES = 3
PCOA_NEGATIVE_EIGEN_WARNING_RATIO = 0.01
PCA_FEATURE_SELECTION_METHOD = "top_n_by_mean_relative_abundance_after_sample_closure"


def _numeric_abundance_matrix(
    df: pd.DataFrame,
    feature_cols: list[str],
    context: str,
) -> np.ndarray:
    """Convert a validated abundance block without a Python call per column."""

    try:
        raw = df.loc[:, feature_cols].to_numpy(dtype=float, copy=False)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{context} abundance matrix contains non-numeric values") from exc
    if not np.isfinite(raw).all():
        raise ValueError(f"{context} abundance matrix contains non-finite values")
    if bool((raw < 0).any()):
        raise ValueError(f"{context} abundance matrix contains negative values")
    return raw


def _distribution_ellipses(points: list[dict]) -> list[dict]:
    """按分组生成覆盖二维样本分布的 95% 椭圆折线点。

    该椭圆由样本坐标协方差估计，表示组内数据分布，不是均值置信区间。
    前端不再重新计算椭圆，只负责画 `points` 数组。样本数不足 3 或
    协方差不可计算时跳过该组。
    """

    ellipses = []
    for group in sorted({point["group"] for point in points}):
        group_points = np.array(
            [[point["x"], point["y"]] for point in points if point["group"] == group],
            dtype=float,
        )
        if group_points.shape[0] < 3:
            continue

        # 椭圆方向来自协方差矩阵特征向量，半径使用 95% 二维卡方阈值。
        mean_xy = group_points.mean(axis=0)
        cov = np.cov(group_points.T)
        if not np.isfinite(cov).all():
            continue
        values, vectors = np.linalg.eigh(cov)
        order = values.argsort()[::-1]
        values = values[order]
        if values[0] <= 0 or values[1] <= values[0] * 1e-12:
            continue
        vectors = vectors[:, order]
        angle = math.atan2(vectors[1, 0], vectors[0, 0])
        chi2 = 5.991
        radii = np.sqrt(values * chi2)
        cos_a = math.cos(angle)
        sin_a = math.sin(angle)
        ellipse_points = []
        for t in np.linspace(0, 2 * math.pi, 121):
            x = radii[0] * math.cos(t)
            y = radii[1] * math.sin(t)
            ellipse_points.append(
                [
                    float(mean_xy[0] + x * cos_a - y * sin_a),
                    float(mean_xy[1] + x * sin_a + y * cos_a),
                ]
            )
        ellipses.append({
            "group": group,
            "points": ellipse_points,
            "type": "group_data_distribution_95",
            "label": "95% 数据分布椭圆",
            "sampleCount": int(group_points.shape[0]),
        })
    return ellipses


def _axis_views(
    points: list[dict], coordinates: np.ndarray, variance: list[float], primary_ellipses: list[dict],
) -> list[dict]:
    """First three computed axes; switching views never refits the model."""
    views = []
    available = [index for index in range(min(3, coordinates.shape[1])) if variance[index] > 1e-12]
    for x_axis in available:
        for y_axis in [index for index in available if index > x_axis]:
            primary = (x_axis, y_axis) == (0, 1)
            projected = points if primary else [
                {**point, "x": float(coordinates[index, x_axis]), "y": float(coordinates[index, y_axis])}
                for index, point in enumerate(points)
            ]
            views.append({"axes": [x_axis + 1, y_axis + 1], "points": projected,
                          "variance": [variance[x_axis], variance[y_axis]],
                          "ellipses": primary_ellipses if primary else _distribution_ellipses(projected)})
    return views


def _validate_and_close(df: pd.DataFrame, feature_cols: list[str], context: str) -> tuple[np.ndarray, np.ndarray]:
    """Return non-empty sample compositions and the matching source row indices."""

    raw = _numeric_abundance_matrix(df, feature_cols, context)
    with np.errstate(over="ignore"):
        totals = raw.sum(axis=1)
    if not np.isfinite(totals).all():
        raise ValueError(f"{context} abundance totals exceed numeric range")
    valid = totals > 0
    return raw[valid] / totals[valid, None], np.flatnonzero(valid)


def _multiplicative_zero_replacement(composition: np.ndarray) -> tuple[np.ndarray, int]:
    """Replace structural zeros while retaining each row's total of one.

    The replacement is deliberately tied to the smallest observed part in a
    sample rather than to the original library size, so it is invariant to a
    sample-wise multiplication of the abundance matrix.
    """

    result = composition.copy()
    replaced = 0
    for row in result:
        zero = row <= 0
        zero_count = int(zero.sum())
        if not zero_count:
            continue
        positive = row[~zero]
        if len(positive) == 0:
            continue
        delta = min(float(positive.min()) * 0.65, 0.5 / zero_count)
        row[zero] = delta
        row[~zero] *= (1 - zero_count * delta)
        replaced += zero_count
    return result, replaced


def _canonicalize_component_signs(coords: np.ndarray, components: np.ndarray) -> None:
    """Make PCA signs reproducible across otherwise equivalent SVD solutions."""

    for index, component in enumerate(components):
        pivot = int(np.argmax(np.abs(component)))
        if component[pivot] < 0:
            component *= -1
            coords[:, index] *= -1


def prepare_pca_input(
    df: pd.DataFrame,
    species_cols: list[str],
    top_n: int = 50,
    include_audit: bool = False,
    filter_preset: str = "top_n",
    minimum_relative_abundance: float = 0.0001,
    minimum_prevalence: float = 0.1,
) -> dict:
    """Close, rank and select a PCA subcomposition without running the SVD."""

    prepared = _prepare_ordination_input(
        df, species_cols, filter_preset, minimum_relative_abundance, minimum_prevalence, top_n,
        context="PCA", rank_selected=True,
    )
    return {
        **prepared,
        "selectedFeatures": prepared["retainedFeatures"],
        "auditRows": [
            {**row, "rankValue": row["meanRelativeAbundance"],
             "status": "displayed" if row["status"] == "displayed" else "excluded"}
            for row in prepared["auditRows"]
        ] if include_audit else [],
    }


def _empty_pca_payload(
    df: pd.DataFrame,
    prepared: dict,
    status: str,
    include_audit: bool,
) -> dict:
    ranked = prepared["selectedFeatures"]
    return {
        "method": "PCA",
        "methodVersion": ORDINATION_METHOD_VERSION,
        "projectionStatus": status,
        "ordinationDimensions": 0,
        "featureLabel": df.attrs.get("feature_label", FEATURE_META["taxonomy"]["label"]),
        "featureCount": len(ranked),
        "speciesCount": len(ranked),
        "variance": [],
        "points": [],
        "ellipses": [],
        "featureSelection": prepared["filter"],
        "sampleFiltering": _pca_sample_filtering(prepared),
        "preprocessing": {
            "fullMatrixClosure": "total_sum_scaling_per_sample",
            "postSelectionClosure": "total_sum_scaling_per_sample",
            "transformation": "clr",
            "zeroReplacement": "multiplicative_smallest_positive_part",
        },
        "resources": {
            "filterAudit": [{key: value for key, value in row.items() if not key.startswith("_")} for row in prepared["auditRows"]],
            "componentSummary": [],
            "featureLoadings": [],
            "selectionAudit": [],
        },
        **({"_auditRows": prepared["auditRows"]} if include_audit else {}),
    }


def _pca_sample_filtering(prepared: dict) -> dict:
    counts = prepared["sampleFiltering"]
    return {**counts, "validTotalSampleCount": counts["sourceSampleCount"] - counts["zeroTotalSampleCount"],
            "zeroAfterFeatureSelectionSampleCount": counts["zeroAfterFilterSampleCount"]}


def compute_pca(
    df: pd.DataFrame,
    species_cols: list[str],
    top_n: int = 50,
    include_audit: bool = False,
    filter_preset: str = "top_n",
    minimum_relative_abundance: float = 0.0001,
    minimum_prevalence: float = 0.1,
) -> dict:
    """Compute a scale-invariant, composition-aware exploratory PCA.

    Feature selection is based on mean sample-relative abundance.  The selected
    subcomposition is re-closed, zeros receive a documented multiplicative
    replacement, then CLR coordinates are decomposed by a deterministic full
    SVD.  This removes sequencing-depth dominance from the ordination while
    keeping the original IDs available for inspection.
    """

    prepared = prepare_pca_input(df, species_cols, top_n, True, filter_preset, minimum_relative_abundance, minimum_prevalence)
    mean_relative = prepared["meanRelativeAbundance"]
    selected_indices = prepared["retainedIndices"]
    ranked = prepared["selectedFeatures"]
    composition = prepared["matrix"]
    if len(ranked) < 2 or prepared["filter"]["prevalenceDenominator"] < ORDINATION_MIN_SAMPLES:
        return _empty_pca_payload(df, prepared, "not_applicable_insufficient_data", include_audit)
    if len(composition) < ORDINATION_MIN_SAMPLES:
        return _empty_pca_payload(df, prepared, "not_applicable_insufficient_samples_after_feature_selection", include_audit)
    replaced, replaced_cells = _multiplicative_zero_replacement(composition)
    clr = np.log(replaced) - np.log(replaced).mean(axis=1, keepdims=True)
    if float(np.var(clr, axis=0).sum()) <= 1e-12:
        return _empty_pca_payload(df, prepared, "not_interpretable_no_between_sample_variation", include_audit)
    n_components = min(PCA_MAX_COMPONENTS, clr.shape[0], clr.shape[1])
    model = PCA(n_components=n_components, svd_solver="full")
    coords = model.fit_transform(clr)
    _canonicalize_component_signs(coords, model.components_)
    variance = model.explained_variance_ratio_.tolist()
    dimensions = min(2, sum(value > 1e-12 for value in variance))
    active_rows = prepared["rowIndices"]
    points = [
        {
            "sample": str(sample),
            "group": str(group),
            "x": float(coords[i, 0]),
            "y": float(coords[i, 1]) if dimensions >= 2 else 0.0,
        }
        for i, (sample, group) in enumerate(zip(df.iloc[active_rows]["Sample"], df.iloc[active_rows]["Group"], strict=False))
    ]
    ellipses = _distribution_ellipses(points) if dimensions >= 2 else []
    loadings = [axis for axis in range(min(3, n_components)) if variance[axis] > 1e-12]
    return {
        "method": "PCA",
        "methodVersion": ORDINATION_METHOD_VERSION,
        "projectionStatus": "computed",
        "ordinationDimensions": dimensions,
        "featureLabel": df.attrs.get("feature_label", FEATURE_META["taxonomy"]["label"]),
        "featureCount": len(ranked),
        "speciesCount": len(ranked),
        "axisViews": _axis_views(points, coords, variance, ellipses),
        "variance": variance,
        "points": points,
        "ellipses": ellipses,
        "featureSelection": prepared["filter"],
        "sampleFiltering": _pca_sample_filtering(prepared),
        "preprocessing": {
            "fullMatrixClosure": "total_sum_scaling_per_sample",
            "postSelectionClosure": "total_sum_scaling_per_sample",
            "transformation": "clr",
            "zeroReplacement": "multiplicative_smallest_positive_part",
            "zeroReplacedCellCount": int(replaced_cells),
            "inputScale": df.attrs.get("abundance_scale", "unknown"),
            "sourceNormalization": df.attrs.get("normalization", "unknown"),
        },
        "resources": {
            "filterAudit": [{key: value for key, value in row.items() if not key.startswith("_")} for row in prepared["auditRows"]],
            "componentSummary": [
                {"component": index + 1, "eigenvalue": float(model.explained_variance_[index]), "explainedVarianceRatio": float(model.explained_variance_ratio_[index]), "cumulativeExplainedVarianceRatio": float(model.explained_variance_ratio_[:index + 1].sum())}
                for index in range(n_components)
            ],
            "featureLoadings": [
                {
                    "feature": str(feature), "selectionRank": rank + 1,
                    "meanRelativeAbundance": float(mean_relative[selected_indices[rank]]),
                    **{f"pc{axis + 1}Loading": float(model.components_[axis, rank]) for axis in loadings},
                }
                for rank, feature in enumerate(ranked)
            ],
            "selectionAudit": [
                {"feature": str(feature), "rank": rank + 1, "meanRelativeAbundance": float(mean_relative[selected_indices[rank]])}
                for rank, feature in enumerate(ranked)
            ],
        },
        **({"_auditRows": prepared["auditRows"]} if include_audit else {}),
    }


def _permanova(distance: np.ndarray, groups: np.ndarray, n_perm: int = 999, seed: int = 20240514) -> dict:
    """基于距离矩阵做简化 PERMANOVA。

    用组内/组间平方距离估计 F 统计量和 R²，再通过固定随机种子的置换检验
    估计 p 值。固定 seed 可以保证缓存可重复生成。
    """

    n = distance.shape[0]
    d2 = distance * distance
    unique = np.unique(groups)
    if n < 4 or len(unique) < 2:
        return {"r2": 0.0, "pValue": 1.0, "fStat": 0.0, "nPerm": n_perm}

    triu = np.triu_indices(n, 1)
    ss_total = float(d2[triu].sum() / n)
    if ss_total <= 1e-12:
        return {
            "r2": 0.0,
            "pValue": None,
            "fStat": None,
            "nPerm": 0,
            "interpretable": False,
            "status": "not_interpretable_no_between_sample_distance_variation",
        }

    def calc(labels: np.ndarray) -> tuple[float | None, float]:
        """给一组标签计算 F statistic 和 R²。"""

        ss_within = 0.0
        for group in np.unique(labels):
            idx = np.where(labels == group)[0]
            if idx.size < 2:
                continue
            sub = d2[np.ix_(idx, idx)]
            ss_within += float(np.triu(sub, 1).sum() / idx.size)
        ss_between = ss_total - ss_within
        df_between = len(np.unique(labels)) - 1
        df_within = n - len(np.unique(labels))
        if df_between <= 0 or df_within <= 0:
            return None, 0.0
        ms_between = ss_between / df_between
        ms_within = ss_within / df_within
        if ms_within <= 1e-12:
            return None, float(ss_between / ss_total)
        f_stat = ms_between / ms_within
        return float(f_stat), float(ss_between / ss_total)

    obs_f, obs_r2 = calc(groups)
    if obs_f is None:
        return {
            "r2": obs_r2,
            "pValue": None,
            "fStat": None,
            "nPerm": 0,
            "interpretable": False,
            "status": "not_interpretable_degenerate_within_group_variation",
        }
    rng = np.random.default_rng(seed)
    count = 0
    for _ in range(n_perm):
        # 置换组标签，统计随机标签下 F 值大于等于观察值的次数。
        perm = rng.permutation(groups)
        perm_f, perm_r2 = calc(perm)
        # A permuted split with zero within-group variation and a positive
        # between-group term is at least as extreme as a finite observed F.
        if (perm_f is None and perm_r2 > 0) or (perm_f is not None and perm_f >= obs_f):
            count += 1
    return {
        "r2": obs_r2,
        "pValue": (count + 1) / (n_perm + 1),
        "fStat": obs_f,
        "nPerm": n_perm,
    }


def _permdisp_distances(
    positive_coordinates: np.ndarray,
    negative_coordinates: np.ndarray,
    groups: np.ndarray,
) -> tuple[np.ndarray, int]:
    """Distances to group centroids, correcting Euclidean axes by imaginary axes."""

    distances = np.zeros(len(groups), dtype=float)
    clipped = 0
    for group in np.unique(groups):
        idx = np.where(groups == group)[0]
        positive_delta = positive_coordinates[idx] - positive_coordinates[idx].mean(axis=0)
        positive_sq = np.square(positive_delta).sum(axis=1)
        if negative_coordinates.shape[1]:
            negative_delta = negative_coordinates[idx] - negative_coordinates[idx].mean(axis=0)
            negative_sq = np.square(negative_delta).sum(axis=1)
        else:
            negative_sq = np.zeros(len(idx))
        squared = positive_sq - negative_sq
        clipped += int((squared < 0).sum())
        distances[idx] = np.sqrt(np.maximum(squared, 0))
    return distances, clipped


def _permdisp(
    positive_coordinates: np.ndarray,
    negative_coordinates: np.ndarray,
    groups: np.ndarray,
    n_perm: int = 999,
    seed: int = 20240515,
) -> dict:
    """Test homogeneity of multivariate dispersion in PCoA space.

    Distances from each sample to its group centroid are compared with a
    one-way pseudo-F statistic. Label permutations provide a reproducible
    p-value. Negative PCoA axes are subtracted from squared centroid distances
    before the square root, matching the correction used by PERMDISP2.
    """

    unique = np.unique(groups)
    n = len(groups)
    method = "permdisp2_group_centroid_with_negative_axis_correction"
    formula = "sqrt(max(positive_squared_distance - negative_squared_distance, 0))"
    if n < 4 or len(unique) < 2 or positive_coordinates.shape[1] == 0:
        return {
            "pValue": None,
            "fStat": None,
            "nPerm": 0,
            "requestedPermutations": n_perm,
            "method": method,
            "distanceFormula": formula,
            "negativeAxisCorrection": True,
            "interpretable": False,
            "status": "not_interpretable_insufficient_pcoa_geometry",
        }

    def calc(labels: np.ndarray) -> float | None:
        distances, _ = _permdisp_distances(positive_coordinates, negative_coordinates, labels)

        overall = distances.mean()
        ss_between = 0.0
        ss_within = 0.0
        for group in np.unique(labels):
            idx = np.where(labels == group)[0]
            group_mean = distances[idx].mean()
            ss_between += idx.size * float((group_mean - overall) ** 2)
            ss_within += float(np.square(distances[idx] - group_mean).sum())

        df_between = len(np.unique(labels)) - 1
        df_within = n - len(np.unique(labels))
        if df_between <= 0 or df_within <= 0 or ss_within <= 1e-12:
            return None
        return float((ss_between / df_between) / (ss_within / df_within))

    observed_distances, clipped_count = _permdisp_distances(
        positive_coordinates, negative_coordinates, groups,
    )
    observed = calc(groups)
    if observed is None:
        return {
            "pValue": None,
            "fStat": None,
            "nPerm": 0,
            "requestedPermutations": n_perm,
            "method": method,
            "distanceFormula": formula,
            "negativeAxisCorrection": True,
            "clippedDistanceCount": clipped_count,
            "clippedDistanceFraction": clipped_count / n if n else 0.0,
            "interpretable": False,
            "status": "not_interpretable_degenerate_dispersion",
        }
    rng = np.random.default_rng(seed)
    exceedances = 0
    valid_permutations = 0
    for _ in range(n_perm):
        permuted = calc(rng.permutation(groups))
        if permuted is None:
            continue
        valid_permutations += 1
        if permuted >= observed:
            exceedances += 1
    if valid_permutations != n_perm:
        return {
            "pValue": None,
            "fStat": observed,
            "nPerm": valid_permutations,
            "requestedPermutations": n_perm,
            "invalidPermutationCount": n_perm - valid_permutations,
            "method": method,
            "distanceFormula": formula,
            "negativeAxisCorrection": True,
            "clippedDistanceCount": clipped_count,
            "clippedDistanceFraction": clipped_count / n if n else 0.0,
            "interpretable": False,
            "status": "not_interpretable_degenerate_permutations",
        }
    return {
        "pValue": (exceedances + 1) / (valid_permutations + 1),
        "fStat": observed,
        "nPerm": valid_permutations,
        "requestedPermutations": n_perm,
        "invalidPermutationCount": n_perm - valid_permutations,
        "method": method,
        "distanceFormula": formula,
        "negativeAxisCorrection": True,
        "clippedDistanceCount": clipped_count,
        "clippedDistanceFraction": clipped_count / n if n else 0.0,
        "interpretable": True,
        "status": "computed",
    }


def _prepare_ordination_input(
    df: pd.DataFrame,
    feature_cols: list[str],
    filter_preset: str,
    minimum_relative_abundance: float,
    minimum_prevalence: float,
    top_n: int,
    *,
    context: str,
    rank_selected: bool = False,
) -> dict:
    """Validate, close and filter the feature matrix for both methods.

    Filtering is label-blind: group labels never participate in feature
    retention. The returned audit rows are shared by the projection and audit
    endpoint so both surfaces describe exactly the same scientific decision.
    """

    if filter_preset not in {*PCOA_FILTER_PRESETS, "custom", "top_n"}:
        raise ValueError(f"Unsupported ordination filter preset: {filter_preset}")
    if not (0 <= minimum_relative_abundance <= 1 and 0 <= minimum_prevalence <= 1):
        raise ValueError("Ordination thresholds must be finite fractions between 0 and 1")
    thresholds = PCOA_FILTER_PRESETS.get(filter_preset, {
        "minimumRelativeAbundance": minimum_relative_abundance,
        "minimumPrevalence": minimum_prevalence,
    })
    relative, valid_indices = _validate_and_close(df, feature_cols, context)
    minimum_abundance = float(thresholds["minimumRelativeAbundance"])
    minimum_prevalence = float(thresholds["minimumPrevalence"])
    if relative.shape[0]:
        detected = relative >= minimum_abundance if minimum_abundance > 0 else relative > 0
        prevalence = detected.mean(axis=0)
        means = relative.mean(axis=0)
        maxima = relative.max(axis=0)
        detected_counts = detected.sum(axis=0)
    else:
        prevalence = np.zeros(len(feature_cols), dtype=float)
        means = np.zeros(len(feature_cols), dtype=float)
        maxima = np.zeros(len(feature_cols), dtype=float)
        detected_counts = np.zeros(len(feature_cols), dtype=int)

    retained_mask = (
        np.ones(len(feature_cols), dtype=bool)
        if filter_preset == "unfiltered"
        else prevalence >= minimum_prevalence
    )
    order = np.lexsort((np.asarray(feature_cols, dtype=str), -means))
    if filter_preset == "top_n":
        retained_mask = np.zeros(len(feature_cols), dtype=bool)
        retained_mask[order[:top_n]] = True
    retained_indices = order[retained_mask[order]] if rank_selected else np.flatnonzero(retained_mask)
    retained = [feature_cols[index] for index in retained_indices]
    audit_rows = []
    for rank, index in enumerate(order, start=1):
        feature = feature_cols[index]
        if retained_mask[index]:
            reason = (
                "retained_unfiltered"
                if filter_preset == "unfiltered"
                else "meets_ordination_filter"
            )
            status = "displayed"
        elif maxima[index] < minimum_abundance:
            reason = "below_minimum_relative_abundance"
            status = "filtered"
        else:
            reason = "below_minimum_prevalence"
            status = "filtered"
        if filter_preset == "top_n":
            reason = "within_top_n_by_mean_relative_abundance" if retained_mask[index] else "outside_top_n_by_mean_relative_abundance"
        audit_rows.append({
            "rank": rank,
            "feature": str(feature),
            "fullName": str(feature),
            "_featureKeys": [str(feature)],
            "detectionSampleCount": int(detected_counts[index]),
            "prevalence": float(prevalence[index]),
            "meanRelativeAbundance": float(means[index]),
            "maxRelativeAbundance": float(maxima[index]),
            "status": status,
            "reason": reason,
        })

    retained_relative = relative[:, retained_indices]
    retained_mass = retained_relative.sum(axis=1)
    positive_mass = retained_mass > 0
    usable_indices = valid_indices[positive_mass]
    sample_names = df["Sample"].astype(str).to_numpy()
    excluded_zero_total = sample_names[np.setdiff1d(np.arange(len(df)), valid_indices, assume_unique=True)].tolist()
    excluded_after_filter = sample_names[valid_indices[~positive_mass]].tolist()

    return {
        "matrix": retained_relative[positive_mass] / retained_mass[positive_mass, None],
        "rowIndices": usable_indices,
        "retainedIndices": retained_indices,
        "retainedFeatures": retained,
        "meanRelativeAbundance": means,
        "auditRows": audit_rows,
        "filter": {
            "method": PCA_FEATURE_SELECTION_METHOD if filter_preset == "top_n" else "label_blind_relative_abundance_and_prevalence",
            "preset": filter_preset,
            "comparison": "mean_relative_abundance_rank" if filter_preset == "top_n" else ">=" if minimum_abundance > 0 else ">0",
            "prevalenceDenominator": len(relative),
            "requestedTopN": top_n if filter_preset == "top_n" else None,
            "minimumRelativeAbundance": minimum_abundance,
            "minimumPrevalence": minimum_prevalence,
            "sourceFeatureCount": len(feature_cols),
            "selectedCount": len(retained),
            "excludedCount": len(feature_cols) - len(retained),
            "retainedMass": {
                "minimum": float(retained_mass.min()) if len(retained_mass) else 0.0,
                "mean": float(retained_mass.mean()) if len(retained_mass) else 0.0,
                "maximum": float(retained_mass.max()) if len(retained_mass) else 0.0,
            },
            "labelIndependent": True,
        },
        "sampleFiltering": {
            "sourceSampleCount": len(df),
            "selectedSampleCount": int(len(usable_indices)),
            "zeroTotalSampleCount": len(excluded_zero_total),
            "zeroAfterFilterSampleCount": len(excluded_after_filter),
            "excludedZeroTotalSamples": excluded_zero_total,
            "excludedZeroAfterFilterSamples": excluded_after_filter,
        },
    }


def prepare_pcoa_input(
    df: pd.DataFrame,
    feature_cols: list[str],
    filter_preset: str = "standard",
    minimum_relative_abundance: float = 0.0001,
    minimum_prevalence: float = 0.1,
    top_n: int = 50,
) -> dict:
    return _prepare_ordination_input(
        df, feature_cols, filter_preset, minimum_relative_abundance, minimum_prevalence, top_n,
        context="PCoA",
    )


def _empty_pcoa_payload(
    df: pd.DataFrame,
    prepared: dict,
    status: str,
    inference_minimum_per_group: int,
    include_audit: bool = False,
) -> dict:
    selection = prepared["filter"]
    return {
        "method": "PCoA",
        "methodVersion": ORDINATION_METHOD_VERSION,
        "projectionStatus": status,
        "ordinationDimensions": 0,
        "distance": "Bray-Curtis",
        "distanceFingerprint": None,
        "featureLabel": df.attrs.get("feature_label", FEATURE_META["taxonomy"]["label"]),
        "featureCount": selection["selectedCount"],
        "speciesCount": selection["selectedCount"],
        "variance": [],
        "points": [],
        "ellipses": [],
        "permanova": None,
        "permanovaStatus": status,
        "permdisp": None,
        "permdispStatus": status,
        "inferenceMinimumPerGroup": inference_minimum_per_group,
        "featureSelection": selection,
        "sampleFiltering": prepared["sampleFiltering"],
        "preprocessing": {
            "fullMatrixClosure": "total_sum_scaling_per_sample",
            "postFilterClosure": "total_sum_scaling_per_sample",
            "distance": PCOA_DISTANCE,
            "inputScale": df.attrs.get("abundance_scale", "unknown"),
            "sourceNormalization": df.attrs.get("normalization", "unknown"),
        },
        "inferenceContext": {
            "mode": "exploratory_unadjusted",
            "formalEligible": False,
            "stratifiedPermutations": False,
            "covariates": [],
            "inputScaleVerified": df.attrs.get("abundance_scale", "unknown") != "unknown",
            "interpretation": (
                "Exploratory cohort separation without study-stratified "
                "permutations or covariate adjustment."
            ),
        },
        "resources": {"filterAudit": [{key: value for key, value in row.items() if not key.startswith("_")} for row in prepared["auditRows"]]},
        **({"_auditRows": prepared["auditRows"]} if include_audit else {}),
    }


def compute_pcoa(
    df: pd.DataFrame,
    species_cols: list[str],
    filter_preset: str = "standard",
    inference_min_per_group: int = 3,
    include_audit: bool = False,
    minimum_relative_abundance: float = 0.0001,
    minimum_prevalence: float = 0.1,
    top_n: int = 50,
) -> dict:
    """Compute a reproducible Bray-Curtis PCoA from a documented filter preset."""

    prepared = prepare_pcoa_input(df, species_cols, filter_preset, minimum_relative_abundance, minimum_prevalence, top_n)
    ranked = prepared["retainedFeatures"]
    X = prepared["matrix"]
    if len(ranked) < 2 or len(X) < ORDINATION_MIN_SAMPLES:
        return _empty_pcoa_payload(
            df,
            prepared,
            "not_applicable_insufficient_data",
            inference_min_per_group,
            include_audit,
        )

    distance = squareform(pdist(X, metric="braycurtis"))
    if not np.isfinite(distance).all():
        raise ValueError("Bray-Curtis distance matrix contains non-finite values")
    distance_fingerprint = hashlib.sha256(
        np.ascontiguousarray(distance, dtype="<f8").tobytes()
    ).hexdigest()

    # 经典 PCoA：对平方距离矩阵做双中心化，再做特征分解。
    n = distance.shape[0]
    d2 = distance * distance
    row_means = d2.mean(axis=1)
    centered = -0.5 * (d2 - row_means[:, None] - row_means[None, :] + row_means.mean())
    all_values, all_vectors = np.linalg.eigh(centered)
    order = all_values.argsort()[::-1]
    all_values = all_values[order]
    all_vectors = all_vectors[:, order]
    negative = all_values < -1e-10
    negative_values = all_values[negative]
    positive = all_values > 1e-10
    values = all_values[positive]
    vectors = all_vectors[:, positive]
    negative_coordinates = all_vectors[:, negative] * np.sqrt(np.abs(negative_values))
    positive_coordinates = vectors * np.sqrt(values)

    coords = np.zeros((n, 2))
    total_positive = float(values.sum())
    explained = (values / total_positive).tolist() if len(values) else []
    variance = (explained + [0.0, 0.0])[:2]
    displayed_axis_count = min(2, len(values))
    if displayed_axis_count:
        coords[:, :displayed_axis_count] = positive_coordinates[:, :displayed_axis_count]

    points = [
        {
            "sample": str(sample),
            "group": str(group),
            "x": float(coords[i, 0]),
            "y": float(coords[i, 1]),
        }
        for i, (sample, group) in enumerate(zip(
            df.iloc[prepared["rowIndices"]]["Sample"],
            df.iloc[prepared["rowIndices"]]["Group"],
            strict=False,
        ))
    ]
    selected_df = df.iloc[prepared["rowIndices"]]
    group_counts = selected_df["Group"].astype(str).value_counts().to_dict()
    group_labels = selected_df["Group"].astype(str).to_numpy()
    dispersion_distances, clipped_distance_count = _permdisp_distances(
        positive_coordinates, negative_coordinates, group_labels,
    ) if len(values) else (np.zeros(n), 0)
    dispersion_rows = [
        {
            "sample": point["sample"], "group": point["group"],
            "distanceToGroupCentroid": float(dispersion_distances[index]),
            "distanceFingerprint": distance_fingerprint,
            "negativeAxisCorrection": True,
        }
        for index, point in enumerate(points)
    ] if len(values) else []
    inference_eligible = (
        len(group_counts) == 2
        and all(count >= inference_min_per_group for count in group_counts.values())
    )
    if inference_eligible:
        groups = group_labels
        permanova = _permanova(
            distance,
            groups,
            PCOA_PERMUTATIONS,
            PCOA_PERMANOVA_SEED,
        )
        permdisp = (
            _permdisp(
                positive_coordinates,
                negative_coordinates,
                groups,
                PCOA_PERMUTATIONS,
                PCOA_PERMDISP_SEED,
            )
            if len(values)
            else None
        )
        permanova["distanceFingerprint"] = distance_fingerprint
        permanova_status = (
            "computed_exploratory_unadjusted"
            if permanova.get("interpretable", True)
            else str(permanova.get("status") or "not_interpretable")
        )
        if permdisp is None:
            permdisp_status = "not_applicable_no_positive_pcoa_axes"
        else:
            permdisp["distanceFingerprint"] = distance_fingerprint
            permdisp["clippedDistanceCount"] = clipped_distance_count
            permdisp["clippedDistanceFraction"] = clipped_distance_count / n if n else 0.0
            permdisp_status = (
                "computed_exploratory_unadjusted"
                if permdisp.get("interpretable")
                else str(permdisp.get("status") or "not_interpretable")
            )
    elif len(group_counts) < 2:
        permanova = None
        permdisp = None
        permanova_status = "not_applicable_single_group"
        permdisp_status = "not_applicable_single_group"
    else:
        permanova = None
        permdisp = None
        permanova_status = "not_applicable_minimum_group_size"
        permdisp_status = "not_applicable_minimum_group_size"

    ellipses = _distribution_ellipses(points) if displayed_axis_count >= 2 else []
    return {
        "method": "PCoA",
        "methodVersion": ORDINATION_METHOD_VERSION,
        "distance": "Bray-Curtis",
        "distanceFingerprint": distance_fingerprint,
        "projectionStatus": "computed" if displayed_axis_count else "not_interpretable_no_positive_pcoa_axes",
        "ordinationDimensions": displayed_axis_count,
        "axisViews": _axis_views(points, positive_coordinates, explained, ellipses),
        "featureLabel": df.attrs.get("feature_label", FEATURE_META["taxonomy"]["label"]),
        "featureCount": len(ranked),
        "speciesCount": len(ranked),
        "variance": variance,
        "points": points if displayed_axis_count else [],
        "ellipses": ellipses,
        "permanova": permanova,
        "permanovaStatus": permanova_status,
        "permdisp": permdisp,
        "permdispStatus": permdisp_status,
        "inferenceMinimumPerGroup": inference_min_per_group,
        "featureSelection": prepared["filter"],
        "sampleFiltering": prepared["sampleFiltering"],
        "preprocessing": {
            "fullMatrixClosure": "total_sum_scaling_per_sample",
            "postFilterClosure": "total_sum_scaling_per_sample",
            "distance": PCOA_DISTANCE,
            "inputScale": df.attrs.get("abundance_scale", "unknown"),
            "sourceNormalization": df.attrs.get("normalization", "unknown"),
        },
        "inferenceContext": {
            "mode": "exploratory_unadjusted",
            "formalEligible": False,
            "stratifiedPermutations": False,
            "covariates": [],
            "inputScaleVerified": df.attrs.get("abundance_scale", "unknown") != "unknown",
            "interpretation": (
                "Exploratory cohort separation without study-stratified "
                "permutations or covariate adjustment."
            ),
        },
        "eigenDiagnostics": {
            "negativeEigenvalueCount": int(len(negative_values)),
            "negativeEigenvalueAbsoluteSum": float(np.abs(negative_values).sum()),
            "positiveEigenvalueSum": total_positive,
            "negativeEigenvalueAbsoluteRatio": float(np.abs(negative_values).sum() / total_positive) if total_positive else 0.0,
            "largestNegativeEigenvalueAbsoluteRatio": float(np.abs(negative_values).max() / values.max()) if len(negative_values) and len(values) else 0.0,
            "warningThreshold": PCOA_NEGATIVE_EIGEN_WARNING_RATIO,
            "interpretationStatus": (
                "not_interpretable_no_positive_eigenvalues"
                if not len(values)
                else "caution_negative_eigenvalues"
                if len(negative_values)
                and np.abs(negative_values).max() / values.max()
                > PCOA_NEGATIVE_EIGEN_WARNING_RATIO
                else "within_default_tolerance"
            ),
            "varianceBasis": "positive_eigenvalues",
        },
        "resources": {
            "filterAudit": [{key: value for key, value in row.items() if not key.startswith("_")} for row in prepared["auditRows"]],
            "dispersionDistances": dispersion_rows,
            "eigenDiagnostics": [
                {
                    "axis": f"Axis {index + 1}",
                    "eigenvalue": float(value),
                    "sign": "positive",
                    "positiveExplainedVarianceRatio": explained[index],
                }
                for index, value in enumerate(values)
            ] + [
                {
                    "axis": f"Negative axis {index + 1}", "eigenvalue": float(value),
                    "sign": "negative", "positiveExplainedVarianceRatio": 0.0,
                }
                for index, value in enumerate(negative_values)
            ],
        },
        **({"_auditRows": prepared["auditRows"]} if include_audit else {}),
    }
