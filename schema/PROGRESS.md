# 开发进度

## 已完成
- [x] 审查所有 5 个 JSON Schema 初稿（task / context / agent / skill / memory），确认字段完整、跨模块引用一致
- [x] 为每个 Schema 创建 1 个示例 JSON（schema/examples/）
- [x] 用 TypeScript 定义所有实体类型（src/types.ts）
- [x] 用 Ajv（2020-12 draft）构建验证函数（src/validators.ts）
- [x] 创建工厂函数，自动填充 id / schema_version / created_at / updated_at（src/factories.ts）
- [x] 文件读写工具 + advisory 文件锁（src/storage.ts）
- [x] 公共 API 导出（src/index.ts）
- [x] Bun 初始化，package.json 配置，依赖安装（ajv / ajv-formats / uuid）
- [x] 单元测试（tests/schema.test.ts），23 个测试全部通过

## 进行中
- （无）

## 待做
- [ ] 可选：集成 workspace 根目录 package.json，让其他模块通过 workspace: 引用本包

## 关键决策
- 使用 `ajv/dist/2020.js`（Ajv2020）支持 JSON Schema draft 2020-12，避免 `$schema` 引用报错
- 文件锁采用 `.lock` 文件 + stale lock 检测（10s），不引入额外依赖
- storage.ts 使用 `Bun.file().lastModified` 检测陈旧锁文件
- 类型定义手写（不用 json-schema-to-ts 代码生成），保持与 JSON Schema 精确对齐

## 已知问题
- 无
