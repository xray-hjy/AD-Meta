from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.api.gmrepo import Data
from app.api.gmrepo_models import GmrepoSubjectResponse, SpeciesMappingResponse

router = APIRouter(prefix="/api/references/gmrepo", tags=["gmrepo"])

SpeciesId = Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,17})$")]


class SpeciesMappingRequest(BaseModel):
    runKey: str = Field(min_length=1, max_length=150)
    artifactKey: str = Field(min_length=1, max_length=150)
    sourceRevision: str = Field(min_length=1, max_length=128)
    subjectIds: list[SpeciesId] = Field(min_length=1, max_length=300)


@router.post("/species-mappings", response_model=SpeciesMappingResponse)
def species_mappings(data: Data, request: SpeciesMappingRequest):
    from app.services.full_result_service import FullResultError
    from app.services.gmrepo_mapping_service import species_mappings as resolve

    try:
        return resolve(data, request.runKey, request.artifactKey, request.sourceRevision, request.subjectIds)
    except LookupError as exc:
        raise HTTPException(404, "原分析运行或产物当前不可读取。") from exc
    except FullResultError as exc:
        raise HTTPException(409, str(exc)) from exc


@router.get("/mag-mapping", response_model=GmrepoSubjectResponse)
def mag_mapping(data: Data, subject_id: str = Query(alias="subjectId", min_length=1, max_length=160),
                source_revision: str = Query(alias="sourceRevision", min_length=1, max_length=64)):
    from app.services.gmrepo_mapping_service import mag_mapping as resolve

    return resolve(data, subject_id, source_revision)
