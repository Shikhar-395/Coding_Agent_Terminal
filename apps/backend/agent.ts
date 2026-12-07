import { createClientAndModel } from "./auth";
import { listFiles, readFileSafe } from "./tools/files";
import { runCommandWithApproval } from "./tools/commands";
import { applyPatchWithApproval } from "./tools/patches";
import {
  commitChangesWithApproval,
  getGitDiff,
  getGitStatus,
} from "./tools/git";
import {
  describeToolCall,
  formatActivity,
  formatAnswer,
  logError,
  logInfo,
  logWarning,
  withStatus,
} from "./ui";

type RunAgentOptions = {
  showWorkingDirectory?: boolean;
};

const tools = [
  {
    type: "function" as const,
    name: "list_files",
    description: "List project files from the current working directory.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "read_file",
    description: "Read a text file from the current project by relative path.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Relative file path from the current working directory.",
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "run_command",
    description:
      "Run a terminal command in the current project after explicit human approval.",
    parameters: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "The terminal command to run.",
        },
      },
      required: ["command"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "apply_patch",
    description:
      "Edit a project file by replacing exact old text with new text after human approval.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Relative file path from the current working directory.",
        },
        oldText: {
          type: "string",
          description: "Exact text currently in the file.",
        },
        newText: {
          type: "string",
          description: "Replacement text.",
        },
      },
      required: ["path", "oldText", "newText"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "git_status",
    description: "Show changed, staged, and untracked files using git status.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "git_diff",
    description: "Show staged and unstaged git diffs for the current project.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "git_commit",
    description:
      "Create a git commit for current changes after explicit human approval.",
    parameters: {
      type: "object",
      properties: {
        message: {
          type: "string",
          description: "Commit message to use.",
        },
      },
      required: ["message"],
      additionalProperties: false,
    },
    strict: true,
  },
];

async function runTool(name: string, rawArgument: string) {
  const args = JSON.parse(rawArgument || "{}");

  if (name === "list_files") {
    const files = await listFiles({
      rootDir: process.cwd(),
      maxFiles: 200,
    });

    return {
      ok: true,
      files,
    };
  }

  if (name === "read_file") {
    const content = await readFileSafe(args.path, {
      rootDir: process.cwd(),
    });

    return {
      ok: true,
      path: args.path,
      content,
    };
  }

  if (name === "run_command") {
    return runCommandWithApproval({
      command: args.command,
      cwd: process.cwd(),
    });
  }

  if (name === "apply_patch") {
    return applyPatchWithApproval({
      path: args.path,
      oldText: args.oldText,
      newText: args.newText,
      rootDir: process.cwd(),
    });
  }

  if (name === "git_status") {
    return getGitStatus({
      cwd: process.cwd(),
    });
  }

  if (name === "git_diff") {
    return getGitDiff({
      cwd: process.cwd(),
    });
  }

  if (name === "git_commit") {
    return commitChangesWithApproval({
      message: args.message,
      cwd: process.cwd(),
    });
  }

  return {
    ok: false,
    error: `Unknown tool: ${name}`,
  };
}

export async function runAgent(prompt: string, options: RunAgentOptions = {}) {
  const startedAt = Date.now();
  let modelName = "unknown";
  let toolCallCount = 0;

  try {
    const { client, model } = createClientAndModel();
    modelName = model;

    if (options.showWorkingDirectory ?? true) {
      logInfo(`Working in: ${process.cwd()}`);
    }

    let response = await withStatus("thinking", () =>
      client.responses.create({
        model,
        instructions: [
          "You are Pie, a coding-agent CLI.",
          "Use tools when you need accurate project file information.",
          "Do not guess file contents. Use read_file when exact code matters.",
          "Use run_command for checks like tests, builds, linting, and typechecking, but only when needed.",
          "Use apply_patch for small targeted edits, but only after reading the file first.",
          "Never try to read or edit secret files like .env files.",
          "Use git_status and git_diff when the user asks what changed, asks for a review, or asks about current work.",
          "Use git_commit only when the user explicitly asks to commit changes.",
          "Before git_commit, inspect git_status and git_diff so the commit message is accurate.",
        ].join("\n"),
        input: prompt,
        tools,
      }),
    );

    for (let step = 0; step < 5; step++) {
      const toolCalls = response.output.filter(
        (item) => item.type === "function_call",
      );

      if (toolCalls.length === 0) {
        console.log(
          formatAnswer(response.output_text, {
            model: modelName,
            durationMs: Date.now() - startedAt,
            toolCalls: toolCallCount,
          }),
        );
        return;
      }

      toolCallCount += toolCalls.length;
      const toolLabels = toolCalls.map((toolCall) =>
        describeToolCall(toolCall.name, toolCall.arguments),
      );

      const toolOutputs = await Promise.all(
        toolCalls.map(async (toolCall) => {
          try {
            const result = await runTool(toolCall.name, toolCall.arguments);

            return {
              type: "function_call_output" as const,
              call_id: toolCall.call_id,
              output: JSON.stringify(result),
            };
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);

            logWarning(
              `${describeToolCall(toolCall.name, toolCall.arguments)} failed`,
            );

            return {
              type: "function_call_output" as const,
              call_id: toolCall.call_id,
              output: JSON.stringify({
                ok: false,
                error: message,
              }),
            };
          }
        }),
      );
      console.log(formatActivity(toolLabels));

      response = await withStatus("thinking with tool results", () =>
        client.responses.create({
          model,
          previous_response_id: response.id,
          input: toolOutputs,
          tools,
        }),
      );
    }

    console.log(
      formatAnswer(response.output_text, {
        model: modelName,
        durationMs: Date.now() - startedAt,
        toolCalls: toolCallCount,
      }),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    logError("Pie failed");
    console.error(message);
    process.exitCode = 1;
  }
}
