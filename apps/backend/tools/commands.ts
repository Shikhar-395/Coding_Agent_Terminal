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

function summarizeCommandForApproval(command: string) {
  const lines = command.split("\n");
  const maxLines = 8;
  const maxLineLength = 120;
  const previewLines = lines.slice(0, maxLines).map((line) => {
    if (line.length <= maxLineLength) {
      return line;
    }

    return `${line.slice(0, maxLineLength - 1)}…`;
  });

  if (lines.length > 1) {
    previewLines.unshift(`Shell script (${lines.length} lines)`);
  }

  if (lines.length > maxLines) {
    previewLines.push(`… ${lines.length - maxLines} more lines`);
  }

  return previewLines.join("\n");
}

async function executeShellCommand(
  command: string,
  cwd: string,
): Promise<CommandExecutionResult> {
  const child = Bun.spawn(["/bin/zsh", "-lc", command], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });

  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);

  return {
    exitCode,
    stdout,
    stderr,
  };
}

export async function runCommandWithApproval(options: RunCommandOptions) {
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
      "Command preview:",
      "```sh",
      summarizeCommandForApproval(options.command),
      "```",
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
