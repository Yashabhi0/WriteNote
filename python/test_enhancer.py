import json
import math
import tempfile
import unittest
from pathlib import Path

from export_enhancer import (
    Point,
    build_markdown_report,
    build_svg,
    catmull_rom_to_bezier_path,
    detect_shape,
    enhance_session_file,
    rdp_simplify,
)


class ExportEnhancerTests(unittest.TestCase):
    def test_rdp_simplify_reduces_collinear_points(self):
        pts = [Point(i * 0.05, 0.5 + (0.0005 if i % 2 else -0.0005)) for i in range(15)]
        simp = rdp_simplify(pts, epsilon=0.005)
        self.assertEqual(len(simp), 2)
        self.assertAlmostEqual(simp[0].x, pts[0].x)
        self.assertAlmostEqual(simp[-1].x, pts[-1].x)

    def test_catmull_rom_generates_cubic_bezier(self):
        d = catmull_rom_to_bezier_path([(10, 10), (50, 30), (90, 20), (140, 80)])
        self.assertTrue(d.startswith("M 10.00 10.00"))
        self.assertIn(" C ", d)

    def test_detect_line(self):
        pts = [Point(0.1 + i * 0.04, 0.2 + i * 0.02) for i in range(12)]
        shape = detect_shape(pts, 1000, 1000)
        self.assertIsNotNone(shape)
        self.assertEqual(shape.kind, "line")

    def test_detect_circle(self):
        pts = [
            Point(0.5 + 0.14 * math.cos(2 * math.pi * i / 32), 0.5 + 0.14 * math.sin(2 * math.pi * i / 32))
            for i in range(33)
        ]
        shape = detect_shape(pts, 1000, 1000)
        self.assertIsNotNone(shape)
        self.assertEqual(shape.kind, "circle")

    def test_detect_rect(self):
        pts = []
        for i in range(10):
            pts.append(Point(0.2 + i * 0.04, 0.2))
        for i in range(10):
            pts.append(Point(0.6, 0.2 + i * 0.03))
        for i in range(10):
            pts.append(Point(0.6 - i * 0.04, 0.5))
        for i in range(10):
            pts.append(Point(0.2, 0.5 - i * 0.03))
        pts.append(pts[0])
        shape = detect_shape(pts, 1000, 1000)
        self.assertIsNotNone(shape)
        self.assertEqual(shape.kind, "rect")

    def test_end_to_end_export(self):
        session = {
            "app": "GesturePen Studio",
            "exportedAt": "2026-12-24T19:00:00Z",
            "durationMs": 12000,
            "boardMode": "blank-dark",
            "canvasSize": {"width": 1280, "height": 720},
            "sensorsUsed": ["hand"],
            "strokes": [
                {
                    "pen": "marker",
                    "color": "blue",
                    "hex": "#38bdf8",
                    "size": 8,
                    "opacity": 0.95,
                    "startedAt": 1000,
                    "endedAt": 2200,
                    "points": [
                        {"x": 0.1 + i * 0.03, "y": 0.3, "t": 1000 + i * 50, "confidence": 0.92}
                        for i in range(16)
                    ],
                },
                {
                    "pen": "pen",
                    "color": "yellow",
                    "hex": "#facc15",
                    "size": 4,
                    "opacity": 1.0,
                    "startedAt": 3000,
                    "endedAt": 4600,
                    "points": [
                        {
                            "x": 0.65 + 0.09 * math.cos(2 * math.pi * i / 30),
                            "y": 0.5 + 0.16 * math.sin(2 * math.pi * i / 30),
                            "t": 3000 + i * 50,
                            "confidence": 0.89,
                        }
                        for i in range(31)
                    ],
                },
            ],
            "gestureEvents": [
                {"gesture": "two_fingers", "timestamp": 900, "confidence": 0.9, "source": "gesture"},
                {"gesture": "pinch", "timestamp": 2500, "confidence": 0.88, "source": "gesture"},
            ],
            "telemetrySummary": {
                "frameCount": 320,
                "avgFps": 28.4,
                "minFps": 22.0,
                "maxFps": 30.2,
                "avgConfidence": 0.87,
                "minConfidence": 0.62,
                "maxConfidence": 0.98,
            },
        }
        with tempfile.TemporaryDirectory() as td:
            src = Path(td) / "demo_session.json"
            src.write_text(json.dumps(session), encoding="utf-8")
            svg_path, report_path, stats = enhance_session_file(src, snap_shapes=True)

            self.assertTrue(svg_path.exists())
            self.assertTrue(report_path.exists())
            svg = svg_path.read_text(encoding="utf-8")
            self.assertIn("<svg", svg)
            self.assertIn("<line ", svg)
            self.assertIn("<circle ", svg)
            self.assertEqual(stats["stroke_count"], 2)
            self.assertGreater(stats["point_reduction_pct"], 50)

            report = report_path.read_text(encoding="utf-8")
            self.assertIn("28.4 / 22.0 / 30.2", report)
            self.assertIn("two_fingers", report)


if __name__ == "__main__":
    unittest.main()
