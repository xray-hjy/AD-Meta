from functools import lru_cache
from threading import Lock

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.domain.joint import (
    AssociationTestResult,
    Context,
    JointScope,
    MatrixCorrelationOverviewResult,
    MatrixRankedRequest,
    MatrixRankedResult,
    MatrixRasterRequest,
    MatrixRequest,
    MatrixResult,
    MatrixSlopePreviewRequest,
    MatrixSlopePreviewResult,
    OrdinationResult,
    PairRequest,
    PairResult,
    RankingRequest,
    RankingResult,
    SampleFeaturesResult,
)
from app.services import joint_analysis_service as service
from app.services.analysis_projection_service import AnalysisRunNotFound
from app.services.joint_association_tests import association_tests
from app.services.joint_sources import JointSelectionError, JointUnavailable, load_snapshot

router = APIRouter(prefix="/api/joint", tags=["joint"])
_association_tests_lock = Lock()
_matrix_rank_lock = Lock()


def _snapshot(run_key):
    try:
        return load_snapshot(run_key)
    except AnalysisRunNotFound as exc:
        raise HTTPException(status_code=404, detail="未找到指定分析版本。") from exc
    except JointUnavailable as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("", response_model=Context)
def joint_context(runKey: str | None = Query(default=None, min_length=1, max_length=160)):
    return service.context(_snapshot(runKey))


@router.get("/{run_key}/sample-features", response_model=SampleFeaturesResult)
def joint_sample_features(run_key: str, sampleCode: str = Query(min_length=1, max_length=300)):
    try:
        return service.sample_features(_snapshot(run_key), sampleCode)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@lru_cache(maxsize=4)
def _run_association_tests(run_key: str):
    return association_tests(_snapshot(run_key))


@router.get("/{run_key}/association-tests", response_model=AssociationTestResult)
def joint_association_tests(run_key: str):
    # The test family and sample release are fixed for each published run.
    with _association_tests_lock:
        return _run_association_tests(run_key)


@router.post("/{run_key}/matrix", response_model=MatrixResult)
def joint_matrix(run_key: str, request: MatrixRequest):
    try:
        return service.matrix(_snapshot(run_key), request)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{run_key}/matrix-raster", response_class=StreamingResponse,
             responses={200: {"content": {"application/octet-stream": {}}}})
def joint_matrix_raster(run_key: str, request: MatrixRasterRequest):
    try:
        chunks = service.matrix_raster(_snapshot(run_key), request)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return StreamingResponse(chunks, media_type="application/octet-stream",
                             headers={"Content-Length": str(len(request.speciesIds) * len(request.koIds) * 2)})


@lru_cache(maxsize=2)
def _matrix_rank_order(run_key, species_ids, ko_ids, sample_codes, metric):
    request = MatrixRasterRequest(speciesIds=list(species_ids), koIds=list(ko_ids),
                                  sampleCodes=list(sample_codes), metric=metric)
    return service.matrix_rank_order(_snapshot(run_key), request)


@lru_cache(maxsize=2)
def _matrix_correlation_codes(run_key, species_ids, ko_ids, sample_codes):
    request = MatrixSlopePreviewRequest(speciesIds=list(species_ids), koIds=list(ko_ids), sampleCodes=list(sample_codes))
    ranking = _matrix_rank_order(run_key, species_ids, ko_ids, sample_codes, request.metric)
    return service.matrix_correlation_codes(_snapshot(run_key), request, ranking)


def _ranking_scope(run_key: str, request: MatrixRasterRequest):
    return run_key, tuple(request.speciesIds), tuple(request.koIds), tuple(sorted(request.sampleCodes))


def _cached_rank_order(run_key: str, request: MatrixRasterRequest):
    with _matrix_rank_lock:
        return _matrix_rank_order(*_ranking_scope(run_key, request), request.metric)


def _cached_correlation_ranking(run_key: str, request: MatrixRasterRequest):
    scope = _ranking_scope(run_key, request)
    with _matrix_rank_lock:
        ranking = _matrix_rank_order(*scope, request.metric)
        return ranking, _matrix_correlation_codes(*scope)


@router.post("/{run_key}/matrix-ranked", response_model=MatrixRankedResult)
def joint_matrix_ranked(run_key: str, request: MatrixRankedRequest):
    try:
        snapshot = _snapshot(run_key)
        if request.correlationBin is not None:
            ranking, codes = _cached_correlation_ranking(run_key, request)
            return service.matrix_ranked(snapshot, request, ranking, codes)
        ranking = _cached_rank_order(run_key, request)
        return service.matrix_ranked(snapshot, request, ranking)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{run_key}/matrix-slope-preview", response_model=MatrixSlopePreviewResult)
def joint_matrix_slope_preview(run_key: str, request: MatrixSlopePreviewRequest):
    try:
        snapshot = _snapshot(run_key)
        return service.matrix_slope_preview(snapshot, request, _cached_rank_order(run_key, request))
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{run_key}/matrix-correlation-overview", response_model=MatrixCorrelationOverviewResult)
def joint_matrix_correlation_overview(run_key: str, request: MatrixSlopePreviewRequest):
    try:
        _, codes = _cached_correlation_ranking(run_key, request)
        return service.matrix_correlation_overview(codes)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{run_key}/pair", response_model=PairResult)
def joint_pair(run_key: str, request: PairRequest):
    try:
        return service.pair(_snapshot(run_key), request)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{run_key}/ranking", response_model=RankingResult)
def joint_ranking(run_key: str, request: RankingRequest):
    try:
        return service.ranking(_snapshot(run_key), request)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{run_key}/ordination", response_model=OrdinationResult)
def joint_ordination(run_key: str, request: JointScope):
    try:
        return service.ordination(_snapshot(run_key), request.sampleCodes)
    except JointSelectionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
