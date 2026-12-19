import { describe, expect, it } from "vitest";
import { describeToolCall, formatActivity, formatAnswer } from "../src/ui";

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

  it("formats empty final answers with a clear fallback", () => {
    expect(formatAnswer("")).toContain("No final response returned");
    expect(formatAnswer("")).toContain("no response");
  });

  it("formats activity summaries", () => {
    expect(formatActivity(["read apps/backend/src/index.ts"])).toContain(
      "tools · 1 tool",
    );
    expect(formatActivity(["read apps/backend/src/index.ts"])).toContain(
      "read apps/backend/src/index.ts",
    );
  });

  it("formats denied and failed activity rows without success checkmarks", () => {
    expect(
      formatActivity([
        {
          label: "run shell script (20 lines): mkdir -p todo",
          status: "denied",
        },
      ]),
    ).toContain("1 denied");
    expect(
      formatActivity([{ label: "write todo/package.json", status: "failed" }]),
    ).toContain("1 failed");
  });

  it("describes read_file tool calls", () => {
    expect(
      describeToolCall(
        "read_file",
        JSON.stringify({ path: "apps/backend/src/index.ts" }),
      ),
    ).toBe("read apps/backend/src/index.ts");
  });

  it("describes run_command tool calls without executing them", () => {
    expect(
      describeToolCall("run_command", JSON.stringify({ command: "bun test" })),
    ).toBe("run bun test");
  });

  it("summarizes multiline shell commands", () => {
    expect(
      describeToolCall(
        "run_command",
        JSON.stringify({
          command: "mkdir -p todo\ncat > todo/package.json <<'EOF'",
        }),
      ),
    ).toBe("run shell script (2 lines): mkdir -p todo");
  });

  it("falls back for malformed arguments", () => {
    expect(describeToolCall("read_file", "{bad json")).toBe("read unknown");
  });
});
