import { emitKeypressEvents } from "node:readline";
import { runAgent } from "./agent";
import { formatSessionHeader, formatSessionHelp, logError } from "./ui";
import { createPieSession, appendEvent } from "./session-store";
import { buildContext, formatMemory, getMemoryContextPercent, isMemoryContextHigh } from "./context/builder";
import type { PieSessions } from "./session-store";
import { buildCachePromptContent, writeCachePrompt } from "./context/cache-prompt";
import { readMemory, appendMemory, type MemoryFile } from "./context/memory-store";

const exitCommands = new Set(["/exit", "/quit", "/q", "exit", "quit"]);
const promptLabel = "pie › ";

type Keypress = {
  name?: string;
  ctrl?: boolean;
  meta?: boolean;
  sequence?: string;
};

type SlashCommand = {
  name: string;
  description: string;
  aliases?: string[];
};

const slashCommands: SlashCommand[] = [       // for suggestion cli to user 
  {
    name: "/help",
    description: "Show available commands",
  },
  {
    name: "/status",
    description: "Show cwd and session info",
  },
  {
    name: "/context",
    description: "Show current context sources",
  },
  {
    name: "/memory-context",
    description: "Show memory included in model context",
  },
  {
    name: "/remember",
    description: "store the long term memory"
  },
  {
    name: "/memory",                              // shows the long term memory of pie
    description: "show long term memory"
  },
  {
    name: "/clear",
    description: "Clear the terminal",
  },
  {
    name: "/exit",
    description: "Leave Pie",
    aliases: ["/quit", "/q"],
  },
];

function visibleSlashCommands(input: string) {
  const query = input.toLowerCase();

  if (!query.startsWith("/")) {
    return [];
  }

  if (query === "/") {
    return slashCommands;
  }

  return slashCommands.filter((command) => {
    const names = [command.name, ...(command.aliases ?? [])];

    return names.some((name) => name.startsWith(query));
  });
}

function formatSlashSuggestions(input: string) {
  const commands = visibleSlashCommands(input);

  if (!input.startsWith("/")) {
    return [];
  }

  if (commands.length === 0) {
    return [
      "╭─ commands",
      "│ No matching command",
      "╰─ keep typing or use /help",
    ];
  }

  return [
    "╭─ commands",
    ...commands.map((command) => {
      const names = [command.name, ...(command.aliases ?? [])].join(", ");
      return `│ ${names.padEnd(14)} ${command.description}`;
    }),
    "╰─ type to filter • enter to run",
  ];
}

function formatSessionStatus(sessionId:string) {
  return [
    "",
    "╭─ status",
    `│ cwd ${process.cwd()}`,
    `│ session ${sessionId}`,
    "│ mode interactive",
    "╰────────────────────────────",
  ].join("\n");
}

async function compactSession(session:PieSessions){
  const content= await buildCachePromptContent({
    session,
    objective: "Continue the current Pie coding session."
  })

  const path= await writeCachePrompt({
    session,
    content
  })

  await appendEvent(session,{
    type: "compaction",
    cachePromptPath: path,
    strategy: "cache_prompt_plus_recent_transcript",
    keepRecentMessages: 6,
  })

  return [
    "",
    "╭─ compact",
    `│ wrote ${path}`,
    "│ strategy cache_prompt_plus_recent_transcript",
    "│ kept recent messages 6",
    "╰────────────────────────────",
  ].join("\n");
}

async function formatContextStatus(session:PieSessions){
  const context= await buildContext({prompt:"Context status check", session})
  const memoryPercent = getMemoryContextPercent(context);
  const memoryWarning = isMemoryContextHigh(context)
    ? "│ memory warning memory is large; consider pruning memory"
    : "│ memory warning none";

  return [
    "",
    "╭─ context",
    `│ included ${context.included.join(", ")}`,
    `│ cache prompt ${context.cachePromptPath ?? "none"}`,
    `│ characters ${context.estimatedCharacters}`,
    `│ estimated tokens ${context.estimatedTokens}`,
    `│ memory characters ${context.memoryCharacters}`,
    `│ memory estimated tokens ${context.memoryEstimatedTokens}`,
    `│ memory share ${memoryPercent}%`,
    `│ context usage ${context.estimatedPercent}% of ${context.contextLimit}`,
    memoryWarning,
    "╰────────────────────────────",
  ].join("\n");
}

async function formatMemoryStatus() {
  const rootDir= process.cwd()
  const [preferences, decisions, project]= await Promise.all([
    readMemory("preferences", rootDir),
    readMemory("decisions", rootDir),
    readMemory("project", rootDir)
  ])
  return [
    "",
    "╭─ memory",
    "│ preferences",
    ...formatMemoryLines(preferences),
    "│",
    "│ decisions",
    ...formatMemoryLines(decisions),
    "│",
    "│ project",
    ...formatMemoryLines(project),
    "╰────────────────────────────",
  ].join("\n");
}

function formatMemoryLines(content: string){
  const trimmed= content.trim()
  if(!trimmed){
    return [" | empty"]
  }
  return trimmed
    .split("\n")
    .slice(-8)
    .map((line) => `│   ${line}`);
}

function parseRememberCommand(input: string){
  const [,file, ...textParts]= input.split(" ")
  const text= textParts.join(" ").trim()
  if(file !== "preferences" && file !== "decisions" && file !== "project"){
    return {
      ok: false as const,
      error:"Usage: /remember preferences|decisions|project <text>",
    }
  }

  if (!text) {
    return {
      ok: false as const,
      error:
        "Usage: /remember preferences|decisions|project <text>",
    };
  }

  return {
    ok: true as const,
    file: file as MemoryFile,
    text,
  }
}

function readPrompt() {
  return new Promise<string>((resolve) => {
    const input = process.stdin;
    const output = process.stdout;
    const wasRaw = input.isRaw;

    let line = "";
    let cursor = 0;
    let renderedSuggestionLines = 0;
    let closed = false;

    function clearRendered() {
      output.write("\r\x1b[2K");

      for (let index = 0; index < renderedSuggestionLines; index += 1) {
        output.write("\x1b[1B\r\x1b[2K");
      }

      if (renderedSuggestionLines > 0) {
        output.write(`\x1b[${renderedSuggestionLines}A`);
      }

      output.write("\r");
    }

    function render() {
      clearRendered();

      const suggestions = formatSlashSuggestions(line);
      output.write(`${promptLabel}${line}`);

      if (suggestions.length > 0) {
        output.write(`\n${suggestions.join("\n")}`);
        output.write(`\x1b[${suggestions.length}A`);
      }

      output.write(`\r\x1b[${promptLabel.length + cursor + 1}G`);
      renderedSuggestionLines = suggestions.length;
    }

    function close(value: string) {
      if (closed) {
        return;
      }

      closed = true;
      clearRendered();
      output.write(`${promptLabel}${line}\n`);
      input.off("keypress", onKeypress);
      input.setRawMode?.(wasRaw);
      input.pause();
      resolve(value);
    }

    function onKeypress(char: string, key: Keypress = {}) {
      if (key.ctrl && key.name === "c") {
        close("exit");
        return;
      }

      if (key.ctrl && key.name === "d" && line.length === 0) {
        close("exit");
        return;
      }

      if (key.name === "return" || key.name === "enter") {
        close(line.trim());
        return;
      }

      if (key.name === "backspace") {
        if (cursor > 0) {
          line = line.slice(0, cursor - 1) + line.slice(cursor);
          cursor -= 1;
          render();
        }

        return;
      }

      if (key.name === "delete") {
        if (cursor < line.length) {
          line = line.slice(0, cursor) + line.slice(cursor + 1);
          render();
        }

        return;
      }

      if (key.name === "left") {
        cursor = Math.max(cursor - 1, 0);
        render();
        return;
      }

      if (key.name === "right") {
        cursor = Math.min(cursor + 1, line.length);
        render();
        return;
      }

      if (key.name === "home" || (key.ctrl && key.name === "a")) {
        cursor = 0;
        render();
        return;
      }

      if (key.name === "end" || (key.ctrl && key.name === "e")) {
        cursor = line.length;
        render();
        return;
      }

      if (key.ctrl && key.name === "u") {
        line = "";
        cursor = 0;
        render();
        return;
      }

      if (!char || key.ctrl || key.meta) {
        return;
      }

      line = line.slice(0, cursor) + char + line.slice(cursor);
      cursor += char.length;
      render();
    }

    emitKeypressEvents(input);
    input.setRawMode?.(true);
    input.resume();
    input.on("keypress", onKeypress);
    render();
  });
}

export async function runSession() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    logError("Pie session requires an interactive terminal.");
    process.exitCode = 1;
    return;
  }

  console.log(formatSessionHeader(process.cwd()));

  const session= await createPieSession({rootDir: process.cwd()})

  while (true) {
    const input = await readPrompt();
    const command = input.toLowerCase();

    if (!input) {
      continue;
    }

    if (exitCommands.has(command)) {
      console.log("Leaving Pie.");
      break;
    }

    if (command === "/" || command === "/help") {
      console.log(formatSessionHelp());
      continue;
    }

    if (command === "/status") {
      console.log(formatSessionStatus(session.id));
      continue;
    }

    if (command === "/context") {
      console.log(await formatContextStatus(session));
      continue;
    }

    if (command === "/memory-context") {
      const memory = await formatMemory(process.cwd());

      console.log([
        "",
        "╭─ memory context",
        ...memory.split("\n").map((line) => `│ ${line}`),
        "╰────────────────────────────",
      ].join("\n"));

      continue;
    }

    if (command === "/clear") {
      console.clear();
      console.log(formatSessionHeader(process.cwd()));
      continue;
    }

    if(command === "/compact") {
      console.log(await compactSession(session));
      continue;
    }

    if(command === "/memory") {
      console.log(await formatMemoryStatus())
      continue
    }

    if(command.startsWith("/remember")){
      const parsed= parseRememberCommand(input)
      if(!parsed.ok){
        console.log(parsed.error)
        continue
      }

      await appendMemory(parsed.file, parsed.text, process.cwd())
      console.log([
        "",
        "╭─ memory",
        `│ saved to ${parsed.file}`,
        "╰────────────────────────────",
      ].join("\n"));

      continue
    }

    if (command.startsWith("/")) {
      console.log(`Unknown command: ${input}`);
      console.log("Type / to list commands.");
      continue;
    }

    await runAgent(input, {
      showWorkingDirectory: false,
      session
    });
  }
}
