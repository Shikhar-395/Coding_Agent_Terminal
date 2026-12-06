#!/usr/bin/env bun

import { Command } from "commander";
import { createClientAndModel } from "./auth";
import { listFiles, readFileSafe } from "./tools/files";
import { confirmAction } from "./tools/approval";
import { runCommadWithApproval } from "./tools/commads";
import { applyPathWithApproval } from "./tools/patches";
import { getGitStatus, getGitDiff, commitChangesWithApproval } from "./tools/git";

const program = new Command();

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
      required:[],
      additionalProperties: false,
    },
    strict:true
  },
  {
    type: "function" as const,
    name: "git_diff",
    description: "Show staged and unstaged git diffs for the current project.",
    parameters: {
      type:"object",
      properties: {},
      required: [],
      additionalProperties: false
    },
    strict: true
  },
  {
    type: "function" as const ,
    name: "git_commit",
    desciption: "Create a git commit for current changes after explicit human approval.",
    parameters: {
      type: "object",
      properties: {
        message: {
          type: "string",
          description: "Commit message to use.",
        }
      },
      required: ["message"],
      additionalProperties: false
    },
    strict: true
  }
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

  if (name === "run_command") {
    return runCommadWithApproval({
      command: args.command,
      cwd: process.cwd(),
    });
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
  if (name === "apply_patch") {
    return applyPathWithApproval({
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

program
  .name("pie")
  .description("A learning-focused coding agent CLI")
  .version("0.1.0");

program
  .command("approve-test")
  .description("Test Pie's approval prompt")
  .action(async () => {
    const approved = await confirmAction({
      title: "Pie wants to test approval",
      details: "This is only a test. No files or commands will be changed.",
    });

    console.log(approved ? "Approved" : "Denied");
  });

program
  .argument("<prompt>", "What you want Pie to do")
  .action(async (prompt: string) => {
    try {
      const { client, model } = createClientAndModel();

      let response = await client.responses.create({
        model,
        instructions: [
          "You are Pie, a coding-agent CLI.",
          "Use tools when you need accurate project file information.",
          "Do not guess file contents. Use read_file when exact code matters.",
          "Use run_command for checks like tests, builds, linting, and typechecking, but only when needed.",
          "Never try to read secret files like .env files.",
          "Use git_status and git_diff when the user asks what changed, asks for a review, or asks about current work.",
          "Use git_commit only when the user explicitly asks to commit changes.",
          "Before git_commit, inspect git_status and git_diff so the commit message is accurate.",
        ].join("\n"),
        input: prompt,
        tools,
      });

      for (let step = 0; step < 5; step++) {
        const toolCalls = response.output.filter(
          (item) => item.type === "function_call",
        );

        if (toolCalls.length === 0) {
          console.log(response.output_text);
          return;
        }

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

        response = await client.responses.create({
          model,
          previous_response_id: response.id,
          input: toolOutputs,
          tools,
        });
      }

      console.log(response.output_text);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      console.error("Pie failed:");
      console.error(message);
      process.exitCode = 1;
    }
  });

program.parse();
