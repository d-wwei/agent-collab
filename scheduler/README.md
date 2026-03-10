# 调度模块 (scheduler)

> **优先级**：P2 — 依赖 task-tracker 完成后再做
> **状态**：待开发
> **前置依赖**：task-tracker, skill-registry（agent 能力画像）

## 一、模块职责

半自动化的任务调度器。根据任务优先级、依赖关系、Agent 能力画像和可用性，推荐或自动分配任务给合适的 Agent。

**核心定位**：初期是"智能推荐 + 人工确认"，不是全自动调度。

## 二、数据模型

- 读取任务：`../schema/task.schema.json`（通过 task-tracker API）
- 读取 Agent 画像：`../schema/agent.schema.json`
- 读取 Skill 信息：`../schema/skill.schema.json`（通过 skill-registry API）

## 三、核心功能

### 3.1 Agent 注册与状态管理

```bash
# 注册 Agent
scheduler register-agent \
  --type claude-code \
  --device-id "macbook-pro" \
  --name "Claude Code - 本机" \
  --capabilities '{"languages":["python","typescript"],"domains":["backend","devops"],"supports_mcp":true}'

# 更新 Agent 状态
scheduler agent-status <agent_id> --status online
scheduler agent-status <agent_id> --status busy --current-task <task_id>

# 查看所有 Agent
scheduler agents
```

### 3.2 任务匹配与推荐

```bash
# 推荐：这个任务应该分给谁？
scheduler recommend <task_id>
# 输出：
# 推荐 Agent：Claude Code @ MacBook Pro (score: 0.85)
#   - 理由：擅长 Python + 后端，当前空闲，本机有所需 MCP tools
# 备选 Agent：Codex @ Cloud (score: 0.62)
#   - 理由：能力匹配，但不在本地，缺少部分 Skill

# 推荐：这个 Agent 接下来应该做什么？
scheduler next-task <agent_id>
# 输出：
# 推荐任务：#abc123 实现用户登录 (P1)
#   - 理由：无前置阻塞，匹配 Agent 能力，优先级最高
```

### 3.3 匹配算法

评分维度：
| 维度 | 权重 | 说明 |
|------|------|------|
| 能力匹配 | 0.35 | Agent capabilities vs 任务所需技能 |
| 可用性 | 0.25 | 是否在线、是否空闲 |
| 上下文连续性 | 0.20 | Agent 是否已有该任务/项目的上下文 |
| 设备位置 | 0.10 | 任务是否需要本地资源 |
| 历史表现 | 0.10 | 同类任务的历史完成情况 |

### 3.4 调度模式

#### 模式一：推荐模式（默认）

调度器只推荐，人工确认后分配：

```bash
scheduler plan                    # 生成全局调度建议
scheduler plan --approve          # 确认并执行分配
```

#### 模式二：半自动模式

对低风险任务自动分配，高风险任务等人工确认：

```bash
scheduler auto --risk-threshold medium
# P2/P3 任务自动分配
# P0/P1 任务生成推荐，等人确认
```

#### 模式三：全自动模式（远期目标）

```bash
scheduler auto --risk-threshold all
# 所有任务自动分配
# 异常时发通知给人
```

### 3.5 Agent 可调用的 API

```python
from scheduler import Scheduler

sched = Scheduler(
    task_tracker_path="~/.agent-collab/tasks",
    agent_registry_path="~/.agent-collab/agents",
    skill_registry_path="~/.agent-collab/skills"
)

# 报到：我上线了
sched.check_in(agent_id="...", status="online")

# 我做完了，下一个任务是什么？
next_task = sched.get_next_task(agent_id="...")

# 我遇到阻塞了，有没有其他 Agent 能帮忙？
help = sched.request_help(
    task_id="...",
    blocker="需要前端开发能力"
)
```

## 四、存储方案

```
~/.agent-collab/agents/
├── {uuid1}.json          # Agent 注册信息
├── {uuid2}.json
└── _index.json

~/.agent-collab/scheduler/
├── config.json           # 调度策略配置（权重、模式、阈值）
└── history.json          # 调度历史记录（用于优化算法）
```

## 五、实现建议

- **语言**：Python
- **CLI 框架**：`click` 或 `typer`
- **依赖**：需要导入 task-tracker 和 skill-registry 的 API
- **匹配算法**：初期用简单加权评分，不需要 ML
- **通知**：初期通过写文件/打日志，后续可接通知系统

## 六、不做什么

- **不做任务管理** — 只做分配，任务 CRUD 由 task-tracker 负责
- **不做 Skill 管理** — 只读取能力信息，Skill CRUD 由 skill-registry 负责
- **不做 Agent 执行** — 只负责"谁做什么"，不管"怎么做"
- **不做实时通信** — 初期用文件轮询，不搞 WebSocket/消息队列

## 七、启动前协调（Pre-flight Coordination）

> 来源：实际多 Agent 并行开发中踩坑总结

当前设计只覆盖了"任务分给谁"（运行时调度），但在多个 Agent 同时启动前，还需要一个**预检阶段**，解决共享资源冲突。

### 7.1 问题

多个 Agent 同时启动时，可能发生：
- 共享工具竞争安装（如 Bun、npm 全局包）
- 共享目录并发创建和写入（如 `.assistant/`、`~/.agent-collab/`）
- 全局配置文件并发修改
- 测试数据互相覆盖

### 7.2 Pre-flight 命令

```bash
# 启动前预检：检查环境、预装依赖、预创建目录、生成并发安全规则
scheduler preflight --project <project_path>

# 输出示例：
# ✅ Bun v1.2.3 已安装
# ✅ ~/.agent-collab/ 目录已创建
# ✅ .gitignore 已配置
# ⚠️  .assistant/ 未初始化 → 正在创建...
# ✅ 生成并发安全规则 → project/.scheduler/concurrency-rules.md
#
# 可以安全启动 6 个 Agent 进程了。
```

### 7.3 并发安全规则自动生成

`scheduler preflight` 扫描项目结构后，自动生成一份并发规则文件，内容包括：
- 每个 Agent 的可写目录范围
- 共享只读资源列表
- 需要互斥访问的文件列表
- 测试隔离策略

这份规则可以直接注入到每个 Agent 的启动提示词中。

### 7.4 与运行时调度的关系

```
scheduler preflight  →  环境就绪  →  scheduler plan  →  任务分配  →  Agent 开始工作
   (启动前)                            (运行时)
```

Pre-flight 是调度的前置步骤，不是独立模块。

## 八、渐进式演进路线

```
v1: 推荐模式 — CLI 推荐，人工确认
    ↓
v1.5: 加入 preflight — 启动前自动预检和冲突预防
    ↓
v2: 半自动 — 低风险任务自动分配
    ↓
v3: 全自动 — 全自动 + 异常通知 + 自适应权重
```

## 八、验收标准

- [ ] 能通过 CLI 注册和管理 Agent
- [ ] `scheduler recommend` 能为任务推荐合适的 Agent（含评分和理由）
- [ ] `scheduler next-task` 能为 Agent 推荐下一个任务
- [ ] 推荐模式正常工作（推荐 → 确认 → 分配）
- [ ] 提供 Python API 供 Agent 调用
- [ ] 匹配算法考虑能力、可用性、上下文连续性
- [ ] `scheduler preflight` 能检查环境并生成并发安全规则
- [ ] 单元测试覆盖核心流程
