import { appendFile, mkdir, writeFile, readFile} from "node:fs/promises";
import path from "node:path"

type CreatePieSessionOptions= {
    rootDir? : string,
    id?: string
}

type JsonRecord= Record<string, unknown>

export type PieSessions= {
    id: string;
    rootDir: string;
    sessionDir: string;
    transcriptPath: string;
    eventsPath: string;
    changesPath: string;
    patchesDir: string;
}

function createSessionId() {
    const timestamp= new Date()
    .toISOString()
    .replaceAll("_", "")
    .replaceAll(":", "")
    .replace(".", "")
    .replace("Z", "")

    const suffix= Math.random().toString(36).slice(2,8)

    return `ses_${timestamp}_${suffix}`
}

export function getSessionPath(rootDir: string, id:string): PieSessions {
    const sessionDir= path.join(rootDir, ".pie", "sessions", id)

    return {
        id,
        rootDir,
        sessionDir,
        transcriptPath: path.join(sessionDir, "transcript.jsonl"),
        eventsPath: path.join(sessionDir, "events.jsonl"),
        changesPath: path.join(sessionDir, "changes.jsonl"),
        patchesDir: path.join(sessionDir, "patches"),
    };
}

async function ensureJsonlFile(filePath: string){
    await writeFile(filePath, "", {
        flag: "a"
    })
}


export async function createPieSession(options: CreatePieSessionOptions= {}) {
    const rootDir= path.resolve(options.rootDir ?? process.cwd())
    const id= options.id ?? createSessionId()
    const session= getSessionPath(rootDir, id)

    await mkdir(session.patchesDir, {
        recursive:true
    })

    await ensureJsonlFile(session.transcriptPath)
    await ensureJsonlFile(session.eventsPath)
    await ensureJsonlFile(session.changesPath)

    return session
}

async function appendJsonLine(filePath: string, record: JsonRecord){
    const line= JSON.stringify({
        ...record,
        time: typeof record.time === "string" ? record.time : new Date().toISOString()
    })

    await appendFile(filePath, `${line}\n`, "utf-8")
}

export async function appendTranscript(session: PieSessions, entry: {type: "user" | "assistant", text: string, time?: string}) {
    await appendJsonLine(session.transcriptPath, entry)
}

export async function appendEvent(session: PieSessions, event: JsonRecord) {
  await appendJsonLine(session.eventsPath, event);
}

export async function appendChange(session: PieSessions, change: JsonRecord) {
  await appendJsonLine(session.changesPath, change);
}

export async function readTranscript(session:PieSessions) {
    const content= await readFile(session.transcriptPath, "utf8")

    return content
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line)=> JSON.parse(line) as {
        type: "user" | "assistant";
        text: string;
        time: string
    })
}