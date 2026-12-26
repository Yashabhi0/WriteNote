#!/usr/bin/env python3
"""
GesturePen Studio — Optional Local Webcam & Lighting Diagnostics.

Benchmarks real camera resolution, frame rate, lighting brightness, contrast,
and focus sharpness so you can optimize laptop webcam accuracy before a session.

Optional dependency: opencv-python (see python/requirements.txt).
"""

from __future__ import annotations

import argparse
import sys
import time


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark webcam FPS and lighting quality.")
    parser.add_argument("--camera", type=int, default=0, help="Camera index (default: 0)")
    parser.add_argument("--frames", type=int, default=90, help="Number of frames to sample")
    args = parser.parse_args()

    try:
        import cv2  # type: ignore[import-not-found]
    except ImportError:
        print("Optional package 'opencv-python' is not installed.")
        print("Install it with: pip install -r python/requirements.txt")
        return 1

    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        print(f"Error: could not open camera index {args.camera}.")
        print("Fix: close apps using the webcam (Zoom/Teams/OBS) or try --camera 1.")
        return 1

    brightness_vals: list[float] = []
    contrast_vals: list[float] = []
    sharpness_vals: list[float] = []
    width = 0
    height = 0

    start = time.perf_counter()
    captured = 0
    try:
        while captured < args.frames:
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            if captured == 0:
                height, width = frame.shape[:2]
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            mean, std = cv2.meanStdDev(gray)
            brightness_vals.append(float(mean[0][0]))
            contrast_vals.append(float(std[0][0]))
            sharpness_vals.append(float(cv2.Laplacian(gray, cv2.CV_64F).var()))
            captured += 1
    finally:
        cap.release()

    elapsed = max(0.001, time.perf_counter() - start)
    if captured == 0:
        print("Error: camera opened but returned no frames.")
        return 1

    fps = captured / elapsed
    avg_bright = sum(brightness_vals) / len(brightness_vals)
    avg_contrast = sum(contrast_vals) / len(contrast_vals)
    avg_sharp = sum(sharpness_vals) / len(sharpness_vals)

    print("=== GesturePen Studio Webcam Diagnostic ===")
    print(f"Resolution : {width}x{height}")
    print(f"Sampled    : {captured} frames in {elapsed:.2f}s")
    print(f"Real FPS   : {fps:.1f}")
    print(f"Brightness : {avg_bright:.1f} / 255")
    print(f"Contrast   : {avg_contrast:.1f}")
    print(f"Sharpness  : {avg_sharp:.1f} (Laplacian variance)")
    print("")
    print("Recommendations:")
    if avg_bright < 75:
        print("- Lighting is dim: add a front-facing lamp so MediaPipe hand confidence stays >60%.")
    elif avg_bright > 210:
        print("- Frame is overexposed: angle light away or reduce screen brightness.")
    else:
        print("- Lighting brightness looks good for hand tracking.")

    if fps < 20:
        print("- FPS is low: close background video apps or lower browser optional sensors.")
    else:
        print("- Frame rate is healthy for smooth air drawing.")

    if avg_sharp < 50:
        print("- Image looks soft: wipe the webcam lens for sharper finger edges.")
    else:
        print("- Camera sharpness is crisp.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
