"""
Enhanced heuristic trigger engine with multi-signal confidence scoring.

Instead of a binary trigger, this engine computes a weighted confidence
score from 5 independent signals. This dramatically reduces false positives
while catching more real events.

Signals for littering:
  S1: Person-garbage separation (was near, now far)          weight 0.30
  S2: Wrist trajectory toward garbage location               weight 0.20
  S3: Garbage appeared suddenly and is now stationary         weight 0.20
  S4: Person walking away from stationary garbage             weight 0.20
  S5: Garbage NOT near any dustbin                            weight 0.10
"""

import math
import time
from collections import defaultdict, deque
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import numpy as np
import supervision as sv

import config
from core.pose_estimator import PersonPose


# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------

@dataclass
class TrackedObject:
    tracker_id: int
    class_id: int
    bbox_xyxy: np.ndarray  # [x1, y1, x2, y2]


@dataclass
class FrameData:
    timestamp: float
    frame_shape: tuple          # (h, w, c)
    tracked_persons: List[TrackedObject]
    tracked_garbage: List[TrackedObject]
    tracked_dustbins: List[TrackedObject]
    person_poses: List[PersonPose]


@dataclass
class HeuristicScores:
    """Per-signal confidence breakdown for the dashboard."""
    separation: float = 0.0       # S1: person-garbage separation
    wrist_trajectory: float = 0.0  # S2: wrist → garbage trajectory
    sudden_appear: float = 0.0     # S3: garbage appeared suddenly
    walkaway: float = 0.0          # S4: person walking away
    no_dustbin: float = 0.0        # S5: not near dustbin
    combined: float = 0.0          # weighted total

    def to_dict(self) -> dict:
        return {
            "separation": round(self.separation, 3),
            "wrist_trajectory": round(self.wrist_trajectory, 3),
            "sudden_appear": round(self.sudden_appear, 3),
            "walkaway": round(self.walkaway, 3),
            "no_dustbin": round(self.no_dustbin, 3),
            "combined": round(self.combined, 3),
        }


@dataclass
class TriggerEvent:
    event_type: str             # "Littering_Suspected" | "Violence_Suspected"
    timestamp: float
    involved_ids: List[int] = field(default_factory=list)
    confidence: float = 0.0
    heuristic_scores: Optional[HeuristicScores] = None


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def _iou(a: np.ndarray, b: np.ndarray) -> float:
    ix1 = max(a[0], b[0])
    iy1 = max(a[1], b[1])
    ix2 = min(a[2], b[2])
    iy2 = min(a[3], b[3])
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter == 0:
        return 0.0
    area_a = (a[2] - a[0]) * (a[3] - a[1])
    area_b = (b[2] - b[0]) * (b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union > 0 else 0.0


def _center(bbox: np.ndarray):
    return ((bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2)


def _center_dist(a: np.ndarray, b: np.ndarray) -> float:
    ca, cb = _center(a), _center(b)
    return math.sqrt((ca[0] - cb[0]) ** 2 + (ca[1] - cb[1]) ** 2)


def _point_in_bbox(point: tuple, bbox: np.ndarray) -> bool:
    x, y = point
    return bbox[0] <= x <= bbox[2] and bbox[1] <= y <= bbox[3]


def _point_dist(a: tuple, b: tuple) -> float:
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)


def _find_nearest_person(
    target_bbox: np.ndarray, persons: List[TrackedObject]
) -> Optional[TrackedObject]:
    if not persons:
        return None
    return min(persons, key=lambda p: _center_dist(target_bbox, p.bbox_xyxy))


# ---------------------------------------------------------------------------
# Enhanced Littering Detector with Multi-Signal Confidence
# ---------------------------------------------------------------------------

# Signal weights (must sum to 1.0)
W_SEPARATION = 0.30
W_WRIST = 0.20
W_SUDDEN_APPEAR = 0.20
W_WALKAWAY = 0.20
W_NO_DUSTBIN = 0.10


class LitteringDetector:
    def __init__(self):
        self._stationary_state: Dict[int, dict] = {}
        self._garbage_owner: Dict[int, int] = {}       # garbage_id → person_id
        self._garbage_first_seen: Dict[int, dict] = {} # garbage_id → {ts, bbox}
        self._person_positions: Dict[int, deque] = defaultdict(
            lambda: deque(maxlen=15)
        )  # person_id → deque of (center, timestamp)
        self._cooldowns: Dict[str, float] = {}

    def _on_cooldown(self, key: str, now: float) -> bool:
        return (now - self._cooldowns.get(key, 0)) < config.TRIGGER_COOLDOWN_SECONDS

    def update(self, frame_data: FrameData) -> Optional[TriggerEvent]:
        now = frame_data.timestamp

        # Track person positions over time (for walkaway detection)
        for person in frame_data.tracked_persons:
            center = _center(person.bbox_xyxy)
            self._person_positions[person.tracker_id].append((center, now))

        for garbage in frame_data.tracked_garbage:
            gid = garbage.tracker_id
            cooldown_key = f"littering_{gid}"

            if self._on_cooldown(cooldown_key, now):
                continue

            # --- Track when garbage first appeared ---
            if gid not in self._garbage_first_seen:
                self._garbage_first_seen[gid] = {
                    "ts": now,
                    "bbox": garbage.bbox_xyxy.copy(),
                }

            # --- Find nearest person ---
            nearest = _find_nearest_person(garbage.bbox_xyxy, frame_data.tracked_persons)

            # --- S1: Person-Garbage Separation Signal ---
            s1_separation = 0.0
            if nearest:
                current_iou = _iou(garbage.bbox_xyxy, nearest.bbox_xyxy)
                if current_iou > config.LITTERING_SEPARATION_IOU:
                    # Still overlapping with person → person is holding/carrying it
                    self._garbage_owner[gid] = nearest.tracker_id
                    self._stationary_state.pop(gid, None)
                    continue
                else:
                    # Garbage separated from person
                    if gid in self._garbage_owner:
                        # Was previously owned → now separated
                        dist = _center_dist(garbage.bbox_xyxy, nearest.bbox_xyxy)
                        # Higher score for larger separation
                        s1_separation = min(1.0, dist / 200.0)

            # --- Stationary check ---
            last_state = self._stationary_state.get(gid)
            if last_state is None:
                self._stationary_state[gid] = {
                    "first_stationary_ts": now,
                    "last_bbox": garbage.bbox_xyxy.copy(),
                }
                continue

            delta = _center_dist(garbage.bbox_xyxy, last_state["last_bbox"])
            if delta > config.STATIONARY_PIXEL_DELTA:
                self._stationary_state[gid] = {
                    "first_stationary_ts": now,
                    "last_bbox": garbage.bbox_xyxy.copy(),
                }
                continue

            stationary_duration = now - last_state["first_stationary_ts"]
            self._stationary_state[gid]["last_bbox"] = garbage.bbox_xyxy.copy()

            if stationary_duration < config.STATIONARY_THRESHOLD_SECONDS:
                continue

            # Must have an owner (was carried by someone)
            if gid not in self._garbage_owner:
                continue

            owner_id = self._garbage_owner[gid]

            # --- S2: Wrist-Garbage Trajectory Signal ---
            s2_wrist = 0.0
            garbage_center = _center(garbage.bbox_xyxy)
            for pose in frame_data.person_poses:
                if pose.tracker_id == owner_id:
                    for wrist_idx in (config.KEYPOINT_WRIST_LEFT, config.KEYPOINT_WRIST_RIGHT):
                        kp = pose.keypoints[wrist_idx]
                        if kp[2] >= config.WRIST_CONFIDENCE_MIN:
                            wrist_pos = (kp[0], kp[1])
                            wrist_dist = _point_dist(wrist_pos, garbage_center)
                            if wrist_dist < config.WRIST_GARBAGE_DISTANCE:
                                s2_wrist = max(s2_wrist, 1.0 - (wrist_dist / config.WRIST_GARBAGE_DISTANCE))

            # --- S3: Sudden Appearance Signal ---
            s3_sudden = 0.0
            first_seen = self._garbage_first_seen.get(gid)
            if first_seen:
                time_since_appear = now - first_seen["ts"]
                if time_since_appear < 5.0:
                    # Appeared recently (within 5 seconds) → suspicious
                    s3_sudden = max(0.0, 1.0 - (time_since_appear / 5.0))

            # --- S4: Person Walking Away Signal ---
            s4_walkaway = 0.0
            owner_history = self._person_positions.get(owner_id, deque())
            if len(owner_history) >= 3:
                # Check if person is moving away from garbage
                recent_pos = owner_history[-1][0]
                older_pos = owner_history[-min(5, len(owner_history))][0]
                dist_recent = _point_dist(recent_pos, garbage_center)
                dist_older = _point_dist(older_pos, garbage_center)
                if dist_recent > dist_older + config.WALKAWAY_DISTANCE_THRESHOLD * 0.3:
                    # Person is moving away from garbage
                    walkaway_delta = dist_recent - dist_older
                    s4_walkaway = min(1.0, walkaway_delta / config.WALKAWAY_DISTANCE_THRESHOLD)

            # --- S5: No Dustbin Nearby Signal ---
            s5_no_dustbin = 1.0  # default: no dustbin nearby = suspicious
            for dustbin in frame_data.tracked_dustbins:
                if _iou(garbage.bbox_xyxy, dustbin.bbox_xyxy) > config.DUSTBIN_PROXIMITY_IOU:
                    s5_no_dustbin = 0.0
                    break
                closeness = _center_dist(garbage.bbox_xyxy, dustbin.bbox_xyxy)
                if closeness < 150:
                    s5_no_dustbin = max(0.0, closeness / 150.0)

            # --- Compute combined confidence score ---
            combined = (
                W_SEPARATION * s1_separation +
                W_WRIST * s2_wrist +
                W_SUDDEN_APPEAR * s3_sudden +
                W_WALKAWAY * s4_walkaway +
                W_NO_DUSTBIN * s5_no_dustbin
            )

            scores = HeuristicScores(
                separation=s1_separation,
                wrist_trajectory=s2_wrist,
                sudden_appear=s3_sudden,
                walkaway=s4_walkaway,
                no_dustbin=s5_no_dustbin,
                combined=combined,
            )

            if combined >= config.HEURISTIC_TRIGGER_THRESHOLD:
                self._cooldowns[cooldown_key] = now
                return TriggerEvent(
                    event_type="Littering_Suspected",
                    timestamp=now,
                    involved_ids=[owner_id, gid],
                    confidence=combined,
                    heuristic_scores=scores,
                )

        return None


# ---------------------------------------------------------------------------
# Violence detector — STRICT: requires multiple consecutive frames of evidence
# Guarded: minimum 2 tracked people required, both must have valid poses
# ---------------------------------------------------------------------------

class ViolenceDetector:
    def __init__(self):
        self._wrist_history: Dict[int, deque] = defaultdict(
            lambda: deque(maxlen=10)
        )
        self._cooldowns: Dict[str, float] = {}
        self._strike_evidence: Dict[str, int] = defaultdict(int)
        self._strike_last_seen: Dict[str, float] = {}
        # Multi-frame accumulation for ground-proximity violence
        self._ground_evidence: Dict[str, int] = defaultdict(int)
        self._ground_last_seen: Dict[str, float] = {}

    def _on_cooldown(self, key: str, now: float) -> bool:
        return (now - self._cooldowns.get(key, 0)) < config.TRIGGER_COOLDOWN_SECONDS

    def update(self, frame_data: FrameData) -> Optional[TriggerEvent]:
        now = frame_data.timestamp
        frame_h = frame_data.frame_shape[0]

        # ===== CRITICAL GUARD: need at least 2 tracked people =====
        if len(frame_data.tracked_persons) < 2:
            return None

        # ===== CRITICAL GUARD: need at least 2 valid poses =====
        if len(frame_data.person_poses) < 2:
            return None

        for pose in frame_data.person_poses:
            pid = pose.tracker_id
            for wrist_idx in (config.KEYPOINT_WRIST_LEFT, config.KEYPOINT_WRIST_RIGHT):
                kp = pose.keypoints[wrist_idx]
                if kp[2] >= config.WRIST_CONFIDENCE_MIN:
                    self._wrist_history[pid].append(((kp[0], kp[1]), now))

        # Clean up stale strike evidence (older than 1.5s)
        stale_keys = [k for k, t in self._strike_last_seen.items() if now - t > 1.5]
        for k in stale_keys:
            self._strike_evidence.pop(k, None)
            self._strike_last_seen.pop(k, None)

        # Clean up stale ground evidence
        stale_ground = [k for k, t in self._ground_last_seen.items() if now - t > 1.5]
        for k in stale_ground:
            self._ground_evidence.pop(k, None)
            self._ground_last_seen.pop(k, None)

        # --- Strike detection: high-velocity wrist contact ---
        for pid, history in self._wrist_history.items():
            if len(history) < 3:
                continue

            velocities = []
            for idx in range(-1, -3, -1):
                (x2, y2), t2 = history[idx]
                (x1, y1), t1 = history[idx - 1]
                dt = t2 - t1
                if dt <= 0:
                    continue
                v = math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2) / dt
                velocities.append(v)

            if not velocities:
                continue

            avg_velocity = sum(velocities) / len(velocities)
            if avg_velocity < config.HIGH_VELOCITY_THRESHOLD:
                continue

            (wx, wy), _ = history[-1]
            wrist_point = (wx, wy)
            for other in frame_data.tracked_persons:
                if other.tracker_id == pid:
                    continue

                pair_key = f"{min(pid, other.tracker_id)}_{max(pid, other.tracker_id)}"
                cooldown_key = f"violence_{pair_key}"

                if self._on_cooldown(cooldown_key, now):
                    continue

                if _point_in_bbox(wrist_point, other.bbox_xyxy):
                    self._strike_evidence[pair_key] += 1
                    self._strike_last_seen[pair_key] = now

                    if self._strike_evidence[pair_key] >= config.VIOLENCE_MIN_CONSECUTIVE_FRAMES:
                        self._cooldowns[cooldown_key] = now
                        self._strike_evidence[pair_key] = 0
                        return TriggerEvent(
                            event_type="Violence_Suspected",
                            timestamp=now,
                            involved_ids=[pid, other.tracker_id],
                            confidence=0.8,
                        )

        # --- Ground-proximity check: person on ground near another ---
        # STRICT: both persons must have valid poses, hip check is tighter,
        # and we require multi-frame accumulation (not single-frame trigger)
        poses_by_id = {p.tracker_id: p for p in frame_data.person_poses}
        persons = frame_data.tracked_persons

        for i, person_a in enumerate(persons):
            pose_a = poses_by_id.get(person_a.tracker_id)
            if pose_a is None:
                continue

            hip_l = pose_a.keypoints[config.KEYPOINT_HIP_LEFT]
            hip_r = pose_a.keypoints[config.KEYPOINT_HIP_RIGHT]
            # Require higher confidence on hip keypoints
            if hip_l[2] < 0.6 or hip_r[2] < 0.6:
                continue

            hip_y = (hip_l[1] + hip_r[1]) / 2
            if hip_y / frame_h < config.HIP_FLOOR_RATIO:
                continue

            for j, person_b in enumerate(persons):
                if i == j:
                    continue

                # Other person must also have a valid pose detected
                pose_b = poses_by_id.get(person_b.tracker_id)
                if pose_b is None:
                    continue

                dist = _center_dist(person_a.bbox_xyxy, person_b.bbox_xyxy)
                if dist > config.VIOLENCE_PERSON_DISTANCE_THRESHOLD:
                    continue

                pair_key = f"ground_{min(person_a.tracker_id, person_b.tracker_id)}_{max(person_a.tracker_id, person_b.tracker_id)}"
                cooldown_key = f"violence_{pair_key}"

                if self._on_cooldown(cooldown_key, now):
                    continue

                # Accumulate evidence over multiple frames instead of firing immediately
                self._ground_evidence[pair_key] += 1
                self._ground_last_seen[pair_key] = now

                if self._ground_evidence[pair_key] >= config.VIOLENCE_MIN_CONSECUTIVE_FRAMES:
                    self._cooldowns[cooldown_key] = now
                    self._ground_evidence[pair_key] = 0
                    return TriggerEvent(
                        event_type="Violence_Suspected",
                        timestamp=now,
                        involved_ids=[person_a.tracker_id, person_b.tracker_id],
                        confidence=0.7,
                    )

        return None


# ---------------------------------------------------------------------------
# Combined engine with global cooldown
# ---------------------------------------------------------------------------

class HeuristicsEngine:
    def __init__(self):
        self.littering = LitteringDetector()
        self.violence = ViolenceDetector()
        self._last_global_trigger: float = 0.0

    def update(self, frame_data: FrameData) -> Optional[TriggerEvent]:
        now = frame_data.timestamp

        if (now - self._last_global_trigger) < config.GLOBAL_TRIGGER_COOLDOWN:
            return None

        event = self.littering.update(frame_data)
        if event:
            self._last_global_trigger = now
            return event

        event = self.violence.update(frame_data)
        if event:
            self._last_global_trigger = now
            return event

        return None
