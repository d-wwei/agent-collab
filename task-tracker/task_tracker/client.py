"""Python API for Agent-callable task operations."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from task_tracker.models import Task, _now_iso, _new_uuid
from task_tracker.storage import TaskStore, TaskNotFoundError


class TaskClient:
    """High-level API for Agents to manage tasks programmatically.

    Usage:
        client = TaskClient(storage_path="~/.agent-collab/tasks")
        task = client.create_task(title="Implement login", project="web-app", priority="P1")
        client.start_task(task.id, agent_id="my-agent-id")
        client.add_note(task.id, "Finished DB schema")
        client.complete_task(task.id, result={"summary": "Done", "output_refs": ["src/auth.py"]})
    """

    def __init__(self, storage_path: str | Path | None = None):
        self._store = TaskStore(storage_path)

    # --- Create ---

    def create_task(
        self,
        title: str,
        *,
        description: str | None = None,
        project: str | None = None,
        priority: str = "P2",
        tags: list[str] | None = None,
        parent_id: str | None = None,
        dependencies: list[str] | None = None,
        assignee: dict[str, Any] | None = None,
        creator: dict[str, Any] | None = None,
        due_date: str | None = None,
    ) -> Task:
        task = Task(
            title=title,
            description=description,
            project=project,
            priority=priority,
            tags=tags or [],
            parent_id=parent_id,
            dependencies=dependencies or [],
            assignee=assignee,
            creator=creator,
            due_date=due_date,
        )

        # If parent_id is given, register this task as a subtask of the parent
        if parent_id:
            parent = self._store.get(parent_id)
            if task.id not in parent.subtask_ids:
                parent.subtask_ids.append(task.id)
                parent.updated_at = _now_iso()
                self._store.save(parent)

        self._store.save(task)
        return task

    # --- Read ---

    def get_task(self, task_id: str) -> Task:
        return self._store.get(task_id)

    def list_tasks(
        self,
        *,
        project: str | None = None,
        status: str | None = None,
        priority: str | None = None,
        tag: str | None = None,
    ) -> list[Task]:
        return self._store.list_tasks(
            project=project, status=status, priority=priority, tag=tag
        )

    # --- Update ---

    def update_task(
        self,
        task_id: str,
        *,
        title: str | None = None,
        description: str | None = None,
        priority: str | None = None,
        project: str | None = None,
        tags: list[str] | None = None,
        due_date: str | None = None,
    ) -> Task:
        """Update task metadata (non-status fields)."""
        task = self._store.get(task_id)
        if title is not None:
            task.title = title
        if description is not None:
            task.description = description
        if priority is not None:
            task.priority = priority
        if project is not None:
            task.project = project
        if tags is not None:
            task.tags = tags
        if due_date is not None:
            task.due_date = due_date
        task.updated_at = _now_iso()
        self._store.save(task)
        return task

    def change_status(
        self,
        task_id: str,
        new_status: str,
        *,
        agent_id: str | None = None,
        note: str | None = None,
    ) -> Task:
        """Transition a task to a new status."""
        task = self._store.get(task_id)
        task.transition_to(new_status, agent_id=agent_id, note=note)
        self._store.save(task)
        return task

    # --- Convenience status shortcuts ---

    def start_task(self, task_id: str, agent_id: str | None = None) -> Task:
        task = self._store.get(task_id)
        if agent_id:
            task.assignee = {"agent_id": agent_id}
        task.transition_to("in_progress", agent_id=agent_id, note="Task started")
        self._store.save(task)
        return task

    def complete_task(
        self,
        task_id: str,
        *,
        result: dict[str, Any] | None = None,
        agent_id: str | None = None,
    ) -> Task:
        task = self._store.get(task_id)
        task.transition_to("completed", agent_id=agent_id, note="Task completed")
        if result:
            task.result = result
        self._store.save(task)
        return task

    def add_note(self, task_id: str, note: str, *, agent_id: str | None = None) -> Task:
        """Add a progress note to a task's history without changing status."""
        task = self._store.get(task_id)
        task.history.append(
            __import__("task_tracker.models", fromlist=["HistoryEntry"]).HistoryEntry(
                timestamp=_now_iso(),
                from_status=task.status,
                to_status=task.status,
                agent_id=agent_id,
                note=note,
            )
        )
        task.updated_at = _now_iso()
        self._store.save(task)
        return task

    # --- Delete ---

    def delete_task(self, task_id: str) -> None:
        # Remove from parent's subtask_ids if applicable
        task = self._store.get(task_id)
        if task.parent_id:
            try:
                parent = self._store.get(task.parent_id)
                if task_id in parent.subtask_ids:
                    parent.subtask_ids.remove(task_id)
                    parent.updated_at = _now_iso()
                    self._store.save(parent)
            except TaskNotFoundError:
                pass
        self._store.delete(task_id)

    # --- Link operations ---

    def link_dependency(self, task_id: str, depends_on_id: str) -> Task:
        """Add a dependency: task_id depends on depends_on_id."""
        task = self._store.get(task_id)
        # Verify the dependency task exists
        self._store.get(depends_on_id)
        if depends_on_id not in task.dependencies:
            task.dependencies.append(depends_on_id)
            task.updated_at = _now_iso()
            self._store.save(task)
        return task

    def link_context(self, task_id: str, context_id: str) -> Task:
        """Associate a context ID with a task."""
        task = self._store.get(task_id)
        if context_id not in task.context_refs:
            task.context_refs.append(context_id)
            task.updated_at = _now_iso()
            self._store.save(task)
        return task

    def link_parent(self, task_id: str, parent_id: str) -> Task:
        """Set the parent of a task and register it as a subtask."""
        task = self._store.get(task_id)
        parent = self._store.get(parent_id)

        # Remove from old parent if any
        if task.parent_id and task.parent_id != parent_id:
            try:
                old_parent = self._store.get(task.parent_id)
                if task_id in old_parent.subtask_ids:
                    old_parent.subtask_ids.remove(task_id)
                    old_parent.updated_at = _now_iso()
                    self._store.save(old_parent)
            except TaskNotFoundError:
                pass

        task.parent_id = parent_id
        task.updated_at = _now_iso()
        self._store.save(task)

        if task_id not in parent.subtask_ids:
            parent.subtask_ids.append(task_id)
            parent.updated_at = _now_iso()
            self._store.save(parent)

        return task

    # --- Handoff ---

    def handoff(
        self,
        task_id: str,
        *,
        from_agent_id: str,
        to_agent_id: str,
        context_id: str | None = None,
        note: str | None = None,
    ) -> Task:
        """Hand off a task from one agent to another.

        This:
        1. Updates the assignee to the new agent
        2. Appends context_id to context_refs (if provided)
        3. Records a handoff event in history
        """
        task = self._store.get(task_id)
        task.assignee = {"agent_id": to_agent_id}
        if context_id and context_id not in task.context_refs:
            task.context_refs.append(context_id)
        task.updated_at = _now_iso()

        handoff_note = f"Handoff from {from_agent_id} to {to_agent_id}"
        if note:
            handoff_note += f": {note}"

        task.history.append(
            __import__("task_tracker.models", fromlist=["HistoryEntry"]).HistoryEntry(
                timestamp=task.updated_at,
                from_status=task.status,
                to_status=task.status,
                agent_id=from_agent_id,
                note=handoff_note,
            )
        )
        self._store.save(task)
        return task
