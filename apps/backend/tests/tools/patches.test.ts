import { describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { applyPatchWithApproval } from "../../src/tools/patches";

async function createTempProject() {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "pie-patch-test-"));

  await writeFile(path.join(rootDir, "index.ts"), "const name = 'Pie';\n");
  await writeFile(path.join(rootDir, ".env"), "SECRET=abc\n");

  return rootDir;
}

describe("patch tools", () => {
  it("applies a patch when approval is granted", async () => {
    const rootDir = await createTempProject();

    const result = await applyPatchWithApproval({
      path: "index.ts",
      oldText: "const name = 'Pie';",
      newText: "const name = 'Cake';",
      rootDir,
      confirm: async () => true,
    });

    const content = await readFile(path.join(rootDir, "index.ts"), "utf8");

    expect(result).toMatchObject({
      ok: true,
      path: "index.ts",
    });
    expect(content).toContain("const name = 'Cake';");
  });

  it("does not edit when approval is denied", async () => {
    const rootDir = await createTempProject();

    const result = await applyPatchWithApproval({
      path: "index.ts",
      oldText: "const name = 'Pie';",
      newText: "const name = 'Cake';",
      rootDir,
      confirm: async () => false,
    });

    const content = await readFile(path.join(rootDir, "index.ts"), "utf8");

    expect(result).toMatchObject({
      ok: false,
      denied: true,
      reason: "User denied file edit.",
    });
    expect(content).toContain("const name = 'Pie';");
  });

  it("returns an error when oldText is not found", async () => {
    const rootDir = await createTempProject();
    const confirm = vi.fn(async () => true);

    const result = await applyPatchWithApproval({
      path: "index.ts",
      oldText: "missing text",
      newText: "replacement text",
      rootDir,
      confirm,
    });

    expect(result).toMatchObject({
      ok: false,
      error: "oldText was not found in the target file.",
      path: "index.ts",
    });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("blocks editing .env files", async () => {
    const rootDir = await createTempProject();

    await expect(
      applyPatchWithApproval({
        path: ".env",
        oldText: "SECRET=abc",
        newText: "SECRET=changed",
        rootDir,
        confirm: async () => true,
      }),
    ).rejects.toThrow("Refusing to edit possible secret file");
  });

  it("blocks editing outside the project", async () => {
    const rootDir = await createTempProject();

    await expect(
      applyPatchWithApproval({
        path: "../outside.ts",
        oldText: "old",
        newText: "new",
        rootDir,
        confirm: async () => true,
      }),
    ).rejects.toThrow("Refusing to edit outside project");
  });
});
