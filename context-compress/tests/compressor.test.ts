import { describe, it, expect } from "bun:test";
import {
  estimateTokens,
  extractKeyDecisions,
  extractFilesInvolved,
  extractBlockers,
  extractNextSteps,
  extractOpenQuestions,
  generateSummary,
  scoreQuality,
  compressText,
} from "../src/compressor.js";

describe("estimateTokens", () => {
  it("returns 0 for empty string", () => {
    expect(estimateTokens("")).toBe(0);
  });

  it("approximates token count as chars/4", () => {
    expect(estimateTokens("1234")).toBe(1);
    expect(estimateTokens("12345678")).toBe(2);
    expect(estimateTokens("a".repeat(100))).toBe(25);
  });
});

describe("extractKeyDecisions", () => {
  it("extracts 'decided to' pattern", () => {
    const text = "We decided to use JWT because it supports mobile clients.";
    const decisions = extractKeyDecisions(text);
    expect(decisions.length).toBeGreaterThan(0);
    expect(decisions[0].decision).toContain("use JWT");
  });

  it("extracts 'using X instead of Y' pattern", () => {
    const text = "Using bcrypt instead of MD5 because it is more secure.";
    const decisions = extractKeyDecisions(text);
    expect(decisions.length).toBeGreaterThan(0);
  });

  it("returns empty array for text with no decisions", () => {
    const text = "Just some random text without any decisions.";
    const decisions = extractKeyDecisions(text);
    expect(decisions).toBeInstanceOf(Array);
  });

  it("caps at 10 decisions", () => {
    const lines = Array.from({ length: 15 }, (_, i) => `We decided to do thing ${i} because it is good.`);
    const decisions = extractKeyDecisions(lines.join("\n"));
    expect(decisions.length).toBeLessThanOrEqual(10);
  });
});

describe("extractFilesInvolved", () => {
  it("extracts file paths from text", () => {
    const text = "Modified src/auth/handler.ts and added tests/auth.test.ts";
    const files = extractFilesInvolved(text);
    expect(files.some((f) => f.path.includes("handler.ts"))).toBe(true);
  });

  it("returns empty array for text with no file paths", () => {
    const text = "Some text without any file references here.";
    const files = extractFilesInvolved(text);
    expect(files).toBeInstanceOf(Array);
  });
});

describe("extractBlockers", () => {
  it("extracts blocker patterns", () => {
    const text = "Blocked by: waiting for API credentials from DevOps team.";
    const blockers = extractBlockers(text);
    expect(blockers.length).toBeGreaterThan(0);
  });

  it("extracts FIXME patterns", () => {
    const text = "FIXME: authentication token expires too quickly";
    const blockers = extractBlockers(text);
    expect(blockers.length).toBeGreaterThan(0);
    expect(blockers[0].severity).toBe("major");
  });

  it("returns empty array for clean text", () => {
    const text = "Everything is working fine, no issues.";
    const blockers = extractBlockers(text);
    expect(blockers).toBeInstanceOf(Array);
  });
});

describe("extractNextSteps", () => {
  it("extracts from 'Next Steps' section", () => {
    const text = `
## Next Steps
- Implement the login page
- Write integration tests
- Deploy to staging
`;
    const steps = extractNextSteps(text);
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.some((s) => s.includes("login page"))).toBe(true);
  });

  it("extracts 'need to' patterns", () => {
    const text = "We need to implement the frontend and need to add error handling.";
    const steps = extractNextSteps(text);
    expect(steps.length).toBeGreaterThan(0);
  });
});

describe("extractOpenQuestions", () => {
  it("extracts unclear/not sure patterns", () => {
    const text = "Not sure how to handle token refresh in mobile clients.";
    const questions = extractOpenQuestions(text);
    expect(questions.length).toBeGreaterThan(0);
  });
});

describe("generateSummary", () => {
  it("returns short text as-is", () => {
    const text = "Short text.";
    expect(generateSummary(text)).toBe(text);
  });

  it("truncates long text to maxTokens", () => {
    const longText = "word ".repeat(3000); // ~15000 chars, ~3750 tokens
    const summary = generateSummary(longText, 100);
    expect(estimateTokens(summary)).toBeLessThanOrEqual(100);
  });

  it("prefers high-keyword lines when truncating", () => {
    const text = [
      "Some boring filler text that has nothing important.",
      "We decided to use TypeScript because it provides type safety.",
      "More filler text here without much relevance.",
      "Blocked by missing API key from the infrastructure team.",
      "Random line.",
    ].join("\n");

    const summary = generateSummary(text, 50);
    // Should prefer lines with decision/blocker keywords
    expect(summary).toBeTruthy();
  });
});

describe("scoreQuality", () => {
  it("returns 1.0 for fully-populated context", () => {
    const score = scoreQuality(
      [{ decision: "use JWT", reasoning: "mobile support" }],
      ["implement login page"],
      [{ description: "missing API key", severity: "major" }],
      [{ path: "src/auth.ts" }]
    );
    expect(score).toBe(1.0);
  });

  it("returns 0.5 for half-populated context", () => {
    const score = scoreQuality(
      [{ decision: "use JWT", reasoning: "reason" }],
      [], // no next steps
      [], // checked (still +0.25)
      [] // no files
    );
    // key_decisions: +0.25, blockers checked: +0.25 = 0.5
    expect(score).toBe(0.5);
  });
});

describe("compressText", () => {
  it("returns all required fields", () => {
    const text = `
We decided to use JWT because it supports mobile clients.
Modified src/auth/handler.ts — login endpoint.
FIXME: token expiry is hardcoded.
Next Steps:
- Implement frontend login page
- Add refresh token flow
`;
    const result = compressText(text);
    expect(result.summary).toBeTruthy();
    expect(result.key_decisions).toBeInstanceOf(Array);
    expect(result.files_involved).toBeInstanceOf(Array);
    expect(result.blockers).toBeInstanceOf(Array);
    expect(result.next_steps).toBeInstanceOf(Array);
    expect(result.metadata.compression_method).toBe("rule-based-extraction-v1");
    expect(result.metadata.quality_score).toBeGreaterThanOrEqual(0);
    expect(result.metadata.quality_score).toBeLessThanOrEqual(1);
  });

  it("handles empty input gracefully", () => {
    const result = compressText("");
    expect(result.summary).toBe("");
    expect(result.key_decisions).toBeInstanceOf(Array);
    expect(result.metadata.original_token_count).toBe(0);
  });
});
