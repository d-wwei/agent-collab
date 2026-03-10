import { execSync } from "child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync, appendFileSync } from "fs";
import { homedir } from "os";
import { join, resolve } from "path";

interface PreflightResult {
  passed: boolean;
  checks: Array<{ label: string; ok: boolean; message: string }>;
}

function check(label: string, fn: () => string): { label: string; ok: boolean; message: string } {
  try {
    const message = fn();
    return { label, ok: true, message };
  } catch (err) {
    return { label, ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export function runPreflight(projectPath: string): PreflightResult {
  const resolvedPath = resolve(projectPath);
  const agentCollabDir = join(homedir(), ".agent-collab");
  const assistantDir = join(resolvedPath, ".assistant");
  const concurrencyRulesDir = join(resolvedPath, ".scheduler");
  const gitignorePath = join(resolvedPath, ".gitignore");

  const checks = [
    // 1. Check Bun
    check("Bun 已安装", () => {
      const out = execSync("bun --version", { encoding: "utf-8" }).trim();
      return `Bun v${out} 已安装`;
    }),

    // 2. Check/create ~/.agent-collab/
    check("~/.agent-collab/ 目录", () => {
      const subdirs = ["agents", "tasks", "skills", "memories", "contexts", "scheduler"];
      for (const sub of subdirs) {
        const p = join(agentCollabDir, sub);
        if (!existsSync(p)) mkdirSync(p, { recursive: true });
      }
      return `~/.agent-collab/ 及子目录已就绪`;
    }),

    // 3. Check .gitignore
    check(".gitignore 配置", () => {
      if (!existsSync(gitignorePath)) {
        writeFileSync(gitignorePath, ".assistant/\n.scheduler/\nnode_modules/\n");
        return ".gitignore 已创建并添加 .assistant/ .scheduler/";
      }
      const content = readFileSync(gitignorePath, "utf-8");
      const lines: string[] = [];
      if (!content.includes(".assistant/")) lines.push(".assistant/");
      if (!content.includes(".scheduler/")) lines.push(".scheduler/");
      if (lines.length > 0) {
        appendFileSync(gitignorePath, "\n" + lines.join("\n") + "\n");
        return `.gitignore 已追加: ${lines.join(", ")}`;
      }
      return ".gitignore 已包含必要条目";
    }),

    // 4. Check/create .assistant/
    check(".assistant/ 初始化", () => {
      if (!existsSync(assistantDir)) {
        mkdirSync(assistantDir, { recursive: true });
        return ".assistant/ 已创建";
      }
      return ".assistant/ 已存在";
    }),

    // 5. Generate concurrency rules
    check("生成并发安全规则", () => {
      if (!existsSync(concurrencyRulesDir)) mkdirSync(concurrencyRulesDir, { recursive: true });
      const rulesPath = join(concurrencyRulesDir, "concurrency-rules.md");
      const rules = generateConcurrencyRules(resolvedPath);
      writeFileSync(rulesPath, rules, "utf-8");
      return `并发安全规则已写入 ${rulesPath}`;
    }),
  ];

  const passed = checks.every(c => c.ok);
  return { passed, checks };
}

function generateConcurrencyRules(projectPath: string): string {
  const now = new Date().toISOString();
  return `# 并发安全规则
> 自动生成时间：${now}
> 项目路径：${projectPath}

## 全局规则（所有 Agent 必须遵守）

- 不要执行 git init（协调者负责）
- 不要在项目根目录创建 package.json（只在自己的模块目录下操作）
- 不要写 .assistant/ 目录下的任何文件
- 不要写 ~/.claude/ 目录下的任何文件
- 不要安装 Bun（已预装）
- 测试时使用 os.tmpdir() 临时目录，不要直接写 ~/.agent-collab/
- 如果需要读 schema/*.schema.json，先读完再用，不要监听文件变化

## 模块可写目录范围

| 模块 | 可写目录 |
|------|---------|
| schema | ${projectPath}/schema/ |
| task-tracker | ${projectPath}/task-tracker/ |
| memory-store | ${projectPath}/memory-store/ |
| skill-registry | ${projectPath}/skill-registry/ |
| context-compress | ${projectPath}/context-compress/ |
| scheduler | ${projectPath}/scheduler/ |

## 共享只读资源

- ${projectPath}/schema/*.schema.json
- ${projectPath}/schema/README.md

## 需要互斥访问的文件

- ~/.agent-collab/agents/_index.json（由 scheduler 写入）
- ~/.agent-collab/scheduler/config.json（由 scheduler 写入）

## 测试隔离策略

- 所有测试使用独立临时目录（import { tmpdir } from 'os'; mkdtempSync(join(tmpdir(), 'test-'))）
- 不要在测试中修改 ~/.agent-collab/ 真实数据

## 启动顺序建议

\`\`\`
scheduler preflight  →  环境就绪  →  scheduler plan  →  任务分配  →  Agent 开始工作
   (启动前)                            (运行时)
\`\`\`
`;
}

export function formatPreflightOutput(result: PreflightResult): string {
  const lines: string[] = [];
  for (const c of result.checks) {
    const icon = c.ok ? "✅" : "❌";
    lines.push(`${icon} ${c.message}`);
  }
  lines.push("");
  if (result.passed) {
    lines.push("所有检查通过，可以安全启动 Agent 进程了。");
  } else {
    lines.push("部分检查失败，请修复后再启动 Agent 进程。");
  }
  return lines.join("\n");
}
