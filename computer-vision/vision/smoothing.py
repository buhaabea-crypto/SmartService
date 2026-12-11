"""Temporal smoothing and decision logic for table occupancy.

A single frame never changes a table's status. Presence must be observed for
`occupied_after` consecutive inference runs, and absence for `empty_after` runs.
This module is pure logic (no OpenCV, no database) so it can be unit-tested directly.
"""
from dataclasses import dataclass
from typing import List, Optional

from vision.config import TableStatus


class Action:
    MARK_OCCUPIED = "MARK_OCCUPIED"
    MARK_NEEDS_CLEANING = "MARK_NEEDS_CLEANING"
    MARK_AVAILABLE = "MARK_AVAILABLE"  # only used to recover from UNKNOWN
    POSSIBLE_CLEANING = "POSSIBLE_CLEANING"
    UPDATE_COUNT = "UPDATE_COUNT"


@dataclass
class Decision:
    action: str
    people: int = 0
    confidence: Optional[float] = None
    reason: str = ""


class OccupancySmoother:
    """Debounces a noisy present/absent signal."""

    def __init__(self, occupied_after: int = 5, empty_after: int = 10):
        self.occupied_after = max(1, occupied_after)
        self.empty_after = max(1, empty_after)
        self.present: Optional[bool] = None  # None until the first confirmation
        self._positive = 0
        self._negative = 0

    def update(self, present: bool) -> bool:
        """Feed one observation. Returns True when the confirmed state changed."""
        if present:
            self._positive += 1
            self._negative = 0
            if self.present is not True and self._positive >= self.occupied_after:
                self.present = True
                return True
        else:
            self._negative += 1
            self._positive = 0
            if self.present is not False and self._negative >= self.empty_after:
                self.present = False
                return True
        return False

    @property
    def confidence(self) -> float:
        """How settled the current reading is, 0..1."""
        if self.present is True or (self.present is None and self._positive):
            return min(1.0, self._positive / self.occupied_after)
        return min(1.0, self._negative / self.empty_after)

    def reset(self) -> None:
        self.present = None
        self._positive = 0
        self._negative = 0


class TableZoneTracker:
    """Turns smoothed presence for one table zone into lifecycle decisions."""

    def __init__(self, occupied_after: int = 5, empty_after: int = 10, reseat_seconds: float = 180.0, items_after: int = 6):
        self.smoother = OccupancySmoother(occupied_after, empty_after)
        self.items_smoother = OccupancySmoother(items_after, items_after)
        self.reseat_seconds = reseat_seconds
        self._present_since: Optional[float] = None
        self._last_count: Optional[int] = None

    def reset(self) -> None:
        self.smoother.reset()
        self.items_smoother.reset()
        self._present_since = None
        self._last_count = None

    def update(
        self,
        people: int,
        confidence: Optional[float],
        now: float,
        table_status: str,
        status_before_unknown: Optional[str] = None,
        items: int = 0,
    ) -> List[Decision]:
        decisions: List[Decision] = []
        changed = self.smoother.update(people > 0)
        present = self.smoother.present
        items_changed = self.items_smoother.update(items > 0)
        items_present = self.items_smoother.present
        if present is False and items_present:
            # Nobody at the table but dishes/glasses stay on it. A table that is "free" yet covered with
            # items was left uncleaned (e.g. the guests were never seen sitting down).
            if table_status == TableStatus.AVAILABLE:
                decisions.append(Decision(Action.MARK_NEEDS_CLEANING, 0, confidence, "items left on an empty table"))
                return decisions
        elif present is False and items_changed and items_present is False and table_status == TableStatus.NEEDS_CLEANING:
            # Items disappeared from a dirty table: a hint for staff, never a status change.
            decisions.append(Decision(Action.POSSIBLE_CLEANING, 0, confidence, "table items cleared"))
        if changed and present:
            self._present_since = now
        if present is False:
            self._present_since = None
        if present is None:
            return decisions

        if present:
            if table_status in (TableStatus.AVAILABLE, TableStatus.UNKNOWN):
                decisions.append(Decision(Action.MARK_OCCUPIED, people, confidence, "sustained person detection in table zone"))
            elif table_status == TableStatus.NEEDS_CLEANING:
                held = now - (self._present_since if self._present_since is not None else now)
                if held >= self.reseat_seconds:
                    decisions.append(Decision(Action.MARK_OCCUPIED, people, confidence, "people stayed at the table; treated as a new party"))
                elif changed:
                    decisions.append(Decision(Action.POSSIBLE_CLEANING, people, confidence, "person detected at a table waiting for cleaning"))
            elif table_status == TableStatus.OCCUPIED and people > 0 and people != self._last_count:
                decisions.append(Decision(Action.UPDATE_COUNT, people, confidence))
            if people > 0:
                self._last_count = people
        else:
            self._last_count = None
            if table_status == TableStatus.OCCUPIED:
                decisions.append(Decision(Action.MARK_NEEDS_CLEANING, 0, confidence, "sustained absence of people in table zone"))
            elif table_status == TableStatus.UNKNOWN:
                if status_before_unknown in (TableStatus.OCCUPIED, TableStatus.NEEDS_CLEANING, TableStatus.CLEANING):
                    decisions.append(Decision(Action.MARK_NEEDS_CLEANING, 0, confidence, "table empty after camera interruption"))
                else:
                    decisions.append(Decision(Action.MARK_AVAILABLE, 0, confidence, "table empty after camera interruption"))
        return decisions
