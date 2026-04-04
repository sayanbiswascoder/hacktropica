import time
import cv2
import numpy as np
from typing import Generator, Union


def create_capture(source: Union[str, int]) -> cv2.VideoCapture:
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video source: {source}")
    return cap


def frame_generator(
    cap: cv2.VideoCapture, target_fps: int = 5
) -> Generator[tuple, None, None]:
    """
    Yields (frame_bgr, timestamp) at approximately target_fps.
    Reads the stream's native FPS and skips frames to match target rate.
    """
    native_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frame_interval = max(1, int(round(native_fps / target_fps)))
    frame_count = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            print("[capture] Stream ended or frame read failed. Retrying...")
            time.sleep(0.1)
            continue

        frame_count += 1
        if frame_count % frame_interval == 0:
            yield frame, time.time()
