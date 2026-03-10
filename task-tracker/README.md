# 任务追踪模块 (task-tracker)

> **优先级**：P0 — 整个系统的基座，其他模块都依赖它
> **状态**：待开发

## 一、模块职责

统一记录和追踪所有项目的任务进度，支持：
- 跨设备查看和更新任务状态
- 跨 Agent 接力时的任务交接
- 任务层级管理（父任务 → 子任务）
- 任务依赖关系追踪

## 二、数据模型

使用 `../schema/task.schema.json` 定义的 Task Schema。

## 三、核心功能

### 3.1 任务 CRUD

```bash
# 创建任务
task create --title "实现用户登录" --project "web-app" --priority P1

# 查看任务
task list                          # 列出所有活跃任务
task list --project "web-app"      # 按项目筛选
task list --status in_progress     # 按状态筛选
task show <task_id>                # 查看任务详情

# 更新任务
task update <task_id> --status in_progress --assignee <agent_id>
task update <task_id> --status completed --note "已完成，产出在 /path/to/output"

# 关联
task link <task_id> --depends-on <other_task_id>
task link <task_id> --context <context_id>
task link <task_id> --parent <parent_task_id>
```

### 3.2 任务接力（Handoff）

Agent A 完成阶段性工作后，生成 handoff 记录：

```bash
task handoff <task_id> \
  --from <agent_a_id> \
  --to <agent_b_id> \
  --context <context_id> \
  --note "前端部分已完成，还需要写 API"
```

这会：
1. 更新 Task 的 assignee
2. 将 context_id 追加到 Task 的 context_refs
3. 在 history 中记录一条 handoff 事件

### 3.3 进度看板

```bash
task board                         # 终端看板视图
task board --project "web-app"     # 按项目看
```

输出格式：
```
📋 web-app
┌─ Pending (3) ──┬─ In Progress (2) ──┬─ Completed (5) ──┐
│ #a1 用户注册   │ #b2 登录页面       │ #c3 数据库设计   │
│ #a4 权限系统   │ #b5 API 网关       │ ...              │
│ #a7 日志系统   │                    │                  │
└────────────────┴────────────────────┴──────────────────┘
```

### 3.4 Agent 可调用的 API

除了 CLI，还需提供编程接口，让 Agent 在工作过程中自动更新任务：

```python
from task_tracker import TaskClient

client = TaskClient(storage_path="~/.agent-collab/tasks")

# 开始工作
client.start_task(task_id, agent_id="my-agent-id")

# 添加进度笔记
client.add_note(task_id, "完成了数据库 schema 设计")

# 完成任务
client.complete_task(task_id, result={
    "summary": "用户登录功能已实现",
    "output_refs": ["src/auth/login.py", "tests/test_login.py"]
})
```

## 四、存储方案

### 初期：文件系统

```
~/.agent-collab/tasks/
├── {uuid1}.json
├── {uuid2}.json
├── ...
└── _index.json    # 轻量索引：id → {title, status, project, updated_at}
```

- `_index.json` 用于加速列表查询，避免逐个读取文件
- 每次写入任务文件时同步更新索引
- 文件锁：使用 `.lock` 文件防止并发写入冲突

### 后续：可迁移到 SQLite

当任务量超过 ~1000 时，从文件系统迁移到 SQLite。Schema 不变，只换存储后端。

## 五、跨设备同步（初期方案）

1. **Git 同步**：`~/.agent-collab/` 作为 Git 仓库，定时 commit + push/pull
2. **冲突处理**：
   - 同一任务被两个 Agent 同时修改 → 保留更新时间更晚的版本，冲突版本存入 history
   - 新建任务不会冲突（UUID 保证唯一）

## 六、实现建议

- **语言**：Python（与其他模块统一，便于集成）
- **CLI 框架**：`click` 或 `typer`
- **依赖**：仅标准库 + CLI 框架，保持轻量
- **测试**：每个功能点都写单元测试，使用临时目录作为存储

## 七、不做什么（明确边界）

- **不做调度** — 调度是 scheduler 模块的职责
- **不做上下文压缩** — 只存 context_id 引用，压缩由 context-compress 模块负责
- **不做 Agent 管理** — 只存 agent_id 引用，Agent 注册由 scheduler 模块负责
- **不做 UI** — 初期只提供 CLI + API，Web UI 后续按需开发

## 八、验收标准

- [ ] 能通过 CLI 创建、查看、更新、删除任务
- [ ] 支持任务层级（parent/subtask）
- [ ] 支持任务依赖关系
- [ ] 支持 handoff 操作（更新 assignee + context_refs + history）
- [ ] 提供 Python API 供 Agent 调用
- [ ] 文件存储 + 索引机制正常工作
- [ ] 基本的并发写入保护（文件锁）
- [ ] 单元测试覆盖核心流程
