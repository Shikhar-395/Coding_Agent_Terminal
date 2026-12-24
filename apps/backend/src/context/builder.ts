import type { PieSessions } from "../session-store";
import { readTranscript } from "../session-store";
import { readSessionChanges } from "../change-ledger";
import { readLatestCachePrompt } from "./cache-prompt";
import { readMemory } from "./memory-store";

type BuildContextOption= {
    prompt: string,
    session?: PieSessions
}

export type BuiltContext = {
  text: string;
  estimatedCharacters: number;
  estimatedTokens: number;
  memoryCharacters: number;
  memoryEstimatedTokens: number;
  contextLimit: number;
  estimatedPercent: number;
  included: string[]
  cachePromptPath?: string;
};

function getContextLimit() {
  return Number(process.env.PIE_CONTEXT_WINDOW ?? 128_000);
}

async function formatRecentChanges(session?:PieSessions) {
    if(!session){
        return "no active session"
    }
    const changes= await readSessionChanges(session)

    if(changes.length === 0) {
        return "no file change recorded"
    }

    return changes
    .slice(-10)
    .map((change) =>{
        return `- ${change.file}: ${change.action} via ${change.tool} — ${change.summary}`;
    }).join("\n")
}

export async function buildContext(options: BuildContextOption): Promise<BuiltContext> {
    const recentChanges = await formatRecentChanges(options.session);
    const recentTranscript = await formatRecentTranscript(options.session);
    const included = ["current_task", "session_id", "recent_transcript", "recent_changes", "cache_prompt", "memory"];
    const latestCachePrompt = await formatLatestCachePrompt(options.session);
    const cachePromptPath = await getLatestCachePromptPath(options.session);
    const memory = await formatMemory()
    const memoryCharacters = memory.length;
    const memoryEstimatedTokens = Math.ceil(memoryCharacters / 4);

    const text = [
        "# Pie Context",
            "",
        "## Current task",
            options.prompt,
        "",
        "## Session",
            options.session ? `- session id: ${options.session.id}` : "- no active session",
        "",
        "## Recent transcript",
            recentTranscript,
        "",
        "## Recent changes",
            recentChanges,
        "",
        "## Cache prompt",
            latestCachePrompt,
        "",
        " ## cachePromptPath",
            cachePromptPath,
        "",
        "## Memory",
            memory,
        "",
    ].join("\n");

    const estimatedTokens = Math.ceil(text.length / 4);
    const contextLimit = getContextLimit();
    const estimatedPercent = Math.round((estimatedTokens / contextLimit) * 1000) / 10;

    return {
        text,
        estimatedCharacters: text.length,
        included,
        estimatedPercent,
        estimatedTokens,
        memoryCharacters,
        memoryEstimatedTokens,
        contextLimit
    };
}

async function formatRecentTranscript(session?:PieSessions){
    if(!session){
        return "no session active"
    }

    const transcript= await readTranscript(session)

    if(transcript.length === 0) {
        return "no transcript yet"
    }

    return transcript
    .slice(-6)
    .map((entry)=> {
        const speaker= entry.type === "user" ? "User": "Assistant"
        return `${speaker}: ${entry.text}`
    }).join("\n")

}

export function isContextPressureHigh(context: BuiltContext){
    return context.estimatedPercent >=80
}

export function getMemoryContextPercent(context: BuiltContext) {
    if (context.estimatedTokens === 0) {
        return 0;
    }

    return Math.round((context.memoryEstimatedTokens / context.estimatedTokens) * 1000) / 10;
}

export function isMemoryContextHigh(context: BuiltContext) {
    return getMemoryContextPercent(context) >= 25;
}

async function formatLatestCachePrompt(session?: PieSessions){
    if(!session){
        return "no actice session"
    }

    const cachePrompt= await readLatestCachePrompt(session)
    if(!cachePrompt){
        return "no cache prompt created yet"
    }

    return [
        `Source: ${cachePrompt.path}`,
        "",
        cachePrompt.content,
    ].join("\n");
}

export async function formatMemory(rootDir= process.cwd()){
    const [preferences, decisions, project]= await Promise.all([
        readMemory("preferences", rootDir),
        readMemory("decisions", rootDir),
        readMemory("project", rootDir)

    ])
        return [
            "### Preferences",
            lastLines(preferences, 20) || "No preferences recorded.",
            "",
            "### Decisions",
            lastLines(decisions, 20) || "No decisions recorded.",
            "",
            "### Project",
            lastLines(project, 30) || "No project memory recorded.",
        ].join("\n");
}

function lastLines(content: string, count: number) {
    const lines = content.trim().split("\n").filter(Boolean);

    if (lines.length === 0) {
        return "";
    }

    return lines.slice(-count).join("\n");
}


async function getLatestCachePromptPath(session?:PieSessions) {
    if(!session) {
        return undefined
    }

    const cachePrompt= await readLatestCachePrompt(session)

    return cachePrompt?.path
}