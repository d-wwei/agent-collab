"""Task data model aligned with task.schema.json v1.0.0."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from typing import Any


SCHEMA_VERSION = "1.0.0"

VALID_STATUSES = ("pending", "in_progress", "completed", "blocked", "cancelled", "paused")
VALID_PRIORITIES = ("P0", "P1", "P2", "P3")

# Allowed status transitions (from -> set of valid targets)
STATUS_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"in_progress", "blocked", "cancelled"},
    "in_progress": {"completed", "blocked", "paused", "cancelled"},
    "blocked": {"pending", "in_progress", "cancelled"},
    "paused": {"in_progress", "cancelled"},
    "completed": set(),   # terminal
    "cancelled": set(),   # terminal
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _new_uuid() -> str:
    return str(uuid.uuid4())


@dataclass
class HistoryEntry:
    timestamp: str
    from_status: str
    to_status: str
    agent_id: str | None = None
    note: str | None = None

    def to_dict(self) -> dict[str, Any]:
        d: dict[str, Any] = {
            "timestamp": self.timestamp,
            "from_status": self.from_status,
            "to_status": self.to_status,
        }
        if self.agent_id:
            d["agent_id"] = self.agent_id
        if self.note:
            d["note"] = self.note
        return d

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> HistoryEntry:
        return cls(
            timestamp=data["timestamp"],
            from_status=data["from_status"],
            to_status=data["to_status"],
            agent_id=data.get("agent_id"),
            note=data.get("note"),
        )


@dataclass
class Task:
    id: str = field(default_factory=_new_uuid)
    title: str = ""
    description: str | None = None
    status: str = "pending"
    priority: str = "P2"
    project: str | None = None
    tags: list[str] = field(default_factory=list)
    assignee: dict[str, Any] | None = None
    creator: dict[str, Any] | None = None
    parent_id: str | None = None
    subtask_ids: list[str] = field(default_factory=list)
    dependencies: list[str] = field(default_factory=list)
    context_refs: list[str] = field(default_factory=list)
    history: list[HistoryEntry] = field(default_factory=list)
    result: dict[str, Any] | None = None
    effort: dict[str, Any] | None = None
    due_date: str | None = None
    created_at: str = field(default_factory=_now_iso)
    updated_at: str = field(default_factory=_now_iso)
    schema_version: str = SCHEMA_VERSION

    def to_dict(self) -> dict[str, Any]:
        d: dict[str, Any] = {
            "schema_version": self.schema_version,
            "id": self.id,
            "title": self.title,
            "status": self.status,
            "priority": self.priority,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }
        if self.description is not None:
            d["description"] = self.description
        if self.project is not None:
            d["project"] = self.project
        if self.tags:
            d["tags"] = self.tags
        if self.assignee is not None:
            d["assignee"] = self.assignee
        if self.creator is not None:
            d["creator"] = self.creator
        if self.parent_id is not None:
            d["parent_id"] = self.parent_id
        if self.subtask_ids:
            d["subtask_ids"] = self.subtask_ids
        if self.dependencies:
            d["dependencies"] = self.dependencies
        if self.context_refs:
            d["context_refs"] = self.context_refs
        if self.history:
            d["history"] = [h.to_dict() for h in self.history]
        if self.result is not None:
            d["result"] = self.result
        if self.effort is not None:
            d["effort"] = self.effort
        if self.due_date is not None:
            d["due_date"] = self.due_date
        return d

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Task:
        history_raw = data.get("history", [])
        history = [HistoryEntry.from_dict(h) for h in history_raw]
        return cls(
            id=data["id"],
            title=data["title"],
            description=data.get("description"),
            status=data["status"],
            priority=data["priority"],
            project=data.get("project"),
            tags=data.get("tags", []),
            assignee=data.get("assignee"),
            creator=data.get("creator"),
            parent_id=data.get("parent_id"),
            subtask_ids=data.get("subtask_ids", []),
            dependencies=data.get("dependencies", []),
            context_refs=data.get("context_refs", []),
            history=history,
            result=data.get("result"),
            effort=data.get("effort"),
            due_date=data.get("due_date"),
            created_at=data["created_at"],
            updated_at=data["updated_at"],
            schema_version=data.get("schema_version", SCHEMA_VERSION),
        )

    def validate(self) -> list[str]:
        """Return a list of validation errors (empty means valid)."""
        errors: list[str] = []
        if not self.title:
            errors.append("title is required")
        if len(self.title) > 200:
            errors.append("title exceeds 200 characters")
        if self.status not in VALID_STATUSES:
            errors.append(f"invalid status: {self.status}")
        if self.priority not in VALID_PRIORITIES:
            errors.append(f"invalid priority: {self.priority}")
        return errors

    def transition_to(
        self,
        new_status: str,
        *,
        agent_id: str | None = None,
        note: str | None = None,
    ) -> None:
        """Transition task to a new status, recording history."""
        allowed = STATUS_TRANSITIONS.get(self.status, set())
        if new_status not in allowed:
            raise ValueError(
                f"Cannot transition from '{self.status}' to '{new_status}'. "
                f"Allowed: {sorted(allowed) if allowed else 'none (terminal state)'}"
            )
        old_status = self.status
        self.status = new_status
        self.updated_at = _now_iso()
        self.history.append(
            HistoryEntry(
                timestamp=self.updated_at,
                from_status=old_status,
                to_status=new_status,
                agent_id=agent_id,
                note=note,
            )
        )
