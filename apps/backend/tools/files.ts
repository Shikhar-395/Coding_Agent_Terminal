import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { confirmAction } from "./approval";

type ListFilesOptions = {
  rootDir?: string;
  maxFiles?: number;
  maxDepth?: number;
};

type ReadFileOptions = {
  rootDir?: string;
  maxCharacters?: number;
};

type WriteFileOptions = {
  rootDir?: string;
  confirm?: typeof confirmAction;
  maxPreviewCharacters?: number;
};

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".turbo",
  ".next",
  "dist",
  "build",
  "coverage",
  ".pie"
]);

const IGNORED_FILES = new Set([
  ".DS_Store",
  ".env",
  ".env.local",
  ".env.development.local",
  ".env.test.local",
  ".env.production.local",
]);

export async function listFiles(option: ListFilesOptions = {}) {
  const rootDir = option.rootDir ?? process.cwd();
  const maxDepth = option.maxDepth ?? 5;
  const maxFiles = option.maxFiles ?? 200;

  const files: string[] = [];

  async function walk(currentDir: string, depth: number) {
    if (files.length >= maxFiles) return;
    if (depth > maxDepth) return;

    const entries = await readdir(currentDir, {
      withFileTypes: true,
    });

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= maxFiles) return;

      if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) {
        continue;
      }

      if (entry.isFile() && IGNORED_FILES.has(entry.name)) {
        continue;
      }

      const fullPath = path.join(currentDir, entry.name);
      const relativePath = path.relative(rootDir, fullPath);

      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        files.push(relativePath);
      }
    }
  }

  await walk(rootDir, 0);

  return files;
}

export async function readFileSafe(
  relativeFilePath: string,
  option: ReadFileOptions = {},
) {
  const rootDir = path.resolve(option.rootDir ?? process.cwd());
  const maxCharacters = option.maxCharacters ?? 12_000;
  const absolutePath = path.resolve(rootDir, relativeFilePath);

  const fileName = path.basename(absolutePath).toLowerCase();

  if (
    fileName === ".env" ||
    fileName.startsWith(".env.") ||
    fileName.includes("secret") ||
    fileName.includes("key")
  ) {
    throw new Error(
      `Refusing to read possible secret file: ${relativeFilePath}`,
    );
  }

  if (!absolutePath.startsWith(rootDir + path.sep)) {
    throw new Error(`Refusing to read outside project: ${relativeFilePath}`);
  }

  const content = await readFile(absolutePath, "utf-8");

  if (content.length > maxCharacters) {
    return [
      content.slice(0, maxCharacters),
      "",
      `[File truncated after ${maxCharacters} characters]`,
    ].join("\n");
  }

  return content;
}

function assertSafeWritablePath(relativeFilePath: string, rootDir: string) {
  if (!relativeFilePath.trim()) {
    throw new Error("File path is required.");
  }

  const absolutePath = path.resolve(rootDir, relativeFilePath);
  const relativePath = path.relative(rootDir, absolutePath);

  if (
    relativePath.startsWith("..") ||
    path.isAbsolute(relativePath) ||
    relativePath === ""
  ) {
    throw new Error(`Refusing to write outside project: ${relativeFilePath}`);
  }

  const fileName = path.basename(absolutePath).toLowerCase();

  if (
    fileName === ".env" ||
    fileName.startsWith(".env.") ||
    fileName.includes("secret") ||
    fileName.includes("key")
  ) {
    throw new Error(
      `Refusing to write possible secret file: ${relativeFilePath}`,
    );
  }

  return absolutePath;
}

function previewContent(content: string, maxCharacters: number) {
  if (content.length <= maxCharacters) {
    return content;
  }

  return [
    content.slice(0, maxCharacters),
    "",
    `[Preview truncated after ${maxCharacters} characters]`,
  ].join("\n");
}

export async function writeFileSafe(
  relativeFilePath: string,
  content: string,
  options: WriteFileOptions = {},
) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const absolutePath = assertSafeWritablePath(relativeFilePath, rootDir);
  const confirm = options.confirm ?? confirmAction;
  const maxPreviewCharacters = options.maxPreviewCharacters ?? 4_000;

  const approved = await confirm({
    title: "Pie wants to write a file",
    details: [
      `File: ${relativeFilePath}`,
      `Characters: ${content.length}`,
      "",
      "Content preview:",
      "```",
      previewContent(content, maxPreviewCharacters),
      "```",
    ].join("\n"),
  });

  if (!approved) {
    return {
      ok: false,
      denied: true,
      reason: "User denied file write.",
      path: relativeFilePath,
    };
  }

  await mkdir(path.dirname(absolutePath), {
    recursive: true,
  });

  await writeFile(absolutePath, content, "utf8");

  return {
    ok: true,
    path: relativeFilePath,
    characters: content.length,
    message: "File written.",
  };
}
