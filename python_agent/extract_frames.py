"""
Standalone frame extractor for public video reports.
Called by the Node.js backend to extract key frames from uploaded videos.

Usage:
  python extract_frames.py <video_path> <output_dir> [num_frames]

Outputs JPEG frames to output_dir as frame_001.jpg, frame_002.jpg, etc.
Prints the number of frames extracted to stdout.
"""

import sys
import os
import cv2


def extract_frames(video_path: str, output_dir: str, num_frames: int = 5) -> int:
    """Extract evenly-spaced key frames from a video file."""
    if not os.path.exists(video_path):
        print(f"ERROR: Video file not found: {video_path}", file=sys.stderr)
        return 0

    os.makedirs(output_dir, exist_ok=True)

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"ERROR: Cannot open video: {video_path}", file=sys.stderr)
        return 0

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if total_frames <= 0:
        # For streams/webcam captures, try reading frame-by-frame
        frames = []
        while len(frames) < num_frames * 10:  # Read up to 50 frames
            ret, frame = cap.read()
            if not ret:
                break
            frames.append(frame)
        cap.release()

        if not frames:
            print("ERROR: No frames could be read from video", file=sys.stderr)
            return 0

        total_frames = len(frames)
        if total_frames <= num_frames:
            indices = list(range(total_frames))
        else:
            indices = [int(i * (total_frames - 1) / (num_frames - 1)) for i in range(num_frames)]

        count = 0
        for idx in indices:
            out_path = os.path.join(output_dir, f"frame_{count + 1:03d}.jpg")
            cv2.imwrite(out_path, frames[idx], [cv2.IMWRITE_JPEG_QUALITY, 90])
            count += 1

        print(count)
        return count

    # Normal video file with known frame count
    if total_frames <= num_frames:
        indices = list(range(total_frames))
    else:
        indices = [int(i * (total_frames - 1) / (num_frames - 1)) for i in range(num_frames)]

    count = 0
    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ret, frame = cap.read()
        if not ret:
            continue

        # Resize large frames for efficiency
        h, w = frame.shape[:2]
        if w > 768:
            scale = 768 / w
            frame = cv2.resize(frame, (768, int(h * scale)))

        out_path = os.path.join(output_dir, f"frame_{count + 1:03d}.jpg")
        cv2.imwrite(out_path, frame, [cv2.IMWRITE_JPEG_QUALITY, 90])
        count += 1

    cap.release()
    print(count)
    return count


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python extract_frames.py <video_path> <output_dir> [num_frames]", file=sys.stderr)
        sys.exit(1)

    video_path = sys.argv[1]
    output_dir = sys.argv[2]
    num_frames = int(sys.argv[3]) if len(sys.argv) > 3 else 5

    extracted = extract_frames(video_path, output_dir, num_frames)
    if extracted == 0:
        sys.exit(1)
