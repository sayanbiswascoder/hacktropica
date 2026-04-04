"""
Main entry point for the Smart City CCTV AI Security Agent.

Enhanced pipeline with YOLO + LLM Fusion:
  capture → buffer → detect → track → pose → heuristics (confidence scoring)
                                                      |
                                             confidence ≥ threshold?
                                                      |
                                          [worker thread]
                                       annotate frames → LLaVA LLM
                                                      |
                                             confirmed? → backend + dashboard
"""

import sys
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import cv2
import numpy as np
import supervision as sv

import config
from core.buffer import FrameBuffer
from core.capture import create_capture, frame_generator
from core.detector import Detector, TARGET_CLASS_IDS, CLASS_NAMES
from core.heuristics import FrameData, HeuristicsEngine, TriggerEvent, TrackedObject
from core.pose_estimator import PoseEstimator
from core.tracker import Tracker
from core.annotator import annotate_frame_for_llm
from ai.gemini_verifier import export_buffer_to_mp4, save_thumbnail, verify_with_gemini
from ai.video_analyzer import start_worker as start_video_worker
from transport.uploader import send_to_backend


# ---------------------------------------------------------------------------
# Alert log
# ---------------------------------------------------------------------------
_recent_alerts: deque = deque(maxlen=5)
_last_trigger_text = ""
_last_trigger_time = 0.0
_last_confidence = 0.0
_last_heuristic_scores = None

# Detection counts for HUD
_detection_counts = {"person": 0, "garbage": 0, "dustbin": 0}
_frame_count = 0
_fps_actual = 0.0
_fps_timer = time.time()
_fps_counter = 0


# ---------------------------------------------------------------------------
# Color palette
# ---------------------------------------------------------------------------
CLASS_COLORS = {
    config.CLASS_PERSON: sv.Color(0, 255, 0),     # green
    config.CLASS_DUSTBIN: sv.Color(255, 255, 0),   # cyan
}
# Orange for all garbage classes
for _gid in config.GARBAGE_CLASS_IDS:
    CLASS_COLORS[_gid] = sv.Color(0, 165, 255)


def _draw_detections(frame: np.ndarray, detections: sv.Detections) -> np.ndarray:
    annotated = frame.copy()

    if len(detections) == 0:
        return annotated

    for i in range(len(detections)):
        class_id = int(detections.class_id[i]) if detections.class_id is not None else -1
        tracker_id = int(detections.tracker_id[i]) if detections.tracker_id is not None else -1
        confidence = float(detections.confidence[i]) if detections.confidence is not None else 0.0
        name = CLASS_NAMES.get(class_id, str(class_id))
        is_garbage = class_id in config.GARBAGE_CLASS_IDS

        label = f"#{tracker_id} {name} {confidence:.0%}"
        if is_garbage:
            label = f"#{tracker_id} [GARBAGE]{name} {confidence:.0%}"

        x1, y1, x2, y2 = detections.xyxy[i].astype(int)
        color_bgr = CLASS_COLORS.get(class_id, sv.Color(200, 200, 200))
        c = (color_bgr.b, color_bgr.g, color_bgr.r)

        thickness = 3 if is_garbage else 2
        cv2.rectangle(annotated, (x1, y1), (x2, y2), c, thickness)
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
        cv2.rectangle(annotated, (x1, y1 - th - 8), (x1 + tw + 4, y1), c, -1)
        cv2.putText(annotated, label, (x1 + 2, y1 - 4),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1)

    return annotated


def _draw_poses(frame: np.ndarray, poses) -> np.ndarray:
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
                cv2.line(frame, pt1, pt2, (0, 255, 255), 2)

        for j in range(17):
            if kps[j][2] > 0.4:
                cx, cy = int(kps[j][0]), int(kps[j][1])
                cv2.circle(frame, (cx, cy), 3, (0, 0, 255), -1)

    return frame


def _draw_confidence_gauge(frame: np.ndarray, x: int, y: int, confidence: float, label: str = "Confidence"):
    """Draw a horizontal confidence gauge bar."""
    bar_w = 150
    bar_h = 16

    # Background
    cv2.rectangle(frame, (x, y), (x + bar_w, y + bar_h), (40, 40, 40), -1)
    cv2.rectangle(frame, (x, y), (x + bar_w, y + bar_h), (80, 80, 80), 1)

    # Fill
    fill_w = int(confidence * bar_w)
    if confidence >= 0.7:
        fill_color = (0, 200, 0)  # green
    elif confidence >= 0.4:
        fill_color = (0, 200, 255)  # yellow
    else:
        fill_color = (0, 0, 200)  # red

    cv2.rectangle(frame, (x, y), (x + fill_w, y + bar_h), fill_color, -1)

    # Text
    text = f"{label}: {confidence:.0%}"
    cv2.putText(frame, text, (x + 4, y + 12),
                cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1)


def _draw_hud(frame: np.ndarray, buf_len: int, event: TriggerEvent = None) -> np.ndarray:
    global _last_trigger_text, _last_trigger_time, _last_confidence, _last_heuristic_scores
    h, w = frame.shape[:2]

    # Top status bar
    cv2.rectangle(frame, (0, 0), (w, 44), (15, 15, 25), -1)
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    cv2.putText(frame, f"SMART CITY CCTV | YOLO+LLM FUSION", (10, 18),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 220, 255), 1)
    cv2.putText(frame, f"{now_str} | FPS: {_fps_actual:.1f} | Buf: {buf_len}/{config.BUFFER_SIZE}",
                (10, 36), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (150, 150, 150), 1)

    # Detection counts (top-right)
    counts_text = f"P:{_detection_counts['person']} G:{_detection_counts['garbage']} D:{_detection_counts['dustbin']}"
    cv2.putText(frame, counts_text, (w - 200, 18),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, (180, 180, 180), 1)
    cv2.putText(frame, f"Model: {config.YOLO_DETECT_MODEL} | LLM: {config.OLLAMA_MODEL}",
                (w - 320, 36), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (120, 120, 120), 1)

    # Flash trigger alert
    if event:
        _last_trigger_text = event.event_type.replace("_", " ").upper()
        _last_trigger_time = time.time()
        _last_confidence = event.confidence
        _last_heuristic_scores = event.heuristic_scores

    if time.time() - _last_trigger_time < 4.0 and _last_trigger_text:
        alpha = int(abs(((time.time() * 4) % 2) - 1) * 180) + 75
        overlay = frame.copy()
        cv2.rectangle(overlay, (0, 48), (w, 100), (0, 0, 200), -1)
        cv2.addWeighted(overlay, 0.6, frame, 0.4, 0, frame)
        cv2.putText(frame, f"ALERT: {_last_trigger_text}",
                    (10, 78), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)

        # Confidence gauge in alert bar
        _draw_confidence_gauge(frame, w - 200, 55, _last_confidence, "Heuristic")

        # Heuristic signal bars (right side)
        if _last_heuristic_scores:
            y_base = 48
            scores = [
                ("Sep", _last_heuristic_scores.separation),
                ("Wrist", _last_heuristic_scores.wrist_trajectory),
                ("Appear", _last_heuristic_scores.sudden_appear),
                ("Walk", _last_heuristic_scores.walkaway),
                ("NoBin", _last_heuristic_scores.no_dustbin),
            ]
            for idx, (name, val) in enumerate(scores):
                y = y_base + 56 + idx * 14
                bar_len = int(val * 80)
                color = (0, 220, 0) if val > 0.5 else (0, 180, 255) if val > 0.2 else (80, 80, 80)
                cv2.rectangle(frame, (w - 200, y), (w - 200 + bar_len, y + 10), color, -1)
                cv2.putText(frame, f"{name}:{val:.2f}", (w - 195, y + 9),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.28, (200, 200, 200), 1)

    # Recent alerts log (bottom-left)
    y_offset = h - 20
    for alert_text in reversed(list(_recent_alerts)):
        cv2.putText(frame, alert_text, (10, y_offset),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.38, (100, 200, 255), 1)
        y_offset -= 16

    # Pipeline indicator (bottom-right)
    pipeline_y = h - 30
    stages = ["YOLO", "Track", "Pose", "Heur", "LLM"]
    for idx, stage in enumerate(stages):
        sx = w - 260 + idx * 52
        cv2.rectangle(frame, (sx, pipeline_y), (sx + 44, pipeline_y + 18), (0, 100, 80), -1)
        cv2.putText(frame, stage, (sx + 3, pipeline_y + 13),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.35, (0, 255, 200), 1)
        if idx < len(stages) - 1:
            cv2.putText(frame, ">", (sx + 46, pipeline_y + 13),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.35, (80, 80, 80), 1)

    return frame


# ---------------------------------------------------------------------------
# Detection buffer for annotated frames
# ---------------------------------------------------------------------------
class DetectionBuffer:
    """Stores recent detections/poses alongside frames for the annotator."""
    def __init__(self, maxlen: int = 25):
        self._detections = deque(maxlen=maxlen)
        self._poses = deque(maxlen=maxlen)

    def push(self, detections, poses):
        self._detections.append(detections)
        self._poses.append(poses)

    def snapshot(self):
        return list(self._detections), list(self._poses)


# ---------------------------------------------------------------------------
# Worker: trigger handler
# ---------------------------------------------------------------------------

def handle_trigger(event: TriggerEvent, frames: list, detections_list: list, poses_list: list):
    print(f"[worker] Handling {event.event_type} (confidence: {event.confidence:.2f}, IDs: {event.involved_ids})")
    try:
        video_path = export_buffer_to_mp4(frames, event.event_type)

        # Save thumbnail with annotations
        if frames:
            mid_idx = len(frames) // 2
            thumb_name = save_thumbnail(
                frames[mid_idx]["frame"],
                detections_list[mid_idx] if mid_idx < len(detections_list) else None,
                event.event_type,
            )
        else:
            thumb_name = None

        # Verify with LLM using ANNOTATED frames (key accuracy improvement!)
        result, confirmed_path = verify_with_gemini(
            video_path,
            event.event_type,
            frames=frames,
            detections_list=detections_list,
            poses_list=poses_list,
            heuristic_scores=event.heuristic_scores,
            confidence=event.confidence,
        )

        print(f"[worker] LLM result: {result}")

        ts = datetime.now().strftime("%H:%M:%S")
        if result.get("confirmed_event") and confirmed_path:
            # Build thumbnail full path for uploader
            thumb_path = None
            if thumb_name:
                from ai.gemini_verifier import THUMBNAIL_DIR
                import os
                thumb_path = os.path.join(THUMBNAIL_DIR, thumb_name)

            send_to_backend(result, confirmed_path, thumbnail_path=thumb_path)
            conf = result.get("confidence", event.confidence)
            _recent_alerts.append(
                f"[{ts}] CONFIRMED ({conf:.0%}): {result.get('event_type', '?')} - {result.get('summary', '')[:50]}"
            )
        else:
            _recent_alerts.append(
                f"[{ts}] Dismissed: {event.event_type} - {result.get('summary', 'not confirmed')[:50]}"
            )
            print("[worker] Event not confirmed by LLM. No alert sent.")
    except Exception as e:
        print(f"[worker] Unhandled error: {e}")
        import traceback
        traceback.print_exc()


# ---------------------------------------------------------------------------
# Main loop
# ---------------------------------------------------------------------------

def main():
    global _detection_counts, _fps_actual, _fps_timer, _fps_counter

    print(f"[main] Starting CCTV agent with YOLO+LLM Fusion")
    print(f"[main] YOLO Model: {config.YOLO_DETECT_MODEL}")
    print(f"[main] LLM Model: {config.OLLAMA_MODEL}")
    print(f"[main] Camera: {config.CAMERA_SOURCE}")
    print(f"[main] Heuristic threshold: {config.HEURISTIC_TRIGGER_THRESHOLD}")
    print(f"[main] Garbage classes: {len(config.GARBAGE_CLASS_IDS)} types")

    cap = create_capture(config.CAMERA_SOURCE)
    buffer = FrameBuffer(maxlen=config.BUFFER_SIZE)
    det_buffer = DetectionBuffer(maxlen=config.BUFFER_SIZE)
    detector = Detector()
    tracker = Tracker(frame_rate=config.TARGET_FPS)
    pose_estimator = PoseEstimator()
    heuristics = HeuristicsEngine()
    executor = ThreadPoolExecutor(max_workers=2)

    frame_interval = 1.0 / config.TARGET_FPS
    last_frame_time = 0.0

    print("[main] Press 'Q' in the CCTV window to quit.")

    # Start background worker for analyzing user-uploaded videos
    start_video_worker()
    print("[main] Video analysis worker started for public reports")

    try:
        for frame, timestamp in frame_generator(cap, config.TARGET_FPS):
            elapsed = time.time() - last_frame_time
            if elapsed < frame_interval:
                time.sleep(frame_interval - elapsed)
            last_frame_time = time.time()

            # FPS calculation
            _fps_counter += 1
            if time.time() - _fps_timer >= 1.0:
                _fps_actual = _fps_counter / (time.time() - _fps_timer)
                _fps_counter = 0
                _fps_timer = time.time()

            buffer.push(frame, timestamp)

            # --- Detection ---
            detections = detector.detect(frame)

            # --- Tracking ---
            tracked = tracker.update(detections)

            # Store detection data for annotated frame generation
            det_buffer.push(tracked, [])

            # --- Split by class ---
            if tracked.class_id is not None and len(tracked) > 0:
                person_mask = tracked.class_id == config.CLASS_PERSON
                garbage_mask = np.isin(tracked.class_id, list(config.GARBAGE_CLASS_IDS))
                dustbin_mask = tracked.class_id == config.CLASS_DUSTBIN
            else:
                person_mask = np.array([], dtype=bool)
                garbage_mask = np.array([], dtype=bool)
                dustbin_mask = np.array([], dtype=bool)

            # Update detection counts
            _detection_counts["person"] = int(person_mask.sum()) if len(person_mask) > 0 else 0
            _detection_counts["garbage"] = int(garbage_mask.sum()) if len(garbage_mask) > 0 else 0
            _detection_counts["dustbin"] = int(dustbin_mask.sum()) if len(dustbin_mask) > 0 else 0

            def _to_objects(det: sv.Detections, mask: np.ndarray):
                if len(mask) == 0:
                    return []
                sub = det[mask]
                if sub.tracker_id is None or len(sub) == 0:
                    return []
                return [
                    TrackedObject(
                        tracker_id=int(sub.tracker_id[i]),
                        class_id=int(sub.class_id[i]),
                        bbox_xyxy=sub.xyxy[i],
                    )
                    for i in range(len(sub))
                    if sub.tracker_id[i] is not None
                ]

            tracked_persons = _to_objects(tracked, person_mask)
            tracked_garbage = _to_objects(tracked, garbage_mask)
            tracked_dustbins = _to_objects(tracked, dustbin_mask)

            # --- Pose Estimation ---
            if len(person_mask) > 0 and person_mask.any():
                person_detections = tracked[person_mask]
                poses = pose_estimator.estimate(frame, person_detections)
            else:
                poses = []

            # Update detection buffer with poses
            if len(det_buffer._poses) > 0:
                det_buffer._poses[-1] = poses

            # --- Heuristics (confidence scoring) ---
            frame_data = FrameData(
                timestamp=timestamp,
                frame_shape=frame.shape,
                tracked_persons=tracked_persons,
                tracked_garbage=tracked_garbage,
                tracked_dustbins=tracked_dustbins,
                person_poses=poses,
            )
            event = heuristics.update(frame_data)

            if event:
                print(f"[main] TRIGGER: {event.event_type} (confidence: {event.confidence:.2f})")
                frames_snapshot = buffer.snapshot()
                detections_snap, poses_snap = det_buffer.snapshot()
                executor.submit(handle_trigger, event, frames_snapshot, detections_snap, poses_snap)

            # --- Graphical Visualisation ---
            annotated = _draw_detections(frame, tracked)
            annotated = _draw_poses(annotated, poses)
            annotated = _draw_hud(annotated, len(buffer), event)

            cv2.imshow("Smart City CCTV Agent | YOLO+LLM Fusion", annotated)
            key = cv2.waitKey(1) & 0xFF
            if key == ord("q") or key == 27:
                print("[main] Quit signal received.")
                break

    except KeyboardInterrupt:
        print("[main] Interrupted by user.")
    finally:
        executor.shutdown(wait=False)
        cap.release()
        cv2.destroyAllWindows()
        print("[main] Agent stopped.")


if __name__ == "__main__":
    main()
