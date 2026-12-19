import { describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runCommandWithApproval } from "../../src/tools/commands";

async function createTempProject() {
  return mkdtemp(path.join(os.tmpdir(), "pie-command-test-"));
}

describe("command tools", () => {
  it("blocks dangerous commands before asking for approval", async () => {
    const cwd = await createTempProject();
    const confirm = vi.fn(async () => true);

    const result = await runCommandWithApproval({
      command: "rm -rf important-folder",
      cwd,
      confirm,
    });

    expect(result).toMatchObject({
      ok: false,
      denied: true,
      reason: "Command matched a blocked dangerous pattern.",
    });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("does not run a command when approval is denied", async () => {
    const cwd = await createTempProject();
    const targetFile = path.join(cwd, "should-not-exist.txt");
    const execute = vi.fn(async () => ({
      exitCode: 0,
      stdout: "",
      stderr: "",
    }));

    const result = await runCommandWithApproval({
      command: "touch should-not-exist.txt",
      cwd,
      confirm: async () => false,
      execute,
    });

    expect(result).toMatchObject({
      ok: false,
      denied: true,
      reason: "User denied command execution.",
    });
    expect(existsSync(targetFile)).toBe(false);
    expect(execute).not.toHaveBeenCalled();
  });

  it("runs a safe command when approval is granted", async () => {
    const cwd = await createTempProject();
    const execute = vi.fn(async () => ({
      exitCode: 0,
      stdout: "hello",
      stderr: "",
    }));

    const result = await runCommandWithApproval({
      command: "printf hello",
      cwd,
      confirm: async () => true,
      execute,
    });

    expect(result).toMatchObject({
      ok: true,
      exitCode: 0,
      stdout: "hello",
      stderr: "",
    });
    expect(execute).toHaveBeenCalledWith("printf hello", cwd);
  });

  it("captures failed command output without throwing", async () => {
    const cwd = await createTempProject();

    const result = await runCommandWithApproval({
      command: 'bun -e "console.error(\\"bad\\"); process.exit(7)"',
      cwd,
      confirm: async () => true,
      execute: async () => ({
        exitCode: 7,
        stdout: "",
        stderr: "bad\n",
      }),
    });

    expect(result).toMatchObject({
      ok: false,
      exitCode: 7,
    });
    expect(result.stderr).toContain("bad");
  });
});
