import {readFile, readdir, writeFile} from "node:fs/promises"
import path from "node:path"
import { readTranscript, type PieSessions } from "../session-store"
import { readSessionChanges } from "../change-ledger"

async function getNextCachePromptPath(session: PieSessions) {
    const entries= await readdir(session.sessionDir)
    const existing = entries.filter((entry) =>
        /^cache-prompt-\d+\.txt$/.test(entry),
    );

    const nextNumber= existing.length + 1
    const padded= String(nextNumber).padStart(3, "0")
    return path.join(session.sessionDir, `cache-prompt-${padded}.txt`)
}

export async function writeCachePrompt(options: {session:PieSessions, content: string}) {
    const filePath= await getNextCachePromptPath(options.session)
    await writeFile(filePath, options.content, "utf8")

    return path.relative(options.session.rootDir, filePath)
}

async function formatTranscriptForCache(session:PieSessions){
    const transcript= await readTranscript(session)
    if(transcript.length === 0) {
        return "no transcript recorded"
    }
    
    return transcript
    .slice(-20)
    .map((entry)=> {
        const speaker=  entry.type === "user" ? "User" : "Assistant";
        return `${speaker}: ${entry.text}`;
    }).join("\n")
}

async function formatChangesForCache(session: PieSessions){
    const changes= await readSessionChanges(session)
    if(changes.length === 0) {
        return "no changes recorded"
    }

    return changes
    .slice(-25)
    .map((change)=> {
        return `- ${change.file}: ${change.action} via ${change.tool} — ${change.summary}`;
    }).join("\n")
}

export async function buildCachePromptContent(option: {session:PieSessions, objective?:string}){
    const transcript= await formatTranscriptForCache(option.session)
    const changes= await formatChangesForCache(option.session)
    const previousCachePrompt = await readLatestCachePrompt(option.session);

    return [
        "# Pie Cache Prompt",
        "",
        "## Objective",
        option.objective ?? "Continue the current Pie coding session.",
        "",
        "## Session",
        `- id: ${option.session.id}`,
        `- generated: ${new Date().toISOString()}`,
        "",
        "## Previous cache prompt",
        previousCachePrompt
            ? [
                `Source: ${previousCachePrompt.path}`,
                "",
                truncateText(previousCachePrompt.content, 8_000),].join("\n")
            : "No previous cache prompt.",
        "",
        "## Recent transcript",
        transcript,
        "",
        "## Recent changes",
        changes,
        "",
        "## Instructions",
        "Use this as compressed context for continuing the session.",
    ].join("\n");
}

export async function readLatestCachePrompt(session: PieSessions){
    const entries= await readdir(session.sessionDir)
    const cachePrompts = entries.filter((entry) => /^cache-prompt-\d+\.txt$/.test(entry)).sort();
    const latest= cachePrompts.at(-1)
    if(!latest){
        return undefined
    }

    const filePath= path.join(session.sessionDir, latest)
    const content= await readFile(filePath, "utf8")
    return {
        path: path.relative(session.rootDir, filePath),
        content,
    };
}

function truncateText(text:string, maxCharacters: number){
    if(text.length <= maxCharacters) {
        return text
    }

    return [
        text.slice(0, maxCharacters),
        "",
        `[Previous cache prompt truncated after ${maxCharacters} characters]`,
    ].join("\n");
}
