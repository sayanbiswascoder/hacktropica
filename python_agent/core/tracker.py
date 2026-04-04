import supervision as sv


class Tracker:
    """
    Wraps ByteTrack via the supervision library.
    Assigns stable integer tracker_ids to detections across frames.
    """

    def __init__(self, frame_rate: int = 5):
        self.tracker = sv.ByteTrack(
            track_activation_threshold=0.25,
            lost_track_buffer=30,
            minimum_matching_threshold=0.8,
            frame_rate=frame_rate,
        )

    def update(self, detections: sv.Detections) -> sv.Detections:
        """
        Takes a supervision Detections object (from sv.Detections.from_ultralytics)
        and returns the same detections with .tracker_id populated.
        """
        return self.tracker.update_with_detections(detections)
