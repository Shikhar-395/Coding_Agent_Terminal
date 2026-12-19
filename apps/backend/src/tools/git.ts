import { $ } from "bun";
import { confirmAction } from "./approval";

type GitToolOptions = {
  cwd?: string;
  maxCharacters?: number;
};


function truncate(text: string, maxCharacters: number) {
  if (text.length <= maxCharacters) {
    return text;
  }

  return [
    text.slice(0, maxCharacters),
    "",
    `[Output truncated after ${maxCharacters} characters]`,
  ].join("\n");
}

export async function getGitStatus(options: GitToolOptions={}){
    const cwd= options.cwd ?? process.cwd()
    const result= await $`git status --short`
    .cwd(cwd)
    .nothrow()
    .quiet()
    
    return {
        ok: result.exitCode === 0,
        exitCode: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
    };
}   

export async function getGitDiff(option: GitToolOptions={}) {
    const cwd= option.cwd?? process.cwd()
    const maxCharacters= option.maxCharacters ?? 20_000

    const unstaged= await $`git diff -- .`
    .cwd(cwd)
    .nothrow()
    .quiet()

    const staged= await $`git diff --cached -- .`
    .cwd(cwd)
    .nothrow()
    .quiet()

    return {
        ok: unstaged.exitCode === 0 && staged.exitCode === 0,
        unstaged: {
            exitCode: unstaged.exitCode,
            stdout: truncate(unstaged.stdout.toString(), maxCharacters),
            stderr: unstaged.stderr.toString(),
        },
        staged: {
            exitCode: staged.exitCode,
            stdout: truncate(staged.stdout.toString(), maxCharacters),
            stderr: staged.stderr.toString(),
        },
    };
}

export async function commitChangesWithApproval(option:{message:string, cwd?: string}){
  const cwd= option.cwd ?? process.cwd()
  const status= await getGitStatus({cwd})

  if (!status.ok) {
    return {
      ok: false,
      error: "Could not read git status.",
      status,
    };
  }

  if (!status.stdout.trim()) {
    return {
      ok: false,
      error: "No git changes to commit.",
    };
  }

  const approved= await confirmAction({
    title: "Pie wants to create a git commit",
    details:[
      `Message: ${option.message}`,
      "",
      "Changed files:",
      status.stdout,
    ].join("\n"),
  })

  if (!approved) {
    return {
      ok: false,
      denied: true,
      reason: "User denied git commit.",
    };
  }

  const add= await $`git add -- .`
  .cwd(cwd)
  .nothrow()
  .quiet()

  if (add.exitCode !== 0) {
    return {
      ok: false,
      step: "git add",
      exitCode: add.exitCode,
      stdout: add.stdout.toString(),
      stderr: add.stderr.toString(),
    };
  }

  const commit= await $`git commit -m ${option.message}`
  .cwd(cwd)
  .nothrow()
  .quiet()

  return {
    ok: commit.exitCode === 0,
    step: "git commit",
    exitCode: commit.exitCode,
    stdout: commit.stdout.toString(),
    stderr: commit.stderr.toString(),
  };
  
}