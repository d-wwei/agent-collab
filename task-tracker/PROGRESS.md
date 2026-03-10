# 开发进度

## 已完成
- [x] 阅读 schema/README.md、task.schema.json、context.schema.json、agent.schema.json、task-tracker/README.md
- [x] 用 Bun 初始化项目（package.json、tsconfig.json）
- [x] src/types.ts — TypeScript 类型定义 + createTask/validateTask/transitionTask 工具函数
- [x] src/storage.ts — 文件存储 + _index.json 索引 + 文件锁（openSync O_EXCL）
- [x] src/client.ts — TaskClient 高层 API（createTask/updateTask/changeStatus/startTask/completeTask/addNote/deleteTask/linkDependency/linkContext/linkParent/handoff）
- [x] src/cli.ts — CLI（create/list/show/update/delete/link/handoff/board），支持颜色输出和前缀 ID 解析
- [x] src/index.ts — 模块导出入口
- [x] tests/types.test.ts — 类型和状态机单元测试
- [x] tests/storage.test.ts — 文件存储 CRUD + 索引 + 过滤测试
- [x] tests/client.test.ts — TaskClient 全流程测试（含 handoff、linkParent 父子迁移）
- [x] 全部 40 个测试通过（0 fail）

## 进行中
- （无）

## 待做
- [ ] 可选：与 schema 模块完成后替换本地类型定义，改为 import ../schema

## 关键决策
- 文件锁使用 fs.openSync("wx") 实现原子创建，兼容 Bun 运行时
- CLI 使用 ANSI 颜色（无外部依赖），不引入 chalk/rich
- 存储路径默认 ~/.agent-collab/tasks，可通过 TASK_TRACKER_STORAGE 环境变量覆盖
- 技术栈：TypeScript + Bun + commander；Python 版本保留不删除

## 已知问题
- 无
