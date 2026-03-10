"""CLI interface for task-tracker using Typer."""

from __future__ import annotations

from typing import Optional

import typer
from rich.console import Console
from rich.table import Table
from rich.panel import Panel
from rich.columns import Columns
from rich.text import Text

from task_tracker.client import TaskClient
from task_tracker.models import VALID_STATUSES, VALID_PRIORITIES
from task_tracker.storage import TaskNotFoundError, StorageError

app = typer.Typer(name="task", help="Task tracker for AI Agent collaboration")
console = Console()

# Resolve storage path; allow override via env var
import os

_STORAGE_PATH = os.environ.get("TASK_TRACKER_STORAGE", "~/.agent-collab/tasks")


def _client() -> TaskClient:
    return TaskClient(storage_path=_STORAGE_PATH)


def _short_id(task_id: str) -> str:
    return task_id[:8]


def _status_color(status: str) -> str:
    return {
        "pending": "yellow",
        "in_progress": "blue",
        "completed": "green",
        "blocked": "red",
        "cancelled": "dim",
        "paused": "magenta",
    }.get(status, "white")


# ──────────────── create ────────────────


@app.command()
def create(
    title: str = typer.Option(..., "--title", "-t", help="Task title"),
    project: Optional[str] = typer.Option(None, "--project", "-p", help="Project name"),
    priority: str = typer.Option("P2", "--priority", help="Priority: P0-P3"),
    description: Optional[str] = typer.Option(None, "--desc", "-d", help="Description"),
    tags: Optional[str] = typer.Option(None, "--tags", help="Comma-separated tags"),
    parent: Optional[str] = typer.Option(None, "--parent", help="Parent task ID"),
    assignee: Optional[str] = typer.Option(None, "--assignee", help="Assignee agent ID"),
    due: Optional[str] = typer.Option(None, "--due", help="Due date (ISO format)"),
):
    """Create a new task."""
    tag_list = [t.strip() for t in tags.split(",")] if tags else []
    assignee_dict = {"agent_id": assignee} if assignee else None
    try:
        task = _client().create_task(
            title=title,
            description=description,
            project=project,
            priority=priority,
            tags=tag_list,
            parent_id=parent,
            assignee=assignee_dict,
            due_date=due,
        )
        console.print(f"[green]Created[/green] task [bold]{_short_id(task.id)}[/bold] — {task.title}")
        console.print(f"  ID: {task.id}")
    except (StorageError, TaskNotFoundError) as e:
        console.print(f"[red]Error:[/red] {e}")
        raise typer.Exit(1)


# ──────────────── list ────────────────


@app.command("list")
def list_tasks(
    project: Optional[str] = typer.Option(None, "--project", "-p"),
    status: Optional[str] = typer.Option(None, "--status", "-s"),
    priority: Optional[str] = typer.Option(None, "--priority"),
    tag: Optional[str] = typer.Option(None, "--tag"),
):
    """List tasks with optional filters."""
    tasks = _client().list_tasks(project=project, status=status, priority=priority, tag=tag)
    if not tasks:
        console.print("[dim]No tasks found.[/dim]")
        return

    table = Table(show_header=True, header_style="bold")
    table.add_column("ID", width=10)
    table.add_column("Pri", width=4)
    table.add_column("Status", width=13)
    table.add_column("Project", width=14)
    table.add_column("Title", min_width=20)

    for t in tasks:
        table.add_row(
            _short_id(t.id),
            t.priority,
            f"[{_status_color(t.status)}]{t.status}[/{_status_color(t.status)}]",
            t.project or "",
            t.title,
        )
    console.print(table)


# ──────────────── show ────────────────


@app.command()
def show(task_id: str = typer.Argument(..., help="Task ID (full or prefix)")):
    """Show task details."""
    task = _resolve_task(task_id)
    if task is None:
        return

    lines: list[str] = [
        f"[bold]{task.title}[/bold]",
        f"ID:       {task.id}",
        f"Status:   [{_status_color(task.status)}]{task.status}[/{_status_color(task.status)}]",
        f"Priority: {task.priority}",
    ]
    if task.project:
        lines.append(f"Project:  {task.project}")
    if task.description:
        lines.append(f"Desc:     {task.description}")
    if task.tags:
        lines.append(f"Tags:     {', '.join(task.tags)}")
    if task.assignee:
        lines.append(f"Assignee: {task.assignee.get('agent_id', 'N/A')}")
    if task.parent_id:
        lines.append(f"Parent:   {_short_id(task.parent_id)}")
    if task.subtask_ids:
        lines.append(f"Subtasks: {', '.join(_short_id(s) for s in task.subtask_ids)}")
    if task.dependencies:
        lines.append(f"Depends:  {', '.join(_short_id(d) for d in task.dependencies)}")
    if task.context_refs:
        lines.append(f"Contexts: {', '.join(_short_id(c) for c in task.context_refs)}")
    if task.due_date:
        lines.append(f"Due:      {task.due_date}")
    if task.result:
        lines.append(f"Result:   {task.result.get('summary', '')}")
    lines.append(f"Created:  {task.created_at}")
    lines.append(f"Updated:  {task.updated_at}")

    if task.history:
        lines.append("")
        lines.append("[bold]History:[/bold]")
        for h in task.history:
            entry = f"  {h.timestamp}  {h.from_status} → {h.to_status}"
            if h.note:
                entry += f"  ({h.note})"
            lines.append(entry)

    console.print(Panel("\n".join(lines), title="Task Detail", border_style="cyan"))


# ──────────────── update ────────────────


@app.command()
def update(
    task_id: str = typer.Argument(..., help="Task ID"),
    title: Optional[str] = typer.Option(None, "--title", "-t"),
    status: Optional[str] = typer.Option(None, "--status", "-s"),
    priority: Optional[str] = typer.Option(None, "--priority"),
    project: Optional[str] = typer.Option(None, "--project", "-p"),
    description: Optional[str] = typer.Option(None, "--desc", "-d"),
    tags: Optional[str] = typer.Option(None, "--tags"),
    assignee: Optional[str] = typer.Option(None, "--assignee"),
    note: Optional[str] = typer.Option(None, "--note", "-n"),
    due: Optional[str] = typer.Option(None, "--due"),
):
    """Update a task's fields and/or status."""
    client = _client()
    task = _resolve_task(task_id)
    if task is None:
        return

    try:
        # Update metadata fields
        tag_list = [t.strip() for t in tags.split(",")] if tags else None
        client.update_task(
            task.id,
            title=title,
            description=description,
            priority=priority,
            project=project,
            tags=tag_list,
            due_date=due,
        )

        # Update assignee directly if provided
        if assignee is not None:
            t = client.get_task(task.id)
            t.assignee = {"agent_id": assignee}
            t.updated_at = __import__("task_tracker.models", fromlist=["_now_iso"])._now_iso()
            client._store.save(t)

        # Status transition
        if status:
            client.change_status(task.id, status, note=note)
        elif note:
            client.add_note(task.id, note)

        console.print(f"[green]Updated[/green] task [bold]{_short_id(task.id)}[/bold]")
    except (StorageError, TaskNotFoundError, ValueError) as e:
        console.print(f"[red]Error:[/red] {e}")
        raise typer.Exit(1)


# ──────────────── delete ────────────────


@app.command()
def delete(task_id: str = typer.Argument(..., help="Task ID")):
    """Delete a task."""
    task = _resolve_task(task_id)
    if task is None:
        return
    try:
        _client().delete_task(task.id)
        console.print(f"[red]Deleted[/red] task [bold]{_short_id(task.id)}[/bold]")
    except (StorageError, TaskNotFoundError) as e:
        console.print(f"[red]Error:[/red] {e}")
        raise typer.Exit(1)


# ──────────────── link ────────────────


@app.command()
def link(
    task_id: str = typer.Argument(..., help="Task ID"),
    depends_on: Optional[str] = typer.Option(None, "--depends-on", help="Dependency task ID"),
    context: Optional[str] = typer.Option(None, "--context", help="Context ID to link"),
    parent: Optional[str] = typer.Option(None, "--parent", help="Parent task ID"),
):
    """Link a task to dependencies, contexts, or a parent."""
    client = _client()
    task = _resolve_task(task_id)
    if task is None:
        return

    try:
        if depends_on:
            dep = _resolve_task(depends_on)
            if dep is None:
                return
            client.link_dependency(task.id, dep.id)
            console.print(f"[green]Linked[/green] dependency {_short_id(dep.id)} → {_short_id(task.id)}")
        if context:
            client.link_context(task.id, context)
            console.print(f"[green]Linked[/green] context {_short_id(context)} to {_short_id(task.id)}")
        if parent:
            par = _resolve_task(parent)
            if par is None:
                return
            client.link_parent(task.id, par.id)
            console.print(f"[green]Linked[/green] parent {_short_id(par.id)} ← {_short_id(task.id)}")
    except (StorageError, TaskNotFoundError) as e:
        console.print(f"[red]Error:[/red] {e}")
        raise typer.Exit(1)


# ──────────────── handoff ────────────────


@app.command()
def handoff(
    task_id: str = typer.Argument(..., help="Task ID"),
    from_agent: str = typer.Option(..., "--from", help="Source agent ID"),
    to_agent: str = typer.Option(..., "--to", help="Target agent ID"),
    context: Optional[str] = typer.Option(None, "--context", help="Context ID"),
    note: Optional[str] = typer.Option(None, "--note", "-n", help="Handoff note"),
):
    """Hand off a task from one agent to another."""
    task = _resolve_task(task_id)
    if task is None:
        return
    try:
        _client().handoff(
            task.id,
            from_agent_id=from_agent,
            to_agent_id=to_agent,
            context_id=context,
            note=note,
        )
        console.print(
            f"[green]Handoff[/green] task [bold]{_short_id(task.id)}[/bold] "
            f"from {_short_id(from_agent)} → {_short_id(to_agent)}"
        )
    except (StorageError, TaskNotFoundError) as e:
        console.print(f"[red]Error:[/red] {e}")
        raise typer.Exit(1)


# ──────────────── board ────────────────


@app.command()
def board(
    project: Optional[str] = typer.Option(None, "--project", "-p"),
):
    """Show a kanban-style board view."""
    tasks = _client().list_tasks(project=project)
    if not tasks:
        console.print("[dim]No tasks found.[/dim]")
        return

    # Group by status
    columns_order = ["pending", "in_progress", "blocked", "paused", "completed", "cancelled"]
    groups: dict[str, list] = {s: [] for s in columns_order}
    for t in tasks:
        if t.status in groups:
            groups[t.status].append(t)

    # Build rich panels for each column
    panels = []
    for status in columns_order:
        items = groups[status]
        if not items:
            continue
        color = _status_color(status)
        lines = []
        for t in items:
            lines.append(f"[bold]{_short_id(t.id)}[/bold] {t.title}")
            if t.priority in ("P0", "P1"):
                lines[-1] = f"[red]{t.priority}[/red] " + lines[-1]
        content = "\n".join(lines) if lines else "[dim]empty[/dim]"
        panels.append(
            Panel(
                content,
                title=f"[{color}]{status} ({len(items)})[/{color}]",
                border_style=color,
                width=35,
            )
        )

    title = f"Board: {project}" if project else "Board: all tasks"
    console.print(f"\n[bold]{title}[/bold]")
    console.print(Columns(panels, equal=True, expand=True))


# ──────────────── helpers ────────────────


def _resolve_task(task_id_or_prefix: str):
    """Resolve a task by full ID or prefix match."""
    client = _client()
    # Try full ID first
    try:
        return client.get_task(task_id_or_prefix)
    except TaskNotFoundError:
        pass

    # Try prefix match
    all_tasks = client.list_tasks()
    matches = [t for t in all_tasks if t.id.startswith(task_id_or_prefix)]
    if len(matches) == 1:
        return matches[0]
    elif len(matches) > 1:
        console.print(f"[yellow]Ambiguous prefix '{task_id_or_prefix}', matches:[/yellow]")
        for m in matches:
            console.print(f"  {m.id}  {m.title}")
        return None
    else:
        console.print(f"[red]Task not found:[/red] {task_id_or_prefix}")
        return None


if __name__ == "__main__":
    app()
