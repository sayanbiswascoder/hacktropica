"""
Enhanced YOLO detector with expanded garbage classes and confidence tracking.
"""

import numpy as np
import supervision as sv
from ultralytics import YOLO
import config


# All classes we care about
TARGET_CLASS_IDS = (
    {config.CLASS_PERSON, config.CLASS_DUSTBIN}
    | config.GARBAGE_CLASS_IDS
)

# Human-readable names for display and annotation
CLASS_NAMES = {
    config.CLASS_PERSON: "person",
    config.CLASS_DUSTBIN: "dustbin",
    **config.GARBAGE_CLASS_NAMES,
}


class Detector:
    def __init__(self, model_path: str = None):
        path = model_path or config.YOLO_DETECT_MODEL
        self.model = YOLO(path)
        print(f"[detector] Loaded YOLO detect model: {path}")
        print(f"[detector] Tracking {len(TARGET_CLASS_IDS)} class IDs: {sorted(TARGET_CLASS_IDS)}")

    def detect(self, frame: np.ndarray) -> sv.Detections:
        """
        Runs YOLO inference and returns supervision Detections filtered
        to target classes with confidence above threshold.
        """
        results = self.model(
            frame,
            verbose=False,
            conf=config.YOLO_CONFIDENCE_THRESHOLD,
        )[0]
        detections = sv.Detections.from_ultralytics(results)

        if len(detections) == 0:
            return detections

        # Filter to target classes
        mask = np.isin(detections.class_id, list(TARGET_CLASS_IDS))
        filtered = detections[mask]

        return filtered

    @staticmethod
    def is_garbage_class(class_id: int) -> bool:
        """Check if a class ID belongs to our garbage category."""
        return class_id in config.GARBAGE_CLASS_IDS
