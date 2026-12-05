from dataclasses import replace

import numpy as np
import pandas as pd
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import joint
from app.domain.joint import (
    Feature,
    MatrixRankedRequest,
    MatrixRasterRequest,
    MatrixRequest,
    PairRequest,
    RankingRequest,
    Sample,
)
from app.services import joint_analysis_service as service
from app.services.chart_projection_service import RevisionMatrixSnapshot
from app.services.joint_association_tests import _permutation_exceedances, association_tests
from app.services.joint_sources import (
    JointSnapshot,
    JointUnavailable,
    Layer,
    _layer,
    _matrix_sample_ids,
    load_snapshot,
)


@pytest.fixture
def snapshot():
    trend = np.arange(1, 13, dtype=float)
    rare = (trend == 12).astype(float)
    species = ["species-1", "species-2", "species-3"]
    kos = ["K00001", "K00002", "K00003"]
    source = {"artifactKey": "test", "datasetSlug": "test", "revision": "test",
              "abundanceScale": "test", "normalization": "test"}
    return JointSnapshot(
        run_key="current",
        run_name="Current",
        cohort_key="cohort",
        cohort_name="Cohort",
        samples=tuple(
            Sample(sampleCode=f"CRR{i:02}", group="AD" if i < 6 else "NC",
                   batch=str(i % 2), age=60 + (i % 3), sex="F" if i % 4 < 2 else "M")
            for i in range(12)
        ),
        species=Layer(np.column_stack([trend, rare, (trend % 4) + 1]),
                      tuple(Feature(id=key, name=key) for key in species),
                      {key: i for i, key in enumerate(species)}),
        ko=Layer(np.column_stack([trend[::-1], rare, (trend % 3) + 1]),
                 tuple(Feature(id=key, name=key) for key in kos),
                 {key: i for i, key in enumerate(kos)}),
        sources={"species": source, "ko": source},
        coverage={"species": 12, "ko": 12, "paired": 12},
        covariate_source={"release": "test", "revision": "test"},
    )


def test_layer_resolves_revision_local_keys_and_validates_groups():
    matrix = RevisionMatrixSnapshot(
        matrix=pd.DataFrame({"Kingdom|s__Alpha_beta": [0.7, 0.3]}, index=[8, 19]),
        sample_by_id={8: ("CRR100", "NC"), 19: ("CRR200", "AD")},
        features=("Kingdom|s__Alpha_beta",),
        feature_ids=("species-1",),
    )
    members = [
        {"sample_code": "CRR200", "phenotype": "AD"},
        {"sample_code": "CRR100", "phenotype": "NC"},
    ]
    keys = _matrix_sample_ids(matrix, members)
    values = _layer(matrix, [keys["CRR200"][0], keys["CRR100"][0]], species=True)
    assert values.features[0].name == "Alpha beta"
    assert values.values[:, 0].tolist() == [0.3, 0.7]
    assert not values.values.flags.writeable
    members[0]["phenotype"] = "NC"
    with pytest.raises(JointUnavailable, match="不一致"):
        _matrix_sample_ids(matrix, members)


def test_effects_agree_across_matrix_pair_and_rankings(snapshot):
    matrix = service.matrix(snapshot, MatrixRequest(
        speciesIds=["species-1", "species-2"], koIds=["K00001", "K00002"],
    ))
    pair = service.pair(snapshot, PairRequest(speciesId="species-1", koId="K00001"))
    metrics = ("overall", "ad", "nc", "adjusted")
    for metric in metrics:
        assert pair[metric] == pytest.approx(-1)
        assert matrix["cells"][0][metric] == pytest.approx(pair[metric])
        assert matrix["cells"][3][metric] is None
    assert pair["detection"] == {"both": 12, "speciesOnly": 0, "koOnly": 0, "neither": 0}

    forward = service.ranking(snapshot, RankingRequest(axis="species", id="species-1", limit=2))
    reverse = service.ranking(snapshot, RankingRequest(axis="ko", id="K00001", limit=2))
    assert forward["total"] == reverse["total"] == 3
    assert forward["items"][0]["id"] == "K00001"
    assert reverse["items"][0]["id"] == "species-1"
    assert forward["items"][0]["adjusted"] == pytest.approx(reverse["items"][0]["adjusted"])
    assert service.ranking(snapshot, RankingRequest(axis="ko", id="K00001", query="missing"))["items"] == []


@pytest.mark.parametrize("metric", ["overall", "ad", "nc", "adjusted", "groupDifference"])
def test_heatmap_raster_matches_matrix_cells(snapshot, metric):
    axes = {"speciesIds": ["species-3", "species-2", "species-1"], "koIds": ["K00003", "K00001"]}
    cells = service.matrix(snapshot, MatrixRequest(**axes))["cells"]
    chunks = service.matrix_raster(snapshot, MatrixRasterRequest(metric=metric, **axes))
    raster = np.frombuffer(b"".join(chunks), dtype="<i2")
    expected = [service.RASTER_MISSING if cell[metric] is None else round(cell[metric] * 10_000) for cell in cells]
    assert raster.tolist() == expected


@pytest.mark.parametrize("metric", ["overall", "ad", "nc", "adjusted", "groupDifference"])
def test_ranked_matrix_pages_match_the_complete_reference(snapshot, metric):
    axes = {"speciesIds": ["species-3", "species-2", "species-1"], "koIds": ["K00003", "K00002", "K00001"]}
    reference = service.matrix(snapshot, MatrixRequest(**axes))["cells"]
    expected = sorted((cell for cell in reference if cell[metric] is not None),
                      key=lambda cell: (-round(abs(cell[metric]), 12), -cell["coDetected"]))
    request = MatrixRankedRequest(metric=metric, limit=2, **axes)
    order = service.matrix_rank_order(snapshot, request)
    first = service.matrix_ranked(snapshot, request, order)
    second = service.matrix_ranked(snapshot, request.model_copy(update={"offset": 2}), order)
    assert first["candidateCount"] == 9
    assert first["estimableCount"] == len(expected)
    assert second["offset"] == 2
    for actual, match in zip(first["cells"] + second["cells"], expected[:4], strict=True):
        assert (actual["speciesId"], actual["koId"], actual["coDetected"]) == (
            match["speciesId"], match["koId"], match["coDetected"],
        )
        assert actual[metric] == pytest.approx(match[metric])


def test_ranked_matrix_route_can_find_best_pair_beyond_the_first_100(snapshot, monkeypatch):
    values = np.column_stack([np.tile(snapshot.species.values[:, 2, None], (1, 100)), snapshot.species.values[:, 0]])
    ids = [f"all-{i}" for i in range(101)]
    species = Layer(values, tuple(Feature(id=key, name=key) for key in ids), {key: i for i, key in enumerate(ids)})
    monkeypatch.setattr(joint, "_snapshot", lambda _: replace(snapshot, species=species))
    app = FastAPI()
    app.include_router(joint.router)
    response = TestClient(app).post("/api/joint/test-full-ranked/matrix-ranked", json={
        "speciesIds": ids, "koIds": ["K00001"], "metric": "overall", "limit": 1,
    })
    assert response.status_code == 200
    payload = response.json()
    assert payload["candidateCount"] == payload["estimableCount"] == 101
    assert payload["cells"][0]["speciesId"] == ids[-1]


def test_ranked_matrix_viewport_switches_from_density_to_the_same_ranked_rows(snapshot):
    request = MatrixRankedRequest(speciesIds=["species-1", "species-3"], koIds=["K00001", "K00003"],
                                  metric="overall", limit=2, span=0)
    order = service.matrix_rank_order(snapshot, request)
    overview = service.matrix_ranked(snapshot, request, order)
    assert overview["span"] == overview["estimableCount"] == 4
    assert len(overview["cells"]) == 0
    counts = np.asarray(overview["density"]["counts"]).reshape(4, 96)
    assert counts.sum(axis=1).tolist() == [1, 1, 1, 1]
    assert counts[0, 0] == 1  # strongest pair is the perfect negative correlation
    detail = service.matrix_ranked(snapshot, request.model_copy(update={"span": 2, "offset": 1}), order)
    assert detail["offset"] == 1
    assert detail["span"] == 2
    assert detail["density"] is None
    assert detail["cells"] == service.matrix_ranked(
        snapshot, request.model_copy(update={"span": None, "offset": 1}), order,
    )["cells"]


def test_slope_preview_uses_actual_pairs_from_the_full_ranking(snapshot, monkeypatch):
    ids = [f"preview-species-{i}" for i in range(19)]
    values = snapshot.species.values[:, [0 if i % 2 == 0 else 2 for i in range(len(ids))]]
    species = Layer(values, tuple(Feature(id=key, name=key) for key in ids), {key: i for i, key in enumerate(ids)})
    monkeypatch.setattr(joint, "_snapshot", lambda _: replace(snapshot, species=species))
    app = FastAPI()
    app.include_router(joint.router)
    client = TestClient(app)
    path = "/api/joint/test-slope-preview"
    scope = {"speciesIds": ids, "koIds": ["K00001", "K00003"], "metric": "groupDifference"}
    response = client.post(f"{path}/matrix-slope-preview", json=scope)
    assert response.status_code == 200
    preview = response.json()
    assert set(preview) == {"estimableCount", "pairs"}
    assert preview["estimableCount"] == 38
    assert [row["rank"] for row in preview["pairs"]] == [2, 5, 9, 13, 17, 21, 24, 28, 32, 36]

    result = client.post(f"{path}/matrix-ranked", json={**scope, "limit": 38}).json()
    for line in preview["pairs"]:
        cell = result["cells"][line["rank"] - 1]
        assert (line["speciesId"], line["koId"]) == (cell["speciesId"], cell["koId"])
        assert (line["ad"], line["nc"]) == pytest.approx((cell["ad"], cell["nc"]))

    empty = client.post(f"{path}/matrix-slope-preview", json={
        **scope, "sampleCodes": [sample.sampleCode for sample in snapshot.samples if sample.group == "AD"],
    })
    assert empty.status_code == 200
    assert empty.json() == {"estimableCount": 0, "pairs": []}


def test_correlation_overview_counts_every_estimable_pair_and_links_its_first_rank(snapshot, monkeypatch):
    ko_values = snapshot.ko.values.copy()
    ko_values[:6, 0] = snapshot.species.values[:6, 0]
    species_values = snapshot.species.values.copy()
    species_values[:, 2] = species_values[:, 0]  # tied pair in the same AD/NC bin
    snapshot = replace(snapshot, species=replace(snapshot.species, values=species_values),
                       ko=replace(snapshot.ko, values=ko_values))
    monkeypatch.setattr(joint, "_snapshot", lambda _: snapshot)
    monkeypatch.setattr(service, "CORRELATION_OVERVIEW_BLOCK_CELLS", 3)
    app = FastAPI()
    app.include_router(joint.router)
    client = TestClient(app)
    path = "/api/joint/test-correlation-overview"
    scope = {"speciesIds": ["species-3", "species-2", "species-1"], "koIds": ["K00003", "K00002", "K00001"],
             "sampleCodes": [sample.sampleCode for sample in reversed(snapshot.samples)][1:-1]}
    response = client.post(f"{path}/matrix-correlation-overview", json=scope)
    assert response.status_code == 200
    overview = response.json()
    divisions = overview["bins"]
    assert divisions == 48

    ranked = client.post(f"{path}/matrix-ranked", json={**scope, "metric": "groupDifference", "limit": 9}).json()
    expected = {}
    for rank, pair in enumerate(ranked["cells"], start=1):
        cell_key = tuple(min(divisions - 1, int((round(pair[group], 13) + 1) * divisions / 2))
                         for group in ("ad", "nc"))
        cell = expected.setdefault(cell_key, {"adBin": cell_key[0], "ncBin": cell_key[1], "count": 0, "firstRank": rank})
        cell["count"] += 1
    assert overview["estimableCount"] == ranked["estimableCount"] == 4
    assert overview["cells"] == [expected[key] for key in sorted(expected)]
    assert expected[47, 0] == {"adBin": 47, "ncBin": 0, "count": 2, "firstRank": 1}
    assert sum(cell["count"] for cell in overview["cells"]) == 4

    empty = client.post(f"{path}/matrix-correlation-overview", json={
        **scope, "sampleCodes": [sample.sampleCode for sample in snapshot.samples if sample.group == "AD"],
    })
    assert empty.status_code == 200
    assert empty.json() == {"estimableCount": 0, "bins": 48, "cells": []}


def test_ranked_correlation_bin_preserves_order_between_overlapping_windows(snapshot, monkeypatch):
    ids = [f"bin-species-{i}" for i in range(7)]
    trend = snapshot.species.values[:, 0]
    values = np.column_stack([trend + offset for offset in [-1, 0, 0, -1, 0, 0]] + [snapshot.species.values[:, 2]])
    species = Layer(values, tuple(Feature(id=key, name=key) for key in ids), {key: i for i, key in enumerate(ids)})
    ko_values = snapshot.ko.values.copy()
    ko_values[:6, 0] = trend[:6]
    snapshot = replace(snapshot, species=species, ko=replace(snapshot.ko, values=ko_values))
    monkeypatch.setattr(joint, "_snapshot", lambda _: snapshot)
    build_codes = service.matrix_correlation_codes
    code_builds = []

    def track_codes(*args):
        code_builds.append(True)
        return build_codes(*args)

    monkeypatch.setattr(service, "matrix_correlation_codes", track_codes)
    app = FastAPI()
    app.include_router(joint.router)
    client = TestClient(app)
    path = "/api/joint/test-ranked-correlation-bin"
    scope = {"speciesIds": ids, "koIds": ["K00001", "K00003"], "metric": "groupDifference"}
    correlation_bin = {"adBin": 47, "ncBin": 0}
    overview = client.post(f"{path}/matrix-correlation-overview", json=scope).json()
    count = next(cell["count"] for cell in overview["cells"] if (cell["adBin"], cell["ncBin"]) == (47, 0))
    assert count == 6
    full = client.post(f"{path}/matrix-ranked", json={**scope, "limit": 14}).json()
    expected = [pair for pair in full["cells"] if np.isclose(pair["ad"], 1) and np.isclose(pair["nc"], -1)]
    request = {**scope, "correlationBin": correlation_bin, "span": 3}
    first = client.post(f"{path}/matrix-ranked", json=request).json()
    second = client.post(f"{path}/matrix-ranked", json={**request, "offset": 2}).json()
    assert first["candidateCount"] == second["candidateCount"] == 14
    assert first["estimableCount"] == second["estimableCount"] == count
    assert first["offset"] == 0 and second["offset"] == 2
    assert first["span"] == second["span"] == 3
    assert [row["speciesId"] for row in first["cells"]] == [row["speciesId"] for row in expected[:3]]
    assert [row["speciesId"] for row in second["cells"]] == [row["speciesId"] for row in expected[2:5]]
    empty = client.post(f"{path}/matrix-ranked", json={**request, "correlationBin": {"adBin": 0, "ncBin": 47}}).json()
    assert empty["estimableCount"] == empty["span"] == 0 and empty["cells"] == []
    assert len(code_builds) == 1
    for invalid in [{"metric": "ad"}, {"correlationBin": {"adBin": 48, "ncBin": 0}},
                    {"correlationBin": {"adBin": 47, "ncBin": -1}}, {"correlationBin": {"adBin": 0.5, "ncBin": 0}}]:
        assert client.post(f"{path}/matrix-ranked", json={**request, **invalid}).status_code == 422


def test_ordination_pairs_samples_and_handles_degenerate_scope(snapshot):
    result = service.ordination(snapshot, ["CRR11", "CRR00", "CRR01", "CRR07"])
    codes = ["CRR00", "CRR01", "CRR07", "CRR11"]
    for key in ("species", "ko"):
        assert [point["sampleCode"] for point in result[key]["points"]] == codes
        assert sum(result[key]["explainedVariance"]) <= 1 + 1e-12
    assert [point["sampleCode"] for point in result["alignedKo"]] == codes
    assert 0 <= result["alignment"] <= 1
    single = service.ordination(snapshot, ["CRR01"])
    assert single["ko"]["explainedVariance"] == [0, 0]
    assert single["alignment"] is None


def test_group_difference_and_joint_detection_filter(snapshot):
    values = snapshot.ko.values.copy()
    values[:6, 0] = np.arange(1, 7)
    snapshot = replace(snapshot, ko=replace(snapshot.ko, values=values))
    pair = service.pair(snapshot, PairRequest(speciesId="species-1", koId="K00001"))
    assert pair["groupDifference"] == pytest.approx(2)
    assert pair["diagnostics"]["unknownBatchCount"] == 0
    assert [row["sampleCount"] for row in pair["diagnostics"]["leaveOneBatchOut"]] == [6, 6]
    assert [row["groupCounts"] for row in pair["diagnostics"]["withinBatch"]] == [{"AD": 3, "NC": 3}] * 2
    assert all(row["groupDifference"] is None for row in pair["diagnostics"]["leaveOneBatchOut"])
    ranked = service.ranking(snapshot, RankingRequest(
        axis="species", id="species-1", metric="groupDifference", minCoDetected=6,
    ))
    assert ranked["total"] == 2
    assert ranked["items"][0]["koId"] == "K00001"
    assert ranked["items"][0]["coDetected"] == 12
    assert ranked["items"][0]["groupDifference"] == pytest.approx(2)


def test_zero_sensitivity_preserves_samples_and_missing_batch_counts(snapshot):
    values = snapshot.ko.values.copy()
    values[0, 1] = 1
    snapshot = replace(snapshot, ko=replace(snapshot.ko, values=values),
                       samples=(snapshot.samples[0].model_copy(update={"batch": None}), *snapshot.samples[1:]))
    pair = service.pair(snapshot, PairRequest(speciesId="species-2", koId="K00002"))
    diagnostics = pair["diagnostics"]
    assert diagnostics["removeDoubleZeros"]["sampleCount"] == 2
    assert diagnostics["bothDetectedOnly"]["sampleCount"] == 1
    assert diagnostics["bothDetectedOnly"]["overall"] is None
    assert diagnostics["unknownBatchCount"] == 1
    assert sum(row["omittedSampleCount"] for row in diagnostics["leaveOneBatchOut"]) == 11


def test_routes_reject_unknown_and_duplicate_scope_samples(monkeypatch, snapshot):
    monkeypatch.setattr(joint, "load_snapshot", lambda _key: snapshot)
    app = FastAPI()
    app.include_router(joint.router)
    client = TestClient(app)
    assert client.get("/api/joint").json()["groupCounts"] == {"AD": 6, "NC": 6}
    response = client.post("/api/joint/current/pair", json={"speciesId": "species-1", "koId": "K00001"})
    assert response.status_code == 200
    assert response.json()["adjustedSampleCount"] == 12
    for codes in (["missing"], ["CRR00", "CRR00"]):
        response = client.post("/api/joint/current/ordination", json={"sampleCodes": codes})
        assert response.status_code == 422


def test_sample_features_route_lists_only_detected_features_in_abundance_order(monkeypatch, snapshot):
    monkeypatch.setattr(joint, "load_snapshot", lambda _key: snapshot)
    app = FastAPI()
    app.include_router(joint.router)
    client = TestClient(app)
    endpoint = "/api/joint/current/sample-features"

    response = client.get(endpoint, params={"sampleCode": "CRR00"})
    assert response.status_code == 200
    result = response.json()
    assert result["runKey"] == "current"
    assert result["sample"] == snapshot.samples[0].model_dump()
    assert [(row["id"], row["abundance"]) for row in result["species"]] == [
        ("species-3", 2.0), ("species-1", 1.0),
    ]
    assert [(row["id"], row["abundance"]) for row in result["kos"]] == [
        ("K00001", 12.0), ("K00003", 2.0),
    ]

    assert client.get(endpoint, params={"sampleCode": "missing"}).status_code == 422


def test_historical_versions_do_not_fall_back_to_current():
    with pytest.raises(JointUnavailable, match="历史分析版本"):
        load_snapshot("ad-nc-community-crr-only-2026-09")


def test_association_test_conditions_on_strata_and_preserves_the_family(snapshot):
    samples = tuple(sample.model_copy(update={"sex": "F", "age": 65}) for sample in snapshot.samples)
    samples = (*samples[:-1], samples[-1].model_copy(update={"age": None}))
    snapshot = replace(snapshot, samples=samples)
    result = association_tests(snapshot, permutations=199, seed=1)
    assert result == association_tests(snapshot, permutations=199, seed=1)
    assert result["familySize"] == len(result["rows"]) == 9
    assert result["testedCount"] == 4
    assert result["sampleCount"] == 11
    assert result["missingCovariateCount"] == 1
    assert result["stratumCount"] == 4
    strongest = result["rows"][0]
    assert strongest["coefficient"] == pytest.approx(-1)
    assert strongest["pValue"] == pytest.approx((strongest["exceedances"] + 1) / 200)
    assert strongest["qValue"] > strongest["pValue"]
    assert result["rows"][-1]["qValue"] is None


def test_association_test_when_all_strata_are_singletons(snapshot):
    samples = tuple(sample.model_copy(update={"batch": str(i)}) for i, sample in enumerate(snapshot.samples))
    result = association_tests(replace(snapshot, samples=samples), permutations=9)
    assert result["sampleCount"] == 0
    assert result["singletonCount"] == 12
    assert result["testedCount"] == result["passedCount"] == 0
    assert all(row["pValue"] is None for row in result["rows"])


def test_permutation_exceedances_preserve_stratum_means():
    # Values vary between strata only. Every permitted permutation leaves them unchanged.
    left = np.array([[1.], [1.], [3.], [3.]])
    right = np.hstack((left, -left))
    observed = left.T @ right
    counts = _permutation_exceedances(left, right, [0, 2, 4], observed, permutations=129, seed=1)
    np.testing.assert_array_equal(counts, [[129, 129]])


def test_association_test_route_returns_fixed_family(monkeypatch, snapshot):
    monkeypatch.setattr(joint, "load_snapshot", lambda _key: snapshot)
    monkeypatch.setattr(joint, "association_tests", lambda source: association_tests(source, permutations=9))
    app = FastAPI()
    app.include_router(joint.router)
    try:
        response = TestClient(app).get("/api/joint/current/association-tests")
        assert response.status_code == 200, response.text
        assert response.json()["familySize"] == 9
    finally:
        joint._run_association_tests.cache_clear()
