# 统一数据协议 / Schema 模块

> 本模块定义整个分布式 AI Agent 协作系统的数据契约。所有模块必须遵循这些 Schema 进行数据交换。

## 设计原则

1. **JSON-first** — 所有数据以 JSON 格式存储和传递，对所有 Agent 友好
2. **Schema 即文档** — JSON Schema 同时作为验证工具和接口文档
3. **向前兼容** — 新增字段使用 optional，不破坏已有消费者
4. **ID 全局唯一** — 所有实体使用 UUID v4，避免跨设备冲突

## Schema 清单

| 文件 | 用途 | 主要消费者 |
|------|------|-----------|
| `task.schema.json` | 任务定义与生命周期 | task-tracker, scheduler |
| `context.schema.json` | 上下文压缩与传递 | context-compress, task-tracker |
| `agent.schema.json` | Agent 身份与能力画像 | scheduler, skill-registry |
| `skill.schema.json` | Skill/MCP 工具注册 | skill-registry |
| `memory.schema.json` | 长期记忆条目 | memory-store |

## 跨模块引用约定

- 任务引用上下文：`Task.context_refs` → `Context.id`
- 任务分配 Agent：`Task.assignee` → `Agent.agent_id`
- 上下文关联任务：`Context.task_id` → `Task.id`
- 记忆关联来源：`Memory.source.task_id` → `Task.id`
- 调度匹配能力：`Scheduler` 读取 `Agent.capabilities` + `Skill` 列表

## 版本管理

- Schema 版本遵循 SemVer，当前 `1.0.0`
- 所有数据实例必须携带 `schema_version` 字段
- 破坏性变更（字段删除/类型变更）必须升 major 版本

## 本地存储约定（初期）

初期不引入数据库，使用文件系统存储：

```
~/.agent-collab/
├── tasks/           # 每个任务一个 JSON 文件: {task_id}.json
├── contexts/        # 每个上下文一个 JSON 文件: {context_id}.json
├── agents/          # 每个 Agent 一个 JSON 文件: {agent_id}.json
├── skills/          # 每个 Skill 一个 JSON 文件: {skill_id}.json
├── memories/        # 每个记忆一个 JSON 文件: {memory_id}.json
└── config.json      # 全局配置
```

后续可平滑迁移到 SQLite → PostgreSQL，因为 Schema 不变。
