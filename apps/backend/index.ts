#!/usr/bin/env bun

import { Command } from "commander";
import OpenAI from "openai";
import { listFiles, readFileSafe } from "./tools/files";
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

function findMentionedFiles(prompt: string, files: string[]) {
  const normalizedPrompt= prompt.toLowerCase()

  return files.filter((file)=> {
    const normalizedFile= file.toLowerCase()

    return (
      normalizedPrompt.includes(normalizedFile) || normalizedPrompt.includes(path.basename(normalizedFile))
    )
  })
}


const program = new Command();

program
  .name("pie")
  .description("A learning-focused AI coding agent")
  .version("0.1.0")
  .argument("<prompt>", "What you want Pie to do")
  .action(async (prompt: string) => {
    try {
      const files= await listFiles({
        rootDir: process.cwd()
      })

      const fileContext = files.map((file) => `- ${file}`).join("\n");
      const mentionedFile= findMentionedFiles(prompt, files)

      const fileContents= await Promise.all(
        mentionedFile.slice(0, 5).map(async(file) => {
          const content = await readFileSafe(file, {
            rootDir: process.cwd()
          })
          return [
            `File: ${file}`, "```", content, "```",
          ].join("\n")
        })
      )

      const fileContentContext = fileContents.length > 0 ? fileContents.join("\n\n") : "No file contents were provided.";

      const { client, model } = createClientAndModel();

      const response = await client.responses.create({
        model,
        instructions: [
          "You are Pie, a coding-agent CLI.",
          "You can currently see the user's project file list.",
          "Do not claim you read file contents unless file contents are provided.",
          "If the user asks for exact code details, say you need file-reading access first.",
        ].join("\n"),
        input: [
          `Current working directory: ${process.cwd()}`,
          "",
          "Project files:",
          fileContext,
          "",
          "Selected file contents:",
          fileContentContext,
          "User request:",
          prompt,
        ].join("\n"),
      });

      console.log(response.output_text);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      console.error("Pie failed:");
      console.error(message);
      process.exitCode = 1;
    }
  });

program.parse();
