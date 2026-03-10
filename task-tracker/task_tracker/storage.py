"""File-based task storage with index and file locking."""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

from task_tracker.models import Task


_DEFAULT_STORAGE = os.path.expanduser("~/.agent-collab/tasks")
_INDEX_FILE = "_index.json"
_LOCK_TIMEOUT = 5  # seconds


class StorageError(Exception):
    pass


class TaskNotFoundError(StorageError):
    pass


class FileLock:
    """Simple file-based lock using a .lock file."""

    def __init__(self, path: Path, timeout: float = _LOCK_TIMEOUT):
        self.lock_path = path.with_suffix(path.suffix + ".lock")
        self.timeout = timeout

    def __enter__(self) -> FileLock:
        deadline = time.monotonic() + self.timeout
        while True:
            try:
                fd = os.open(str(self.lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                os.write(fd, str(os.getpid()).encode())
                os.close(fd)
                return self
            except FileExistsError:
                if time.monotonic() >= deadline:
                    raise StorageError(
                        f"Could not acquire lock on {self.lock_path} "
                        f"within {self.timeout}s"
                    )
                time.sleep(0.05)

    def __exit__(self, *exc: Any) -> None:
        try:
            self.lock_path.unlink(missing_ok=True)
        except OSError:
            pass


class TaskStore:
    """File-system backed task store with an in-memory index."""

    def __init__(self, storage_path: str | Path | None = None):
        self.root = Path(storage_path or _DEFAULT_STORAGE).expanduser()
        self.root.mkdir(parents=True, exist_ok=True)
        self._index_path = self.root / _INDEX_FILE
        self._index: dict[str, dict[str, Any]] = self._load_index()

    # --- index management ---

    def _load_index(self) -> dict[str, dict[str, Any]]:
        if self._index_path.exists():
            return json.loads(self._index_path.read_text(encoding="utf-8"))
        return {}

    def _save_index(self) -> None:
        self._index_path.write_text(
            json.dumps(self._index, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def _update_index_entry(self, task: Task) -> None:
        self._index[task.id] = {
            "title": task.title,
            "status": task.status,
            "priority": task.priority,
            "project": task.project,
            "updated_at": task.updated_at,
        }

    def _remove_index_entry(self, task_id: str) -> None:
        self._index.pop(task_id, None)

    # --- file paths ---

    def _task_path(self, task_id: str) -> Path:
        return self.root / f"{task_id}.json"

    # --- CRUD ---

    def save(self, task: Task) -> None:
        """Save (create or update) a task with file locking."""
        errors = task.validate()
        if errors:
            raise StorageError(f"Validation failed: {'; '.join(errors)}")

        path = self._task_path(task.id)
        with FileLock(path):
            path.write_text(
                json.dumps(task.to_dict(), ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            self._update_index_entry(task)
            self._save_index()

    def get(self, task_id: str) -> Task:
        """Load a single task by ID."""
        path = self._task_path(task_id)
        if not path.exists():
            raise TaskNotFoundError(f"Task not found: {task_id}")
        data = json.loads(path.read_text(encoding="utf-8"))
        return Task.from_dict(data)

    def delete(self, task_id: str) -> None:
        """Delete a task file and remove from index."""
        path = self._task_path(task_id)
        if not path.exists():
            raise TaskNotFoundError(f"Task not found: {task_id}")
        with FileLock(path):
            path.unlink()
            self._remove_index_entry(task_id)
            self._save_index()

    def list_tasks(
        self,
        *,
        project: str | None = None,
        status: str | None = None,
        priority: str | None = None,
        tag: str | None = None,
    ) -> list[Task]:
        """List tasks with optional filters. Uses index for fast pre-filtering."""
        candidates: list[str] = []
        for tid, entry in self._index.items():
            if project and entry.get("project") != project:
                continue
            if status and entry.get("status") != status:
                continue
            if priority and entry.get("priority") != priority:
                continue
            candidates.append(tid)

        tasks: list[Task] = []
        for tid in candidates:
            try:
                t = self.get(tid)
            except TaskNotFoundError:
                continue
            if tag and tag not in t.tags:
                continue
            tasks.append(t)

        # Sort by priority (P0 first), then updated_at descending
        priority_order = {"P0": 0, "P1": 1, "P2": 2, "P3": 3}
        tasks.sort(key=lambda t: (priority_order.get(t.priority, 9), t.updated_at), reverse=False)
        return tasks

    def rebuild_index(self) -> int:
        """Rebuild the index from task files on disk. Returns count."""
        self._index.clear()
        count = 0
        for path in self.root.glob("*.json"):
            if path.name == _INDEX_FILE:
                continue
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                task = Task.from_dict(data)
                self._update_index_entry(task)
                count += 1
            except (json.JSONDecodeError, KeyError):
                continue
        self._save_index()
        return count
