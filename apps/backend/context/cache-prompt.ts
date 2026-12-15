import {readdir, writeFile} from "node:fs/promises"
import path from "node:path"
import type { PieSessions } from "../session-store"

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