import os
from dotenv import load_dotenv

load_dotenv()

# Camera source: int for webcam index, string for RTSP URL
_source = os.getenv("CAMERA_SOURCE", "0")
CAMERA_SOURCE = int(_source) if _source.isdigit() else _source

TARGET_FPS = int(os.getenv("TARGET_FPS", 5))
BUFFER_SECONDS = int(os.getenv("BUFFER_SECONDS", 5))
BUFFER_SIZE = TARGET_FPS * BUFFER_SECONDS  # 25 frames

# --- YOLO models (upgrade to medium for better accuracy) ---
YOLO_DETECT_MODEL = os.getenv("YOLO_DETECT_MODEL", "yolov8m.pt")
YOLO_POSE_MODEL = os.getenv("YOLO_POSE_MODEL", "yolov8n-pose.pt")
YOLO_CONFIDENCE_THRESHOLD = float(os.getenv("YOLO_CONFIDENCE_THRESHOLD", 0.45))

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:3001")

# --- Local AI (Ollama) — upgraded to LLaVA for better vision ---
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llava:7b")
OLLAMA_NUM_FRAMES = int(os.getenv("OLLAMA_NUM_FRAMES", 5))       # more frames = better temporal
OLLAMA_TIMEOUT = int(os.getenv("OLLAMA_TIMEOUT", 180))           # llava needs more time

# --- Heuristic thresholds ---
HIGH_VELOCITY_THRESHOLD = float(os.getenv("HIGH_VELOCITY_THRESHOLD", 600))
STATIONARY_THRESHOLD_SECONDS = float(os.getenv("STATIONARY_THRESHOLD_SECONDS", 2.0))
STATIONARY_PIXEL_DELTA = 10
LITTERING_SEPARATION_IOU = 0.05
DUSTBIN_PROXIMITY_IOU = 0.10
WRIST_CONFIDENCE_MIN = 0.6
TRIGGER_COOLDOWN_SECONDS = 30
GLOBAL_TRIGGER_COOLDOWN = 20
HIP_FLOOR_RATIO = 0.88
VIOLENCE_PERSON_DISTANCE_THRESHOLD = 75
VIOLENCE_MIN_CONSECUTIVE_FRAMES = 5

# --- Fusion pipeline thresholds ---
HEURISTIC_TRIGGER_THRESHOLD = float(os.getenv("HEURISTIC_TRIGGER_THRESHOLD", 0.45))
WALKAWAY_DISTANCE_THRESHOLD = float(os.getenv("WALKAWAY_DISTANCE_THRESHOLD", 80))
GARBAGE_APPEAR_VELOCITY = float(os.getenv("GARBAGE_APPEAR_VELOCITY", 30))
WRIST_GARBAGE_DISTANCE = float(os.getenv("WRIST_GARBAGE_DISTANCE", 120))

# --- COCO class IDs for detection ---
CLASS_PERSON = 0

# Garbage-related COCO classes (expanded for better coverage)
GARBAGE_CLASS_IDS = {
    39,   # bottle
    41,   # cup
    43,   # fork
    44,   # knife
    46,   # banana
    47,   # apple
    49,   # orange
    76,   # scissors
}

# Convenience aliases
CLASS_BOTTLE = 39     # primary garbage proxy

# Dustbin proxy (suitcase in COCO — retrain for production)
CLASS_DUSTBIN = 28

# Human-readable names for ALL detected classes
GARBAGE_CLASS_NAMES = {
    39: "bottle",
    41: "cup",
    43: "fork",
    44: "knife",
    46: "banana",
    47: "apple",
    49: "orange",
    76: "scissors",
}

# COCO Pose keypoint indices
KEYPOINT_WRIST_LEFT = 9
KEYPOINT_WRIST_RIGHT = 10
KEYPOINT_HIP_LEFT = 11
KEYPOINT_HIP_RIGHT = 12
