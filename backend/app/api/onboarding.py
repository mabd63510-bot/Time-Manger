"""First-run onboarding support: coarse hardware facts and a static model recommendation."""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from app.services.onboarding import hardware_report

router = APIRouter(prefix="/system", tags=["onboarding"])


class RecommendedModel(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["chat", "embedding"]
    name: str
    size_gb: float
    license: str
    pull_command: str


class ModelRecommendation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tier: Literal["lite", "standard"]
    models: list[RecommendedModel]
    total_download_gb: float
    notes: list[Literal["gpu_not_probed", "larger_models_unbenchmarked"]]


class HardwareOut(BaseModel):
    """No host name, user name, serial numbers or device identifiers."""

    model_config = ConfigDict(extra="forbid")
    os_family: str
    os_release: str
    cpu_cores: int
    ram_gb: float | None
    recommendation: ModelRecommendation


@router.get("/hardware", response_model=HardwareOut)
def get_hardware() -> HardwareOut:
    """CPU core count, total RAM and OS plus the recommended local model (never downloads)."""
    return HardwareOut.model_validate(hardware_report())
