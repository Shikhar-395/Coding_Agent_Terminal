import { appendEvent, appendTranscript, createPieSession } from "./session-store";
import { createClientAndModel } from "./auth";
import { listFiles, readFileSafe, writeFileSafe } from "./tools/files";
import { runCommandWithApproval } from "./tools/commands";
import { applyPatchWithApproval } from "./tools/patches";
import {commitChangesWithApproval, getGitDiff, getGitStatus} from "./tools/git";
import {describeToolCall, formatActivity, formatAnswer, logError, logInfo, logWarning, type ActivityItem, withStatus,} from "./ui";
import type { PieSessions } from "./session-store";
import { readSessionChanges } from "./change-ledger";
import { buildContext, isContextPressureHigh } from "./context/builder";
import { readMemory, rememberMemoryWithApproval } from "./context/memory-store";

type RunAgentOptions = {
  showWorkingDirectory?: boolean;
  session?: PieSessions
};

const maxToolRounds = 12;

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
  {
    type: "function" as const,
    name: "write_file",
    description:
      "Create or overwrite a project file with exact content after human approval.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Relative file path from the current working directory.",
        },
        content: {
          type: "string",
          description: "full file content to write",
        },
      },
      required: ["path", "content"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "session_changes",
    description: "Read the files changed in the current Pie session from changes.jsonl.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false
    },
    strict: true
  },
  {
    type: "function" as const,
    name: "read_memory",
    description: "Read long-term Pie memory. Use when the user asks about preferences, decisions, or project memory.",
    parameters: {
      type: "object",
      properties: {
        file: {
          type: "string",
          enum: ["preferences", "decisions", "project"],
          description: "Which memory file to read.",
        },
      },
      required: ["file"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "remember_memory",
    description:
      "Save long-term Pie memory after explicit human approval. Use only when the user asks Pie to remember a preference, decision, or project fact.",
    parameters: {
      type: "object",
      properties: {
        file: {
          type: "string",
          enum: ["preferences", "decisions", "project"],
          description: "Which memory file to append to.",
        },
        text: {
          type: "string",
          description: "The memory text to save.",
        },
      },
      required: ["file", "text"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "subagent_task",
    description: "Plan a read only subagent task. Currently returns a not implemented response.",
    parameters: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "The task the subagent should perform.",
        },
        purpose: {
          type: "string",
          enum: ["research", "review", "verify"],
          description: "The type of read only subagent task.",
        },
      },
      required: ["task", "purpose"],
      additionalProperties: false,
    },
    strict: true,
  }
];

async function runTool(name: string, rawArgument: string, session?: PieSessions) {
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
      session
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

  if (name === "write_file") {
    return writeFileSafe(args.path, args.content, {
      rootDir: process.cwd(),
      session
    });
  }

  if(name === "session_changes"){
    if(!session){
      return{
        ok: false,
        error: "No active session is available."
      }
    }

    const changes= await readSessionChanges(session)

    return {
      ok: true,
      changes
    }
  }

  
  if(name === "read_memory"){
    const file= args.file
    if(file !== "prefreneces" && file !== "project" && file !== "decisions"){
      return {
        ok: false,
        error: "Invalid memory file "
      }
    } 
    const content = await readMemory(file, process.cwd())
    return {
      ok: true,
      file,
      content
    }
  }
  
  if(name === "remember_memory"){
    const file= args.file    
    if(file !== "prefreneces" && file !== "project" && file !== "decisions"){
      return {
        ok: false,
        error: "Invalid memory file "
      }
    }  
    const result = await rememberMemoryWithApproval({
      file,
      text: String(args.text ?? ""),
      rootDir: process.cwd()
    })

    if(session) {
      await appendEvent(session,{
        type: "memory_write",
        file,
        ok: 
          typeof result === "object" &&
          result !== null &&
          "ok" in result
            ? (result as { ok?: unknown }).ok
            : true,
        denied:
          typeof result === "object" &&
          result !== null &&
          "denied" in result
            ? (result as { denied?: unknown }).denied
          : false,
      })
    }
  }

  if (name === "subagent_task") {
    return {
      ok: false,
      implemented: false,
      message: "Subagents are not implemented yet. Continue using local tools.",
    };
  }

  return {
    ok: false,
    error: `Unknown tool: ${name}`,
  };
}

function getToolStatus(result: unknown): ActivityItem["status"] {
  if (!result || typeof result !== "object") {
    return "success";
  }

  const record = result as Record<string, unknown>;

  if (record.denied === true) {
    return "denied";
  }

  if (record.ok === false) {
    return "failed";
  }

  return "success";
}

export async function runAgent(prompt: string, options: RunAgentOptions = {}) {
  const startedAt = Date.now();
  let modelName = "unknown";
  let toolCallCount = 0;

  const session =options.session ?? ( await createPieSession({rootDir: process.cwd()}))

  await appendTranscript(session, {
    type: "user",
    text: prompt
  })

  try {
    const { client, model } = createClientAndModel();
    modelName = model;

    if (options.showWorkingDirectory ?? true) {
      logInfo(`Working in: ${process.cwd()}`);
    }

    const context= await buildContext({prompt, session})

    await appendEvent(session, {
      type: "context_built",
      estimatedCharacters: context.estimatedCharacters,
      estimatedTokens: context.estimatedTokens,
      contextLimit: context.contextLimit,
      estimatedPercent: context.estimatedPercent,
      included: context.included,
    });
    
    if(isContextPressureHigh(context)){
      await appendEvent(session,{
        type: "context_pressure",
        estimatedPercent: context.estimatedPercent,
        estimatedToken: context.estimatedTokens,
        contextLimit: context.contextLimit,
        action: "needs_cache_prompt"
      })
      logWarning(`Context is ${context.estimatedPercent}% full. Run /compact to create a cache prompt.`,);
    }

    let response = await withStatus("thinking", () =>
      client.responses.create({
        model,
        instructions: [
          "You are Pie, a coding-agent CLI.",
          "The input may include a Pie Context section. Use it as background, but prioritize the User Request.",
          "Use tools when you need accurate project file information.",
          "Do not guess file contents. Use read_file when exact code matters.",
          "Use run_command for checks like tests, builds, linting, and typechecking, but only when needed.",
          "Use apply_patch for small targeted edits, but only after reading the file first.",
          "Never try to read or edit secret files like .env files.",
          "Use git_status and git_diff when the user asks what changed, asks for a review, or asks about current work.",
          "Use git_commit only when the user explicitly asks to commit changes.",
          "Before git_commit, inspect git_status and git_diff so the commit message is accurate.",
          "Use write_file to create new files. Do not create files with heredoc shell commands.",
          "If write_file is denied or fails, stop and explain the issue. Do not fall back to run_command to write files.",
          "Use run_command only for commands like installing dependencies, running tests, builds, or starting scripts.",
          "Use read_memory when the user asks what Pie remembers about preferences, decisions, or the project.",
          "Use remember_memory only when the user explicitly asks Pie to remember something for future sessions.",
          "Never save memory silently; remember_memory requires approval.",
        ].join("\n"),
        input: [
          context.text,
          "",
          "# User Request",
          prompt,
        ].join("\n"),
        tools,
      }),
    );

    for (let step = 0; step < maxToolRounds; step++) {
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
      const toolResults: Array<{
        activity: ActivityItem;
        output: {
          type: "function_call_output";
          call_id: string;
          output: string;
        };
      }> = [];
      let skipRemainingTools = false;

      for (const toolCall of toolCalls) {
        
        let toolArgs: unknown= {}
        try{
          toolArgs= JSON.parse(toolCall.arguments || "{}")
        } catch {
          toolArgs= {raw:toolCall.arguments}
        }
        await appendEvent(session, {
          type: "tool_call",
          tool: toolCall.name,
          args: toolArgs
        })

        const label = describeToolCall(toolCall.name, toolCall.arguments);

        if (skipRemainingTools) {
          toolResults.push({
            activity: {
              label,
              status: "denied",
            },
            output: {
              type: "function_call_output" as const,
              call_id: toolCall.call_id,
              output: JSON.stringify({
                ok: false,
                denied: true,
                reason: "Skipped because a previous tool approval was denied.",
              }),
            },
          });
          continue;
        }

        try {
          const result = await runTool(toolCall.name, toolCall.arguments, session);
          
          await appendEvent(session,{
            type: "tool_results",
            tool: toolCall.name,
            ok: typeof result === "object" ? (result as {ok?: unknown}).ok : true
          })

          const status = getToolStatus(result);
          const activity: ActivityItem = {
            label,
            status,
          };

          if (status === "denied") {
            skipRemainingTools = true;
          }

          toolResults.push({
            activity,
            output: {
              type: "function_call_output" as const,
              call_id: toolCall.call_id,
              output: JSON.stringify(result),
            },
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logWarning(`${label} failed`);

          toolResults.push({
            activity: {
              label,
              status: "failed",
            } satisfies ActivityItem,
            output: {
              type: "function_call_output" as const,
              call_id: toolCall.call_id,
              output: JSON.stringify({
                ok: false,
                error: message,
              }),
            },
          });

          await appendEvent(session,{
            type: "tool_results",
            tool: toolCall.name,
            ok: false,
            error: message
          })
          
        }
      }
      console.log(formatActivity(toolResults.map((result) => result.activity)));

      response = await withStatus("thinking with tool results", () =>
        client.responses.create({
          model,
          previous_response_id: response.id,
          input: toolResults.map((result) => result.output),
          tools,
        }),
      );
    }

    const pendingToolCalls = response.output.filter(
      (item) => item.type === "function_call",
    );

    if (pendingToolCalls.length > 0) {
      console.log(
        formatAnswer(
          `Stopped after ${maxToolRounds} tool rounds. The last response still requested ${pendingToolCalls.length} more tool call${
            pendingToolCalls.length === 1 ? "" : "s"
          }. Please ask Pie to continue.`,
          {
            model: modelName,
            durationMs: Date.now() - startedAt,
            toolCalls: toolCallCount,
          },
        ),
      );
      return;
    }
    
    await appendTranscript(session, {
      type: "assistant",
      text: response.output_text,
    });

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
