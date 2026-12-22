import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { confirmAction } from "../tools/approval";

export type MemoryFile = "preferences" | "decisions" | "project";

type RememberMemoryOptions = {
  file: MemoryFile;
  text: string;
  rootDir?: string;
  confirm?: typeof confirmAction;
};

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

export async function rememberMemoryWithApproval(options:RememberMemoryOptions){
    const confirm= options.confirm ?? confirmAction
    const rootDir= options.rootDir ?? process.cwd()

    const approved= await confirm({
        title: "Pie wants to remember something",
         details: [
            `Memory file: ${options.file}`,
            "",
            "Memory:",
            "```",
            options.text,
            "```",
        ].join("\n"),
    })

    if(!approved){
        return {
            ok: false,
            denied: true,
            reason : "User denied memory write"
        }
    }

    await appendMemory(options.file, options.text, rootDir)
    return {
        ok: true,
        file: options.file,
        message: "Memory saved ."
    }
}