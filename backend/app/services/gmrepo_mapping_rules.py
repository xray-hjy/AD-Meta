"""Shared subject classification rules for the index and evidence resolver."""

import re
from dataclasses import dataclass

from app.domain.gmrepo import MappingStatus
from app.domain.mag import MagDataset
from app.services.gmrepo_primary_evidence import _name
from app.services.gmrepo_service import ReferenceDataset
from app.services.mag_crosswalk_import import NCBI_MAPPED, ncbi_genus_path

# Advance this version whenever a change can affect a persisted mapping outcome.
MAPPING_RULE_VERSION = "genus-v1"

REASONS = {
    "missing_classification": "缺少可核对的域或属级分类。",
    "unnamed_genus": "当前属为 MetaPhlAn GGB 占位标识，尚无可核对的命名菌属。",
    "ambiguous_genus": "属名对应多项参考分类，需人工核查。",
    "no_reference_genus": "当前 GMrepo 快照没有该属的可靠对应。",
    "missing_crosswalk": "当前 MAG 发布版本尚未接入 NCBI 分类对应表。",
    "missing_crosswalk_row": "对应表中缺少该代表 MAG 的 NCBI 分类记录。",
    "unverified_crosswalk": "缺少可用的 NCBI 分类对应，需继续核查。",
    "missing_ncbi_rank": "归档 NCBI 分类路径缺少可核查的域或属信息。",
}


@dataclass(frozen=True)
class SubjectMapping:
    status: MappingStatus
    genus_id: str | None = None
    reason_code: str | None = None


def match_genus(data: ReferenceDataset, genus: str | None, domain: str | None) -> SubjectMapping:
    name = _name(genus or "")
    if re.fullmatch(r"ggb[ -]*\d+", name):
        return SubjectMapping("needs_review", reason_code="unnamed_genus")
    if name in {"", "unknown", "unclassified", "unassigned"} or _name(domain or "") in {"", "unknown", "unclassified", "unassigned"}:
        return SubjectMapping("needs_review", reason_code="missing_classification")
    matches = [row["featureId"] for row in data.genera.values()
               if row["domain"] == domain and name in {_name(row["name"]), *(_name(alias) for alias in row["sourceNames"])}]
    if len(matches) == 1:
        return SubjectMapping("mapped", matches[0])
    if matches:
        return SubjectMapping("needs_review", reason_code="ambiguous_genus")
    return SubjectMapping("no_reference_match", reason_code="no_reference_genus")


def match_mag(data: ReferenceDataset, crosswalk: dict | None, *, has_crosswalk: bool) -> SubjectMapping:
    if not has_crosswalk:
        return SubjectMapping("needs_review", reason_code="missing_crosswalk")
    if crosswalk is None:
        return SubjectMapping("needs_review", reason_code="missing_crosswalk_row")
    if crosswalk.get("ncbiLineageStatus", "verified") != "verified" or crosswalk["mappingStatus"] not in NCBI_MAPPED:
        return SubjectMapping("needs_review", reason_code="unverified_crosswalk")
    domain, genus = ncbi_genus_path(crosswalk.get("ncbiTaxonomy"))
    if not domain or not genus:
        return SubjectMapping("needs_review", reason_code="missing_ncbi_rank")
    return match_genus(data, genus, domain)


def representative_mag(source: MagDataset, subject_id: str) -> str | None:
    representative = next((row["representativeMag"] for row in source.lineage if row["memberMag"] == subject_id), subject_id)
    return representative if representative in source.mag_ids else None
