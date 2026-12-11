"""Local, read-only camera frame analysis for the SmartService preview."""
import base64
import binascii
import logging
import os
import threading
from urllib.parse import urlsplit

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from vision.detector import YoloPersonDetector
from vision.roi import count_people_in_zones

logger = logging.getLogger(__name__)
origin = os.environ.get("CV_ALLOWED_ORIGIN", "http://localhost:5173")
parsed_origin = urlsplit(origin)
if (parsed_origin.scheme not in ("http", "https") or not parsed_origin.netloc
        or parsed_origin.path or parsed_origin.query or parsed_origin.fragment
        or parsed_origin.username or parsed_origin.password):
    raise ValueError("CV_ALLOWED_ORIGIN must be one exact origin, such as http://localhost:5173")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin],
    allow_methods=["POST"],
    allow_headers=["Content-Type"],
)
detector = YoloPersonDetector()
inference_lock = threading.Lock()
MAX_REQUEST_SIZE = 2_000_000


@app.middleware("http")
async def restrict_requests(request: Request, call_next):
    if request.headers.get("host") not in ("127.0.0.1:8765", "localhost:8765"):
        return JSONResponse({"detail": "Invalid host"}, status_code=403)
    if request.headers.get("origin") != origin:
        return JSONResponse({"detail": "Origin not allowed"}, status_code=403)
    private_network = request.method == "OPTIONS" and request.headers.get("access-control-request-private-network") == "true"
    if private_network:
        request.scope["headers"] = [
            (key, value) for key, value in request.scope["headers"]
            if key.lower() != b"access-control-request-private-network"
        ]
    if request.method == "POST":
        try:
            length = int(request.headers.get("content-length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_REQUEST_SIZE:
            return JSONResponse({"detail": "Invalid request size"}, status_code=413)
        body = await request.body()
        if len(body) != length:
            return JSONResponse({"detail": "Invalid request size"}, status_code=413)
    response = await call_next(request)
    if private_network and response.status_code == 200:
        response.headers["Access-Control-Allow-Private-Network"] = "true"
        response.headers.append("Vary", "Access-Control-Request-Private-Network")
    return response


class Zone(BaseModel):
    table_id: int
    left: float = Field(ge=0, le=1)
    top: float = Field(ge=0, le=1)
    right: float = Field(ge=0, le=1)
    bottom: float = Field(ge=0, le=1)


class Frame(BaseModel):
    image: str = Field(max_length=1_900_000)
    zones: list[Zone] = Field(max_length=32)


@app.post("/analyze")
def analyze(frame: Frame):
    zones = {}
    for zone in frame.zones:
        if zone.table_id in zones or zone.left >= zone.right or zone.top >= zone.bottom:
            raise HTTPException(status_code=422, detail="Invalid or duplicate zone")
        zones[zone.table_id] = [
            (zone.left, zone.top), (zone.right, zone.top),
            (zone.right, zone.bottom), (zone.left, zone.bottom),
        ]
    try:
        raw = base64.b64decode(frame.image, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise HTTPException(status_code=400, detail="Invalid image encoding") from exc
    image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None or image.shape[0] > 1080 or image.shape[1] > 1920:
        raise HTTPException(status_code=400, detail="Invalid image")
    if not inference_lock.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="Analysis is already running")
    try:
        detections = detector.detect(image)
    except Exception as exc:
        logger.exception("Frame analysis failed")
        raise HTTPException(status_code=503, detail=f"Detector failed: {exc}") from exc
    finally:
        inference_lock.release()
    observations = count_people_in_zones(detections, zones)
    return {"zones": [
        {"table_id": table_id, "people": obs.people, "items": obs.items}
        for table_id, obs in observations.items()
    ]}
