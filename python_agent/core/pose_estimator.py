from dataclasses import dataclass, field
from typing import List, Optional

import numpy as np
import supervision as sv
from ultralytics import YOLO

import config


@dataclass
class PersonPose:
    tracker_id: int
    keypoints: np.ndarray  # shape (17, 3): [x, y, confidence] per keypoint
    bbox_xyxy: np.ndarray  # shape (4,): [x1, y1, x2, y2]


def _iou(a: np.ndarray, b: np.ndarray) -> float:
    """Compute IoU between two [x1,y1,x2,y2] boxes."""
    ix1 = max(a[0], b[0])
    iy1 = max(a[1], b[1])
    ix2 = min(a[2], b[2])
    iy2 = min(a[3], b[3])
    inter = max(0, ix2 - ix1) * max(0, iy2 - iy1)
    if inter == 0:
        return 0.0
    area_a = (a[2] - a[0]) * (a[3] - a[1])
    area_b = (b[2] - b[0]) * (b[3] - b[1])
    return inter / (area_a + area_b - inter)


class PoseEstimator:
    def __init__(self, model_path: str = None):
        path = model_path or config.YOLO_POSE_MODEL
        self.model = YOLO(path)
        print(f"[pose] Loaded YOLOv8-Pose model: {path}")

    def estimate(
        self, frame: np.ndarray, tracked_persons: sv.Detections
    ) -> List[PersonPose]:
        """
        Runs YOLOv8-Pose and matches each pose to a tracked person by IoU.
        Only persons with tracker_id assigned are returned.
        """
        results = self.model(frame, verbose=False)[0]

        if results.keypoints is None or len(results.boxes) == 0:
            return []

        pose_boxes = results.boxes.xyxy.cpu().numpy()        # (N, 4)
        keypoints_data = results.keypoints.data.cpu().numpy()  # (N, 17, 3)

        if tracked_persons.tracker_id is None or len(tracked_persons) == 0:
            return []

        person_boxes = tracked_persons.xyxy       # (M, 4)
        person_ids = tracked_persons.tracker_id   # (M,)

        poses: List[PersonPose] = []
        for i, pose_box in enumerate(pose_boxes):
            best_iou = 0.5  # minimum IoU to claim a match
            best_id = None
            for j, person_box in enumerate(person_boxes):
                iou = _iou(pose_box, person_box)
                if iou > best_iou:
                    best_iou = iou
                    best_id = int(person_ids[j])

            if best_id is not None:
                poses.append(
                    PersonPose(
                        tracker_id=best_id,
                        keypoints=keypoints_data[i],
                        bbox_xyxy=pose_box,
                    )
                )

        return poses
