# 开发进度

## 已完成
- [x] 阅读 README、schema 文件、设计文档
- [x] 初始化 Bun 项目（package.json, tsconfig.json）
- [x] 安装依赖（commander, uuid）
- [x] 实现 SkillRegistry 核心类（src/registry.ts）
  - CRUD: register / get / list / update / remove
  - _index.json 轻量索引维护（持久化）
  - _versions.json 版本历史记录
  - Agent 加载（读取 ~/.agent-collab/agents/）
  - check-updates 检查旧版本 Skill
- [x] 实现 Skill-Agent 匹配逻辑（src/matcher.ts）
  - matchSkillToAgent: 硬性检查（compatible_agents 白名单、MCP、工具支持、最小上下文）
  - findSkillsForAgent: 按 score 排序
  - findAgentsForSkill: 批量兼容性检查
  - 返回 matched 状态 + 详细 reasons/mismatches
- [x] 实现 CLI（src/cli.ts）：register / list / show / update / remove / match / compatibility / check-updates / versions
- [x] 导出公共 API（src/index.ts）
- [x] 单元测试（tests/registry.test.ts）
  - 22 个测试，全部通过
  - 覆盖：register/get/list/update/remove/版本历史/check-updates/Agent匹配/索引持久化
- [x] CLI 手动验证（register, list, check-updates）

## 进行中
- （全部完成）

## 待做
- （无）

## 关键决策
- 直接从 `../../schema/src/types.ts` import 类型，不重复定义
- 不用 schema 模块的 EntityStore（自行实现轻量 JSON 读写），减少跨模块依赖复杂度
- Commander 的 `--version` flag 改为 `-V, --release-version`，避免与 register/update 的 `--version` 选项冲突
- compatible_agents 为空数组表示全兼容（对所有 agent 开放）
- 兼容性检查：硬性条件（MCP、工具支持、compatible_agents 白名单）直接影响 matched，软性条件（context size）影响 score

## 已知问题
- 无
