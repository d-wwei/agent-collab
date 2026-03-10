"""Tests for task_tracker.models."""

import pytest
from task_tracker.models import Task, HistoryEntry, VALID_STATUSES, VALID_PRIORITIES


class TestTask:
    def test_create_default(self):
        t = Task(title="Test task")
        assert t.title == "Test task"
        assert t.status == "pending"
        assert t.priority == "P2"
        assert t.schema_version == "1.0.0"
        assert t.id  # UUID generated
        assert t.created_at
        assert t.updated_at

    def test_to_dict_roundtrip(self):
        t = Task(title="Roundtrip", project="proj", tags=["a", "b"])
        d = t.to_dict()
        t2 = Task.from_dict(d)
        assert t2.id == t.id
        assert t2.title == "Roundtrip"
        assert t2.project == "proj"
        assert t2.tags == ["a", "b"]

    def test_validate_empty_title(self):
        t = Task(title="")
        assert "title is required" in t.validate()

    def test_validate_long_title(self):
        t = Task(title="x" * 201)
        assert "title exceeds 200 characters" in t.validate()

    def test_validate_invalid_status(self):
        t = Task(title="ok", status="unknown")
        errors = t.validate()
        assert any("invalid status" in e for e in errors)

    def test_validate_invalid_priority(self):
        t = Task(title="ok", priority="P5")
        errors = t.validate()
        assert any("invalid priority" in e for e in errors)

    def test_validate_ok(self):
        t = Task(title="Valid task")
        assert t.validate() == []


class TestTransitions:
    def test_pending_to_in_progress(self):
        t = Task(title="T")
        t.transition_to("in_progress", agent_id="a1", note="starting")
        assert t.status == "in_progress"
        assert len(t.history) == 1
        assert t.history[0].from_status == "pending"
        assert t.history[0].to_status == "in_progress"

    def test_in_progress_to_completed(self):
        t = Task(title="T", status="in_progress")
        t.transition_to("completed")
        assert t.status == "completed"

    def test_completed_is_terminal(self):
        t = Task(title="T", status="completed")
        with pytest.raises(ValueError, match="terminal state"):
            t.transition_to("in_progress")

    def test_cancelled_is_terminal(self):
        t = Task(title="T", status="cancelled")
        with pytest.raises(ValueError, match="terminal state"):
            t.transition_to("pending")

    def test_blocked_to_in_progress(self):
        t = Task(title="T", status="blocked")
        t.transition_to("in_progress")
        assert t.status == "in_progress"

    def test_invalid_transition(self):
        t = Task(title="T", status="pending")
        with pytest.raises(ValueError, match="Cannot transition"):
            t.transition_to("completed")


class TestHistoryEntry:
    def test_roundtrip(self):
        h = HistoryEntry(
            timestamp="2025-01-01T00:00:00Z",
            from_status="pending",
            to_status="in_progress",
            agent_id="abc",
            note="hi",
        )
        d = h.to_dict()
        h2 = HistoryEntry.from_dict(d)
        assert h2.timestamp == h.timestamp
        assert h2.agent_id == "abc"
        assert h2.note == "hi"
