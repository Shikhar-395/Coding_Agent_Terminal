type WritableStreamLike = {
  isTTY?: boolean;
  write(chunk: string): unknown;
};

const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const colors = {
  dim: "\x1b[2m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  reset: "\x1b[0m",
};

function colorize(
  text: string,
  color: keyof typeof colors,
  stream: WritableStreamLike,
) {
  if (!stream.isTTY) {
    return text;
  }

  return `${colors[color]}${text}${colors.reset}`;
}

export function formatAnswer(answer: string) {
  const lines = answer.trim().split("\n");

  return [
    "",
    colorize("╭─ pie", "green", process.stdout),
    "│",
    ...lines.map((line) => `│ ${line}`),
    colorize("╰─ done", "green", process.stdout),
  ].join("\n");
}

export function describeToolCall(name: string, rawArguments: string) {
  let args: Record<string, unknown> = {};

  try {
    args = JSON.parse(rawArguments || "{}");
  } catch {
    args = {};
  }

  if (name === "list_files") {
    return "list files";
  }

  if (name === "read_file") {
    return `read ${String(args.path ?? "unknown")}`;
  }

  if (name === "run_command") {
    return `run ${String(args.command ?? "unknown")}`;
  }

  if (name === "apply_patch") {
    return `edit ${String(args.path ?? "unknown")}`;
  }

  if (name === "git_status") {
    return "git status";
  }

  if (name === "git_diff") {
    return "git diff";
  }

  if (name === "git_commit") {
    return `git commit ${String(args.message ?? "no message")}`;
  }

  return name;
}

export function formatActivity(labels: string[]) {
  const toolCount = labels.length;
  const noun = toolCount === 1 ? "tool" : "tools";

  return [
    "",
    colorize(`╭─ activity · ${toolCount} ${noun}`, "dim", process.stdout),
    ...labels.map(
      (label) => `│ ${colorize("•", "green", process.stdout)} ${label}`,
    ),
    colorize("╰─ complete", "dim", process.stdout),
  ].join("\n");
}

export function logInfo(message: string) {
  process.stdout.write(
    `${colorize("→", "green", process.stdout)} ${message}\n`,
  );
}

export function logSuccess(message: string) {
  process.stdout.write(
    `${colorize("✓", "green", process.stdout)} ${message}\n`,
  );
}

export function logWarning(message: string) {
  process.stdout.write(
    `${colorize("⚠", "yellow", process.stdout)} ${message}\n`,
  );
}

export function logError(message: string) {
  process.stderr.write(`${colorize("✗", "red", process.stderr)} ${message}\n`);
}

export function formatSessionHeader(cwd: string) {
  return [
    "",
    "🥧 Pie session",
    "────────────────────────────",
    `cwd: ${cwd}`,
    "Type / to list commands. Type exit to leave.",
    "",
  ].join("\n");
}

export function formatSessionHelp() {
  return [
    "",
    "Pie commands",
    "────────────────────────────",
    "/help   Show this help",
    "/status Show session status",
    "/clear  Clear the terminal",
    "/exit   Leave Pie (/quit, /q)",
    "",
    "Anything else is sent as a prompt.",
    "",
  ].join("\n");
}

export function createStatus(
  message: string,
  stream: WritableStreamLike = process.stdout,
) {
  let currentMessage = message;
  let frameIndex = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  if (!stream.isTTY) {
    stream.write(`→ ${currentMessage}\n`);

    return {
      update(nextMessage: string) {
        currentMessage = nextMessage;
        stream.write(`→ ${currentMessage}\n`);
      },
      stop() {},
    };
  }

  const render = () => {
    const frame = frames[frameIndex % frames.length] ?? "⠋";
    frameIndex += 1;
    stream.write(`\r${colorize(frame, "green", stream)} ${currentMessage}`);
  };

  render();
  timer = setInterval(render, 80);

  return {
    update(nextMessage: string) {
      currentMessage = nextMessage;
      render();
    },
    stop() {
      if (timer) {
        clearInterval(timer);
      }

      stream.write("\r\x1b[2K");
    },
  };
}

export async function withStatus<T>(message: string, task: () => Promise<T>) {
  const status = createStatus(message);

  try {
    return await task();
  } finally {
    status.stop();
  }
}
