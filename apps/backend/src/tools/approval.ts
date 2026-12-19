import { confirm } from "@inquirer/prompts";

type ConfirmActionOptions = {
  title: string;
  details: string;
  defaultValue?: boolean;
};

export async function confirmAction(options: ConfirmActionOptions) {
  const isInteractive = process.stdin.isTTY && process.stdout.isTTY;

  if (!isInteractive) {
    return false;
  }

  return confirm({
    message: [
      options.title,
      "",
      options.details,
      "",
      "Approve?",
    ].join("\n"),
    default: options.defaultValue ?? false,
  });
}