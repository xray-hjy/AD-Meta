from __future__ import annotations

import math
from dataclasses import dataclass
from functools import lru_cache
from threading import Lock

import numpy as np

from app.core.database import connect
from app.domain.joint import Feature, Sample
from app.services.analysis_projection_service import (
    AnalysisArtifactNotFound,
    _artifact_samples,
    _resolve_artifact,
    _resolve_run,
)
from app.services.analysis_run_presentation import PRESENTATION_PATH, PresentationCatalog
from app.services.chart_projection_service import RevisionMatrixSnapshot, _revision_matrix
from app.services.cohort_repository import decode

ARTIFACT_KEYS = {"species": "species-abundance-matrix", "ko": "ko-abundance-matrix"}
SOURCE_FORMATS = {"species": "metaphlan4_taxonomy", "ko": "diting_ko"}
METHODS = {
    "correlation": "Spearman 秩相关，按当前配对样本范围计算。组内相关在 AD 和 NC 各自重新排序。",
    "adjusted": "按完整记录重新计算丰度秩，控制分组、批次、年龄和性别后计算秩残差相关。",
    "ordination": "物种相对丰度开平方，KO 归一化丰度取 log(1+x)，分别做中心化 PCA。",
    "alignment": "对共有样本的两个 PCA 平面做正交 Procrustes 对齐，允许旋转与镜像。",
}


class JointUnavailable(ValueError):
    pass


class JointSelectionError(ValueError):
    pass


@dataclass(frozen=True)
class Layer:
    values: np.ndarray
    features: tuple[Feature, ...]
    index: dict[str, int]


@dataclass(frozen=True)
class JointSnapshot:
    run_key: str
    run_name: str
    cohort_key: str
    cohort_name: str
    samples: tuple[Sample, ...]
    species: Layer
    ko: Layer
    sources: dict
    coverage: dict[str, int]
    covariate_source: dict[str, str]


def _matrix_sample_ids(matrix: RevisionMatrixSnapshot, members: list[dict]) -> dict[str, tuple[int, str]]:
    by_code = {code: (sample_id, group) for sample_id, (code, group) in matrix.sample_by_id.items()}
    if len(by_code) != len(matrix.sample_by_id) or not matrix.matrix.index.is_unique:
        raise JointUnavailable("丰度矩阵含重复样本。")

    registered = {}
    for member in members:
        code, group = member["sample_code"], member["phenotype"]
        sample = by_code.get(code)
        if code in registered or sample is None or sample[0] not in matrix.matrix.index or sample[1] != group:
            raise JointUnavailable("分析版本的样本登记与丰度矩阵不一致。")
        if group not in ("AD", "NC"):
            raise JointUnavailable("配对样本分组必须为 AD 或 NC。")
        registered[code] = sample
    return registered


def _layer(matrix: RevisionMatrixSnapshot, samples: list[int], *, species: bool) -> Layer:
    def display_name(taxon: str) -> str:
        return taxon.rsplit("|", maxsplit=1)[-1].removeprefix("s__").replace("_", " ")

    ids = matrix.feature_ids or matrix.features
    features = tuple(Feature(id=feature_id, name=display_name(label) if species else label)
                     for feature_id, label in zip(ids, matrix.features, strict=True))
    index = {feature.id: i for i, feature in enumerate(features)}
    if len(index) != len(features):
        raise JointUnavailable("丰度矩阵含重复特征编号。")
    values = matrix.matrix.loc[samples, list(matrix.features)].to_numpy(dtype=float, copy=True)
    if not np.all(np.isfinite(values)) or np.any(values < 0):
        raise JointUnavailable("丰度矩阵包含无效值。")
    values.setflags(write=False)
    return Layer(values, features, index)


def _cohort_metadata(conn, run_key: str, sources: dict, identity: tuple[str, str]):
    rows = conn.execute(
        """
        SELECT c.cohort_key, c.name, r.release_key, r.community_json, r.artifacts_json
        FROM cohorts c JOIN cohort_releases r ON r.cohort_key = c.cohort_key
        WHERE c.project_accession = ? AND c.study_accession = ?
        ORDER BY r.created_at, r.release_key
        """,
        identity,
    ).fetchall()
    for row in rows:
        community = decode(row["community_json"]) or {}
        if not all(
            dict(community.get(kind) or {}) == {"runKey": run_key, **{
                key: source[key] for key in ("artifactKey", "datasetSlug", "revision")
            }}
            for kind, source in sources.items()
        ):
            continue
        revision = (decode(row["artifacts_json"]) or {}).get("samples")
        if revision is None:
            continue
        payloads = conn.execute(
            """
            SELECT record_key, payload_json FROM cohort_artifact_records
            WHERE artifact_revision = ? AND record_kind = 'samples'
            """,
            (revision,),
        ).fetchall()
        if payloads:
            return row["cohort_key"], row["name"], {
                "release": row["release_key"], "revision": revision,
            }, {record["record_key"]: decode(record["payload_json"]) for record in payloads}
    raise JointUnavailable("该分析版本缺少与双层矩阵对应的队列和样本登记。")


def _sample(code: str, group: str, metadata: dict) -> Sample:
    if metadata.get("disease") not in (None, "", group):
        raise JointUnavailable("队列样本登记与丰度矩阵的分组不一致。")
    raw_age = metadata.get("age")
    age = float(raw_age) if raw_age is not None else None
    return Sample(
        sampleCode=code,
        group=group,
        age=age if age is not None and math.isfinite(age) else None,
        batch=str(metadata["batch"]) if metadata.get("batch") not in (None, "") else None,
        sex=str(metadata["gender"]) if metadata.get("gender") not in (None, "") else None,
    )


def _published_sources(artifacts: dict):
    sources = {}
    identities = []
    for kind, artifact in artifacts.items():
        source = (decode(artifact["metadata_json"]) or {}).get("source", {})
        if (source.get("preprocessing") or {}).get("format") != SOURCE_FORMATS[kind]:
            raise JointUnavailable("该版本未发布配对的 MetaPhlAn 4 物种和 DiTing KO 结果。")
        identities.append((source.get("projectAccession"), source.get("studyAccession")))
        sources[kind] = {
            "artifactKey": artifact["artifact_key"], "datasetSlug": artifact["dataset_slug"],
            "revision": artifact["revision_key"], "abundanceScale": artifact["abundance_scale"],
            "normalization": artifact["normalization"],
        }
    if identities[0] != identities[1] or not all(identities[0]):
        raise JointUnavailable("物种和 KO 矩阵的队列来源不一致。")
    return sources, identities[0]


@lru_cache(maxsize=4)
def _load_snapshot(run_key: str, run_name: str | None) -> JointSnapshot:
    # Published artifacts and the originating cohort sample release are immutable.
    with connect() as conn:
        run = _resolve_run(conn, run_key)
        try:
            artifacts = {kind: _resolve_artifact(conn, run["id"], key) for kind, key in ARTIFACT_KEYS.items()}
        except AnalysisArtifactNotFound as exc:
            raise JointUnavailable("该版本缺少物种或 KO 丰度矩阵。") from exc
        members = {kind: _artifact_samples(conn, run["id"], artifact["id"])
                   for kind, artifact in artifacts.items()}
        sources, identity = _published_sources(artifacts)
        cohort_key, cohort_name, covariate_source, registry = _cohort_metadata(conn, run_key, sources, identity)

    matrices = {kind: _revision_matrix(artifact) for kind, artifact in artifacts.items()}
    labels = {kind: _matrix_sample_ids(matrix, members[kind]) for kind, matrix in matrices.items()}
    paired = sorted(labels["species"].keys() & labels["ko"].keys())
    if not paired:
        raise JointUnavailable("两个丰度矩阵没有可配对的样本。")
    samples = []
    for code in paired:
        _, group = labels["species"][code]
        if group != labels["ko"][code][1]:
            raise JointUnavailable("同一配对样本在两个矩阵中的分组不一致。")
        samples.append(_sample(code, group, registry.get(code, {})))
    return JointSnapshot(
        run_key=run_key,
        run_name=run_name or run["name"],
        cohort_key=cohort_key,
        cohort_name=cohort_name,
        samples=tuple(samples),
        species=_layer(matrices["species"], [labels["species"][code][0] for code in paired], species=True),
        ko=_layer(matrices["ko"], [labels["ko"][code][0] for code in paired], species=False),
        sources=sources,
        coverage={"species": len(labels["species"]), "ko": len(labels["ko"]), "paired": len(paired)},
        covariate_source=covariate_source,
    )


_snapshot_lock = Lock()


def load_snapshot(run_key: str | None = None) -> JointSnapshot:
    catalog = PresentationCatalog.model_validate_json(PRESENTATION_PATH.read_text(encoding="utf-8"))
    if run_key is None:
        run_key = next((key for key, item in catalog.runs.items() if item.isDefault), None)
        if run_key is None:
            raise JointUnavailable("当前未设置可用的联合分析版本。")
    presentation = catalog.runs.get(run_key)
    if presentation is not None and presentation.versionStatus == "historical":
        raise JointUnavailable("历史分析版本未发布物种与 KO 联合分析。")
    with _snapshot_lock:
        return _load_snapshot(run_key, presentation.name if presentation else None)
