#!/usr/bin/env bun

import { Command } from "commander";
import OpenAI from "openai";
import { listFiles, readFileSafe } from "./tools/files";
import { confirmAction } from "./tools/approval";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const cliFilePath = realpathSync(fileURLToPath(import.meta.url));
const cliDir = path.dirname(cliFilePath);

function loadEnvFile(filePath: string) {
  if (!existsSync(filePath)) {
    return;
  }

  const content = readFileSync(filePath, "utf8");

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const normalizedLine = line.startsWith("export ")
      ? line.slice("export ".length).trim()
      : line;
    const equalsIndex = normalizedLine.indexOf("=");

    if (equalsIndex === -1) {
      continue;
    }

    const key = normalizedLine.slice(0, equalsIndex).trim();

    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }

    if (process.env[key] !== undefined) {
      continue;
    }

    let value = normalizedLine.slice(equalsIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    process.env[key] = value;
  }
}

loadEnvFile(path.join(cliDir, ".env"));

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function createClientAndModel() {
  const azureEndpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const azureApiKey = process.env.AZURE_OPENAI_API_KEY;
  const azureDeployment = process.env.AZURE_OPENAI_DEPLOYMENT;

  if (azureEndpoint || azureApiKey || azureDeployment) {
    const endpoint = requireEnv("AZURE_OPENAI_ENDPOINT").replace(/\/+$/, "");
    const apiKey = requireEnv("AZURE_OPENAI_API_KEY");
    const deployment = requireEnv("AZURE_OPENAI_DEPLOYMENT");

    return {
      client: new OpenAI({
        baseURL: endpoint.endsWith("/openai/v1")
          ? `${endpoint}/`
          : `${endpoint}/openai/v1/`,
        apiKey,
      }),
      model: deployment,
    };
  }

  return {
    client: new OpenAI(),
    model: process.env.PIE_MODEL ?? "gpt-5.5",
  };
}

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

  return {
    ok: false,
    error: `Unknown tool: ${name}`,
  };
}

program
  .name("pie")
  .description("A learning-focused AI coding agent")
  .version("0.1.0")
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
          "Never try to read secret files like .env files.",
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
program.parse();
