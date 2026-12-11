"""Polygon regions of interest: associating detected people with table zones."""
import json
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

Point = Tuple[float, float]
Polygon = List[Point]


@dataclass
class Detection:
    """A detected person. Box coordinates are normalised to 0..1 of the frame."""

    x1: float
    y1: float
    x2: float
    y2: float
    confidence: float
    track_id: Optional[int] = None
    label: str = "person"  # "person" or a tableware / food class such as "cup", "bowl", "fork"

    @property
    def is_person(self) -> bool:
        return self.label == "person"

    def anchor(self) -> Point:
        """Reference point used for zone membership.

        Slightly below the box centre: for seated people this sits on the torso/hip area,
        which stays inside a table zone even when the head leans outside it.
        """
        if not self.is_person:  # objects lying on a table: the box centre is the right reference
            return ((self.x1 + self.x2) / 2.0, (self.y1 + self.y2) / 2.0)
        return ((self.x1 + self.x2) / 2.0, self.y1 + (self.y2 - self.y1) * 0.6)


def parse_polygon(raw: Optional[str]) -> Optional[Polygon]:
    if not raw:
        return None
    try:
        points = json.loads(raw)
        polygon = [(float(p[0]), float(p[1])) for p in points]
    except (ValueError, TypeError, IndexError):
        return None
    return polygon if len(polygon) >= 3 else None


def point_in_polygon(x: float, y: float, polygon: Sequence[Point]) -> bool:
    """Ray-casting point-in-polygon test."""
    inside = False
    n = len(polygon)
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        if (yi > y) != (yj > y):
            x_cross = (xj - xi) * (y - yi) / (yj - yi) + xi
            if x < x_cross:
                inside = not inside
        j = i
    return inside


@dataclass
class ZoneObservation:
    people: int
    max_confidence: Optional[float]
    items: int = 0  # dishes / glasses / cutlery / food lying in the zone
    item_confidence: Optional[float] = None


def count_people_in_zones(detections: Sequence[Detection], zones: Dict[int, Polygon]) -> Dict[int, ZoneObservation]:
    """Count people and table items whose anchor point falls inside each zone. Each detection belongs to at most one zone."""
    result = {table_id: ZoneObservation(0, None) for table_id in zones}
    for det in detections:
        ax, ay = det.anchor()
        for table_id, polygon in zones.items():
            if point_in_polygon(ax, ay, polygon):
                obs = result[table_id]
                if det.is_person:
                    obs.people += 1
                    obs.max_confidence = max(obs.max_confidence or 0.0, det.confidence)
                else:
                    obs.items += 1
                    obs.item_confidence = max(obs.item_confidence or 0.0, det.confidence)
                break
    return result
