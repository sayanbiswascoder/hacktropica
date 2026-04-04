"""
Frame Annotator — draws YOLO detections on frames before sending to LLM.

This is the KEY accuracy technique: by drawing bounding boxes, labels, and
confidence scores directly onto the frames, the LLM can see exactly what
YOLO detected, dramatically improving its scene understanding.
"""

import cv2
import numpy as np
import supervision as sv
from typing import List, Optional

import config
from core.detector import CLASS_NAMES, Detector
from core.heuristics import HeuristicScores


# Color palette for annotations (BGR)
COLORS = {
    config.CLASS_PERSON: (0, 220, 0),        # green
    config.CLASS_DUSTBIN: (255, 200, 0),      # cyan
}
# Orange-ish for all garbage types
for gid in config.GARBAGE_CLASS_IDS:
    COLORS[gid] = (0, 120, 255)  # orange


def annotate_frame_for_llm(
    frame: np.ndarray,
    detections: sv.Detections,
    poses=None,
    heuristic_scores: Optional[HeuristicScores] = None,
    event_type: str = "",
) -> np.ndarray:
    """
    Creates an annotated copy of the frame with YOLO boxes, labels,
    confidence scores, and optional pose skeletons. Designed to be
    sent to the LLM for improved understanding.
    """
    annotated = frame.copy()
    h, w = annotated.shape[:2]

    if detections is not None and len(detections) > 0:
        for i in range(len(detections)):
            class_id = int(detections.class_id[i]) if detections.class_id is not None else -1
            confidence = float(detections.confidence[i]) if detections.confidence is not None else 0.0
            tracker_id = int(detections.tracker_id[i]) if detections.tracker_id is not None else -1

            name = CLASS_NAMES.get(class_id, f"cls_{class_id}")
            is_garbage = Detector.is_garbage_class(class_id)

            # Label text
            label = f"{name} {confidence:.0%}"
            if tracker_id >= 0:
                label = f"#{tracker_id} {label}"
            if is_garbage:
                label = f"[GARBAGE] {label}"

            x1, y1, x2, y2 = detections.xyxy[i].astype(int)
            color = COLORS.get(class_id, (200, 200, 200))

            # Thicker box for garbage (make it obvious to LLM)
            thickness = 3 if is_garbage else 2
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, thickness)

            # Label background
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
            cv2.rectangle(annotated, (x1, y1 - th - 10), (x1 + tw + 6, y1), color, -1)
            cv2.putText(annotated, label, (x1 + 3, y1 - 5),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)

    # Draw pose skeletons
    if poses:
        SKELETON = [
            (5, 6), (5, 7), (7, 9), (6, 8), (8, 10),
            (5, 11), (6, 12), (11, 12), (11, 13), (13, 15),
            (12, 14), (14, 16),
        ]
        for pose in poses:
            kps = pose.keypoints
            for (a, b) in SKELETON:
                if kps[a][2] > 0.4 and kps[b][2] > 0.4:
                    pt1 = (int(kps[a][0]), int(kps[a][1]))
                    pt2 = (int(kps[b][0]), int(kps[b][1]))
                    cv2.line(annotated, pt1, pt2, (0, 255, 255), 2)

            # Highlight wrists (key for littering detection)
            for wrist_idx in (config.KEYPOINT_WRIST_LEFT, config.KEYPOINT_WRIST_RIGHT):
                kp = kps[wrist_idx]
                if kp[2] > 0.4:
                    cx, cy = int(kp[0]), int(kp[1])
                    cv2.circle(annotated, (cx, cy), 6, (0, 0, 255), -1)
                    cv2.putText(annotated, "WRIST", (cx + 8, cy - 4),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.35, (0, 0, 255), 1)

    # Overlay heuristic scores if available
    if heuristic_scores:
        y_start = h - 140
        cv2.rectangle(annotated, (w - 260, y_start - 5), (w - 5, h - 5), (30, 30, 30), -1)
        cv2.rectangle(annotated, (w - 260, y_start - 5), (w - 5, h - 5), (80, 80, 80), 1)

        scores = [
            ("Separation", heuristic_scores.separation),
            ("Wrist Traj", heuristic_scores.wrist_trajectory),
            ("Sudden App", heuristic_scores.sudden_appear),
            ("Walkaway", heuristic_scores.walkaway),
            ("No Dustbin", heuristic_scores.no_dustbin),
            ("COMBINED", heuristic_scores.combined),
        ]

        for idx, (name, val) in enumerate(scores):
            y = y_start + 10 + idx * 20
            color = (0, 255, 0) if val > 0.5 else (0, 200, 255) if val > 0.2 else (128, 128, 128)
            if name == "COMBINED":
                color = (0, 255, 255)
            bar_w = int(val * 140)
            cv2.rectangle(annotated, (w - 250, y), (w - 250 + bar_w, y + 12), color, -1)
            cv2.putText(annotated, f"{name}: {val:.2f}", (w - 250, y - 2),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.35, (200, 200, 200), 1)

    # Event type banner
    if event_type:
        banner_text = f"SUSPECTED: {event_type.replace('_', ' ').upper()}"
        cv2.rectangle(annotated, (0, 0), (w, 35), (0, 0, 180), -1)
        cv2.putText(annotated, banner_text, (10, 25),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)

    return annotated


def create_thumbnail(
    frame: np.ndarray,
    detections: sv.Detections,
    max_width: int = 320,
) -> np.ndarray:
    """Create a smaller annotated thumbnail for the dashboard."""
    annotated = annotate_frame_for_llm(frame, detections)
    h, w = annotated.shape[:2]
    if w > max_width:
        scale = max_width / w
        annotated = cv2.resize(annotated, (max_width, int(h * scale)))
    return annotated
