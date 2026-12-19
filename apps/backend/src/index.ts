#!/usr/bin/env bun

import { Command } from "commander";
import { runAgent } from "./agent";
import { runSession } from "./session";
import { confirmAction } from "./tools/approval";

const program = new Command();

program
  .name("shikhar_code")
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
  .argument("[prompt...]", "What you want Pie to do")
  .action(async (promptParts: string[] = []) => {
    const prompt = promptParts.join(" ").trim();

    if (!prompt) {
      await runSession();
      return;
    }

    await runAgent(prompt);
  });

program.parse();
