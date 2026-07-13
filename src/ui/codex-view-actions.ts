import * as vscode from "vscode";

export async function updateCodexViewContext(enabled: boolean): Promise<void> {
  await vscode.commands.executeCommand("setContext", "codexAudio.enabled", enabled);
}
