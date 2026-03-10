import { v4 as uuidv4 } from "uuid";
import { compressText } from "./compressor.js";
import { saveContextLocked, loadContext, listContexts } from "./storage.js";
import type {
  Context,
  ContextType,
  CompressOptions,
  ContextIndex,
  KeyDecision,
  FileInvolved,
  Blocker,
} from "./types.js";

export class ContextEngine {
  /**
   * Compress raw content into a structured Context object and persist it.
   */
  async compress(options: CompressOptions): Promise<Context> {
    const {
      rawContent,
      type,
      taskId,
      agentId,
      agentType,
      project,
      sessionId,
    } = options;

    const result = compressText(rawContent);

    const context: Context = {
      schema_version: "1.0.0",
      id: uuidv4(),
      type,
      task_id: taskId ?? null,
      project,
      source: {
        agent_id: agentId,
        agent_type: agentType,
        session_id: sessionId,
      },
      summary: result.summary,
      key_decisions: result.key_decisions.length ? result.key_decisions : undefined,
      files_involved: result.files_involved.length ? result.files_involved : undefined,
      code_changes: Object.keys(result.code_changes).length ? result.code_changes : undefined,
      open_questions: result.open_questions.length ? result.open_questions : undefined,
      blockers: result.blockers.length ? result.blockers : undefined,
      next_steps: result.next_steps.length ? result.next_steps : undefined,
      metadata: result.metadata,
      created_at: new Date().toISOString(),
    };

    await saveContextLocked(context);
    return context;
  }

  /**
   * Load a context by ID.
   */
  load(contextId: string): Context {
    return loadContext(contextId);
  }

  /**
   * List all contexts, optionally filtered by task or project.
   */
  list(filter?: { taskId?: string; project?: string }): ContextIndex {
    return listContexts(filter);
  }

  /**
   * Generate a human-readable briefing text for the given context ID.
   * Suitable for injection into an agent prompt.
   */
  generateBriefing(contextId: string): string {
    const ctx = loadContext(contextId);
    return formatBriefing(ctx);
  }

  /**
   * Merge multiple contexts into a single consolidated context.
   * Strategy: union files, deduplicate decisions, keep latest next_steps, drop resolved items.
   */
  async merge(contextIds: string[], agentId: string, type?: ContextType): Promise<Context> {
    if (contextIds.length === 0) throw new Error("No context IDs provided for merge");
    if (contextIds.length === 1) return loadContext(contextIds[0]);

    const contexts = contextIds.map((id) => loadContext(id));

    // Merge key_decisions (deduplicate by decision text)
    const decisionsMap = new Map<string, KeyDecision>();
    for (const ctx of contexts) {
      for (const d of ctx.key_decisions ?? []) {
        if (!decisionsMap.has(d.decision)) {
          decisionsMap.set(d.decision, d);
        }
      }
    }

    // Merge files_involved (union, latest changes description wins)
    const filesMap = new Map<string, FileInvolved>();
    for (const ctx of contexts) {
      for (const f of ctx.files_involved ?? []) {
        filesMap.set(f.path, f); // later context overwrites earlier
      }
    }

    // Merge open_questions (simple union, deduplicate)
    const questionsSet = new Set<string>();
    for (const ctx of contexts) {
      for (const q of ctx.open_questions ?? []) {
        questionsSet.add(q);
      }
    }

    // Merge blockers (deduplicate by description)
    const blockersMap = new Map<string, Blocker>();
    for (const ctx of contexts) {
      for (const b of ctx.blockers ?? []) {
        blockersMap.set(b.description, b);
      }
    }

    // next_steps: only keep from latest context
    const latestCtx = contexts[contexts.length - 1];
    const next_steps = latestCtx.next_steps ?? [];

    // Merge code_changes
    const allAdded = new Set<string>();
    const allModified = new Set<string>();
    const allDeleted = new Set<string>();
    for (const ctx of contexts) {
      for (const f of ctx.code_changes?.files_added ?? []) allAdded.add(f);
      for (const f of ctx.code_changes?.files_modified ?? []) allModified.add(f);
      for (const f of ctx.code_changes?.files_deleted ?? []) allDeleted.add(f);
    }

    // Build merged summary
    const summaryParts = contexts.map((c, i) => `[${i + 1}] ${c.summary}`).join("\n\n");

    const merged: Context = {
      schema_version: "1.0.0",
      id: uuidv4(),
      type: type ?? latestCtx.type,
      task_id: latestCtx.task_id,
      project: latestCtx.project,
      source: { agent_id: agentId, agent_type: "merger" },
      summary: `合并 ${contexts.length} 个上下文的综合摘要：\n\n${summaryParts}`,
      key_decisions: decisionsMap.size ? [...decisionsMap.values()] : undefined,
      files_involved: filesMap.size ? [...filesMap.values()] : undefined,
      code_changes: (allAdded.size || allModified.size || allDeleted.size)
        ? {
            summary: `合并后：新增 ${allAdded.size}，修改 ${allModified.size}，删除 ${allDeleted.size} 个文件`,
            files_added: allAdded.size ? [...allAdded] : undefined,
            files_modified: allModified.size ? [...allModified] : undefined,
            files_deleted: allDeleted.size ? [...allDeleted] : undefined,
          }
        : undefined,
      open_questions: questionsSet.size ? [...questionsSet] : undefined,
      blockers: blockersMap.size ? [...blockersMap.values()] : undefined,
      next_steps: next_steps.length ? next_steps : undefined,
      related_context_ids: contextIds,
      metadata: {
        compression_method: "merge-v1",
        quality_score: 1.0,
      },
      created_at: new Date().toISOString(),
    };

    await saveContextLocked(merged);
    return merged;
  }
}

// ── Briefing formatter ───────────────────────────────────────────────────────

export function formatBriefing(ctx: Context): string {
  const lines: string[] = ["## 接力简报", ""];

  if (ctx.task_id) lines.push(`**任务 ID**：${ctx.task_id}`);
  if (ctx.project) lines.push(`**项目**：${ctx.project}`);
  lines.push(`**上下文类型**：${ctx.type}`);
  lines.push(`**前序 Agent**：${ctx.source.agent_id}${ctx.source.agent_type ? ` (${ctx.source.agent_type})` : ""}`);
  lines.push("");
  lines.push("**进展摘要**：");
  lines.push(ctx.summary);
  lines.push("");

  if (ctx.key_decisions?.length) {
    lines.push("**已做决策**：");
    for (const d of ctx.key_decisions) {
      lines.push(`- ${d.decision}`);
      if (d.reasoning && d.reasoning !== "（未提供理由）") {
        lines.push(`  > 理由：${d.reasoning}`);
      }
    }
    lines.push("");
  }

  if (ctx.files_involved?.length) {
    lines.push("**关键文件**：");
    for (const f of ctx.files_involved) {
      const role = f.role ? ` — ${f.role}` : "";
      const changes = f.changes ? `（${f.changes}）` : "";
      lines.push(`- \`${f.path}\`${role}${changes}`);
    }
    lines.push("");
  }

  const blockers = ctx.blockers ?? [];
  if (blockers.length) {
    lines.push("**阻塞项**：");
    for (const b of blockers) {
      lines.push(`- [${b.severity ?? "minor"}] ${b.description}`);
    }
  } else {
    lines.push("**阻塞项**：无");
  }
  lines.push("");

  if (ctx.open_questions?.length) {
    lines.push("**未解决问题**：");
    for (const q of ctx.open_questions) {
      lines.push(`- ${q}`);
    }
    lines.push("");
  }

  if (ctx.next_steps?.length) {
    lines.push("**下一步**：");
    ctx.next_steps.forEach((step, i) => {
      lines.push(`${i + 1}. ${step}`);
    });
    lines.push("");
  }

  if (ctx.metadata?.quality_score !== undefined) {
    lines.push(`_压缩质量评分：${(ctx.metadata.quality_score * 100).toFixed(0)}%_`);
  }

  return lines.join("\n");
}
