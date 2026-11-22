from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter(tags=["system"])


class ComponentStatus(BaseModel):
    status: str


class HealthResponse(BaseModel):
    status: str
    version: str
    database: ComponentStatus


@router.get("/health", response_model=HealthResponse)
def health(request: Request) -> HealthResponse:
    database_ready = request.app.state.database.is_ready()
    return HealthResponse(
        status="ok" if database_ready else "degraded",
        version=request.app.state.settings.app_version,
        database=ComponentStatus(status="ready" if database_ready else "unavailable"),
    )
