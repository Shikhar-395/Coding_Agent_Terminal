import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type MemoryFile = "preferences" | "decisions" | "project";

const memoryFileNames: Record<MemoryFile, string> = {
  preferences: "preferences.md",
  decisions: "decisions.md",
  project: "project.md",
};

function getMemoryDir(rootDir: string) {
  return path.join(rootDir, ".pie", "memory");
}

function getMemoryPath(rootDir: string, file: MemoryFile) {
  return path.join(getMemoryDir(rootDir), memoryFileNames[file]);
}

export async function ensureMemoryFile(rootDir= process.cwd()){
    const memoryDir= getMemoryDir(rootDir)
    await mkdir(memoryDir, {recursive:true})

    for(const fileName of Object.values(memoryFileNames)){
        await writeFile(path.join(memoryDir, fileName), "", {
            flag: "a"
        })
    }
}

export async function readMemory(file:MemoryFile, rootDir= process.cwd()){
    await ensureMemoryFile(rootDir)
    return readFile(getMemoryPath(rootDir, file), "utf8")
}

export async function appendMemory(file:MemoryFile, text:string, rootDir= process.cwd()){
    await ensureMemoryFile(rootDir)

    const entry = [
        "",
        `## ${new Date().toISOString()}`,
        "",
        text.trim(),
        "",
    ].join("\n");

    await appendFile(getMemoryPath(rootDir, file), entry, "utf8");
}