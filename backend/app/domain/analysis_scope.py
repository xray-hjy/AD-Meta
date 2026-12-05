from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.domain.gmrepo import MappingStatus

ScopeMode = Literal["cohort", "group", "subset", "sample"]
GroupCode = Literal["AD", "NC"]


class AnalysisScope(BaseModel):
    """The exact sample population used to build one analytical projection."""

    mode: ScopeMode = "cohort"
    groups: list[GroupCode] = Field(default_factory=list)
    sampleCodes: list[str] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def validate_selection(self):
        self.groups = list(dict.fromkeys(self.groups))
        self.sampleCodes = list(
            dict.fromkeys(code.strip() for code in self.sampleCodes if code.strip())
        )

        if self.mode == "cohort":
            if self.groups or self.sampleCodes:
                raise ValueError("cohort scope cannot specify groups or sampleCodes")
        elif self.mode == "group":
            if len(self.groups) != 1 or self.sampleCodes:
                raise ValueError("group scope requires exactly one group and no sampleCodes")
        elif self.mode == "subset":
            if len(self.sampleCodes) < 2 or self.groups:
                raise ValueError("subset scope requires at least two sampleCodes and no groups")
        elif self.mode == "sample":
            if len(self.sampleCodes) != 1 or self.groups:
                raise ValueError("sample scope requires exactly one sampleCode and no groups")
        return self


class FeatureSelection(BaseModel):
    """A chart-independent feature selection that survives scope changes."""

    mode: Literal["ranked", "explicit"] = "ranked"
    ranking: Literal["mean_abundance"] = "mean_abundance"
    limit: int = Field(default=30, ge=1, le=10_000)
    featureIds: list[str] = Field(default_factory=list, max_length=10_000)

    @model_validator(mode="after")
    def validate_features(self):
        self.featureIds = list(
            dict.fromkeys(str(feature_id).strip() for feature_id in self.featureIds if str(feature_id).strip())
        )
        if self.mode == "explicit" and not self.featureIds:
            raise ValueError("explicit feature selection requires at least one featureId")
        if self.mode == "ranked":
            self.featureIds = []
        return self


class RankedDisplayPage(BaseModel):
    mode: Literal["top", "all"] = "top"
    limit: int = Field(default=20, ge=1, le=10_000)
    page: int = Field(default=1, ge=1)
    pageSize: int = Field(default=50, ge=1, le=100)
    unpaged: bool = Field(default=False, exclude_if=lambda value: not value,
                          description="Draw the complete selected ranking in one heatmap.")

    def bounds(self, available: int, *, allow_unpaged: bool = False) -> dict:
        ceiling = min(10_000, available // 1000 * 1000 if available >= 1000 else available)
        effective_limit = min(self.limit, ceiling)
        total = available if self.mode == "all" else effective_limit
        unpaged = allow_unpaged and self.unpaged
        size = max(1, total) if unpaged else self.pageSize
        page_count = max(1, (total + size - 1) // size)
        page = min(self.page, page_count)
        offset = (page - 1) * size
        return {"mode": self.mode, "availableCount": available, "selectedCount": total,
                "limit": effective_limit, "page": page, "pageSize": size,
                "pageCount": page_count, "offset": offset, **({"unpaged": True} if unpaged else {})}

    def window(self, ordered: list, *, allow_unpaged: bool = False) -> tuple[dict, list]:
        display = self.bounds(len(ordered), allow_unpaged=allow_unpaged)
        start = display["offset"]
        end = min(start + display["pageSize"], display["selectedCount"])
        return display, ordered[start:end]


class AbundanceProjectionRequest(BaseModel):
    scope: AnalysisScope = Field(default_factory=AnalysisScope)
    topN: int = Field(default=20, ge=1, le=500)
    ranking: Literal["mean_abundance"] = "mean_abundance"
    selection: FeatureSelection | None = None
    rankedDisplay: RankedDisplayPage | None = None


ProjectionKind = Literal[
    "composition",
    "ko_contribution",
    "boxplot",
    "heatmap",
    "detection",
    "differential_ko",
    "taxonomy",
    "taxonomy_sankey",
    "pca",
    "pcoa",
]


class ChartProjectionRequest(BaseModel):
    """Scope and display parameters for a server-computed chart projection."""

    scope: AnalysisScope = Field(default_factory=AnalysisScope)
    topN: int = Field(default=20, ge=1, le=500)
    parameters: dict[str, Any] = Field(default_factory=dict)
    selection: FeatureSelection | None = None
    rankedDisplay: RankedDisplayPage | None = None


class BoxplotReviewRequest(ChartProjectionRequest):
    """Download data for an exact displayed projection, including retained old results."""

    projectionKey: str = Field(min_length=16)


AuditProjectionKind = Literal[
    "abundance",
    "composition",
    "ko_contribution",
    "boxplot",
    "heatmap",
    "detection",
    "differential_ko",
    "taxonomy",
    "taxonomy_sankey",
    "pca",
    "pcoa",
]


class ProjectionAuditRequest(BaseModel):
    """Exact projection identity plus lazy detail-table pagination."""

    projectionKey: str = Field(min_length=16)
    scope: AnalysisScope = Field(default_factory=AnalysisScope)
    topN: int = Field(default=20, ge=1, le=500)
    parameters: dict[str, Any] = Field(default_factory=dict)
    selection: FeatureSelection | None = None
    rankedDisplay: RankedDisplayPage | None = None
    ranking: Literal["mean_abundance"] = "mean_abundance"
    section: str = ""
    filters: dict[str, str] = Field(default_factory=dict)
    sortBy: str = ""
    sortDirection: Literal["asc", "desc"] = "asc"
    query: str = ""
    limit: int = Field(default=100, ge=1, le=500)
    offset: int = Field(default=0, ge=0)


class ScopedSampleRequest(BaseModel):
    """Lightweight sample-metadata query bound to one analytical scope."""

    scope: AnalysisScope = Field(default_factory=AnalysisScope)
    query: str = ""
    phenotype: Literal["AD", "NC"] | None = None
    limit: int = Field(default=100, ge=1, le=500)
    offset: int = Field(default=0, ge=0)


class ScopedFeatureRequest(BaseModel):
    """Search and rank the complete feature catalog within one sample scope."""

    scope: AnalysisScope = Field(default_factory=AnalysisScope)
    query: str = ""
    featureIds: list[str] = Field(default_factory=list, max_length=500)
    includeFeatureIds: list[str] | None = None
    excludeFeatureIds: list[str] = Field(default_factory=list)
    gmrepoReferenceStatus: MappingStatus | None = None
    rankBasis: Literal["abundance_comparison", "scoped_mean"] = "scoped_mean"
    limit: int = Field(default=50, ge=1, le=200)
    offset: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def normalize_query(self):
        self.query = self.query.strip()
        self.featureIds = list(
            dict.fromkeys(str(feature_id).strip() for feature_id in self.featureIds if str(feature_id).strip())
        )
        return self
