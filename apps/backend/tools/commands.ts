import { $ } from "bun";
import { confirmAction } from "./approval";

type RunCommandOptions = {
  command: string;
  cwd?: string;
};

const BLOCKED_COMMAND_PATTERNS = [
  /\brm\s+-rf\b/,
  /\bsudo\b/,
  /\bchmod\s+777\b/,
  /\bmkfs\b/,
  /\bdd\b/,
  /:\(\)\s*{\s*:\|:\s*&\s*}\s*;/, // fork bomb pattern
];

function isBlockedCommand(command: string) {
  return BLOCKED_COMMAND_PATTERNS.some((pattern) => pattern.test(command));
}

export async function runCommandWithApproval(options:RunCommandOptions) {
    const cwd = options.cwd ?? process.cwd();
    if (isBlockedCommand(options.command)) {
        return {
            ok: false,
            denied: true,
            reason: "Command matched a blocked dangerous pattern.",
        };
    }
    const approved = await confirmAction({
        title: "Pie wants to run a terminal command",
        details: [
            `Command: ${options.command}`,
            `Working directory: ${cwd}`,
        ].join("\n"),
    });
    if (!approved) {
        return {
            ok: false,
            denied: true,
            reason: "User denied command execution.",
        };
    }

    const result = await $`${{ raw: options.command }}`
    .cwd(cwd)
    .nothrow()      //this show error in detail
    .quiet();

    return {
        ok: result.exitCode === 0,
        exitCode: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
    };
}
