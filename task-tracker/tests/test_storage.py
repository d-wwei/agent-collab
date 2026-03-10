"""Tests for task_tracker.storage."""

import pytest
from pathlib import Path

from task_tracker.models import Task
from task_tracker.storage import TaskStore, TaskNotFoundError, StorageError


@pytest.fixture
def store(tmp_path: Path) -> TaskStore:
    return TaskStore(storage_path=tmp_path / "tasks")


class TestTaskStore:
    def test_save_and_get(self, store: TaskStore):
        t = Task(title="Save me")
        store.save(t)
        loaded = store.get(t.id)
        assert loaded.title == "Save me"
        assert loaded.id == t.id

    def test_get_not_found(self, store: TaskStore):
        with pytest.raises(TaskNotFoundError):
            store.get("nonexistent-id")

    def test_delete(self, store: TaskStore):
        t = Task(title="Delete me")
        store.save(t)
        store.delete(t.id)
        with pytest.raises(TaskNotFoundError):
            store.get(t.id)

    def test_delete_not_found(self, store: TaskStore):
        with pytest.raises(TaskNotFoundError):
            store.delete("no-such-task")

    def test_index_updated_on_save(self, store: TaskStore):
        t = Task(title="Indexed", project="proj", priority="P1")
        store.save(t)
        assert t.id in store._index
        assert store._index[t.id]["title"] == "Indexed"
        assert store._index[t.id]["project"] == "proj"

    def test_index_removed_on_delete(self, store: TaskStore):
        t = Task(title="Will delete")
        store.save(t)
        store.delete(t.id)
        assert t.id not in store._index

    def test_list_all(self, store: TaskStore):
        for i in range(3):
            store.save(Task(title=f"Task {i}"))
        tasks = store.list_tasks()
        assert len(tasks) == 3

    def test_list_filter_by_project(self, store: TaskStore):
        store.save(Task(title="A", project="alpha"))
        store.save(Task(title="B", project="beta"))
        store.save(Task(title="C", project="alpha"))
        result = store.list_tasks(project="alpha")
        assert len(result) == 2
        assert all(t.project == "alpha" for t in result)

    def test_list_filter_by_status(self, store: TaskStore):
        t1 = Task(title="T1", status="pending")
        t2 = Task(title="T2", status="in_progress")
        store.save(t1)
        store.save(t2)
        result = store.list_tasks(status="in_progress")
        assert len(result) == 1
        assert result[0].status == "in_progress"

    def test_list_filter_by_priority(self, store: TaskStore):
        store.save(Task(title="H", priority="P0"))
        store.save(Task(title="L", priority="P3"))
        result = store.list_tasks(priority="P0")
        assert len(result) == 1
        assert result[0].priority == "P0"

    def test_validation_on_save(self, store: TaskStore):
        t = Task(title="")
        with pytest.raises(StorageError, match="Validation failed"):
            store.save(t)

    def test_rebuild_index(self, store: TaskStore):
        t1 = Task(title="R1")
        t2 = Task(title="R2")
        store.save(t1)
        store.save(t2)
        # Corrupt the index
        store._index.clear()
        store._save_index()
        assert len(store._index) == 0
        count = store.rebuild_index()
        assert count == 2
        assert t1.id in store._index
        assert t2.id in store._index

    def test_file_lock_creates_and_removes(self, store: TaskStore):
        t = Task(title="Lock test")
        store.save(t)
        path = store._task_path(t.id)
        lock_path = path.with_suffix(path.suffix + ".lock")
        # Lock should not persist after save
        assert not lock_path.exists()
