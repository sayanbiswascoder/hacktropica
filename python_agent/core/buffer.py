import threading
import numpy as np
from collections import deque
from typing import List


class FrameBuffer:
    """
    Thread-safe rolling buffer of video frames.
    Oldest frame is automatically discarded when maxlen is reached.
    """

    def __init__(self, maxlen: int = 25):
        self._buffer: deque = deque(maxlen=maxlen)
        self._lock = threading.Lock()

    def push(self, frame: np.ndarray, timestamp: float) -> None:
        with self._lock:
            self._buffer.append({"frame": frame.copy(), "ts": timestamp})

    def snapshot(self) -> List[dict]:
        """Returns a frozen copy of the buffer contents for safe use in another thread."""
        with self._lock:
            return list(self._buffer)

    def __len__(self) -> int:
        with self._lock:
            return len(self._buffer)
