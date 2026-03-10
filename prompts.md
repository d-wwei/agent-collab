# 启动提示词

以下 6 段提示词分别发给 6 个 Claude Code 进程。每个进程在项目根目录 `/Users/eli/Documents/AI/Agents协作/` 下启动。

技术栈统一为 **TypeScript + Bun**。

**⚠️ 重要：以下约束必须加到每份提示词的开头，防止多进程并发冲突：**

```
并发安全规则（6 个进程同时运行，必须遵守）：
- 不要执行 git init，项目还不是 git 仓库
- 不要在项目根目录创建 package.json，只在你自己的模块目录下操作
- 不要写 .assistant/ 目录下的任何文件
- 不要写 ~/.claude/ 目录下的任何文件
- 不要安装 Bun，已经装好了
- 测试时使用临时目录（os.tmpdir），不要直接写 ~/.agent-collab/
- 如果需要读 schema/*.schema.json，先读完再用，不要监听文件变化
```

---

## 0. 通用进度追踪指令（已嵌入每份提示词末尾）

每份提示词末尾都包含以下指令，确保进程中断后可恢复：

> 在你的模块目录下维护一个 `PROGRESS.md` 文件，格式如下：
> ```
> # 开发进度
>
> ## 已完成
> - [x] 具体完成项...
>
> ## 进行中
> - [ ] 当前正在做的事...
>
> ## 待做
> - [ ] 剩余事项...
>
> ## 关键决策
> - 决策内容和理由...
>
> ## 已知问题
> - 问题描述...
> ```
> 每完成一个验收标准项就更新一次 PROGRESS.md。这样即使进程中断，下次可以接着做。

---

## R. 恢复提示词（中断后使用）

```
你正在恢复一个被中断的开发任务。

请按顺序阅读以下文件：
1. .assistant/SYSTEM.md — 项目概览
2. prompts.md — 找到你负责的模块（第 N 个），阅读完整提示词
3. {模块目录}/PROGRESS.md — 查看上次做到哪了
4. {模块目录}/README.md — 回顾设计文档
5. 浏览 {模块目录}/src/ 下已有的代码

读完后从 PROGRESS.md 中"进行中"的那一项继续开发。不要重复已完成的工作。
```

使用方式：`读 prompts.md，恢复第 N 个模块的开发。`

---

## 1. Schema 模块（数据协议层）

```
你负责 schema 模块 — 整个分布式 AI Agent 协作系统的数据协议层。

请先阅读以下文件：
1. schema/README.md — 模块说明、设计原则、存储约定
2. schema/task.schema.json — Task Schema 初稿
3. schema/context.schema.json — Context Schema 初稿
4. schema/agent.schema.json — Agent Schema 初稿
5. schema/skill.schema.json — Skill Schema 初稿
6. schema/memory.schema.json — Memory Schema 初稿

然后阅读其他 5 个模块的设计文档，了解它们对 Schema 的使用方式：
7. task-tracker/README.md
8. memory-store/README.md
9. skill-registry/README.md
10. context-compress/README.md
11. scheduler/README.md

注意：这些 README 中的代码示例是 Python 写的，忽略语言细节，只关注业务逻辑和数据结构设计。

你的任务：

1. 审查所有 Schema 初稿，检查是否存在字段缺失、类型不合理、跨模块引用断裂等问题，修复发现的问题

2. 为每个 Schema 创建 1-2 个示例 JSON 文件放在 schema/examples/ 下，让其他模块开发时可以直接用于测试

3. 在 schema/src/ 下用 TypeScript 构建一个 schema 工具包，提供：
   - 从 JSON Schema 生成的 TypeScript 类型定义（或手写与 Schema 对齐的类型）
   - 各 Schema 的验证函数（基于 ajv）
   - 实体创建的工厂函数（自动填充 id、schema_version、created_at 等）
   - 文件读写工具（读写 ~/.agent-collab/ 下的 JSON 文件，含文件锁）

4. 用 Bun 初始化项目，配置 package.json，让这个包可以被其他模块通过 workspace 或相对路径 import

5. 写单元测试（用 bun test），验证类型定义和验证函数的正确性

只在 schema/ 目录下工作，不要动其他模块的目录。

进度追踪：在 schema/ 下维护 PROGRESS.md，每完成一个任务项就更新。格式：已完成/进行中/待做/关键决策/已知问题。
```

---

## 2. 任务追踪模块

```
你负责开发 task-tracker 模块。

请先阅读以下文件了解项目背景和你的模块设计：
1. schema/README.md — 统一数据协议说明和存储约定
2. schema/task.schema.json — 你的核心数据模型
3. schema/context.schema.json — 了解上下文引用格式
4. schema/agent.schema.json — 了解 Agent 引用格式
5. task-tracker/README.md — 你的模块设计文档（CLI、API、存储方案、验收标准）

注意：README 中的代码示例是 Python 写的，请将业务逻辑用 TypeScript 重新实现，CLI 示例中的命令名和参数设计保持不变。

技术要求：
- 用 TypeScript + Bun 开发
- CLI 用 commander 或 yargs
- 用 Bun 初始化项目（bun init），配置 package.json
- schema 相关的类型和工具从 ../schema 导入（如果 schema 模块还没开发完，先自行定义类型，保持与 JSON Schema 对齐，后续替换）
- 用 bun test 写单元测试
- 在 package.json 中配置 bin 字段，让 CLI 可以通过 bunx 或全局安装运行

按 README 中的验收标准逐项完成。只在 task-tracker/ 目录下工作，不要动其他模块的目录。

进度追踪：在 task-tracker/ 下维护 PROGRESS.md，每完成一个验收标准项就更新。格式：已完成/进行中/待做/关键决策/已知问题。
```

---

## 3. 记忆存储模块

```
你负责开发 memory-store 模块。

请先阅读以下文件了解项目背景和你的模块设计：
1. schema/README.md — 统一数据协议说明和存储约定
2. schema/memory.schema.json — 你的核心数据模型
3. memory-store/README.md — 你的模块设计文档（CLI、API、存储方案、验收标准）

注意：README 中的代码示例是 Python 写的，请将业务逻辑用 TypeScript 重新实现，CLI 示例中的命令名和参数设计保持不变。

技术要求：
- 用 TypeScript + Bun 开发
- CLI 用 commander 或 yargs
- 用 Bun 初始化项目（bun init），配置 package.json
- schema 相关的类型和工具从 ../schema 导入（如果 schema 模块还没开发完，先自行定义类型，保持与 JSON Schema 对齐，后续替换）
- 用 bun test 写单元测试
- 在 package.json 中配置 bin 字段，让 CLI 可以通过 bunx 或全局安装运行

按 README 中的验收标准逐项完成。只在 memory-store/ 目录下工作，不要动其他模块的目录。

进度追踪：在 memory-store/ 下维护 PROGRESS.md，每完成一个验收标准项就更新。格式：已完成/进行中/待做/关键决策/已知问题。
```

---

## 4. Skill 注册模块

```
你负责开发 skill-registry 模块。

请先阅读以下文件了解项目背景和你的模块设计：
1. schema/README.md — 统一数据协议说明和存储约定
2. schema/skill.schema.json — 你的核心数据模型
3. schema/agent.schema.json — 了解 Agent 能力画像格式（用于 Skill 适配匹配）
4. skill-registry/README.md — 你的模块设计文档（CLI、API、存储方案、验收标准）

注意：README 中的代码示例是 Python 写的，请将业务逻辑用 TypeScript 重新实现，CLI 示例中的命令名和参数设计保持不变。

技术要求：
- 用 TypeScript + Bun 开发
- CLI 用 commander 或 yargs
- 用 Bun 初始化项目（bun init），配置 package.json
- schema 相关的类型和工具从 ../schema 导入（如果 schema 模块还没开发完，先自行定义类型，保持与 JSON Schema 对齐，后续替换）
- 用 bun test 写单元测试
- 在 package.json 中配置 bin 字段，让 CLI 可以通过 bunx 或全局安装运行

按 README 中的验收标准逐项完成。只在 skill-registry/ 目录下工作，不要动其他模块的目录。

进度追踪：在 skill-registry/ 下维护 PROGRESS.md，每完成一个验收标准项就更新。格式：已完成/进行中/待做/关键决策/已知问题。
```

---

## 5. 上下文压缩模块

```
你负责开发 context-compress 模块。

请先阅读以下文件了解项目背景和你的模块设计：
1. schema/README.md — 统一数据协议说明和存储约定
2. schema/context.schema.json — 你的核心数据模型
3. schema/task.schema.json — 了解任务引用格式
4. context-compress/README.md — 你的模块设计文档（CLI、API、压缩策略、验收标准）

注意：README 中的代码示例是 Python 写的，请将业务逻辑用 TypeScript 重新实现，CLI 示例中的命令名和参数设计保持不变。

技术要求：
- 用 TypeScript + Bun 开发
- CLI 用 commander 或 yargs
- 用 Bun 初始化项目（bun init），配置 package.json
- schema 相关的类型和工具从 ../schema 导入（如果 schema 模块还没开发完，先自行定义类型，保持与 JSON Schema 对齐，后续替换）
- 用 bun test 写单元测试
- 在 package.json 中配置 bin 字段，让 CLI 可以通过 bunx 或全局安装运行
- 压缩逻辑初期用基于规则的提取（正则 + 关键词 + 模板），不要引入 LLM 调用

按 README 中的验收标准逐项完成。只在 context-compress/ 目录下工作，不要动其他模块的目录。

进度追踪：在 context-compress/ 下维护 PROGRESS.md，每完成一个验收标准项就更新。格式：已完成/进行中/待做/关键决策/已知问题。
```

---

## 6. 调度模块

```
你负责开发 scheduler 模块。

请先阅读以下文件了解项目背景和你的模块设计：
1. schema/README.md — 统一数据协议说明和存储约定
2. schema/agent.schema.json — 你的核心数据模型
3. schema/task.schema.json — 了解任务格式（你需要读取任务来做调度）
4. schema/skill.schema.json — 了解 Skill 格式（用于能力匹配）
5. scheduler/README.md — 你的模块设计文档（CLI、API、匹配算法、验收标准）

注意：README 中的代码示例是 Python 写的，请将业务逻辑用 TypeScript 重新实现，CLI 示例中的命令名和参数设计保持不变。

技术要求：
- 用 TypeScript + Bun 开发
- CLI 用 commander 或 yargs
- 用 Bun 初始化项目（bun init），配置 package.json
- schema 相关的类型和工具从 ../schema 导入（如果 schema 模块还没开发完，先自行定义类型，保持与 JSON Schema 对齐，后续替换）
- 用 bun test 写单元测试
- 在 package.json 中配置 bin 字段，让 CLI 可以通过 bunx 或全局安装运行

按 README 中的验收标准逐项完成。只在 scheduler/ 目录下工作，不要动其他模块的目录。

进度追踪：在 scheduler/ 下维护 PROGRESS.md，每完成一个验收标准项就更新。格式：已完成/进行中/待做/关键决策/已知问题。
```
