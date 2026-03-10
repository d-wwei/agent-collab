# 开发进度

## 已完成
- [x] 用 Bun 初始化项目，配置 package.json（含 bin 字段）
- [x] TypeScript 类型定义（`src/types.ts`），与 agent/task/skill schema 对齐
- [x] 文件存储工具（`src/storage.ts`），读写 ~/.agent-collab/ 下各实体
- [x] 匹配算法（`src/matcher.ts`），5 维度加权评分（能力/可用性/上下文/设备/历史）
- [x] 核心调度器（`src/scheduler.ts`），含 Agent API（checkIn/getNextTask/requestHelp）
- [x] preflight 命令（`src/preflight.ts`），环境检查 + 自动生成并发安全规则
- [x] CLI（`src/cli.ts`）：register-agent / agent-status / agents / recommend / next-task / plan / plan --approve / auto / preflight
- [x] 单元测试（bun test），21 个测试全过

## 进行中
- 无

## 待做
- [ ] 接入 task-tracker / skill-registry 的真实数据（等其他模块完成后替换）
- [ ] v2 半自动调度优化（历史成功率权重自适应）

## 关键决策
- 推荐模式为默认（recommend），不做全自动；plan --approve 才执行分配
- 匹配算法：能力 35% + 可用性 25% + 上下文 20% + 设备 10% + 历史 10%
- 存储：纯文件 JSON，路径 ~/.agent-collab/，与其他模块约定一致
- CLI 二进制入口：src/cli.ts（bun 直接执行，无需编译）

## 已知问题
- requestHelp 的 blocker 匹配较粗糙（关键词分词），后续可以用 tags 更精细匹配
- 历史表现评分依赖 schedule history，初期无数据时默认 0.5
