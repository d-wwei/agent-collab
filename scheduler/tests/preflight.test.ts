import { test, expect, describe, afterEach } from "bun:test";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { runPreflight, formatPreflightOutput } from "../src/preflight.ts";

describe("preflight", () => {
  let tmpDir: string;

  afterEach(() => {
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  });

  test("runPreflight on a fresh tmp dir succeeds", () => {
    tmpDir = mkdtempSync(join(tmpdir(), "preflight-test-"));
    const result = runPreflight(tmpDir);
    expect(result.passed).toBe(true);
    expect(result.checks.length).toBeGreaterThan(0);
    expect(result.checks.every(c => c.ok)).toBe(true);
  });

  test("formatPreflightOutput contains pass message on success", () => {
    tmpDir = mkdtempSync(join(tmpdir(), "preflight-fmt-"));
    const result = runPreflight(tmpDir);
    const output = formatPreflightOutput(result);
    expect(output).toContain("✅");
    expect(output).toContain("可以安全启动");
  });

  test("generates concurrency-rules.md", () => {
    tmpDir = mkdtempSync(join(tmpdir(), "preflight-rules-"));
    runPreflight(tmpDir);
    const rulesPath = join(tmpDir, ".scheduler", "concurrency-rules.md");
    const exists = existsSync(rulesPath);
    expect(exists).toBe(true);
    const content = readFileSync(rulesPath, "utf-8");
    expect(content).toContain("并发安全规则");
    expect(content).toContain("不要执行 git init");
  });
});
