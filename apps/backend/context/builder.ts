import type { PieSessions } from "../session-store";
import { readTranscript } from "../session-store";
import { readSessionChanges } from "../change-ledger";

type BuildContextOption= {
    prompt: string,
    session?: PieSessions
}

export type BuiltContext = {
  text: string;
  estimatedCharacters: number;
  estimatedTokens: number;
  contextLimit: number;
  estimatedPercent: number;
  included: string[]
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
    const included = ["current_task", "session_id", "recent_transcript", "recent_changes"];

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