#!/usr/bin/env bun
import { Command } from "commander";
import { readFileSync } from "fs";
import { spawnSync } from "child_process";
import { ContextEngine } from "./engine.js";
import type { ContextType } from "./types.js";

const engine = new ContextEngine();
const program = new Command();

program
  .name("context")
  .description("Context compression CLI for distributed AI agent collaboration")
  .version("1.0.0");

// ── compress ─────────────────────────────────────────────────────────────────

program
  .command("compress")
  .description("从原始文本/日志文件生成压缩上下文")
  .requiredOption("--input <file>", "输入文件路径（-表示从stdin读取）")
  .requiredOption("--type <type>", "上下文类型：task_handoff|session_summary|decision_record|code_review|investigation|architecture")
  .option("--task-id <id>", "关联任务ID")
  .option("--agent-id <id>", "来源Agent ID", "cli-agent")
  .option("--project <name>", "项目名")
  .action(async (opts) => {
    let rawContent: string;
    if (opts.input === "-") {
      rawContent = readFileSync("/dev/stdin", "utf-8");
    } else {
      rawContent = readFileSync(opts.input, "utf-8");
    }

    const ctx = await engine.compress({
      rawContent,
      type: opts.type as ContextType,
      taskId: opts.taskId,
      agentId: opts.agentId,
      project: opts.project,
    });

    console.log(`✓ 上下文已创建：${ctx.id}`);
    console.log(`  类型：${ctx.type}`);
    console.log(`  压缩率：${ctx.metadata?.original_token_count} → ${ctx.metadata?.compressed_token_count} tokens`);
    console.log(`  质量评分：${((ctx.metadata?.quality_score ?? 0) * 100).toFixed(0)}%`);
    console.log(`  关键决策：${ctx.key_decisions?.length ?? 0} 条`);
    console.log(`  涉及文件：${ctx.files_involved?.length ?? 0} 个`);
    console.log(`  下一步：${ctx.next_steps?.length ?? 0} 项`);
  });

// ── from-diff ────────────────────────────────────────────────────────────────

program
  .command("from-diff")
  .description("从Git diff生成代码变更上下文")
  .option("--repo <path>", "Git仓库路径", ".")
  .option("--since <time>", "时间范围，如 2h ago, 1d ago", "1d ago")
  .option("--type <type>", "上下文类型", "code_review")
  .option("--task-id <id>", "关联任务ID")
  .option("--agent-id <id>", "来源Agent ID", "cli-agent")
  .action(async (opts) => {
    const result = spawnSync(
      "git",
      ["log", `--since=${opts.since}`, "--oneline", "-p"],
      { cwd: opts.repo, encoding: "utf-8" }
    );

    if (result.status !== 0) {
      console.error("Git命令失败：", result.stderr);
      process.exit(1);
    }

    if (!result.stdout.trim()) {
      console.log("在指定时间范围内没有找到提交记录");
      process.exit(0);
    }

    const ctx = await engine.compress({
      rawContent: result.stdout,
      type: opts.type as ContextType,
      taskId: opts.taskId,
      agentId: opts.agentId,
    });

    console.log(`✓ 代码变更上下文已创建：${ctx.id}`);
    console.log(`  涉及文件：${ctx.files_involved?.length ?? 0} 个`);
    if (ctx.code_changes?.summary) {
      console.log(`  变更摘要：${ctx.code_changes.summary}`);
    }
  });

// ── create ───────────────────────────────────────────────────────────────────

program
  .command("create")
  .description("手动创建上下文（交互式）")
  .requiredOption("--type <type>", "上下文类型")
  .option("--task-id <id>", "关联任务ID")
  .option("--agent-id <id>", "来源Agent ID", "cli-agent")
  .option("--summary <text>", "摘要文本")
  .option("--project <name>", "项目名")
  .action(async (opts) => {
    let summary = opts.summary;
    if (!summary) {
      // Read from stdin if not provided
      console.log("请输入摘要（按Ctrl+D结束）：");
      summary = readFileSync("/dev/stdin", "utf-8").trim();
    }

    const ctx = await engine.compress({
      rawContent: summary,
      type: opts.type as ContextType,
      taskId: opts.taskId,
      agentId: opts.agentId,
      project: opts.project,
    });

    console.log(`✓ 上下文已创建：${ctx.id}`);
  });

// ── show ─────────────────────────────────────────────────────────────────────

program
  .command("show <context-id>")
  .description("查看上下文详情")
  .option("--json", "以JSON格式输出")
  .action((contextId, opts) => {
    const ctx = engine.load(contextId);
    if (opts.json) {
      console.log(JSON.stringify(ctx, null, 2));
    } else {
      console.log(`ID：${ctx.id}`);
      console.log(`类型：${ctx.type}`);
      console.log(`创建时间：${ctx.created_at}`);
      if (ctx.task_id) console.log(`任务ID：${ctx.task_id}`);
      if (ctx.project) console.log(`项目：${ctx.project}`);
      console.log(`\n摘要：\n${ctx.summary}`);
      if (ctx.key_decisions?.length) {
        console.log(`\n关键决策（${ctx.key_decisions.length}条）：`);
        for (const d of ctx.key_decisions) {
          console.log(`  - ${d.decision}`);
        }
      }
      if (ctx.next_steps?.length) {
        console.log(`\n下一步：`);
        ctx.next_steps.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
      }
      if (ctx.blockers?.length) {
        console.log(`\n阻塞项：`);
        for (const b of ctx.blockers) {
          console.log(`  - [${b.severity}] ${b.description}`);
        }
      }
      if (ctx.metadata) {
        console.log(`\n元数据：压缩率 ${ctx.metadata.original_token_count}→${ctx.metadata.compressed_token_count} tokens，质量 ${((ctx.metadata.quality_score ?? 0) * 100).toFixed(0)}%`);
      }
    }
  });

// ── list ─────────────────────────────────────────────────────────────────────

program
  .command("list")
  .description("列出上下文")
  .option("--task-id <id>", "按任务ID过滤")
  .option("--project <name>", "按项目过滤")
  .option("--json", "以JSON格式输出")
  .action((opts) => {
    const index = engine.list({ taskId: opts.taskId, project: opts.project });
    const entries = Object.entries(index);

    if (entries.length === 0) {
      console.log("没有找到匹配的上下文");
      return;
    }

    if (opts.json) {
      console.log(JSON.stringify(index, null, 2));
      return;
    }

    console.log(`找到 ${entries.length} 个上下文：\n`);
    // Sort by created_at descending
    entries.sort((a, b) => b[1].created_at.localeCompare(a[1].created_at));
    for (const [id, entry] of entries) {
      console.log(`  ${id.slice(0, 8)}… [${entry.type}]${entry.task_id ? ` task:${entry.task_id.slice(0, 8)}…` : ""}${entry.project ? ` proj:${entry.project}` : ""}  ${entry.created_at}`);
    }
  });

// ── briefing ─────────────────────────────────────────────────────────────────

program
  .command("briefing <context-id>")
  .description("生成接力简报（适合直接注入Agent prompt）")
  .action((contextId) => {
    const briefing = engine.generateBriefing(contextId);
    console.log(briefing);
  });

// ── merge ─────────────────────────────────────────────────────────────────────

program
  .command("merge <context-ids...>")
  .description("合并多个上下文为一个综合上下文")
  .option("--agent-id <id>", "执行合并的Agent ID", "cli-agent")
  .option("--type <type>", "合并后的上下文类型")
  .action(async (contextIds: string[], opts) => {
    const merged = await engine.merge(contextIds, opts.agentId, opts.type as ContextType | undefined);
    console.log(`✓ 合并完成：${merged.id}`);
    console.log(`  合并了 ${contextIds.length} 个上下文`);
    console.log(`  关键决策：${merged.key_decisions?.length ?? 0} 条`);
    console.log(`  涉及文件：${merged.files_involved?.length ?? 0} 个`);
  });

program.parseAsync(process.argv).catch((err) => {
  console.error("错误：", err.message);
  process.exit(1);
});
