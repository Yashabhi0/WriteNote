#!/usr/bin/env python3
"""
GesturePen Studio — Python Vector Enhancer & Session Analytics CLI.

Zero third-party dependencies required! Takes a real exported
`gesturepen-session-*.json` file from GesturePen Studio and outputs:
  1. A smooth, presentation-ready vector SVG (`*_enhanced.svg`) using
     Ramer-Douglas-Peucker simplification + Catmull-Rom cubic Bezier splines
     + optional geometric shape snapping (lines, circles, rectangles).
  2. A structured Markdown session report (`*_report.md`) with real metrics.

Usage:
  python python/export_enhancer.py path/to/gesturepen-session.json
  python python/export_enhancer.py session.json --snap-shapes --theme light
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class Point:
    x: float
    y: float
    t: float = 0.0
    confidence: float = 1.0


@dataclass(frozen=True)
class DetectedShape:
    kind: str  # "line" | "circle" | "rect"
    params: dict[str, float]


def point_distance(a: Point, b: Point) -> float:
    return math.hypot(a.x - b.x, a.y - b.y)


def perpendicular_distance(p: Point, start: Point, end: Point) -> float:
    dx = end.x - start.x
    dy = end.y - start.y
    seg_len = math.hypot(dx, dy)
    if seg_len < 1e-9:
        return point_distance(p, start)
    return abs(dy * p.x - dx * p.y + end.x * start.y - end.y * start.x) / seg_len


def rdp_simplify(points: list[Point], epsilon: float) -> list[Point]:
    """Ramer-Douglas-Peucker polyline simplification."""
    if len(points) <= 2 or epsilon <= 0:
        return list(points)

    start, end = points[0], points[-1]
    max_dist = -1.0
    index = 0
    for i in range(1, len(points) - 1):
        d = perpendicular_distance(points[i], start, end)
        if d > max_dist:
            max_dist = d
            index = i

    if max_dist > epsilon:
        left = rdp_simplify(points[: index + 1], epsilon)
        right = rdp_simplify(points[index:], epsilon)
        return left[:-1] + right
    return [start, end]


def compute_path_length(points: list[Point]) -> float:
    return sum(point_distance(points[i - 1], points[i]) for i in range(1, len(points)))


def catmull_rom_to_bezier_path(points: list[tuple[float, float]], tension: float = 0.5) -> str:
    """Convert pixel-space points into a smooth SVG cubic Bezier path string."""
    if not points:
        return ""
    if len(points) == 1:
        x, y = points[0]
        return f"M {x:.2f} {y:.2f} L {x + 0.01:.2f} {y:.2f}"
    if len(points) == 2:
        (x0, y0), (x1, y1) = points
        return f"M {x0:.2f} {y0:.2f} L {x1:.2f} {y1:.2f}"

    cmds = [f"M {points[0][0]:.2f} {points[0][1]:.2f}"]
    n = len(points)
    scale = tension / 3.0

    for i in range(n - 1):
        p0 = points[max(0, i - 1)]
        p1 = points[i]
        p2 = points[i + 1]
        p3 = points[min(n - 1, i + 2)]

        cp1x = p1[0] + (p2[0] - p0[0]) * scale
        cp1y = p1[1] + (p2[1] - p0[1]) * scale
        cp2x = p2[0] - (p3[0] - p1[0]) * scale
        cp2y = p2[1] - (p3[1] - p1[1]) * scale
        cmds.append(f"C {cp1x:.2f} {cp1y:.2f}, {cp2x:.2f} {cp2y:.2f}, {p2[0]:.2f} {p2[1]:.2f}")

    return " ".join(cmds)


def detect_shape(points: list[Point], width: int, height: int) -> DetectedShape | None:
    """Attempt conservative geometric shape snapping in pixel space."""
    if len(points) < 4:
        return None

    px = [Point(p.x * width, p.y * height, p.t, p.confidence) for p in points]
    start, end = px[0], px[-1]
    length = compute_path_length(px)
    if length < 36:
        return None

    # 1. Straight line check
    chord = point_distance(start, end)
    if chord > length * 0.94:
        max_dev = max(perpendicular_distance(p, start, end) for p in px)
        if max_dev <= max(6.0, chord * 0.035):
            return DetectedShape(
                "line",
                {"x1": start.x, "y1": start.y, "x2": end.x, "y2": end.y},
            )

    # Check closure for circle / rectangle
    close_gap = point_distance(start, end)
    if close_gap > length * 0.22:
        return None

    xs = [p.x for p in px]
    ys = [p.y for p in px]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    box_w = max_x - min_x
    box_h = max_y - min_y
    if box_w < 24 or box_h < 24:
        return None

    # 2. Circle check via radial coefficient of variation
    cx = sum(xs) / len(xs)
    cy = sum(ys) / len(ys)
    radii = [math.hypot(p.x - cx, p.y - cy) for p in px]
    mean_r = sum(radii) / len(radii)
    if mean_r >= 14:
        variance = sum((r - mean_r) ** 2 for r in radii) / len(radii)
        cv = math.sqrt(variance) / mean_r
        if cv <= 0.13 and 0.72 <= (box_w / box_h) <= 1.38:
            return DetectedShape("circle", {"cx": cx, "cy": cy, "r": mean_r})

    # 3. Rectangle check: most points should hug the bounding-box edges
    edge_dists = [
        min(abs(p.x - min_x), abs(p.x - max_x), abs(p.y - min_y), abs(p.y - max_y))
        for p in px
    ]
    avg_edge_dist = sum(edge_dists) / len(edge_dists)
    tol = max(6.0, min(box_w, box_h) * 0.085)
    if avg_edge_dist <= tol and max(edge_dists) <= tol * 2.2:
        return DetectedShape(
            "rect",
            {"x": min_x, "y": min_y, "width": box_w, "height": box_h},
        )

    return None


def build_svg(
    session: dict[str, Any],
    epsilon: float = 0.0035,
    snap_shapes: bool = False,
    theme: str = "dark",
) -> tuple[str, dict[str, Any]]:
    """Build an enhanced vector SVG and return (svg_text, stats_dict)."""
    canvas_size = session.get("canvasSize") or {}
    width = int(canvas_size.get("width") or 1280)
    height = int(canvas_size.get("height") or 720)
    strokes = session.get("strokes") or []

    bg_fill = "#070c17" if theme == "dark" else "#f8fafc"
    grid_color = "rgba(56,189,248,0.08)" if theme == "dark" else "rgba(15,23,42,0.08)"
    eraser_color = bg_fill

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">',
        "  <defs>",
        '    <pattern id="studioGrid" width="40" height="40" patternUnits="userSpaceOnUse">',
        f'      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="{grid_color}" stroke-width="1"/>',
        "    </pattern>",
        '    <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">',
        '      <feGaussianBlur stdDeviation="3.2" result="blur"/>',
        '      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>',
        "    </filter>",
        "  </defs>",
        f'  <rect width="{width}" height="{height}" fill="{bg_fill}"/>',
        f'  <rect width="{width}" height="{height}" fill="url(#studioGrid)"/>',
        '  <g id="strokes" fill="none" stroke-linecap="round" stroke-linejoin="round">',
    ]

    raw_points_total = 0
    simplified_points_total = 0
    total_ink_len = 0.0
    active_draw_ms = 0.0
    pen_counts: Counter[str] = Counter()
    color_counts: Counter[str] = Counter()
    shape_counts: Counter[str] = Counter()

    for stroke in strokes:
        raw_pts_data = stroke.get("points") or []
        if not raw_pts_data:
            continue

        pts = [
            Point(
                float(p.get("x", 0.0)),
                float(p.get("y", 0.0)),
                float(p.get("t", 0.0)),
                float(p.get("confidence", 1.0)),
            )
            for p in raw_pts_data
        ]
        raw_points_total += len(pts)
        total_ink_len += compute_path_length(pts)

        started = float(stroke.get("startedAt", pts[0].t))
        ended = float(stroke.get("endedAt", pts[-1].t))
        if ended > started:
            active_draw_ms += ended - started

        pen = str(stroke.get("pen", "marker"))
        color_name = str(stroke.get("color", "blue"))
        hex_color = eraser_color if pen == "eraser" else str(stroke.get("hex", "#38bdf8"))
        stroke_w = max(1.5, float(stroke.get("size", 6.0)))
        opacity = 1.0 if pen == "eraser" else float(stroke.get("opacity", 1.0))

        pen_counts[pen] += 1
        if pen != "eraser":
            color_counts[color_name] += 1

        filt_attr = ' filter="url(#neonGlow)"' if (pen == "marker" and theme == "dark") else ""
        style_attr = (
            f'stroke="{hex_color}" stroke-width="{stroke_w:.2f}" '
            f'stroke-opacity="{opacity:.2f}"{filt_attr}'
        )

        detected = detect_shape(pts, width, height) if (snap_shapes and pen != "eraser") else None
        if detected is not None:
            shape_counts[detected.kind] += 1
            simplified_points_total += 2 if detected.kind == "line" else 4
            if detected.kind == "line":
                p = detected.params
                lines.append(
                    f'    <line x1="{p["x1"]:.2f}" y1="{p["y1"]:.2f}" '
                    f'x2="{p["x2"]:.2f}" y2="{p["y2"]:.2f}" {style_attr}/>'
                )
            elif detected.kind == "circle":
                p = detected.params
                lines.append(
                    f'    <circle cx="{p["cx"]:.2f}" cy="{p["cy"]:.2f}" '
                    f'r="{p["r"]:.2f}" {style_attr}/>'
                )
            elif detected.kind == "rect":
                p = detected.params
                lines.append(
                    f'    <rect x="{p["x"]:.2f}" y="{p["y"]:.2f}" '
                    f'width="{p["width"]:.2f}" height="{p["height"]:.2f}" rx="6" {style_attr}/>'
                )
            continue

        simp = rdp_simplify(pts, epsilon)
        simplified_points_total += len(simp)
        px_pts = [(p.x * width, p.y * height) for p in simp]
        d = catmull_rom_to_bezier_path(px_pts)
        lines.append(f'    <path d="{d}" {style_attr}/>')

    lines.append("  </g>")
    lines.append("</svg>")

    reduction = (
        round((1 - simplified_points_total / raw_points_total) * 100, 1)
        if raw_points_total > 0
        else 0.0
    )

    stats = {
        "stroke_count": len(strokes),
        "raw_points": raw_points_total,
        "simplified_points": simplified_points_total,
        "point_reduction_pct": reduction,
        "total_ink_length_norm": round(total_ink_len, 3),
        "active_draw_sec": round(active_draw_ms / 1000.0, 2),
        "pen_counts": dict(pen_counts),
        "color_counts": dict(color_counts),
        "shape_counts": dict(shape_counts),
    }
    return "\n".join(lines), stats


def build_markdown_report(session: dict[str, Any], stats: dict[str, Any], svg_name: str) -> str:
    """Create a concise Markdown analytics report from real session telemetry."""
    tele = session.get("telemetrySummary") or {}
    events = session.get("gestureEvents") or []
    gesture_counts = Counter(str(e.get("gesture", "unknown")) for e in events)
    sensors = session.get("sensorsUsed") or []
    duration_sec = round(float(session.get("durationMs", 0)) / 1000.0, 2)

    report = [
        "# GesturePen Studio — Session Report",
        "",
        f"- **Exported SVG:** `{svg_name}`",
        f"- **Exported At:** `{session.get('exportedAt', 'unknown')}`",
        f"- **Board Mode:** `{session.get('boardMode', 'camera')}`",
        f"- **Sensors Used:** `{', '.join(sensors) if sensors else 'none'}`",
        f"- **Session Duration:** `{duration_sec}s`",
        f"- **Active Drawing Time:** `{stats['active_draw_sec']}s`",
        "",
        "## Drawing Quality & Compression",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        f"| Total strokes | {stats['stroke_count']} |",
        f"| Raw tracked points | {stats['raw_points']} |",
        f"| Simplified vector control points | {stats['simplified_points']} |",
        f"| Point reduction (RDP) | {stats['point_reduction_pct']}% |",
        f"| Normalized ink distance | {stats['total_ink_length_norm']} |",
        "",
        "## Real Tracking Telemetry",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        f"| Frames processed | {tele.get('frameCount', 0)} |",
        f"| FPS (avg / min / max) | {tele.get('avgFps', 0)} / {tele.get('minFps', 0)} / {tele.get('maxFps', 0)} |",
        f"| Confidence (avg / min / max) | {tele.get('avgConfidence', 0)} / {tele.get('minConfidence', 0)} / {tele.get('maxConfidence', 0)} |",
        "",
    ]

    if stats["pen_counts"]:
        report.append("## Pen Usage")
        report.append("")
        for pen, count in sorted(stats["pen_counts"].items()):
            report.append(f"- **{pen}**: {count} stroke(s)")
        report.append("")

    if stats["color_counts"]:
        report.append("## Colour Usage")
        report.append("")
        for color, count in sorted(stats["color_counts"].items()):
            report.append(f"- **{color}**: {count} stroke(s)")
        report.append("")

    if stats["shape_counts"]:
        report.append("## Snapped Vector Shapes")
        report.append("")
        for shape, count in sorted(stats["shape_counts"].items()):
            report.append(f"- **{shape}**: {count}")
        report.append("")

    if gesture_counts:
        report.append("## Gesture Triggers")
        report.append("")
        for gesture, count in sorted(gesture_counts.items()):
            report.append(f"- `{gesture}`: {count}")
        report.append("")

    return "\n".join(report)


def enhance_session_file(
    input_path: Path,
    out_dir: Path | None = None,
    epsilon: float = 0.0035,
    snap_shapes: bool = False,
    theme: str = "dark",
) -> tuple[Path, Path, dict[str, Any]]:
    data = json.loads(input_path.read_text(encoding="utf-8"))
    target_dir = out_dir or input_path.parent
    target_dir.mkdir(parents=True, exist_ok=True)

    stem = input_path.stem
    svg_path = target_dir / f"{stem}_enhanced.svg"
    report_path = target_dir / f"{stem}_report.md"

    svg_text, stats = build_svg(data, epsilon=epsilon, snap_shapes=snap_shapes, theme=theme)
    svg_path.write_text(svg_text, encoding="utf-8")

    report_text = build_markdown_report(data, stats, svg_path.name)
    report_path.write_text(report_text, encoding="utf-8")
    return svg_path, report_path, stats


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Convert a GesturePen Studio session JSON into smooth vector SVG + Markdown report."
    )
    parser.add_argument("session_json", type=Path, help="Path to exported gesturepen-session-*.json")
    parser.add_argument("--out-dir", type=Path, default=None, help="Output directory (defaults beside input)")
    parser.add_argument("--epsilon", type=float, default=0.0035, help="RDP simplification threshold (normalized)")
    parser.add_argument("--snap-shapes", action="store_true", help="Snap rough lines/circles/rectangles to SVG shapes")
    parser.add_argument("--theme", choices=["dark", "light"], default="dark", help="SVG background theme")
    args = parser.parse_args()

    if not args.session_json.exists():
        print(f"Error: file not found: {args.session_json}")
        return 1

    svg_path, report_path, stats = enhance_session_file(
        args.session_json,
        out_dir=args.out_dir,
        epsilon=args.epsilon,
        snap_shapes=args.snap_shapes,
        theme=args.theme,
    )
    print(f"Enhanced SVG : {svg_path}")
    print(f"SessionReport: {report_path}")
    print(
        f"Strokes: {stats['stroke_count']} | Points: {stats['raw_points']} -> "
        f"{stats['simplified_points']} ({stats['point_reduction_pct']}% reduction)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
