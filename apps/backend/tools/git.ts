import { $ } from "bun";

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