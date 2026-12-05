"""Additive MAG API contract; does not change existing dataset projections."""
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field


class MagScopeResponse(BaseModel):
    disease: str
    gender: str
    batch: str
    ageMin: float | None
    ageMax: float | None
    abundanceThresholdPercent: float


class MagSource(BaseModel):
    file: str
    sha256: str
    bytes: int


class MagUpstreamGeneration(BaseModel):
    tool: str
    toolVersion: str
    mapper: str
    genomeInputMode: str
    minimumCoveredFraction: float
    outputFormat: str
    bamCaching: str
    methods: list[str]
    basis: str


class MagManifestReference(BaseModel):
    file: str | None
    sha256: str | None
    buildDate: str | None
    status: str | None


class MagProvenance(BaseModel):
    cohort: dict[str, str] = Field(default_factory=dict)
    datasetKey: str = ''
    release: str = ''
    modules: dict[str, Any] = Field(default_factory=dict)
    processing: dict[str, Any] = Field(default_factory=dict)
    communityResults: dict[str, Any] = Field(default_factory=dict)
    version: str
    analysisVersion: str
    storageBackend: Literal["database"]
    dataFingerprint: str
    requestFingerprint: str
    unit: Literal["%"]
    groupField: Literal["disease"]
    filters: MagScopeResponse
    sampleCount: int
    excludedSampleCount: int
    sampleIds: list[str]
    magCount: int
    groupCounts: dict[str, int]
    testedFeatureCount: int
    sources: list[MagSource]
    upstreamGeneration: MagUpstreamGeneration | None
    provenanceScope: Literal["runtime-input-and-downstream-analysis"]
    mappingTolerancePercentPoints: float
    maxMappingErrorPercentPoints: float
    warnings: list[str]
    manifest: MagManifestReference


class MagOverviewResponse(BaseModel):
    provenance: MagProvenance
    batches: list[dict[str, str | int]]
    capabilities: dict[str, bool]
    options: dict[str, Any]


class MagFeature(BaseModel):
    magId: str
    lengthBp: int
    taxonomyName: str | None = None
    taxonomyRank: str | None = None
    taxonomy: dict[str, str] = Field(default_factory=dict)
    completenessPercent: float | None = None
    contaminationPercent: float | None = None
    meanPercent: float | None
    adMeanPercent: float | None
    ncMeanPercent: float | None
    adMedianPercent: float | None
    ncMedianPercent: float | None
    adAboveThresholdPercent: float | None
    ncAboveThresholdPercent: float | None
    meanDifferencePercentPoints: float | None
    pValue: float | None
    qValue: float | None
    rankBiserial: float | None


class MagFeaturePageResponse(BaseModel):
    provenance: MagProvenance
    items: list[MagFeature]
    total: int
    limit: int
    offset: int
    query: str
    sortBy: str
    direction: str
    rankedIds: list[str] | None = None


class MagSelectedIds(BaseModel):
    magIds: list[Annotated[str, Field(min_length=1, max_length=200)]] = Field(min_length=1, max_length=10000)


class MagHeatmapIds(BaseModel):
    heatmapIds: str = Field(max_length=200000)


class MagSample(BaseModel):
    sampleId: str
    disease: Literal["AD", "NC"]
    age: float | None
    gender: Literal["F", "M"] | None
    batch: str
    mappedPercent: float
    unmappedPercent: float


class MagThresholdSample(MagSample):
    aboveThresholdMagCount: int


class MagDistributionSample(MagSample):
    abundancePercent: float


class MagBox(BaseModel):
    group: str
    n: int
    values: list[float]


class MagDistributionResponse(BaseModel):
    provenance: MagProvenance
    feature: MagFeature
    samples: list[MagDistributionSample]
    boxes: list[MagBox]


class MagDendrogramTree(BaseModel):
    # SciPy leaves retain stable IDs from the clustering input; branch indexes
    # reference leaves first, then the merges in their original order.
    leafIds: list[str]
    merges: list[tuple[int, int, float, int]]


class MagSampleDendrogramTree(MagDendrogramTree):
    group: str


class MagHeatmapDendrograms(BaseModel):
    metric: str = "euclidean"
    linkage: str = "average"
    mags: MagDendrogramTree | None = None
    samples: list[MagSampleDendrogramTree] = Field(default_factory=list)


class MagHeatmapResponse(BaseModel):
    provenance: MagProvenance
    magIds: list[str]
    samples: list[MagSample]
    values: list[list[float]]
    selection: str
    displayValues: list[list[float]]
    features: list[MagFeature]
    settings: dict[str, Any]
    methods: dict[str, str]
    selectionAudit: dict[str, Any]
    warnings: list[str]
    constantMagIds: list[str]
    projectionFingerprint: str
    dendrograms: MagHeatmapDendrograms = Field(default_factory=MagHeatmapDendrograms)


class MagSamplesResponse(BaseModel):
    provenance: MagProvenance
    items: list[MagThresholdSample]


class MagTaxonomySummaryItem(BaseModel):
    label: str
    count: int
    percent: float


class MagTaxonomyResponse(BaseModel):
    provenance: MagProvenance
    rank: Literal["domain", "phylum", "class", "order", "family", "genus", "species"]
    topN: int
    items: list[MagTaxonomySummaryItem]
    chartItemCount: int
    otherMagCount: int
    totalMagCount: int
    distinctTaxonCount: int
    resolvedMagCount: int
    unresolvedMagCount: int
    method: str
    version: str | None
    versionNote: str | None


class MagQualityItem(BaseModel):
    magId: str
    completenessPercent: float
    contaminationPercent: float
    completenessModel: str
    codingDensity: float
    contigN50Bp: int
    genomeSizeBp: int
    gcContent: float
    totalCodingSequences: int
    totalContigs: int
    maxContigLengthBp: int
    inReferenceBand: bool


class MagQualitySummary(BaseModel):
    totalMagCount: int
    referenceBandCount: int
    completenessMinPercent: float
    completenessMaxPercent: float
    contaminationMinPercent: float
    contaminationMaxPercent: float


class MagQualityReferenceBand(BaseModel):
    minimumCompletenessPercent: float
    maximumContaminationPercent: float
    label: str


class MagQualityResponse(BaseModel):
    provenance: MagProvenance
    items: list[MagQualityItem]
    summary: MagQualitySummary
    referenceBand: MagQualityReferenceBand
    method: str
    version: str | None


class MagCatalogTaxonomy(BaseModel):
    domain: str
    phylum: str
    class_: str = Field(alias="class")
    order: str
    family: str
    genus: str
    species: str
    classificationMethod: str
    closestReference: str | None
    closestAni: float | None
    closestAf: float | None
    msaPercent: float | None


class MagCatalogItem(BaseModel):
    magId: str
    taxonomy: MagCatalogTaxonomy | None
    quality: MagQualityItem | None


class MagCatalogResponse(BaseModel):
    provenance: MagProvenance
    items: list[MagCatalogItem]
    total: int
    scopeKind: Literal["catalog"] = "catalog"


class MagLineageClusterSummary(BaseModel):
    clusterId: str
    representativeMag: str
    memberCount: int
    sourceSampleCount: int
    adMemberCount: int
    ncMemberCount: int
    sourceGroups: list[str]
    aniMin: float
    aniMax: float
    alignmentCoverageMin: float
    alignmentCoverageMax: float
    below095AniCount: int
    gtdbSpecies: str | None
    completenessPercent: float | None
    contaminationPercent: float | None
    mappingStatus: str | None


class MagLineageDatasetSummary(BaseModel):
    memberMagCount: int
    representativeMagCount: int
    secondaryClusterCount: int
    sourceSampleCount: int
    below095AniCount: int


class MagLineageSizeBin(BaseModel):
    id: str
    label: str
    minMembers: int
    maxMembers: int | None
    count: int


class MagLineageClusterPageResponse(BaseModel):
    provenance: MagProvenance
    items: list[MagLineageClusterSummary]
    total: int
    limit: int
    offset: int
    query: str
    mappingStatus: str
    lowAniOnly: bool
    sortBy: str
    direction: str
    summary: MagLineageDatasetSummary
    sizeBin: str
    matchedTotal: int
    sizeDistribution: list[MagLineageSizeBin]


class MagLineageMember(BaseModel):
    clusterId: str
    representativeMag: str
    memberMag: str
    isRepresentative: bool
    clusterMemberCount: int
    representativeSourceSampleId: str
    representativeSampleName: str
    representativeSampleAccession: str
    representativeDisease: Literal["AD", "NC"]
    representativeGroup: str
    representativeHpcBatch: str
    memberSourceSampleId: str
    memberSampleName: str
    memberSampleAccession: str
    memberDisease: Literal["AD", "NC"]
    memberGroup: str
    memberHpcBatch: str
    memberToRepAni: float
    memberToRepAlignmentCoverage: float
    aniDirection: Literal["representative_reference__member_query"]
    memberCompletenessPercent: float
    memberContaminationPercent: float
    representativeCompletenessPercent: float
    representativeContaminationPercent: float
    representativeScore: float
    secondaryClusterDistanceThreshold: float
    equivalentAniThreshold: float
    clusterMethod: str
    comparisonAlgorithm: str
    primaryCluster: str


class MagLineageClusterDetailResponse(BaseModel):
    provenance: MagProvenance
    cluster: MagLineageClusterSummary
    items: list[MagLineageMember]
    total: int
    limit: int
    offset: int
    query: str
    disease: str
    group: str
    lowAniOnly: bool
    sortBy: str
    direction: str


class MagCrosswalkItem(BaseModel):
    magId: str
    gtdbSpecies: str | None
    gtdbClassification: str | None
    gtdbReferenceAccession: str | None
    gtdbReferenceSourceField: str | None
    gtdbReferenceAni: float | None
    gtdbReferenceAf: float | None
    gtdbClassificationMethod: str | None
    referenceNcbiTaxid: str | None
    ncbiSpeciesTaxid: str | None
    ncbiOrganismName: str | None
    ncbiTaxonomy: str | None
    krakenSpeciesId: str | None
    krakenSpeciesName: str | None
    krakenMpaSpeciesLabel: str | None
    mappingMethod: str | None
    mappingLevel: str | None
    mappingConfidence: str | None
    mappingStatus: str
    ncbiDomain: str | None = None
    ncbiGenus: str | None = None
    ncbiLineageStatus: Literal["verified", "pending", "conflict"] | None = None
    ncbiLineageReason: str | None = None


class MagCrosswalkPageResponse(BaseModel):
    provenance: MagProvenance
    items: list[MagCrosswalkItem]
    total: int
    limit: int
    offset: int
    query: str
    mappingStatus: str
    statusCounts: dict[str, int]
    ncbiLineageStatusCounts: dict[str, int] = Field(default_factory=dict)


class MagLineageResponse(BaseModel):
    provenance: MagProvenance
    queriedMagId: str
    queryRole: Literal["representative", "member"]
    cluster: MagLineageClusterSummary
    member: MagLineageMember
    crosswalk: MagCrosswalkItem | None


class MagErrorResponse(BaseModel):
    detail: str
    report: dict[str, str] | None = None


class MagSuggestionItem(BaseModel):
    key: str
    value: str
    label: str
    detail: str
    kind: str
    count: int | None = None
    approximate: bool = False


class MagSuggestionsResponse(BaseModel):
    revision: str
    query: str
    total: int
    items: list[MagSuggestionItem]
