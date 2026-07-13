import * as vscode from "vscode";

export class StatusBarController implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);

  public constructor() {
    this.item.name = "Codex Audio Signals";
    this.item.command = "codexAudio.toggle";
    this.item.show();
  }

  public update(enabled: boolean, soundDirectory: string, warning: boolean): void {
    this.item.text = `${warning ? "$(warning) " : ""}${enabled ? "$(unmute)" : "$(mute)"} Codex`;
    this.item.tooltip = new vscode.MarkdownString([
      enabled ? "Codex audio signals are enabled." : "Codex audio signals are disabled.",
      "",
      `Sound folder: \`${soundDirectory.replaceAll("`", "\\`")}\``,
      warning ? "" : undefined,
      warning ? "Event source reported a warning. Run **Codex Audio: Show Diagnostics**." : undefined,
    ].filter((line): line is string => line !== undefined).join("\n"));
    this.item.backgroundColor = warning ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
  }

  public dispose(): void {
    this.item.dispose();
  }
}
