import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { confirmAction } from "./approval";
import type { PieSessions } from "../session-store";
import { appendChange } from "../session-store";
import { createFileChangeRecord, savePatchEvidence, createExactReplacementPatch } from "../change-ledger";

type ApplyPatchOptions = {
  path: string;
  oldText: string;
  newText: string;
  rootDir?: string;
  confirm?: typeof confirmAction;
  session?: PieSessions
};

function assertSafePath(relativeFilePath: string, rootDir: string) {
  const absolutePath = path.resolve(rootDir, relativeFilePath);

  if (!absolutePath.startsWith(rootDir + path.sep)) {
    throw new Error(`Refusing to edit outside project: ${relativeFilePath}`);
  }

  const fileName = path.basename(absolutePath).toLowerCase();

  if (
    fileName === ".env" ||
    fileName.startsWith(".env.") ||
    fileName.includes("secret") ||
    fileName.includes("key")
  ) {
    throw new Error(`Refusing to edit possible secret file: ${relativeFilePath}`);
  }

  return absolutePath;
}

export async function applyPatchWithApproval(options: ApplyPatchOptions) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const absolutePath = assertSafePath(options.path, rootDir);

  const currentContent = await readFile(absolutePath, "utf8");

  if (!currentContent.includes(options.oldText)) {
    return {
      ok: false,
      error: "oldText was not found in the target file.",
      path: options.path,
    };
  }

  const nextContent = currentContent.replace(options.oldText, options.newText);
  const confirm = options.confirm ?? confirmAction;

  const approved = await confirm({
    title: "Pie wants to edit a file",
    details: [
      `File: ${options.path}`,
      "",
      "Old text:",
      "```",
      options.oldText,
      "```",
      "",
      "New text:",
      "```",
      options.newText,
      "```",
    ].join("\n"),
  });

  if (!approved) {
    return {
      ok: false,
      denied: true,
      reason: "User denied file edit.",
      path: options.path,
    };
  }

  await writeFile(absolutePath, nextContent, "utf8");

  let changeId: string | undefined;
  let patchPath: string | undefined;

  if(options.session) {
    changeId= `chg_${Date.now()}`;
    const patchText= createExactReplacementPatch({file:options.path, oldText:options.oldText, newText:options.newText})
    patchPath= await savePatchEvidence({sessions:options.session, changeId, patchText})

    const record = createFileChangeRecord({
      id: changeId,
      file: options.path,
      action: "edit",
      tool: "apply_patch",
      summary: "Applied exact text replacement.",
      beforeContent: currentContent,
      afterContent: nextContent,
      patchPath,
    });
    
    await appendChange(options.session, record);
  }

  return {
    ok: true,
    path: options.path,
    message: "Patch applied.",
  };
}
