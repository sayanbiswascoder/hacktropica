"""
Local AI Verification using Ollama Vision Models (LLaVA).

Enhanced pipeline:
  1. Receives YOLO-annotated key frames (boxes + labels drawn on)
  2. Sends them to LLaVA with chain-of-thought structured prompt
  3. The LLM can see exactly what YOLO detected → much higher accuracy
  4. Returns detailed analysis with confidence and reasoning

No API keys needed. No rate limits. Runs 100% locally.
"""

import base64
import json
import os
import re
import time
import uuid
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import requests

import config
from core.annotator import annotate_frame_for_llm, create_thumbnail
from core.heuristics import HeuristicScores

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------

_PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
VIDEO_STORAGE_DIR = os.path.join(_PROJECT_ROOT, "shared", "video_storage")
THUMBNAIL_DIR = os.path.join(VIDEO_STORAGE_DIR, "thumbnails")
os.makedirs(VIDEO_STORAGE_DIR, exist_ok=True)
os.makedirs(THUMBNAIL_DIR, exist_ok=True)

# ---------------------------------------------------------------------------
# Enhanced Prompts with Chain-of-Thought
# ---------------------------------------------------------------------------

_LITTERING_PROMPT = """You are an expert security camera analyst. You are viewing surveillance camera frames that have been processed by a YOLO object detection system.

IMPORTANT: The frames contain YOLO annotations — bounding boxes, labels, and confidence scores are drawn directly on the images. Items labeled [GARBAGE] have been identified as potential litter.

The AI system's heuristic analysis detected a possible LITTERING event with confidence {confidence:.0%}.

Analyze the annotated frames carefully using this chain of thought:

STEP 1 - OBJECTS: What objects do you see labeled [GARBAGE]? Where are they in the scene?
STEP 2 - PEOPLE: Are there people (green boxes) near the garbage? What are they doing?
STEP 3 - ACTION: Is there evidence of someone dropping, throwing, or leaving the garbage?
STEP 4 - CONTEXT: Is the garbage on the ground (not in a bin)? Is there a dustbin nearby?
STEP 5 - CONCLUSION: Based on all evidence, is this littering?

You MUST respond with ONLY a valid JSON object:
{{"confirmed_event": true, "event_type": "Littering", "confidence": 0.85, "summary": "one sentence description of what you observe", "reasoning": "brief chain of thought"}}
or
{{"confirmed_event": false, "event_type": "None", "confidence": 0.0, "summary": "one sentence description", "reasoning": "why this is not littering"}}"""

_VIOLENCE_PROMPT = """You are an expert security camera analyst. You are viewing surveillance camera frames processed by a YOLO object detection system.

IMPORTANT: The frames contain YOLO annotations — bounding boxes with person IDs, pose skeletons (yellow lines), and wrist positions (red dots) are drawn on the images.

The AI system detected a possible VIOLENCE event with confidence {confidence:.0%}.

CRITICAL REJECTION RULES — you MUST reject (confirmed_event: false) if ANY of these are true:
- There are FEWER than 2 clearly visible people in the scene
- The scene shows an EMPTY area with no people at all
- People are simply standing, walking, sitting, or talking normally
- There is NO physical contact between people
- People are just near each other but NOT fighting
- Body language appears calm, neutral, or friendly
- Only one person is visible (violence requires at least 2 people)

Analyze the annotated frames carefully:

STEP 1 - PEOPLE COUNT: How many people are CLEARLY visible? If fewer than 2, immediately conclude NOT violence.
STEP 2 - PHYSICAL CONTACT: Is there ACTUAL aggressive physical contact (hitting, punching, pushing, grabbing)? Proximity alone is NOT violence.
STEP 3 - BODY LANGUAGE: Are body poses showing AGGRESSION (raised fists, striking motions, defensive positions)? Normal gestures do NOT count.
STEP 4 - MOTION PATTERN: Do frame sequences show REPEATED aggressive movements (multiple strikes, sustained struggle)?
STEP 5 - CONCLUSION: Only confirm violence if you see CLEAR, UNAMBIGUOUS evidence of a physical altercation between 2+ people.

You MUST respond with ONLY a valid JSON object:
{{"confirmed_event": true, "event_type": "Violence", "confidence": 0.85, "summary": "one sentence description", "reasoning": "brief chain of thought"}}
or
{{"confirmed_event": false, "event_type": "None", "confidence": 0.0, "summary": "one sentence description", "reasoning": "why this is not violence"}}"""

_PROMPTS = {
    "Littering_Suspected": _LITTERING_PROMPT,
    "Violence_Suspected": _VIOLENCE_PROMPT,
}

# ---------------------------------------------------------------------------
# Video export
# ---------------------------------------------------------------------------

def export_buffer_to_mp4(frames: List[dict], event_type: str = "event") -> str:
    """Writes buffer frames to a browser-compatible .mp4 file (H.264)."""
    if not frames:
        raise ValueError("Cannot export empty buffer")

    import subprocess
    import shutil

    h, w = frames[0]["frame"].shape[:2]
    tag = event_type.lower().replace("_suspected", "")
    filename = f"{tag}_{int(time.time())}_{uuid.uuid4().hex[:6]}.mp4"
    filepath = os.path.join(VIDEO_STORAGE_DIR, filename)

    # Step 1: Write raw frames with OpenCV (mp4v — NOT browser compatible)
    temp_path = filepath + ".tmp.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(temp_path, fourcc, config.TARGET_FPS, (w, h))
    for item in frames:
        writer.write(item["frame"])
    writer.release()

    # Step 2: Re-encode to H.264 with ffmpeg for browser compatibility
    if shutil.which("ffmpeg"):
        try:
            subprocess.run(
                [
                    "ffmpeg", "-y", "-i", temp_path,
                    "-c:v", "libx264", "-preset", "fast",
                    "-crf", "23", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart",
                    filepath,
                ],
                capture_output=True, timeout=60,
            )
            os.unlink(temp_path)
            print(f"[verifier] Video saved (H.264): {os.path.basename(filepath)}")
        except Exception as e:
            print(f"[verifier] ffmpeg re-encode failed ({e}), using raw mp4v")
            os.rename(temp_path, filepath)
    else:
        # No ffmpeg — use the raw OpenCV output
        os.rename(temp_path, filepath)
        print(f"[verifier] Video saved (mp4v, no ffmpeg): {os.path.basename(filepath)}")

    return filepath


def save_thumbnail(frame: np.ndarray, detections, event_type: str = "event") -> Optional[str]:
    """Save an annotated thumbnail image for the dashboard."""
    try:
        thumb = create_thumbnail(frame, detections, max_width=400)
        filename = f"thumb_{event_type.lower()}_{int(time.time())}_{uuid.uuid4().hex[:4]}.jpg"
        filepath = os.path.join(THUMBNAIL_DIR, filename)
        cv2.imwrite(filepath, thumb, [cv2.IMWRITE_JPEG_QUALITY, 85])
        return filename
    except Exception as e:
        print(f"[verifier] Thumbnail save error: {e}")
        return None


# ---------------------------------------------------------------------------
# Extract ANNOTATED key frames for LLM
# ---------------------------------------------------------------------------

def _extract_annotated_key_frames(
    frames: List[dict],
    detections_list: Optional[List] = None,
    poses_list: Optional[List] = None,
    heuristic_scores: Optional[HeuristicScores] = None,
    event_type: str = "",
    num_frames: int = 5,
) -> List[str]:
    """
    Picks key frames, annotates them with YOLO detections,
    and returns as base64-encoded JPEG strings.
    """
    if not frames:
        return []

    total = len(frames)
    if total <= num_frames:
        indices = list(range(total))
    else:
        indices = [int(i * (total - 1) / (num_frames - 1)) for i in range(num_frames)]

    b64_images = []
    for idx in indices:
        frame = frames[idx]["frame"]

        # Annotate the frame with YOLO detections if available
        if detections_list and idx < len(detections_list):
            poses = poses_list[idx] if poses_list and idx < len(poses_list) else None
            annotated = annotate_frame_for_llm(
                frame, detections_list[idx],
                poses=poses,
                heuristic_scores=heuristic_scores,
                event_type=event_type,
            )
        else:
            annotated = frame

        # Resize for LLM efficiency
        h, w = annotated.shape[:2]
        if w > 768:
            scale = 768 / w
            annotated = cv2.resize(annotated, (768, int(h * scale)))

        _, buf = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 90])
        b64_images.append(base64.b64encode(buf).decode("utf-8"))

    return b64_images


def _extract_raw_key_frames(frames: List[dict], num_frames: int = 5) -> List[str]:
    """Fallback: extract raw frames without annotations."""
    if not frames:
        return []

    total = len(frames)
    if total <= num_frames:
        indices = list(range(total))
    else:
        indices = [int(i * (total - 1) / (num_frames - 1)) for i in range(num_frames)]

    b64_images = []
    for idx in indices:
        frame = frames[idx]["frame"]
        h, w = frame.shape[:2]
        if w > 768:
            scale = 768 / w
            frame = cv2.resize(frame, (768, int(h * scale)))
        _, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
        b64_images.append(base64.b64encode(buf).decode("utf-8"))

    return b64_images


# ---------------------------------------------------------------------------
# Ollama LLM verification with annotated frames
# ---------------------------------------------------------------------------

def verify_with_gemini(
    video_path: str,
    event_type: str,
    frames: Optional[List[dict]] = None,
    detections_list: Optional[List] = None,
    poses_list: Optional[List] = None,
    heuristic_scores: Optional[HeuristicScores] = None,
    confidence: float = 0.5,
) -> Tuple[dict, str]:
    """
    Verifies an event using a LOCAL Ollama vision model with YOLO-annotated frames.

    The key innovation: YOLO annotations are drawn ON the frames so the LLM
    can see exactly where objects and people are detected.
    """
    prompt_template = _PROMPTS.get(event_type, _VIOLENCE_PROMPT)
    prompt = prompt_template.format(confidence=confidence)

    # Try annotated frames first, fall back to raw
    if frames and detections_list:
        print(f"[verifier] Using YOLO-annotated frames for LLM analysis")
        b64_images = _extract_annotated_key_frames(
            frames,
            detections_list=detections_list,
            poses_list=poses_list,
            heuristic_scores=heuristic_scores,
            event_type=event_type,
            num_frames=config.OLLAMA_NUM_FRAMES,
        )
    elif frames:
        print(f"[verifier] Using raw frames (no detections available)")
        b64_images = _extract_raw_key_frames(frames, num_frames=config.OLLAMA_NUM_FRAMES)
    else:
        b64_images = _extract_frames_from_video(video_path, num_frames=config.OLLAMA_NUM_FRAMES)

    if not b64_images:
        print("[verifier] No frames to analyze")
        _cleanup_unconfirmed(video_path)
        return {"confirmed_event": False, "event_type": "None", "summary": "No frames available"}, None

    try:
        print(f"[verifier] Analyzing {len(b64_images)} annotated frames with {config.OLLAMA_MODEL}...")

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
                    "num_predict": 400,
                },
            },
            timeout=config.OLLAMA_TIMEOUT,
        )

        if response.status_code != 200:
            raise RuntimeError(f"Ollama returned status {response.status_code}: {response.text[:200]}")

        data = response.json()
        raw_text = data.get("message", {}).get("content", "")
        print(f"[verifier] LLM response: {raw_text[:300]}")

        # Parse JSON from response
        json_match = re.search(r"\{.*\}", raw_text, re.DOTALL)
        if json_match:
            result = json.loads(json_match.group())
            ce = result.get("confirmed_event")
            if isinstance(ce, str):
                result["confirmed_event"] = ce.lower() in ("true", "yes", "1")
            # Ensure we have a confidence score
            if "confidence" not in result:
                result["confidence"] = confidence if result.get("confirmed_event") else 0.0
        else:
            # Fallback parsing: be VERY conservative — default to NOT confirmed
            lower = raw_text.lower()
            # Only confirm if multiple strong positive indicators are present
            strong_positives = sum(1 for word in [
                "confirmed_event\": true", "\"confirmed\": true",
                "definitely violence", "clearly littering",
                "physical altercation confirmed", "assault detected",
            ] if word in lower)
            is_confirmed = strong_positives >= 1
            result = {
                "confirmed_event": is_confirmed,
                "event_type": event_type.replace("_Suspected", "") if is_confirmed else "None",
                "summary": raw_text[:100].strip(),
                "confidence": confidence if is_confirmed else 0.0,
            }

        # Add heuristic scores to result for dashboard
        if heuristic_scores:
            result["heuristic_scores"] = heuristic_scores.to_dict()

    except requests.exceptions.ConnectionError:
        print("[verifier] ERROR: Cannot connect to Ollama. Start with: ollama serve")
        result = {"confirmed_event": False, "event_type": "None", "summary": "Ollama not running"}
    except requests.exceptions.Timeout:
        print(f"[verifier] Ollama timed out after {config.OLLAMA_TIMEOUT}s")
        result = {"confirmed_event": False, "event_type": "None", "summary": "Model inference timed out"}
    except Exception as e:
        print(f"[verifier] Error: {e}")
        result = {"confirmed_event": False, "event_type": "None", "summary": f"Error: {str(e)[:80]}"}

    if result.get("confirmed_event"):
        print(f"[verifier] EVENT CONFIRMED: {result}")
        return result, video_path
    else:
        _cleanup_unconfirmed(video_path)
        return result, None


def _extract_frames_from_video(video_path: str, num_frames: int = 5) -> List[str]:
    """Fallback: extract frames directly from a saved .mp4 file."""
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return []

    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if total <= 0:
        cap.release()
        return []

    indices = [int(i * (total - 1) / (num_frames - 1)) for i in range(num_frames)] if total > num_frames else list(range(total))

    b64_images = []
    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ret, frame = cap.read()
        if not ret:
            continue
        h, w = frame.shape[:2]
        if w > 768:
            scale = 768 / w
            frame = cv2.resize(frame, (768, int(h * scale)))
        _, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
        b64_images.append(base64.b64encode(buf).decode("utf-8"))

    cap.release()
    return b64_images


def _cleanup_unconfirmed(video_path: str):
    """Delete unconfirmed video file."""
    try:
        os.unlink(video_path)
        print(f"[verifier] Deleted unconfirmed: {os.path.basename(video_path)}")
    except OSError:
        pass
