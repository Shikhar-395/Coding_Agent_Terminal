type WritableStreamLike = {
  isTTY?: boolean;
  write(chunk: string): unknown;
};

const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const colors = {
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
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

type AnswerMeta = {
  model?: string;
  durationMs?: number;
  toolCalls?: number;
};

export type ActivityItem = {
  label: string;
  status?: "success" | "failed" | "denied";
};

function truncate(text: string, maxLength: number) {
  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, Math.max(maxLength - 1, 0))}…`;
}

function compactWhitespace(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function summarizeCommand(command: unknown) {
  const rawCommand = typeof command === "string" ? command.trim() : "unknown";
  const lines = rawCommand.split("\n").filter((line) => line.trim());

  if (lines.length > 1) {
    return `run shell script (${lines.length} lines): ${truncate(
      compactWhitespace(lines[0] ?? ""),
      64,
    )}`;
  }

  return `run ${truncate(compactWhitespace(rawCommand), 84)}`;
}

function formatDuration(durationMs: number) {
  const seconds = Math.max(durationMs / 1000, 0.001);

  return `${seconds.toFixed(1)}s`;
}

function formatToolCount(toolCalls: number) {
  const noun = toolCalls === 1 ? "tool" : "tools";

  return `${toolCalls} ${noun}`;
}

function formatRunMeta(meta: AnswerMeta) {
  const parts = [];

  if (meta.model) {
    parts.push(meta.model);
  }

  if (typeof meta.durationMs === "number") {
    parts.push(formatDuration(meta.durationMs));
  }

  if (typeof meta.toolCalls === "number" && meta.toolCalls > 0) {
    parts.push(formatToolCount(meta.toolCalls));
  }

  if (parts.length === 0) {
    return "";
  }

  return ` ${colorize("·", "dim", process.stdout)} ${colorize(
    parts.join(" · "),
    "cyan",
    process.stdout,
  )}`;
}

export function formatAnswer(answer: string, meta: AnswerMeta = {}) {
  const trimmedAnswer = answer.trim();
  const isEmpty = trimmedAnswer.length === 0;
  const lines = isEmpty
    ? ["No final response returned. Check the tool activity above."]
    : trimmedAnswer.split("\n");
  const runMeta = formatRunMeta(meta);
  const side = colorize("│", "dim", process.stdout);

  return [
    "",
    `${colorize("╭─", "dim", process.stdout)} ${colorize(
      "pie",
      "green",
      process.stdout,
    )}${runMeta}`,
    side,
    ...lines.map((line) => `${side} ${line}`),
    `${colorize("╰─", "dim", process.stdout)} ${colorize(
      isEmpty ? "no response" : "done",
      isEmpty ? "yellow" : "green",
      process.stdout,
    )}`,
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
    return summarizeCommand(args.command);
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
    return `git commit ${truncate(String(args.message ?? "no message"), 64)}`;
  }

  return name;
}

function normalizeActivityItem(item: string | ActivityItem): ActivityItem {
  if (typeof item === "string") {
    return {
      label: item,
      status: "success",
    };
  }

  return {
    ...item,
    status: item.status ?? "success",
  };
}

function formatActivityIcon(status: ActivityItem["status"]) {
  if (status === "failed") {
    return colorize("✗", "red", process.stdout);
  }

  if (status === "denied") {
    return colorize("!", "yellow", process.stdout);
  }

  return colorize("✓", "green", process.stdout);
}

export function formatActivity(items: Array<string | ActivityItem>) {
  const activityItems = items.map(normalizeActivityItem);
  const toolCount = activityItems.length;
  const noun = toolCount === 1 ? "tool" : "tools";
  const side = colorize("│", "dim", process.stdout);
  const failedCount = activityItems.filter(
    (item) => item.status === "failed",
  ).length;
  const deniedCount = activityItems.filter(
    (item) => item.status === "denied",
  ).length;
  const footer =
    failedCount > 0
      ? colorize("needs attention", "yellow", process.stdout)
      : deniedCount > 0
        ? colorize("not approved", "yellow", process.stdout)
        : colorize("results ready", "green", process.stdout);
  const summary = [
    `${toolCount} ${noun}`,
    failedCount > 0 ? `${failedCount} failed` : undefined,
    deniedCount > 0 ? `${deniedCount} denied` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  return [
    "",
    `${colorize("╭─", "dim", process.stdout)} ${colorize(
      "tools",
      "cyan",
      process.stdout,
    )} ${colorize("·", "dim", process.stdout)} ${colorize(
      summary,
      "dim",
      process.stdout,
    )}`,
    ...activityItems.map(
      (item) => `${side} ${formatActivityIcon(item.status)} ${item.label}`,
    ),
    `${colorize("╰─", "dim", process.stdout)} ${footer}`,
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
  const side = colorize("│", "dim", process.stdout);

  return [
    "",
    `${colorize("╭─", "dim", process.stdout)} ${colorize(
      "pie session",
      "green",
      process.stdout,
    )}`,
    `${side} ${colorize("cwd", "cyan", process.stdout)} ${cwd}`,
    `${side} ${colorize("/", "cyan", process.stdout)} commands ${colorize(
      "·",
      "dim",
      process.stdout,
    )} ${colorize("exit", "cyan", process.stdout)} to leave`,
    `${colorize("╰─", "dim", process.stdout)} ${colorize(
      "ready",
      "green",
      process.stdout,
    )}`,
    "",
  ].join("\n");
}

export function formatSessionHelp() {
  const side = colorize("│", "dim", process.stdout);

  return [
    "",
    `${colorize("╭─", "dim", process.stdout)} ${colorize(
      "commands",
      "cyan",
      process.stdout,
    )}`,
    `${side} ${colorize("/help", "cyan", process.stdout)}   Show this help`,
    `${side} ${colorize("/status", "cyan", process.stdout)} Show session status`,
    `${side} ${colorize("/clear", "cyan", process.stdout)}  Clear the terminal`,
    `${side} ${colorize("/exit", "cyan", process.stdout)}   Leave Pie ${colorize(
      "(/quit, /q)",
      "dim",
      process.stdout,
    )}`,
    `${colorize("╰─", "dim", process.stdout)} anything else is a prompt`,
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
    stream.write(
      `\r${colorize(frame, "green", stream)} ${colorize(
        currentMessage,
        "dim",
        stream,
      )}`,
    );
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
