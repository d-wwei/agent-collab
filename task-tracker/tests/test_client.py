"""Tests for task_tracker.client (Python API)."""

import pytest
from pathlib import Path

from task_tracker.client import TaskClient
from task_tracker.storage import TaskNotFoundError


@pytest.fixture
def client(tmp_path: Path) -> TaskClient:
    return TaskClient(storage_path=tmp_path / "tasks")


class TestCRUD:
    def test_create_and_get(self, client: TaskClient):
        task = client.create_task(title="Hello", project="test", priority="P1")
        assert task.title == "Hello"
        assert task.project == "test"
        loaded = client.get_task(task.id)
        assert loaded.id == task.id

    def test_update_fields(self, client: TaskClient):
        task = client.create_task(title="Old title")
        updated = client.update_task(task.id, title="New title", priority="P0")
        assert updated.title == "New title"
        assert updated.priority == "P0"

    def test_delete(self, client: TaskClient):
        task = client.create_task(title="Delete me")
        client.delete_task(task.id)
        with pytest.raises(TaskNotFoundError):
            client.get_task(task.id)

    def test_list_filter(self, client: TaskClient):
        client.create_task(title="A", project="p1")
        client.create_task(title="B", project="p2")
        result = client.list_tasks(project="p1")
        assert len(result) == 1
        assert result[0].title == "A"


class TestStatusTransitions:
    def test_start_task(self, client: TaskClient):
        task = client.create_task(title="Start me")
        updated = client.start_task(task.id, agent_id="agent-1")
        assert updated.status == "in_progress"
        assert updated.assignee == {"agent_id": "agent-1"}
        assert len(updated.history) == 1

    def test_complete_task(self, client: TaskClient):
        task = client.create_task(title="Complete me")
        client.start_task(task.id)
        result = {"summary": "Done", "output_refs": ["file.py"]}
        completed = client.complete_task(task.id, result=result)
        assert completed.status == "completed"
        assert completed.result == result

    def test_change_status_with_note(self, client: TaskClient):
        task = client.create_task(title="Block me")
        client.start_task(task.id)
        blocked = client.change_status(task.id, "blocked", note="Waiting for API")
        assert blocked.status == "blocked"
        assert blocked.history[-1].note == "Waiting for API"

    def test_add_note(self, client: TaskClient):
        task = client.create_task(title="Notes")
        client.start_task(task.id)
        updated = client.add_note(task.id, "Progress update", agent_id="a1")
        assert len(updated.history) == 2  # start + note
        assert updated.history[-1].note == "Progress update"
        assert updated.history[-1].from_status == "in_progress"
        assert updated.history[-1].to_status == "in_progress"


class TestHierarchy:
    def test_create_with_parent(self, client: TaskClient):
        parent = client.create_task(title="Parent")
        child = client.create_task(title="Child", parent_id=parent.id)
        assert child.parent_id == parent.id
        # Parent should have child in subtask_ids
        parent_reloaded = client.get_task(parent.id)
        assert child.id in parent_reloaded.subtask_ids

    def test_link_parent(self, client: TaskClient):
        parent = client.create_task(title="Parent")
        child = client.create_task(title="Child")
        client.link_parent(child.id, parent.id)
        child_reloaded = client.get_task(child.id)
        parent_reloaded = client.get_task(parent.id)
        assert child_reloaded.parent_id == parent.id
        assert child.id in parent_reloaded.subtask_ids

    def test_delete_child_cleans_parent(self, client: TaskClient):
        parent = client.create_task(title="Parent")
        child = client.create_task(title="Child", parent_id=parent.id)
        client.delete_task(child.id)
        parent_reloaded = client.get_task(parent.id)
        assert child.id not in parent_reloaded.subtask_ids


class TestDependencies:
    def test_link_dependency(self, client: TaskClient):
        t1 = client.create_task(title="First")
        t2 = client.create_task(title="Second")
        client.link_dependency(t2.id, t1.id)
        t2_reloaded = client.get_task(t2.id)
        assert t1.id in t2_reloaded.dependencies

    def test_link_dependency_idempotent(self, client: TaskClient):
        t1 = client.create_task(title="First")
        t2 = client.create_task(title="Second")
        client.link_dependency(t2.id, t1.id)
        client.link_dependency(t2.id, t1.id)  # again
        t2_reloaded = client.get_task(t2.id)
        assert t2_reloaded.dependencies.count(t1.id) == 1

    def test_link_dependency_target_must_exist(self, client: TaskClient):
        t1 = client.create_task(title="First")
        with pytest.raises(TaskNotFoundError):
            client.link_dependency(t1.id, "nonexistent-id")


class TestHandoff:
    def test_handoff_basic(self, client: TaskClient):
        task = client.create_task(title="Handoff test")
        client.start_task(task.id, agent_id="agent-a")
        result = client.handoff(
            task.id,
            from_agent_id="agent-a",
            to_agent_id="agent-b",
            context_id="ctx-123",
            note="Frontend done, need API",
        )
        assert result.assignee == {"agent_id": "agent-b"}
        assert "ctx-123" in result.context_refs
        assert len(result.history) == 2  # start + handoff
        assert "Handoff" in result.history[-1].note
        assert "Frontend done" in result.history[-1].note

    def test_handoff_context_idempotent(self, client: TaskClient):
        task = client.create_task(title="Handoff ctx")
        client.handoff(
            task.id,
            from_agent_id="a",
            to_agent_id="b",
            context_id="ctx-1",
        )
        client.handoff(
            task.id,
            from_agent_id="b",
            to_agent_id="c",
            context_id="ctx-1",
        )
        t = client.get_task(task.id)
        assert t.context_refs.count("ctx-1") == 1


class TestContextLink:
    def test_link_context(self, client: TaskClient):
        task = client.create_task(title="Ctx test")
        client.link_context(task.id, "ctx-abc")
        t = client.get_task(task.id)
        assert "ctx-abc" in t.context_refs
