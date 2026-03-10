# 开发进度

## 已完成
- [x] 设计 TypeScript 类型 (src/types.ts)，与 memory.schema.json 对齐
- [x] 文件系统存储层 (src/storage.ts)：save/get/delete/_index.json 维护
- [x] 关键词检索 + 相关度排序 (src/search.ts)：keyword+confidence+recency 三维评分
- [x] recallForTask：跨 agent/project/global 三层作用域聚合
- [x] MemoryClient API (src/client.ts)：remember/get/recall/recallForTask/update/expire/delete/getReviewCandidates/gc/stats
- [x] CLI 全命令 (src/cli.ts)：add/search/show/update/expire/delete/review/gc/stats
- [x] package.json + bun install
- [x] 单元测试 19 用例全通过（tests/client.test.ts），使用 tmpdir

## 进行中
- (无)

## 待做
- [ ] 可选：confidene 衰减定时任务（README §3.3）
- [ ] 可选：内容相似度去重（README §5）

## 关键决策
- 存储格式：每条记忆 {memory_id}.json + _index.json 轻量索引，与 schema README 约定一致
- 检索评分 = keyword(0.5) + confidence(0.3) + recency(0.2)，有 query 时零匹配直接跳过
- 过期比较用 `<=`（含边界），保证 expire() 后立即不可检索
- tmpdir 测试：beforeEach mkdtempSync，afterEach rmSync recursive

## 已知问题
- 无
