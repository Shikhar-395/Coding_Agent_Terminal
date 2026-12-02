import {readdir} from "node:fs/promises"
import path from "node:path"

type ListFilesOptions= {
    rootDir?: string;
    maxFile?: number;
    maxDepths?: number;
}

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".turbo",
  ".next",
  "dist",
  "build",
  "coverage",
]);

const IGNORED_FILES = new Set([
  ".DS_Store",
  ".env",
  ".env.local",
  ".env.development.local",
  ".env.test.local",
  ".env.production.local",
]);

export async function listFiles(option: ListFilesOptions= {}) {
    const rootDir= option.rootDir ?? process.cwd()
    const maxDepths= option.maxDepths ?? 5
    const maxFile= option.maxFile ?? 20

    const files: string[]= []

    async function walk(currentDir: string, depth: number) {
        if(files.length >= maxFile) return
        if(depth > maxDepths) return

        const entries= await readdir(currentDir, {
            withFileTypes: true
        })

        entries.sort((a,b) => a.name.localeCompare(b.name))

        for(const entry of entries){
            if (files.length >= maxFile) return;

            if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) {
                continue;
            }

            if (entry.isFile() && IGNORED_FILES.has(entry.name)) {
                continue;
            }
            const fullPath= path.join(currentDir, entry.name)
            const relativePath= path.relative(rootDir, fullPath)
            
            if(entry.isDirectory()){
                await walk(fullPath, depth+1)
            }else if(entry.isFile()){
                files.push(relativePath)
            }
        }
    }
    await walk(rootDir, 0);

    return files;
}