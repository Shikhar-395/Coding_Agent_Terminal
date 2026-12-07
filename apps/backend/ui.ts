type WritableStreamLike = {
  isTTY?: boolean;
  write(chunk: string): unknown;
};

const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export function formatAnswer(answer: string) {
  return [
    "",
    "────────────────────────────",
    "🥧 Pie says",
    "────────────────────────────",
    "",
    answer.trim(),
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
    return "Listing project files";
  }

  if (name === "read_file") {
    return `Reading file: ${String(args.path ?? "unknown")}`;
  }

  if (name === "run_command") {
    return `Preparing command: ${String(args.command ?? "unknown")}`;
  }

  if (name === "apply_patch") {
    return `Preparing file edit: ${String(args.path ?? "unknown")}`;
  }

  if (name === "git_status") {
    return "Checking git status";
  }

  if (name === "git_diff") {
    return "Reading git diff";
  }

  if (name === "git_commit") {
    return `Preparing git commit: ${String(args.message ?? "no message")}`;
  }

  return `Running tool: ${name}`;
}

export function logInfo(message: string) {
  console.error(`→ ${message}`);
}

export function logSuccess(message: string) {
  console.error(`✓ ${message}`);
}

export function logWarning(message: string) {
  console.error(`⚠ ${message}`);
}

export function logError(message: string) {
  console.error(`✗ ${message}`);
}

export function createStatus(message: string, stream: WritableStreamLike = process.stderr) {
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
    const frame = frames[frameIndex % frames.length];
    frameIndex += 1;
    stream.write(`\r${frame} ${currentMessage}`);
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
