"""
Video Analysis Worker — Runs in a background thread in the Python agent.

Polls the backend for pending public reports, downloads the video,
runs the full YOLO+Pose+Heuristics+Ollama LLM pipeline on it,
and sends results back to the backend.

This is the SAME pipeline used for live CCTV analysis, ensuring
consistent and accurate results for user-uploaded videos.
"""

import base64
import json
import os
import threading
import time
import traceback
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import requests
import supervision as sv

import config
from core.detector import Detector, CLASS_NAMES
from core.heuristics import (
    FrameData, HeuristicsEngine, TrackedObject, HeuristicScores
)
from core.pose_estimator import PoseEstimator
from core.tracker import Tracker
from core.annotator import annotate_frame_for_llm
from ai.gemini_verifier import (
    _extract_annotated_key_frames,
    _extract_raw_key_frames,
    THUMBNAIL_DIR,
)

# ---------------------------------------------------------------------------
# Prompts for user-uploaded video analysis (more detailed than live)
# ---------------------------------------------------------------------------

_UPLOAD_LITTERING_PROMPT = """You are an expert security camera analyst reviewing a user-submitted surveillance video that has been processed by a YOLO object detection system.

IMPORTANT: The frames contain YOLO annotations — bounding boxes, labels, and confidence scores drawn directly on the images. Items labeled [GARBAGE] have been identified as potential litter.

YOLO detection summary from frame analysis:
{detection_summary}

Analyze the annotated frames using this chain of thought:

STEP 1 - OBJECTS: What objects do you see labeled [GARBAGE]? Where are they in the scene?
STEP 2 - PEOPLE: Are there people (green boxes) near the garbage? What are they doing?
STEP 3 - ACTION: Is there evidence of someone dropping, throwing, or leaving the garbage?
STEP 4 - CONTEXT: Is the garbage on the ground (not in a bin)? Is there a dustbin nearby?
STEP 5 - CONCLUSION: Based on ALL the evidence, is this littering?

CRITICAL: Be conservative. Only confirm if you see CLEAR evidence of littering behavior.

You MUST respond with ONLY a valid JSON object:
{{"confirmed_event": true, "event_type": "littering", "confidence": 0.85, "summary": "description", "reasoning": "chain of thought"}}
or
{{"confirmed_event": false, "event_type": "none", "confidence": 0.0, "summary": "description", "reasoning": "why this is not littering"}}"""

_UPLOAD_VIOLENCE_PROMPT = """You are an expert security analyst reviewing a user-submitted video for signs of violence.

IMPORTANT: The frames contain YOLO annotations — bounding boxes with person IDs, pose skeletons (yellow lines), and wrist positions (red dots).

YOLO detection summary from frame analysis:
{detection_summary}

CRITICAL REJECTION RULES — you MUST reject (confirmed_event: false) if ANY of these are true:
- There are FEWER than 2 clearly visible people in the scene
- The scene shows an EMPTY area with no people at all
- People are simply standing, walking, sitting, or talking normally
- There is NO physical contact between people
- Body language appears calm, neutral, or friendly

Analyze the annotated frames:

STEP 1 - PEOPLE COUNT: How many people are CLEARLY visible? If fewer than 2, REJECT.
STEP 2 - PHYSICAL CONTACT: Is there ACTUAL aggressive physical contact?
STEP 3 - BODY LANGUAGE: Are body poses showing AGGRESSION (raised fists, striking motions)?
STEP 4 - MOTION PATTERN: Do frames show REPEATED aggressive movements?
STEP 5 - CONCLUSION: Only confirm if CLEAR, UNAMBIGUOUS evidence of physical altercation.

You MUST respond with ONLY a valid JSON object:
{{"confirmed_event": true, "event_type": "violence", "confidence": 0.85, "summary": "description", "reasoning": "chain of thought"}}
or
{{"confirmed_event": false, "event_type": "none", "confidence": 0.0, "summary": "description", "reasoning": "why this is not violence"}}"""

_UPLOAD_GENERAL_PROMPT = """You are an expert security and public safety analyst reviewing a user-submitted video.

IMPORTANT: The frames contain YOLO annotations — bounding boxes, labels, and confidence scores drawn directly on the images.

YOLO detection summary from frame analysis:
{detection_summary}

Analyze these frames for any issues:
1. LITTERING — Someone improperly discarding trash/waste
2. VIOLENCE — Physical altercation, assault, or aggressive behavior

STEP 1 - SCENE: What do you see? Describe the environment and objects.
STEP 2 - PEOPLE: How many people? What are they doing?
STEP 3 - LITTERING CHECK: Any evidence of garbage being dropped/thrown?
STEP 4 - VIOLENCE CHECK: Any evidence of aggressive physical contact between 2+ people?
STEP 5 - CONCLUSION: What is your verdict?

CRITICAL: Be conservative. Only confirm events with CLEAR visual evidence.

You MUST respond with ONLY a valid JSON object:
{{"confirmed_event": true, "event_type": "littering or violence", "confidence": 0.85, "summary": "description", "reasoning": "reasoning"}}
or
{{"confirmed_event": false, "event_type": "none", "confidence": 0.0, "summary": "description", "reasoning": "no violations detected"}}"""

_UPLOAD_PROMPTS = {
    "violence": _UPLOAD_VIOLENCE_PROMPT,
    "littering": _UPLOAD_LITTERING_PROMPT,
    "general": _UPLOAD_GENERAL_PROMPT,
}


# ---------------------------------------------------------------------------
# Video analysis — full YOLO + Pose + Heuristics + LLM pipeline
# ---------------------------------------------------------------------------

class VideoAnalyzer:
    """Runs the full detection pipeline on a video file."""

    def __init__(self):
        self.detector = Detector()
        self.pose_estimator = PoseEstimator()
        self.tracker = Tracker(frame_rate=config.TARGET_FPS)
        print("[video_analyzer] Initialized YOLO detector, pose estimator, tracker")

    def analyze_video(
        self,
        video_path: str,
        event_category: str = "general",
    ) -> dict:
        """
        Runs the full pipeline on a video file:
        1. Extract frames
        2. Run YOLO detection + tracking on each frame
        3. Run pose estimation
        4. Run heuristics for scoring
        5. Send annotated frames to Ollama LLM for verification
        6. Return structured result
        """
        print(f"[video_analyzer] Analyzing video: {video_path}")
        print(f"[video_analyzer] Event category: {event_category}")

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            return {
                "confirmed_event": False,
                "event_type": "none",
                "confidence": 0.0,
                "summary": "Failed to open video file",
                "reasoning": f"Could not open: {video_path}",
            }

        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        fps = cap.get(cv2.CAP_PROP_FPS) or config.TARGET_FPS
        print(f"[video_analyzer] Video: {total_frames} frames, {fps:.1f} FPS")

        # --- Phase 1: Run YOLO + Tracking + Pose on all frames ---
        # Reset tracker for fresh analysis
        self.tracker = Tracker(frame_rate=int(fps))
        heuristics = HeuristicsEngine()

        all_frames = []          # raw frames
        all_detections = []      # tracked detections per frame
        all_poses = []           # poses per frame
        detection_stats = {
            "max_persons": 0,
            "max_garbage": 0,
            "total_person_frames": 0,
            "total_garbage_frames": 0,
            "dustbin_seen": False,
            "classes_detected": set(),
        }
        heuristic_events = []

        frame_idx = 0
        sample_interval = max(1, int(fps / config.TARGET_FPS))  # Process at ~TARGET_FPS

        while True:
            ret, frame = cap.read()
            if not ret:
                break

            # Sample frames at TARGET_FPS rate
            if frame_idx % sample_interval != 0:
                frame_idx += 1
                continue

            timestamp = frame_idx / fps

            # Resize large frames
            h, w = frame.shape[:2]
            if w > 1280:
                scale = 1280 / w
                frame = cv2.resize(frame, (1280, int(h * scale)))

            # YOLO detection
            detections = self.detector.detect(frame)

            # Tracking
            tracked = self.tracker.update(detections)

            # Split by class
            if tracked.class_id is not None and len(tracked) > 0:
                person_mask = tracked.class_id == config.CLASS_PERSON
                garbage_mask = np.isin(tracked.class_id, list(config.GARBAGE_CLASS_IDS))
                dustbin_mask = tracked.class_id == config.CLASS_DUSTBIN
            else:
                person_mask = np.array([], dtype=bool)
                garbage_mask = np.array([], dtype=bool)
                dustbin_mask = np.array([], dtype=bool)

            # Update stats
            n_persons = int(person_mask.sum()) if len(person_mask) > 0 else 0
            n_garbage = int(garbage_mask.sum()) if len(garbage_mask) > 0 else 0
            n_dustbin = int(dustbin_mask.sum()) if len(dustbin_mask) > 0 else 0

            detection_stats["max_persons"] = max(detection_stats["max_persons"], n_persons)
            detection_stats["max_garbage"] = max(detection_stats["max_garbage"], n_garbage)
            if n_persons > 0:
                detection_stats["total_person_frames"] += 1
            if n_garbage > 0:
                detection_stats["total_garbage_frames"] += 1
            if n_dustbin > 0:
                detection_stats["dustbin_seen"] = True

            # Track classes seen
            if tracked.class_id is not None:
                for cid in tracked.class_id:
                    name = CLASS_NAMES.get(int(cid), f"cls_{cid}")
                    detection_stats["classes_detected"].add(name)

            # Convert to TrackedObjects
            def _to_objects(det, mask):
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

            # Pose estimation
            if len(person_mask) > 0 and person_mask.any():
                person_detections = tracked[person_mask]
                poses = self.pose_estimator.estimate(frame, person_detections)
            else:
                poses = []

            # Heuristics check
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
                heuristic_events.append(event)

            # Store for LLM analysis
            all_frames.append({"frame": frame, "ts": timestamp})
            all_detections.append(tracked)
            all_poses.append(poses)

            frame_idx += 1

        cap.release()

        total_processed = len(all_frames)
        print(f"[video_analyzer] Processed {total_processed} frames")
        print(f"[video_analyzer] Stats: {detection_stats['max_persons']} max persons, "
              f"{detection_stats['max_garbage']} max garbage, "
              f"heuristic events: {len(heuristic_events)}")

        if total_processed == 0:
            return {
                "confirmed_event": False,
                "event_type": "none",
                "confidence": 0.0,
                "summary": "No frames could be processed from video",
                "reasoning": "Video appears to be empty or corrupted",
            }

        # --- Phase 2: Build detection summary for LLM ---
        detection_stats["classes_detected"] = list(detection_stats["classes_detected"])
        detection_summary = (
            f"Frames analyzed: {total_processed}\n"
            f"Max persons in any frame: {detection_stats['max_persons']}\n"
            f"Max garbage items in any frame: {detection_stats['max_garbage']}\n"
            f"Frames with persons: {detection_stats['total_person_frames']}/{total_processed}\n"
            f"Frames with garbage: {detection_stats['total_garbage_frames']}/{total_processed}\n"
            f"Dustbin detected: {'Yes' if detection_stats['dustbin_seen'] else 'No'}\n"
            f"Classes detected: {', '.join(detection_stats['classes_detected']) or 'none'}\n"
            f"Heuristic triggers: {len(heuristic_events)}"
        )

        # If heuristics triggered, include details
        if heuristic_events:
            best_event = max(heuristic_events, key=lambda e: e.confidence)
            detection_summary += (
                f"\nStrongest heuristic: {best_event.event_type} "
                f"(confidence: {best_event.confidence:.2f})"
            )

        # --- Phase 3: Select key frames and annotate for LLM ---
        num_key_frames = min(config.OLLAMA_NUM_FRAMES, total_processed)

        # Use the best heuristic event's scores if available
        best_scores = None
        if heuristic_events:
            best_event = max(heuristic_events, key=lambda e: e.confidence)
            best_scores = best_event.heuristic_scores

        b64_images = _extract_annotated_key_frames(
            all_frames,
            detections_list=all_detections,
            poses_list=all_poses,
            heuristic_scores=best_scores,
            event_type=event_category,
            num_frames=num_key_frames,
        )

        if not b64_images:
            b64_images = _extract_raw_key_frames(all_frames, num_frames=num_key_frames)

        if not b64_images:
            return {
                "confirmed_event": False,
                "event_type": "none",
                "confidence": 0.0,
                "summary": "Could not extract frames for analysis",
                "reasoning": "Frame extraction failed",
            }

        # --- Phase 4: LLM verification ---
        prompt_template = _UPLOAD_PROMPTS.get(event_category, _UPLOAD_GENERAL_PROMPT)
        prompt = prompt_template.format(detection_summary=detection_summary)

        try:
            print(f"[video_analyzer] Sending {len(b64_images)} annotated frames to {config.OLLAMA_MODEL}...")

            import re

            response = requests.post(
                f"{config.OLLAMA_URL}/api/chat",
                json={
                    "model": config.OLLAMA_MODEL,
                    "messages": [
                        {
                            "role": "user",
                            "content": prompt,
                            "images": b64_images,
                        }
                    ],
                    "stream": False,
                    "options": {
                        "temperature": 0.1,
                        "num_predict": 500,
                    },
                },
                timeout=config.OLLAMA_TIMEOUT,
            )

            if response.status_code != 200:
                raise RuntimeError(f"Ollama returned {response.status_code}: {response.text[:200]}")

            data = response.json()
            raw_text = data.get("message", {}).get("content", "")
            print(f"[video_analyzer] LLM response: {raw_text[:300]}")

            # Parse JSON from response
            json_match = re.search(r"\{.*\}", raw_text, re.DOTALL)
            if json_match:
                result = json.loads(json_match.group())
                ce = result.get("confirmed_event")
                if isinstance(ce, str):
                    result["confirmed_event"] = ce.lower() in ("true", "yes", "1")
                if "confidence" not in result:
                    result["confidence"] = 0.0
            else:
                # Conservative fallback
                result = {
                    "confirmed_event": False,
                    "event_type": "none",
                    "confidence": 0.0,
                    "summary": raw_text[:200].strip(),
                    "reasoning": "Could not parse structured response from LLM",
                }

        except requests.exceptions.ConnectionError:
            print("[video_analyzer] ERROR: Cannot connect to Ollama")
            result = {
                "confirmed_event": False,
                "event_type": "none",
                "confidence": 0.0,
                "summary": "AI analysis unavailable - Ollama not running",
                "reasoning": "Connection refused",
            }
        except requests.exceptions.Timeout:
            print(f"[video_analyzer] Ollama timed out after {config.OLLAMA_TIMEOUT}s")
            result = {
                "confirmed_event": False,
                "event_type": "none",
                "confidence": 0.0,
                "summary": "AI analysis timed out",
                "reasoning": "Model inference exceeded timeout",
            }
        except Exception as e:
            print(f"[video_analyzer] Error: {e}")
            result = {
                "confirmed_event": False,
                "event_type": "none",
                "confidence": 0.0,
                "summary": f"Analysis error: {str(e)[:80]}",
                "reasoning": str(e),
            }

        # Enrich result with detection stats
        result["detection_stats"] = {
            "frames_analyzed": total_processed,
            "max_persons": detection_stats["max_persons"],
            "max_garbage": detection_stats["max_garbage"],
            "heuristic_triggers": len(heuristic_events),
            "classes_detected": detection_stats["classes_detected"],
        }

        print(f"[video_analyzer] Analysis complete: confirmed={result.get('confirmed_event')}, "
              f"confidence={result.get('confidence', 0):.2f}")

        return result


# ---------------------------------------------------------------------------
# Background poll worker — watches backend for pending reports
# ---------------------------------------------------------------------------

_analyzer: Optional[VideoAnalyzer] = None
_worker_thread: Optional[threading.Thread] = None
_stop_event = threading.Event()

POLL_INTERVAL = int(os.getenv("VIDEO_POLL_INTERVAL", 5))  # seconds


def _poll_and_analyze():
    """Worker loop: polls backend for pending reports and analyzes them."""
    global _analyzer

    # Lazy-init the analyzer (loads YOLO models)
    if _analyzer is None:
        print("[video_worker] Initializing video analyzer (loading models)...")
        _analyzer = VideoAnalyzer()

    print(f"[video_worker] Worker started. Polling every {POLL_INTERVAL}s")
    print(f"[video_worker] Backend URL: {config.BACKEND_URL}")

    while not _stop_event.is_set():
        try:
            # Poll backend for pending reports
            resp = requests.get(
                f"{config.BACKEND_URL}/api/reports/pending",
                timeout=10,
            )

            if resp.status_code != 200:
                _stop_event.wait(POLL_INTERVAL)
                continue

            pending = resp.json()
            if not pending:
                _stop_event.wait(POLL_INTERVAL)
                continue

            print(f"[video_worker] Found {len(pending)} pending report(s)")

            for report in pending:
                if _stop_event.is_set():
                    break

                alert_id = report.get("_id")
                video_filename = report.get("video_path")
                event_category = report.get("event_type", "general")

                if not alert_id or not video_filename:
                    continue

                print(f"[video_worker] Processing report {alert_id}: {video_filename}")

                # Notify backend we're analyzing
                try:
                    requests.post(
                        f"{config.BACKEND_URL}/api/reports/{alert_id}/status",
                        json={"status": "analyzing"},
                        timeout=10,
                    )
                except Exception:
                    pass

                # Resolve the video path (stored in shared/video_storage/)
                # __file__ is python_agent/ai/video_analyzer.py
                # Go up 2 levels: ai/ → python_agent/ → project_root/
                video_path = os.path.abspath(
                    os.path.join(
                        os.path.dirname(__file__),
                        "..", "..", "shared", "video_storage", video_filename
                    )
                )

                if not os.path.exists(video_path):
                    print(f"[video_worker] Video not found: {video_path}")
                    _send_result(alert_id, {
                        "confirmed_event": False,
                        "event_type": "none",
                        "confidence": 0.0,
                        "summary": "Video file not found",
                        "reasoning": f"File missing: {video_filename}",
                    })
                    continue

                # Run the full analysis pipeline
                try:
                    result = _analyzer.analyze_video(video_path, event_category)
                    _send_result(alert_id, result)
                except Exception as e:
                    print(f"[video_worker] Analysis failed for {alert_id}: {e}")
                    traceback.print_exc()
                    _send_result(alert_id, {
                        "confirmed_event": False,
                        "event_type": "none",
                        "confidence": 0.0,
                        "summary": f"Analysis error: {str(e)[:100]}",
                        "reasoning": str(e),
                    })

        except requests.exceptions.ConnectionError:
            # Backend not running — wait and retry
            pass
        except Exception as e:
            print(f"[video_worker] Poll error: {e}")
            traceback.print_exc()

        _stop_event.wait(POLL_INTERVAL)

    print("[video_worker] Worker stopped.")


def _send_result(alert_id: str, result: dict):
    """Send analysis result back to the backend."""
    try:
        # Normalize confirmed_event
        if isinstance(result.get("confirmed_event"), str):
            result["confirmed_event"] = result["confirmed_event"].lower() in ("true", "yes", "1")

        payload = {
            "status": "completed",
            "confirmed_event": bool(result.get("confirmed_event", False)),
            "confidence_score": min(1.0, max(0.0, float(result.get("confidence", 0.0)))),
            "event_type": result.get("event_type", "none"),
            "summary": result.get("summary", "Analysis complete"),
            "reasoning": result.get("reasoning", ""),
        }

        # Include detection stats if available
        if "detection_stats" in result:
            payload["detection_stats"] = result["detection_stats"]

        resp = requests.post(
            f"{config.BACKEND_URL}/api/reports/{alert_id}/result",
            json=payload,
            timeout=15,
        )

        if resp.status_code == 200:
            print(f"[video_worker] Result sent for {alert_id}: "
                  f"{'CONFIRMED' if payload['confirmed_event'] else 'NOT CONFIRMED'} "
                  f"({payload['confidence_score']:.0%})")
        else:
            print(f"[video_worker] Backend returned {resp.status_code} for result update")

    except Exception as e:
        print(f"[video_worker] Failed to send result for {alert_id}: {e}")


def start_worker():
    """Start the background video analysis worker thread."""
    global _worker_thread, _stop_event

    if _worker_thread and _worker_thread.is_alive():
        print("[video_worker] Worker already running")
        return

    _stop_event.clear()
    _worker_thread = threading.Thread(
        target=_poll_and_analyze,
        name="VideoAnalysisWorker",
        daemon=True,
    )
    _worker_thread.start()
    print("[video_worker] Background video analysis worker started")


def stop_worker():
    """Stop the background video analysis worker thread."""
    global _worker_thread

    if _worker_thread and _worker_thread.is_alive():
        print("[video_worker] Stopping worker...")
        _stop_event.set()
        _worker_thread.join(timeout=10)
        print("[video_worker] Worker stopped")
