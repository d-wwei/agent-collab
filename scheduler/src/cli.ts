#!/usr/bin/env bun
import { Command } from "commander";
import { Scheduler } from "./scheduler.ts";
import { runPreflight, formatPreflightOutput } from "./preflight.ts";
import { readConfig, writeConfig, DEFAULT_CONFIG } from "./storage.ts";
import type { AgentType } from "./types.ts";

const program = new Command();
const sched = new Scheduler();

program
  .name("scheduler")
  .description("分布式 AI Agent 调度器")
  .version("1.0.0");

// --- preflight ---
program
  .command("preflight")
  .description("启动前环境检查：校验 Bun、预创建目录、生成并发安全规则")
  .argument("<project_path>", "项目根目录路径")
  .action((projectPath: string) => {
    const result = runPreflight(projectPath);
    console.log(formatPreflightOutput(result));
    process.exit(result.passed ? 0 : 1);
  });

// --- register-agent ---
program
  .command("register-agent")
  .description("注册新 Agent")
  .requiredOption("--type <type>", "Agent 类型 (claude-code|openclaw|codex|gemini|custom)")
  .requiredOption("--device-id <id>", "设备 ID")
  .option("--name <name>", "Agent 名称")
  .option("--capabilities <json>", "能力画像 JSON 字符串")
  .action((opts: { type: string; deviceId: string; name?: string; capabilities?: string }) => {
    const capabilities = opts.capabilities ? JSON.parse(opts.capabilities) : {};
    const agent = sched.registerAgent({
      type: opts.type as AgentType,
      deviceId: opts.deviceId,
      name: opts.name,
      capabilities,
    });
    console.log(`✅ Agent 已注册`);
    console.log(`   ID:     ${agent.agent_id}`);
    console.log(`   名称:   ${agent.name ?? "(未命名)"}`);
    console.log(`   类型:   ${agent.agent_type}`);
    console.log(`   设备:   ${agent.device_id}`);
  });

// --- agent-status ---
program
  .command("agent-status")
  .description("更新 Agent 状态")
  .argument("<agent_id>", "Agent ID")
  .requiredOption("--status <status>", "状态 (online|offline|busy|error)")
  .option("--current-task <task_id>", "当前任务 ID")
  .action((agentId: string, opts: { status: string; currentTask?: string }) => {
    const agent = sched.updateAgentStatus(agentId, opts.status as any, opts.currentTask);
    console.log(`✅ Agent ${agent.name ?? agentId} 状态已更新为: ${agent.status}`);
  });

// --- agents ---
program
  .command("agents")
  .description("列出所有 Agent")
  .action(() => {
    const agents = sched.listAgents();
    if (agents.length === 0) {
      console.log("暂无已注册的 Agent。使用 scheduler register-agent 注册。");
      return;
    }
    console.log(`共 ${agents.length} 个 Agent:\n`);
    for (const a of agents) {
      const status = { online: "🟢", offline: "⚫", busy: "🟡", error: "🔴" }[a.status] ?? "?";
      console.log(`${status} ${a.name ?? a.agent_id}`);
      console.log(`   ID:     ${a.agent_id}`);
      console.log(`   类型:   ${a.agent_type} @ ${a.device_id}`);
      console.log(`   状态:   ${a.status}${a.current_task_id ? ` (任务: ${a.current_task_id})` : ""}`);
      console.log(`   能力:   langs=${(a.capabilities.languages ?? []).join(",")} domains=${(a.capabilities.domains ?? []).join(",")}`);
      console.log();
    }
  });

// --- recommend ---
program
  .command("recommend")
  .description("为任务推荐合适的 Agent")
  .argument("<task_id>", "任务 ID")
  .option("--top <n>", "显示前 N 个推荐", "3")
  .action((taskId: string, opts: { top: string }) => {
    try {
      const recs = sched.recommendAgentsForTask(taskId);
      const top = parseInt(opts.top, 10);
      console.log(`任务 ${taskId} 的 Agent 推荐:\n`);
      for (const [i, rec] of recs.slice(0, top).entries()) {
        const star = i === 0 ? "⭐ " : "   ";
        console.log(`${star}${i + 1}. ${rec.agent_name} (score: ${rec.score})`);
        console.log(`   - 理由: ${rec.reasons.join("；")}`);
        console.log(`   - 细项: 能力=${rec.breakdown.capability_match} 可用性=${rec.breakdown.availability} 上下文=${rec.breakdown.context_continuity} 设备=${rec.breakdown.device_location} 历史=${rec.breakdown.history_performance}`);
        console.log();
      }
    } catch (err) {
      console.error(`❌ ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

// --- next-task ---
program
  .command("next-task")
  .description("为 Agent 推荐下一个任务")
  .argument("<agent_id>", "Agent ID")
  .option("--top <n>", "显示前 N 个任务", "3")
  .action((agentId: string, opts: { top: string }) => {
    try {
      const tasks = sched.recommendNextTaskForAgent(agentId);
      const top = parseInt(opts.top, 10);
      if (tasks.length === 0) {
        console.log("暂无可分配任务（所有任务已完成或被阻塞）。");
        return;
      }
      console.log(`Agent ${agentId} 的推荐任务:\n`);
      for (const [i, task] of tasks.slice(0, top).entries()) {
        const star = i === 0 ? "⭐ " : "   ";
        console.log(`${star}${i + 1}. [${task.priority}] ${task.title} (${task.status})`);
        console.log(`   ID: ${task.id}`);
        if (task.description) console.log(`   描述: ${task.description.slice(0, 80)}${task.description.length > 80 ? "..." : ""}`);
        console.log();
      }
    } catch (err) {
      console.error(`❌ ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

// --- plan ---
program
  .command("plan")
  .description("生成全局调度建议")
  .option("--approve", "确认并执行分配", false)
  .action((opts: { approve: boolean }) => {
    const plan = sched.generatePlan();
    if (plan.length === 0) {
      console.log("无待分配任务，或无可用 Agent。");
      return;
    }

    console.log(`调度建议 (${plan.length} 个任务):\n`);
    for (const { task, recommendation } of plan) {
      console.log(`[${task.priority}] ${task.title}`);
      console.log(`  → ${recommendation.agent_name} (score: ${recommendation.score})`);
      console.log(`  理由: ${recommendation.reasons.join("；")}`);
      console.log();
    }

    if (opts.approve) {
      sched.approvePlan(plan);
      console.log(`✅ 已执行分配，${plan.length} 个任务已分配。`);
    } else {
      console.log("使用 --approve 确认并执行分配。");
    }
  });

// --- auto ---
program
  .command("auto")
  .description("半自动调度模式")
  .option("--risk-threshold <level>", "自动分配风险阈值 (low|medium|high|all)", "medium")
  .action((opts: { riskThreshold: string }) => {
    const config = readConfig();
    config.mode = "semi-auto";
    config.risk_threshold = opts.riskThreshold as any;
    writeConfig(config);

    const plan = sched.generatePlan();
    const lowRiskPriorities = { low: ["P3"], medium: ["P3", "P2"], high: ["P3", "P2", "P1"], all: ["P3", "P2", "P1", "P0"] };
    const autoPriorities = lowRiskPriorities[opts.riskThreshold as keyof typeof lowRiskPriorities] ?? ["P3", "P2"];

    const autoPlan = plan.filter(p => autoPriorities.includes(p.task.priority));
    const manualPlan = plan.filter(p => !autoPriorities.includes(p.task.priority));

    if (autoPlan.length > 0) {
      console.log(`自动分配 ${autoPlan.length} 个低风险任务 (${autoPriorities.join("/")}):`);
      for (const { task, recommendation } of autoPlan) {
        console.log(`  ✅ [${task.priority}] ${task.title} → ${recommendation.agent_name}`);
      }
      sched.approvePlan(autoPlan);
    }

    if (manualPlan.length > 0) {
      console.log(`\n以下 ${manualPlan.length} 个高优先级任务需要人工确认:`);
      for (const { task, recommendation } of manualPlan) {
        console.log(`  ⚠️  [${task.priority}] ${task.title} → 推荐: ${recommendation.agent_name} (score: ${recommendation.score})`);
      }
      console.log("\n使用 scheduler plan --approve 确认高优先级任务分配。");
    }
  });

program.parse(process.argv);
