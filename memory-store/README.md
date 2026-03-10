# 记忆存储模块 (memory-store)

> **优先级**：P1 — 已有初步方案，继续完善为统一系统
> **状态**：待开发

## 一、模块职责

跨 Agent、跨设备的统一长期记忆存储。让任意 Agent 能读取和写入结构化记忆，避免重复学习和决策。

## 二、数据模型

使用 `../schema/memory.schema.json` 定义的 Memory Schema。

核心记忆类型：
| 类型 | 说明 | 示例 |
|------|------|------|
| `fact` | 客观事实 | "项目 X 使用 PostgreSQL 14" |
| `decision` | 已做决策及理由 | "选择 React 而非 Vue，因为团队更熟悉" |
| `preference` | 用户/项目偏好 | "代码风格用 4 空格缩进" |
| `pattern` | 反复出现的模式 | "这个 API 遇到 429 时需要指数退避" |
| `solution` | 问题解决方案 | "macOS 上 node-gyp 报错需要先装 Xcode CLI tools" |
| `lesson_learned` | 经验教训 | "不要在生产环境直接改数据库 schema" |

## 三、核心功能

### 3.1 记忆 CRUD

```bash
# 写入记忆
memory add --type fact --scope project --project "web-app" \
  --content "数据库用的是 PostgreSQL 14，部署在 AWS RDS" \
  --tags "database,infra"

# 检索记忆
memory search "数据库"                    # 全文检索
memory search --project "web-app"          # 按项目筛选
memory search --type decision              # 按类型筛选
memory search --tags "database"            # 按标签筛选

# 查看详情
memory show <memory_id>

# 更新
memory update <memory_id> --content "数据库已升级到 PostgreSQL 16"

# 标记过期
memory expire <memory_id>
```

### 3.2 Agent 可调用的 API

```python
from memory_store import MemoryClient

client = MemoryClient(storage_path="~/.agent-collab/memories")

# 写入
client.remember(
    type="solution",
    content="ESLint 和 Prettier 冲突时，安装 eslint-config-prettier",
    scope="global",
    tags=["eslint", "prettier", "tooling"],
    confidence=0.9
)

# 检索 — 返回相关度排序的结果
results = client.recall(
    query="eslint 配置问题",
    scope="global",
    limit=5
)

# 上下文感知检索 — 根据当前任务自动过滤
results = client.recall_for_task(
    query="数据库连接",
    task_id="...",
    project="web-app"
)
```

### 3.3 记忆生命周期管理

- **置信度衰减**：长时间未被访问的记忆，confidence 逐步下降
- **访问计数**：每次被读取时 access_count +1，last_accessed_at 更新
- **清理策略**：confidence < 0.1 且 access_count < 3 的记忆，标记为待清理
- **人工校准**：提供 CLI 命令让人审核和校准记忆

```bash
memory review                    # 列出低置信度记忆，逐条确认
memory gc                        # 清理已过期/低价值记忆
memory stats                     # 记忆统计概览
```

### 3.4 作用域与可见性

```
global    → 所有 Agent、所有项目可见
project   → 同项目下的所有 Agent 可见
agent     → 仅特定 Agent 可见
```

检索时自动聚合：先查 agent 级 → 再查 project 级 → 最后查 global 级。

## 四、存储方案

### 初期：文件系统 + 简单索引

```
~/.agent-collab/memories/
├── {uuid1}.json
├── {uuid2}.json
├── ...
├── _index.json         # 轻量索引：id → {type, scope, project, tags, confidence, updated_at}
└── _fulltext_index/    # 简单的倒排索引（可选，初期可用暴力搜索）
```

### 检索实现（初期）

初期暴力搜索即可（记忆量 < 1000 条时性能足够）：
1. 从 `_index.json` 按 scope/project/type 过滤
2. 对过滤后的记忆做关键词匹配
3. 按 relevance + confidence + recency 排序

后续可引入：
- 向量检索（embedding-based）提升语义匹配
- SQLite FTS5 全文检索

## 五、跨设备同步

同 task-tracker 方案：Git 同步 `~/.agent-collab/` 目录。

记忆冲突处理：
- 两个 Agent 创建了含义相同的记忆 → 合并去重（基于内容相似度）
- 同一记忆被不同 Agent 更新 → 保留 confidence 更高的版本

## 六、实现建议

- **语言**：Python
- **CLI 框架**：`click` 或 `typer`
- **检索**：初期用关键词匹配，预留向量检索接口
- **依赖**：保持轻量，不引入外部数据库

## 七、不做什么

- **不做上下文压缩** — 记忆是精炼后的知识点，不是原始上下文
- **不做 Agent 管理** — 只通过 agent_id 引用
- **不做记忆生成** — 本模块只负责存取，"什么值得记住" 由 Agent 自行判断
- **不做向量嵌入** — 初期不需要，预留接口即可

## 八、验收标准

- [ ] 能通过 CLI 添加、检索、更新、删除记忆
- [ ] 支持三层作用域（global / project / agent）
- [ ] 关键词检索能返回合理结果
- [ ] 提供 Python API 供 Agent 调用
- [ ] 记忆访问计数和置信度追踪正常工作
- [ ] `memory review` 能列出需要人工审核的记忆
- [ ] `memory gc` 能清理低价值记忆
- [ ] 单元测试覆盖核心流程
