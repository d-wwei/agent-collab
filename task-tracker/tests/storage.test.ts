import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { TaskStore, TaskNotFoundError } from "../src/storage.js";
import { createTask } from "../src/types.js";

let dir: string;
let store: TaskStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "task-tracker-test-"));
  store = new TaskStore(dir);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("TaskStore.save / get", () => {
  it("saves and retrieves a task", () => {
    const task = createTask({ title: "Test task", project: "proj" });
    store.save(task);
    const loaded = store.get(task.id);
    expect(loaded.id).toBe(task.id);
    expect(loaded.title).toBe("Test task");
    expect(loaded.project).toBe("proj");
  });

  it("throws TaskNotFoundError for unknown id", () => {
    expect(() => store.get("00000000-0000-4000-8000-000000000000")).toThrow(
      TaskNotFoundError
    );
  });

  it("updates an existing task", () => {
    const task = createTask({ title: "Original" });
    store.save(task);
    task.title = "Updated";
    store.save(task);
    expect(store.get(task.id).title).toBe("Updated");
  });
});

describe("TaskStore.delete", () => {
  it("deletes a task", () => {
    const task = createTask({ title: "To delete" });
    store.save(task);
    store.delete(task.id);
    expect(() => store.get(task.id)).toThrow(TaskNotFoundError);
  });

  it("throws when deleting non-existent task", () => {
    expect(() =>
      store.delete("00000000-0000-4000-8000-000000000001")
    ).toThrow(TaskNotFoundError);
  });
});

describe("TaskStore.listTasks", () => {
  it("lists all tasks", () => {
    store.save(createTask({ title: "A" }));
    store.save(createTask({ title: "B" }));
    expect(store.listTasks()).toHaveLength(2);
  });

  it("filters by project", () => {
    store.save(createTask({ title: "X", project: "alpha" }));
    store.save(createTask({ title: "Y", project: "beta" }));
    const result = store.listTasks({ project: "alpha" });
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("X");
  });

  it("filters by status", () => {
    const t1 = createTask({ title: "A" });
    const t2 = createTask({ title: "B" });
    t2.status = "in_progress";
    store.save(t1);
    store.save(t2);
    expect(store.listTasks({ status: "in_progress" })).toHaveLength(1);
    expect(store.listTasks({ status: "pending" })).toHaveLength(1);
  });

  it("filters by priority", () => {
    store.save(createTask({ title: "Hi", priority: "P0" }));
    store.save(createTask({ title: "Lo", priority: "P3" }));
    expect(store.listTasks({ priority: "P0" })).toHaveLength(1);
  });

  it("filters by tag", () => {
    const t = createTask({ title: "Tagged", tags: ["auth", "backend"] });
    store.save(t);
    store.save(createTask({ title: "No tag" }));
    expect(store.listTasks({ tag: "auth" })).toHaveLength(1);
    expect(store.listTasks({ tag: "frontend" })).toHaveLength(0);
  });

  it("sorts by priority then updated_at", () => {
    store.save(createTask({ title: "P3", priority: "P3" }));
    store.save(createTask({ title: "P0", priority: "P0" }));
    store.save(createTask({ title: "P1", priority: "P1" }));
    const tasks = store.listTasks();
    expect(tasks[0].priority).toBe("P0");
    expect(tasks[1].priority).toBe("P1");
    expect(tasks[2].priority).toBe("P3");
  });
});

describe("TaskStore.rebuildIndex", () => {
  it("rebuilds index from disk files", () => {
    store.save(createTask({ title: "A" }));
    store.save(createTask({ title: "B" }));
    // Create fresh store (no in-memory index) pointing to same dir
    const store2 = new TaskStore(dir);
    const count = store2.rebuildIndex();
    expect(count).toBe(2);
    expect(store2.listTasks()).toHaveLength(2);
  });
});
