from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Group = Literal["AD", "NC"]
Axis = Literal["species", "ko"]
Metric = Literal["overall", "ad", "nc", "adjusted", "groupDifference"]
Identifier = Annotated[str, Field(min_length=1, max_length=300)]
CORRELATION_OVERVIEW_BINS = 48


class JointScope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sampleCodes: list[Identifier] = Field(default_factory=list, max_length=500)


class MatrixRequest(JointScope):
    speciesIds: list[Identifier] = Field(min_length=1, max_length=100)
    koIds: list[Identifier] = Field(min_length=1, max_length=100)


class MatrixRasterRequest(JointScope):
    speciesIds: list[Identifier] = Field(min_length=1, max_length=20_000)
    koIds: list[Identifier] = Field(min_length=1, max_length=20_000)
    metric: Metric = "overall"


class MatrixCorrelationBin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    adBin: int = Field(ge=0, lt=CORRELATION_OVERVIEW_BINS, strict=True)
    ncBin: int = Field(ge=0, lt=CORRELATION_OVERVIEW_BINS, strict=True)


class MatrixRankedRequest(MatrixRasterRequest):
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=12, ge=1, le=200)
    span: int | None = Field(default=None, ge=0, le=25_000_000, description="Visible rank span. Zero selects the entire ranking.")
    correlationBin: MatrixCorrelationBin | None = Field(default=None, description="AD/NC overview bin. When set, offsets are ranks within that bin.")

    @model_validator(mode="after")
    def check_correlation_metric(self):
        if self.correlationBin is not None and self.metric != "groupDifference":
            raise ValueError("AD / NC 相关对照分箱仅适用于组间相关差值。")
        return self


class MatrixSlopePreviewRequest(MatrixRasterRequest):
    metric: Literal["groupDifference"] = "groupDifference"


class PairRequest(JointScope):
    speciesId: Identifier
    koId: Identifier


class RankingRequest(JointScope):
    axis: Axis
    id: Identifier
    metric: Metric = "adjusted"
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=50, ge=1, le=100)
    query: str = Field(default="", max_length=150)
    minCoDetected: int = Field(default=0, ge=0)


class Feature(BaseModel):
    id: str
    name: str


class Sample(BaseModel):
    sampleCode: str
    group: Group
    batch: str | None
    age: float | None
    sex: str | None


class DetectedFeature(Feature):
    abundance: float = Field(gt=0)


class SampleFeaturesResult(BaseModel):
    runKey: str
    sample: Sample
    species: list[DetectedFeature]
    kos: list[DetectedFeature]


class Sources(BaseModel):
    class Matrix(BaseModel):
        artifactKey: str
        datasetSlug: str
        revision: str
        abundanceScale: str
        normalization: str

    species: Matrix
    ko: Matrix


class GroupCounts(BaseModel):
    AD: int
    NC: int


class Context(BaseModel):
    runKey: str
    runName: str
    cohortKey: str
    cohortName: str
    sources: Sources
    samples: list[Sample]
    species: list[Feature]
    kos: list[Feature]
    suggestedSpeciesIds: list[str]
    suggestedKoIds: list[str]
    groupCounts: GroupCounts
    coverage: dict[str, int]
    covariateSource: dict[str, str]
    methods: dict[str, str]


class ResultScope(BaseModel):
    runKey: str
    sampleCount: int
    groupCounts: GroupCounts


class Effects(BaseModel):
    overall: float | None
    ad: float | None
    nc: float | None
    adjusted: float | None
    groupDifference: float | None


class Cell(Effects):
    speciesId: str
    koId: str
    coDetected: int


class MatrixResult(ResultScope):
    species: list[Feature]
    kos: list[Feature]
    cells: list[Cell]
    adjustedSampleCount: int


class MatrixRankDensity(BaseModel):
    bands: int
    bins: int
    counts: list[int]


class MatrixRankedResult(MatrixResult):
    metric: Metric
    candidateCount: int
    estimableCount: int
    offset: int
    span: int
    density: MatrixRankDensity | None


class MatrixSlopePreviewPair(BaseModel):
    rank: int
    speciesId: str
    koId: str
    ad: float
    nc: float


class MatrixSlopePreviewResult(BaseModel):
    estimableCount: int
    pairs: list[MatrixSlopePreviewPair]


class MatrixCorrelationCell(BaseModel):
    adBin: int
    ncBin: int
    count: int
    firstRank: int


class MatrixCorrelationOverviewResult(BaseModel):
    estimableCount: int
    bins: int
    cells: list[MatrixCorrelationCell]


class AssociationTestRow(BaseModel):
    speciesId: str
    koId: str
    coefficient: float | None
    coDetected: int
    exceedances: int | None
    pValue: float | None
    qValue: float | None


class AssociationTestAnalysis(BaseModel):
    sampleCount: int
    groupCounts: GroupCounts
    sampleCodes: list[str]
    ageBandYears: int
    missingCovariateCount: int
    singletonCount: int
    stratumCount: int
    testedCount: int
    passedCount: int
    rows: list[AssociationTestRow]


class AssociationTestResult(AssociationTestAnalysis):
    runKey: str
    cohortKey: str
    sources: Sources
    covariateSource: dict[str, str]
    methodVersion: str
    pairedSampleCount: int
    species: list[Feature]
    kos: list[Feature]
    familySize: int
    permutations: int
    seed: int
    fdrThreshold: float
    sensitivity: AssociationTestAnalysis


class PairPoint(Sample):
    speciesValue: float
    koValue: float


class Detection(BaseModel):
    both: int
    speciesOnly: int
    koOnly: int
    neither: int


class PairSensitivity(Effects):
    sampleCount: int
    groupCounts: GroupCounts
    adjustedSampleCount: int
    coDetected: int


class BatchOmission(PairSensitivity):
    batch: str
    omittedSampleCount: int


class BatchAssociation(PairSensitivity):
    batch: str


class PairDiagnostics(BaseModel):
    removeDoubleZeros: PairSensitivity
    bothDetectedOnly: PairSensitivity
    leaveOneBatchOut: list[BatchOmission]
    withinBatch: list[BatchAssociation]
    unknownBatchCount: int


class PairResult(ResultScope, Effects):
    species: Feature
    ko: Feature
    points: list[PairPoint]
    detection: Detection
    adjustedSampleCount: int
    diagnostics: PairDiagnostics


class RankedFeature(Cell, Feature):
    pass


class RankingResult(ResultScope):
    anchor: Feature
    axis: Axis
    id: str
    metric: Metric
    offset: int
    limit: int
    total: int
    items: list[RankedFeature]
    adjustedSampleCount: int


class ProjectionPoint(Sample):
    x: float
    y: float


class Projection(BaseModel):
    points: list[ProjectionPoint]
    explainedVariance: tuple[float, float]


class OrdinationResult(ResultScope):
    species: Projection
    ko: Projection
    alignedKo: list[ProjectionPoint] | None
    alignment: float | None
