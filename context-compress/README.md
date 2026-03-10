# 上下文压缩模块 (context-compress)

> **优先级**：P0 — 基础设施，影响所有 Agent 间传递
> **状态**：待开发

## 一、模块职责

将 Agent 工作会话中的大量上下文（对话、代码变更、决策过程）压缩为结构化摘要，让接手的 Agent 用最少 token 获取足够信息继续工作。

## 二、数据模型

使用 `../schema/context.schema.json` 定义的 Context Schema。

上下文类型：
| 类型 | 场景 | 侧重点 |
|------|------|--------|
| `task_handoff` | Agent 间接力 | next_steps、open_questions、blockers |
| `session_summary` | 会话结束时自动生成 | key_decisions、code_changes |
| `decision_record` | 重要决策记录 | decision、reasoning、alternatives |
| `code_review` | 代码审查 | files_involved、code_changes |
| `investigation` | 问题调查 | findings、open_questions |
| `architecture` | 架构设计 | key_decisions、files_involved |

## 三、核心功能

### 3.1 上下文生成

```bash
# 从会话记录生成压缩上下文
context compress --input session.log --type task_handoff --task-id <task_id>

# 从 Git diff 生成代码变更上下文
context from-diff --repo /path/to/repo --since "2h ago" --type code_review

# 手动创建上下文
context create --type decision_record --task-id <task_id>
# （进入交互模式填写各字段）
```

### 3.2 上下文读取

```bash
# 查看上下文详情
context show <context_id>

# 列出某任务的所有上下文
context list --task-id <task_id>

# 生成接力简报（给接手 Agent 的一段话）
context briefing <context_id>
```

`context briefing` 输出示例：
```
## 接力简报

**任务**：实现用户登录功能 (#abc123)
**前序 Agent**：Claude Code @ MacBook Pro
**进展**：完成了后端 API 和数据库 schema，前端页面还没做。

**已做决策**：
- 使用 JWT 而非 Session，因为需要支持移动端
- 密码用 bcrypt 哈希，成本因子 12

**关键文件**：
- src/auth/handler.py — 登录接口，已完成
- src/auth/models.py — 用户模型，已完成
- src/pages/login.tsx — 登录页面，还没开始

**阻塞项**：无

**下一步**：
1. 实现 src/pages/login.tsx 登录页面
2. 对接后端 /api/auth/login 接口
3. 写集成测试
```

### 3.3 Agent 可调用的 API

```python
from context_compress import ContextEngine

engine = ContextEngine(storage_path="~/.agent-collab/contexts")

# 从原始文本压缩生成上下文
context = engine.compress(
    raw_content="（Agent 会话日志或工作记录...）",
    type="task_handoff",
    task_id="...",
    agent_id="..."
)

# 读取上下文
context = engine.load(context_id="...")

# 生成简报文本（可直接注入接手 Agent 的 prompt）
briefing = engine.generate_briefing(context_id="...")

# 合并多个上下文（多轮接力后，合并为一个综合上下文）
merged = engine.merge([context_id_1, context_id_2, context_id_3])
```

### 3.4 压缩策略

#### 分层压缩

```
原始上下文（可能 50K+ tokens）
    ↓ Level 1: 结构化提取
提取 key_decisions, files_involved, code_changes, blockers 等结构化字段
    ↓ Level 2: 摘要生成
生成 500 token 以内的 summary
    ↓ Level 3: 一句话概要（可选）
50 token 的超短摘要，用于任务列表展示
```

#### 压缩质量评估

每次压缩后自评 `metadata.quality_score`（0-1）：
- 关键决策是否保留？
- 阻塞项是否记录？
- 下一步是否明确？
- 文件清单是否完整？

### 3.5 上下文合并

多轮接力后，会产生多个上下文。合并策略：
- 保留所有 key_decisions（去重）
- files_involved 取并集，changes 取最新描述
- open_questions 去掉已解决的
- blockers 去掉已清除的
- next_steps 只保留最新一轮的

## 四、存储方案

```
~/.agent-collab/contexts/
├── {uuid1}.json
├── {uuid2}.json
├── ...
└── _index.json    # 轻量索引：id → {type, task_id, project, created_at}
```

## 五、实现建议

- **语言**：Python
- **CLI 框架**：`click` 或 `typer`
- **压缩实现**：
  - 初期：基于规则的提取（正则 + 关键词 + 模板）
  - 后续：可引入 LLM 辅助压缩（调用轻量模型做摘要）
- **注意**：压缩过程本身不应消耗大量 token，优先用规则实现

## 六、不做什么

- **不做任务管理** — 只存和读上下文，任务管理由 task-tracker 负责
- **不做长期记忆** — 上下文是临时性的工作快照，长期知识由 memory-store 负责
- **不做会话管理** — 不管 Agent 的实际会话，只处理传入的原始内容

## 七、与其他模块的交互

```
task-tracker → 调用 context-compress 生成 handoff 上下文 → 存储 context_id 到 Task
Agent 接力 → 从 Task 读取 context_refs → 调用 context-compress 读取上下文 → 注入 prompt
```

## 八、验收标准

- [ ] 能通过 CLI 创建、查看上下文
- [ ] `context compress` 能从原始文本提取结构化上下文
- [ ] `context briefing` 能生成可读的接力简报
- [ ] `context merge` 能合并多个上下文
- [ ] 提供 Python API 供 Agent 调用
- [ ] 压缩质量自评分机制正常工作
- [ ] 单元测试覆盖核心流程
