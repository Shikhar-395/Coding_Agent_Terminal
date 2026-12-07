import { confirmAction } from "./approval";

type CommandExecutionResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

type RunCommandOptions = {
  command: string;
  cwd?: string;
  confirm?: typeof confirmAction;
  execute?: (command: string, cwd: string) => Promise<CommandExecutionResult>;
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

async function executeShellCommand(
  command: string,
  cwd: string,
): Promise<CommandExecutionResult> {
  const { $ } = await import("bun");
  const result = await $`${{ raw: command }}`
    .cwd(cwd)
    .nothrow()
    .quiet();

  return {
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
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
    const confirm = options.confirm ?? confirmAction;

    const approved = await confirm({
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

    const execute = options.execute ?? executeShellCommand;
    const result = await execute(options.command, cwd);

    return {
        ok: result.exitCode === 0,
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
    };
}
