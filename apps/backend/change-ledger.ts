import {createHash} from "node:crypto"
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { PieSessions } from "./session-store";

export function hashContent(content: string) {
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}

export type fileChangeAction= "create" | "edit" | "delete"

export type fileChangedRecord= {
    type: "file_changed";
    id: string;
    file: string;
    action: fileChangeAction;
    tool: string;
    summary: string;
    beforeHash?: string;
    afterHash?: string;
    patchPath?: string;
    time: string
}

type CreateFileChangeRecordOptions = {
  id: string;
  file: string;
  action: fileChangeAction;
  tool: string;
  summary: string;
  beforeContent?: string;
  afterContent?: string;
  patchPath?: string;
  time?: string;
};

export function createFileChangeRecord(options: CreateFileChangeRecordOptions): fileChangedRecord{
    return {
        type: "file_changed",
        id: options.id,
        file:options.file,
        action:options.action,
        tool:options.tool,
        summary:options.summary,
        beforeHash: typeof options.beforeContent === "string" ? hashContent(options.beforeContent) : undefined,
        afterHash: typeof options.afterContent === "string" ? hashContent(options.afterContent) : undefined,
        time: options.time ?? new Date().toISOString()
    }
}

export async function savePatchEvidence(options: {sessions:PieSessions, changeId: string, patchText:string}) {
    const patchPath= path.join(options.sessions.patchesDir, `${options.changeId}.patch`)
    await writeFile(patchPath, options.patchText, "utf-8")
    return path.relative(options.sessions.rootDir, patchPath)
}

function prefixLines(prefix: string, text: string) {
    if (text.length === 0) {
        return [`${prefix}`];
    }

    return text.split("\n").map((line) => `${prefix}${line}`);
}

export function createDiffStylePatch(options: {
    file: string;
    beforeContent?: string;
    afterContent?: string;
}) {
    return [
        `--- a/${options.file}`,
        `+++ b/${options.file}`,
        "@@",
        ...prefixLines("-", options.beforeContent ?? "[file did not exist]"),
        ...prefixLines("+", options.afterContent ?? "[file deleted]"),
        "",
    ].join("\n");
}

export function createExactReplacementPatch(options: {file:string, oldText:string, newText:string}) {
    return createDiffStylePatch({
        file: options.file,
        beforeContent: options.oldText,
        afterContent: options.newText,
    });
}
