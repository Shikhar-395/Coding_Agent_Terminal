import { describe, expect, it } from "vitest";
import { describeToolCall, formatAnswer } from "./ui";

describe("ui helpers", () => {
  it("formats final answers with a Pie header", () => {
    expect(formatAnswer(" hello ")).toContain("🥧 Pie says");
    expect(formatAnswer(" hello ")).toContain("hello");
  });

  it("describes read_file tool calls", () => {
    expect(
      describeToolCall("read_file", JSON.stringify({ path: "apps/backend/index.ts" })),
    ).toBe("Reading file: apps/backend/index.ts");
  });

  it("describes run_command tool calls without executing them", () => {
    expect(
      describeToolCall("run_command", JSON.stringify({ command: "bun test" })),
    ).toBe("Preparing command: bun test");
  });

  it("falls back for malformed arguments", () => {
    expect(describeToolCall("read_file", "{bad json")).toBe("Reading file: unknown");
  });
});
