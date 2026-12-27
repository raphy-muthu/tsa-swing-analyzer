"""Pose models for the in-browser live check, served locally so it works without internet."""

import os

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from .common import ROOT

router = APIRouter()
MODELS = ("pose_landmarker_full.task", "pose_landmarker_lite.task", "pose_landmarker_heavy.task")


@router.get("/api/models")
def models() -> dict:
    """Available models, best for live use first (full is the speed/accuracy middle ground)."""
    return {"models": [m for m in MODELS if os.path.exists(os.path.join(ROOT, m))]}


@router.get("/models/{name}")
def model_file(name: str) -> FileResponse:
    """One pose model file, for the in-browser live check."""
    if name not in MODELS or not os.path.exists(os.path.join(ROOT, name)):
        raise HTTPException(404)
    return FileResponse(os.path.join(ROOT, name), media_type="application/octet-stream")
