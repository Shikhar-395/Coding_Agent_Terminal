# shikhar_code

A learning-focused coding agent terminal. `shikhar_code` starts **Pie**, an interactive CLI assistant that can inspect project files, explain code, propose edits, run approved commands, and help with Git from your terminal.

[![npm package](https://img.shields.io/npm/v/shikhar_code?color=brightgreen&label=npm)](https://www.npmjs.com/package/shikhar_code)
[![GitHub repository](https://img.shields.io/badge/GitHub-Coding_Agent_Terminal-181717?logo=github)](https://github.com/Shikhar-395/Coding_Agent_Terminal)

![shikhar_code terminal demo](./assets/shikhar-code-terminal-error-demo.png)

## Install

`shikhar_code` runs with [Bun](https://bun.sh/).

Run without installing:

```bash
bunx shikhar_code
```

Install globally:

```bash
bun add -g shikhar_code
shikhar_code
```

## Usage

Start an interactive Pie session in any project folder:

```bash
shikhar_code
```

Run a one-shot prompt:

```bash
shikhar_code "explain this repo"
shikhar_code "add a README section and commit it"
```

Interactive commands:

- `/help` — show available commands
- `/status` — show the current working directory and session info
- `/clear` — clear the terminal
- `/exit`, `/quit`, or `/q` — leave Pie

## What Pie can do

- Read and summarize files in the current project
- Create or edit files with approval-gated changes
- Run shell commands only after explicit approval
- Show Git status and diffs
- Create commits when you ask it to
- Work with OpenAI or Azure OpenAI-compatible models

## Configure model access

Use OpenAI:

```bash
export OPENAI_API_KEY="your_api_key"
export PIE_MODEL="gpt-5.5" # optional
```

Or use Azure OpenAI:

```bash
export AZURE_OPENAI_ENDPOINT="https://your-resource.openai.azure.com"
export AZURE_OPENAI_API_KEY="your_api_key"
export AZURE_OPENAI_DEPLOYMENT="your_deployment_name"
```

## Repository layout

- `apps/backend` — the CLI package published as [`shikhar_code`](https://www.npmjs.com/package/shikhar_code)
  - `src/` — backend CLI source code
  - `tests/` — backend unit tests
- `packages/ui` — shared UI package scaffold
- `packages/eslint-config` — shared lint configuration
- `packages/typescript-config` — shared TypeScript configuration
- `.pie/` — local runtime sessions, cache prompts, and memory data (ignored by Git)

## Development

```bash
bun install
cd apps/backend
bun run src/index.ts
bun test
```
