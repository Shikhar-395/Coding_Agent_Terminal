import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { listFiles, readFileSafe, writeFileSafe } from "../../src/tools/files";

async function createTempProject() {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "pie-test-"));

  await writeFile(path.join(rootDir, "index.ts"), "console.log('hello');");
  await writeFile(path.join(rootDir, ".env"), "SECRET=abc");

  await mkdir(path.join(rootDir, "node_modules"));
  await writeFile(path.join(rootDir, "node_modules", "dep.js"), "ignored");

  await mkdir(path.join(rootDir, "src"));
  await writeFile(path.join(rootDir, "src", "app.ts"), "export const app = 1;");

  return rootDir;
}

describe("file tools", () => {
  it("lists project files while ignoring secrets and dependencies", async () => {
    const rootDir = await createTempProject();

    const files = await listFiles({
      rootDir,
      maxFiles: 100,
    });

    expect(files).toContain("index.ts");
    expect(files).toContain(path.join("src", "app.ts"));
    expect(files).not.toContain(".env");
    expect(files).not.toContain(path.join("node_modules", "dep.js"));
  });

  it("reads a safe file", async () => {
    const rootDir = await createTempProject();

    const content = await readFileSafe("index.ts", {
      rootDir,
    });

    expect(content).toContain("console.log");
  });

  it("blocks .env reads", async () => {
    const rootDir = await createTempProject();

    await expect(
      readFileSafe(".env", {
        rootDir,
      }),
    ).rejects.toThrow("Refusing to read possible secret file");
  });

  it("blocks reading outside the project", async () => {
    const rootDir = await createTempProject();

    await expect(
      readFileSafe("../outside.txt", {
        rootDir,
      }),
    ).rejects.toThrow("Refusing to read outside project");
  });

  it("truncates large files", async () => {
    const rootDir = await createTempProject();

    await writeFile(path.join(rootDir, "large.txt"), "a".repeat(100));

    const content = await readFileSafe("large.txt", {
      rootDir,
      maxCharacters: 10,
    });

    expect(content).toContain("[File truncated after 10 characters]");
  });

  it("writes a new file inside the project", async () => {
    const rootDir = await createTempProject();

    const result = await writeFileSafe("todo/package.json", '{"name":"todo"}', {
      rootDir,
      confirm: async () => true,
    });

    await expect(
      readFile(path.join(rootDir, "todo", "package.json"), "utf8"),
    ).resolves.toBe('{"name":"todo"}');
    expect(result).toMatchObject({
      ok: true,
      path: "todo/package.json",
    });
  });

  it("does not write a file when approval is denied", async () => {
    const rootDir = await createTempProject();

    const result = await writeFileSafe("todo/package.json", "{}", {
      rootDir,
      confirm: async () => false,
    });

    expect(result).toMatchObject({
      ok: false,
      denied: true,
    });
  });

  it("blocks writing outside the project", async () => {
    const rootDir = await createTempProject();

    await expect(
      writeFileSafe("../outside.txt", "nope", {
        rootDir,
        confirm: async () => true,
      }),
    ).rejects.toThrow("Refusing to write outside project");
  });
});
