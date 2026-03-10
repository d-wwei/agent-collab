# Skill 注册模块 (skill-registry)

> **优先级**：P1 — 本机共享已初步实现，需扩展到跨机器
> **状态**：待开发

## 一、模块职责

Skill/MCP 工具的注册中心。管理所有可用 Skill 的元数据，支持：
- Skill 注册与发现
- 按 Agent 能力画像适配 Skill
- 版本管理与自动更新检查
- 跨机器 Skill 共享

## 二、数据模型

- Skill 元数据：`../schema/skill.schema.json`
- Agent 能力画像：`../schema/agent.schema.json`（capabilities 字段）

## 三、核心功能

### 3.1 Skill 注册与管理

```bash
# 注册一个新 Skill
skill register \
  --name "git-mcp" \
  --type mcp_server \
  --version "1.2.0" \
  --source-path "/path/to/git-mcp" \
  --compatible-agents "claude-code,openclaw" \
  --tags "git,vcs"

# 列出所有已注册 Skill
skill list
skill list --type mcp_server
skill list --compatible-with <agent_id>

# 查看详情
skill show <skill_id>

# 更新 Skill 元数据
skill update <skill_id> --version "1.3.0"

# 移除
skill remove <skill_id>
```

### 3.2 Skill 发现与适配

根据 Agent 能力画像自动推荐适合的 Skill：

```bash
# 查看某 Agent 能用哪些 Skill
skill match <agent_id>

# 查看某 Skill 适合哪些 Agent
skill compatibility <skill_id>
```

匹配逻辑：
1. 检查 `skill.compatible_agents` 是否包含 `agent.agent_type`
2. 检查 `skill.requirements`（MCP 支持、上下文窗口、运行环境等）是否满足
3. 返回匹配结果 + 不匹配原因

### 3.3 版本管理

```bash
# 检查更新
skill check-updates

# 查看版本历史
skill versions <skill_id>
```

版本规则：
- 同一 Skill 可注册多个版本，默认使用最新版
- Agent 可锁定使用特定版本（通过 `agent.installed_skills` 记录）
- 破坏性更新（major version bump）需要人工确认

### 3.4 Agent 可调用的 API

```python
from skill_registry import SkillRegistry

registry = SkillRegistry(storage_path="~/.agent-collab/skills")

# 发现适合当前 Agent 的 Skill
available = registry.find_skills_for_agent(agent_id="...")

# 获取 Skill 配置信息（Agent 用于自行加载）
skill_info = registry.get_skill(skill_id="...")

# 注册新 Skill
registry.register_skill({
    "name": "code-review",
    "type": "prompt_template",
    "version": "1.0.0",
    "compatible_agents": ["claude-code"],
    "source": {"path": "/path/to/skill"}
})
```

## 四、存储方案

```
~/.agent-collab/skills/
├── {uuid1}.json          # Skill 元数据
├── {uuid2}.json
├── ...
├── _index.json           # 轻量索引
└── _compatibility.json   # 预计算的 Agent-Skill 兼容性矩阵（可选，加速查询）
```

## 五、跨机器 Skill 共享

### 初期方案

- Skill 元数据通过 Git 同步（同 task-tracker）
- Skill 实际文件（代码/配置）通过 `source.repo` 字段指向 Git 仓库
- 其他机器根据 `source.repo` 自行 clone/pull

### 工作流

```
机器 A 注册 Skill → 元数据同步到 Git →
机器 B 拉取元数据 → 发现新 Skill →
检查兼容性 → 匹配则根据 source.repo 安装
```

## 六、实现建议

- **语言**：Python
- **CLI 框架**：`click` 或 `typer`
- **注意**：本模块不负责 Skill 的实际加载和执行，只管注册和发现
- **兼容性检查**：硬性条件（MCP 支持等）做布尔判断，软性条件（上下文大小等）做评分

## 七、不做什么

- **不做 Skill 执行** — 只管注册表，不管加载和运行
- **不做 Skill 开发** — 不提供 Skill 开发框架
- **不做 Agent 管理** — Agent 信息从 agent.schema.json 读取
- **不做自动安装** — 只提供发现信息，实际安装由各 Agent 环境自行处理

## 八、验收标准

- [ ] 能通过 CLI 注册、查看、更新、删除 Skill
- [ ] 支持按 Agent 能力画像匹配 Skill
- [ ] 版本管理正常工作（多版本共存、更新检查）
- [ ] 提供 Python API 供 Agent 调用
- [ ] 兼容性检查能给出匹配/不匹配原因
- [ ] 单元测试覆盖核心流程
