"""Tests for the CLI interface."""

import pytest
from pathlib import Path
from typer.testing import CliRunner

from task_tracker.cli import app

runner = CliRunner()


@pytest.fixture(autouse=True)
def set_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    storage = tmp_path / "tasks"
    monkeypatch.setattr("task_tracker.cli._STORAGE_PATH", str(storage))


class TestCreateAndList:
    def test_create_basic(self):
        result = runner.invoke(app, ["create", "--title", "My task"])
        assert result.exit_code == 0
        assert "Created" in result.output

    def test_create_with_options(self):
        result = runner.invoke(app, [
            "create", "--title", "Full task",
            "--project", "proj",
            "--priority", "P0",
            "--desc", "A description",
            "--tags", "frontend,urgent",
        ])
        assert result.exit_code == 0
        assert "Created" in result.output

    def test_list_empty(self):
        result = runner.invoke(app, ["list"])
        assert result.exit_code == 0
        assert "No tasks" in result.output

    def test_list_after_create(self):
        runner.invoke(app, ["create", "--title", "Task A", "--project", "p1"])
        runner.invoke(app, ["create", "--title", "Task B", "--project", "p2"])
        result = runner.invoke(app, ["list"])
        assert result.exit_code == 0
        assert "Task A" in result.output
        assert "Task B" in result.output

    def test_list_filter_project(self):
        runner.invoke(app, ["create", "--title", "A", "--project", "alpha"])
        runner.invoke(app, ["create", "--title", "B", "--project", "beta"])
        result = runner.invoke(app, ["list", "--project", "alpha"])
        assert "A" in result.output
        assert "B" not in result.output


class TestShowAndUpdate:
    def _create_task(self, title="Test") -> str:
        result = runner.invoke(app, ["create", "--title", title])
        # Extract full ID from output
        for line in result.output.splitlines():
            if "ID:" in line:
                return line.split("ID:")[1].strip()
        raise ValueError(f"Could not extract ID from: {result.output}")

    def test_show(self):
        tid = self._create_task("Show me")
        result = runner.invoke(app, ["show", tid])
        assert result.exit_code == 0
        assert "Show me" in result.output
        assert tid in result.output

    def test_update_title(self):
        tid = self._create_task("Old")
        result = runner.invoke(app, ["update", tid, "--title", "New"])
        assert result.exit_code == 0
        assert "Updated" in result.output
        show = runner.invoke(app, ["show", tid])
        assert "New" in show.output

    def test_update_status(self):
        tid = self._create_task("Status change")
        result = runner.invoke(app, ["update", tid, "--status", "in_progress"])
        assert result.exit_code == 0
        show = runner.invoke(app, ["show", tid])
        assert "in_progress" in show.output


class TestDelete:
    def test_delete(self):
        result = runner.invoke(app, ["create", "--title", "Doomed"])
        tid = None
        for line in result.output.splitlines():
            if "ID:" in line:
                tid = line.split("ID:")[1].strip()
        assert tid
        result = runner.invoke(app, ["delete", tid])
        assert result.exit_code == 0
        assert "Deleted" in result.output


class TestLink:
    def _create_task(self, title="T") -> str:
        result = runner.invoke(app, ["create", "--title", title])
        for line in result.output.splitlines():
            if "ID:" in line:
                return line.split("ID:")[1].strip()
        raise ValueError("no ID found")

    def test_link_dependency(self):
        t1 = self._create_task("First")
        t2 = self._create_task("Second")
        result = runner.invoke(app, ["link", t2, "--depends-on", t1])
        assert result.exit_code == 0
        assert "Linked" in result.output

    def test_link_parent(self):
        parent = self._create_task("Parent")
        child = self._create_task("Child")
        result = runner.invoke(app, ["link", child, "--parent", parent])
        assert result.exit_code == 0
        assert "Linked" in result.output


class TestHandoff:
    def _create_task(self, title="T") -> str:
        result = runner.invoke(app, ["create", "--title", title])
        for line in result.output.splitlines():
            if "ID:" in line:
                return line.split("ID:")[1].strip()
        raise ValueError("no ID found")

    def test_handoff(self):
        tid = self._create_task("Handoff")
        result = runner.invoke(app, [
            "handoff", tid,
            "--from", "agent-a",
            "--to", "agent-b",
            "--context", "ctx-001",
            "--note", "Done with frontend",
        ])
        assert result.exit_code == 0
        assert "Handoff" in result.output


class TestBoard:
    def test_board_empty(self):
        result = runner.invoke(app, ["board"])
        assert result.exit_code == 0
        assert "No tasks" in result.output

    def test_board_with_tasks(self):
        runner.invoke(app, ["create", "--title", "Pending task", "--project", "p"])
        result = runner.invoke(app, ["board", "--project", "p"])
        assert result.exit_code == 0
        assert "pending" in result.output.lower() or "Pending" in result.output
