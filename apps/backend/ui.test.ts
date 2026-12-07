import { describe, expect, it } from "vitest";
import { describeToolCall, formatActivity, formatAnswer } from "./ui";

describe("ui helpers", () => {
  it("formats final answers with a Pie header", () => {
    expect(formatAnswer(" hello ")).toContain("pie");
    expect(formatAnswer(" hello ")).toContain("hello");
  });

  it("formats final answers with concise run metadata", () => {
    expect(
      formatAnswer("done", {
        model: "gpt-test",
        durationMs: 1200,
        toolCalls: 2,
      }),
    ).toContain("gpt-test · 1.2s · 2 tools");
  });

  it("formats activity summaries", () => {
    expect(formatActivity(["read apps/backend/index.ts"])).toContain(
      "tools · 1 tool",
    );
    expect(formatActivity(["read apps/backend/index.ts"])).toContain(
      "read apps/backend/index.ts",
    );
  });

  it("describes read_file tool calls", () => {
    expect(
      describeToolCall(
        "read_file",
        JSON.stringify({ path: "apps/backend/index.ts" }),
      ),
    ).toBe("read apps/backend/index.ts");
  });

  it("describes run_command tool calls without executing them", () => {
    expect(
      describeToolCall("run_command", JSON.stringify({ command: "bun test" })),
    ).toBe("run bun test");
  });

  it("falls back for malformed arguments", () => {
    expect(describeToolCall("read_file", "{bad json")).toBe("read unknown");
  });
});
