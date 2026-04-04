"""
Sends a confirmed event + video clip + confidence data to the Node.js backend.
"""

import base64
import os
from datetime import datetime, timezone

import cv2
import requests

import config


def send_to_backend(gemini_result: dict, video_path: str, thumbnail_path: str = None) -> bool:
    """
    POSTs the confirmed event data, video file, and optional thumbnail
    to Express /api/alerts. Returns True on success.
    """
    url = f"{config.BACKEND_URL}/api/alerts"

    try:
        files = {}
        with open(video_path, "rb") as f:
            files["video"] = ("event.mp4", f, "video/mp4")

            # Attach thumbnail if available
            if thumbnail_path and os.path.exists(thumbnail_path):
                thumb_f = open(thumbnail_path, "rb")
                files["thumbnail"] = ("thumb.jpg", thumb_f, "image/jpeg")

            # Build data payload with confidence scores
            data = {
                "event_type": gemini_result.get("event_type", "Unknown").lower(),
                "summary": gemini_result.get("summary", ""),
                "confirmed_event": "true",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "confidence_score": str(gemini_result.get("confidence", 0.0)),
                "reasoning": gemini_result.get("reasoning", ""),
            }

            # Add heuristic scores as JSON string
            heuristic_scores = gemini_result.get("heuristic_scores")
            if heuristic_scores:
                import json
                data["heuristic_scores"] = json.dumps(heuristic_scores)

            response = requests.post(url, data=data, files=files, timeout=30)

            # Close thumbnail file if opened
            if "thumbnail" in files:
                thumb_f.close()

        if response.status_code == 201:
            print(f"[uploader] Alert sent successfully. ID: {response.json().get('_id')}")
            try:
                os.unlink(video_path)
            except OSError:
                pass
            return True
        else:
            print(f"[uploader] Backend returned {response.status_code}: {response.text}")
            return False

    except requests.RequestException as e:
        print(f"[uploader] Failed to reach backend: {e}")
        return False
