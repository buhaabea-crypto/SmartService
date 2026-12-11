"""Person detection with Ultralytics YOLO.

The detector is loaded lazily. If the `ultralytics` package or the model weights are not
available the application keeps running and reports exactly what is missing - it never
pretends that inference is running.
"""
import logging
import os
import threading
from typing import Dict, List, Optional

from vision.config import settings
from vision.roi import Detection

logger = logging.getLogger(__name__)

SETUP_INSTRUCTIONS = (
    "Install the computer-vision dependencies from `computer-vision/requirements.txt` and make sure the model "
    "weights are available. Ultralytics downloads `yolov8n.pt` automatically on first use; on an offline machine "
    "download it from https://github.com/ultralytics/assets/releases and set CV_MODEL_PATH to the file location."
)


class DetectorUnavailable(RuntimeError):
    pass


_status_lock = threading.Lock()
_status: Dict[str, Optional[object]] = {"checked": False, "available": False, "error": None}


def _load_model(model_path: str):
    try:
        from ultralytics import YOLO  # heavy import, done lazily
    except Exception as exc:  # pragma: no cover - depends on the environment
        raise DetectorUnavailable(f"The 'ultralytics' package is not installed ({type(exc).__name__}). {SETUP_INSTRUCTIONS}") from exc
    try:
        return YOLO(model_path)
    except Exception as exc:
        raise DetectorUnavailable(f"Could not load YOLO weights from '{model_path}': {exc}. {SETUP_INSTRUCTIONS}") from exc


# COCO classes that are left behind on a table after guests leave: drinkware, cutlery, dishes, food.
TABLE_ITEM_CLASSES = {39: "bottle", 40: "wine glass", 41: "cup", 42: "fork", 43: "knife", 44: "spoon", 45: "bowl",
                      46: "banana", 47: "apple", 48: "sandwich", 49: "orange", 50: "broccoli", 51: "carrot",
                      52: "hot dog", 53: "pizza", 54: "donut", 55: "cake"}


class YoloPersonDetector:
    """Detects people and (optionally) tableware. The name is kept for compatibility."""

    PERSON_CLASS = 0  # COCO class id

    def __init__(self, model_path: Optional[str] = None, confidence: Optional[float] = None, device: Optional[str] = None,
                 use_tracking: Optional[bool] = None, detect_items: Optional[bool] = None):
        self.model_path = model_path or settings.CV_MODEL_PATH
        self.confidence = confidence if confidence is not None else settings.CV_CONFIDENCE_THRESHOLD
        self.device = device or settings.CV_DEVICE
        self.use_tracking = settings.CV_USE_TRACKING if use_tracking is None else use_tracking
        self.detect_items = settings.CV_DETECT_ITEMS if detect_items is None else detect_items
        self._model = None

    def load(self) -> None:
        if self._model is None:
            self._model = _load_model(self.model_path)
            with _status_lock:
                _status.update(checked=True, available=True, error=None)

    def detect(self, frame) -> List[Detection]:
        self.load()
        classes = [self.PERSON_CLASS] + (list(TABLE_ITEM_CLASSES) if self.detect_items else [])
        kwargs = dict(classes=classes, conf=self.confidence, device=self.device, verbose=False)
        results = None
        if self.use_tracking:
            try:
                results = self._model.track(frame, persist=True, **kwargs)
            except Exception as exc:  # tracker dependency missing: fall back to plain detection
                logger.warning("Object tracking unavailable (%s); continuing with detection only", type(exc).__name__)
                self.use_tracking = False
        if results is None:
            results = self._model.predict(frame, **kwargs)
        detections: List[Detection] = []
        if not results:
            return detections
        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return detections
        xyxyn = boxes.xyxyn.tolist()
        confs = boxes.conf.tolist()
        ids = boxes.id.tolist() if getattr(boxes, "id", None) is not None else [None] * len(confs)
        class_ids = boxes.cls.tolist()
        for (x1, y1, x2, y2), conf, track_id, cls in zip(xyxyn, confs, ids, class_ids):
            label = "person" if int(cls) == self.PERSON_CLASS else TABLE_ITEM_CLASSES.get(int(cls), "item")
            detections.append(Detection(x1, y1, x2, y2, float(conf), int(track_id) if track_id is not None else None, label))
        return detections


def detector_status(probe: bool = False) -> Dict[str, object]:
    """Report whether real inference is possible on this machine."""
    with _status_lock:
        checked = _status["checked"]
    if probe or not checked:
        try:
            import importlib.util

            if importlib.util.find_spec("ultralytics") is None:
                raise DetectorUnavailable(f"The 'ultralytics' package is not installed. {SETUP_INSTRUCTIONS}")
            if probe:
                YoloPersonDetector().load()
            elif not os.path.exists(settings.CV_MODEL_PATH):
                with _status_lock:
                    _status.update(checked=True, available=True,
                                   error=f"Weights '{settings.CV_MODEL_PATH}' not found locally yet; Ultralytics will try to download them on first start.")
            else:
                with _status_lock:
                    _status.update(checked=True, available=True, error=None)
        except DetectorUnavailable as exc:
            with _status_lock:
                _status.update(checked=True, available=False, error=str(exc))
    with _status_lock:
        return {
            "available": bool(_status["available"]),
            "message": _status["error"],
            "model_path": settings.CV_MODEL_PATH,
            "device": settings.CV_DEVICE,
            "confidence_threshold": settings.CV_CONFIDENCE_THRESHOLD,
            "frame_interval": settings.CV_FRAME_INTERVAL,
            "occupied_after": settings.CV_OCCUPIED_AFTER,
            "empty_after": settings.CV_EMPTY_AFTER,
            "tracking": settings.CV_USE_TRACKING,
            "detect_items": settings.CV_DETECT_ITEMS,
            "items_after": settings.CV_ITEMS_AFTER,
            "sample_video_available": os.path.exists(settings.SAMPLE_VIDEO_PATH),
        }
