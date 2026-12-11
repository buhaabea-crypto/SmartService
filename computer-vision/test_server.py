import base64
import unittest
from unittest.mock import patch

import cv2
import numpy as np
from fastapi import HTTPException

import server
from vision.roi import Detection


class AnalysisTests(unittest.TestCase):
    def setUp(self):
        ok, image = cv2.imencode(".jpg", np.zeros((32, 32, 3), dtype=np.uint8))
        self.assertTrue(ok)
        self.image = base64.b64encode(image.tobytes()).decode("ascii")
        self.zone = server.Zone(table_id=1, left=0, top=0, right=1, bottom=1)

    def test_counts_only_detections_in_zone(self):
        detections = [
            Detection(0.1, 0.1, 0.3, 0.3, 0.9),
            Detection(0.4, 0.4, 0.5, 0.5, 0.8, label="cup"),
            Detection(1.1, 1.1, 1.2, 1.2, 0.8),
        ]
        with patch.object(server.detector, "detect", return_value=detections):
            result = server.analyze(server.Frame(image=self.image, zones=[self.zone]))
        self.assertEqual(result, {"zones": [{"table_id": 1, "people": 1, "items": 1}]})

    def test_rejects_duplicate_zones_and_bad_image(self):
        with self.assertRaises(HTTPException) as duplicate:
            server.analyze(server.Frame(image=self.image, zones=[self.zone, self.zone]))
        self.assertEqual(duplicate.exception.status_code, 422)
        with self.assertRaises(HTTPException) as invalid:
            server.analyze(server.Frame(image="not-base64", zones=[]))
        self.assertEqual(invalid.exception.status_code, 400)

    def test_detector_failure_is_not_reported_as_empty_table(self):
        with patch.object(server.detector, "detect", side_effect=RuntimeError("model unavailable")):
            with self.assertRaises(HTTPException) as failure:
                server.analyze(server.Frame(image=self.image, zones=[self.zone]))
        self.assertEqual(failure.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
