import * as vscode from "vscode";
import { CodexEvent, EventProvider, EventProviderHealth } from "./events";

/**
 * The current OpenAI extension has no public event API. This provider performs
 * the supported VS Code extension lookup and remains a clean upgrade point if
 * OpenAI publishes one later; it never reaches into bundle internals.
 */
export class ExtensionApiProvider implements EventProvider {
  public readonly name = "extension-api" as const;

  public async start(_onEvent: (event: CodexEvent) => void): Promise<EventProviderHealth> {
    const extension = vscode.extensions.getExtension("openai.chatgpt");
    if (!extension) {
      return { available: false, detail: "Official openai.chatgpt extension is not installed.", warning: true };
    }
    if (!extension.isActive) {
      return {
        available: false,
        detail: "Official openai.chatgpt extension is installed but inactive; it was not activated as a side effect.",
      };
    }
    const exported = extension.exports as unknown;
    const hasPublicSurface = exported !== undefined
      && exported !== null
      && (typeof exported !== "object" || Object.keys(exported as Record<string, unknown>).length > 0);
    return hasPublicSurface
      ? {
          available: false,
          detail: "The official extension exports a value, but no documented Codex event subscription API is available.",
          warning: true,
        }
      : {
          available: false,
          detail: "openai.chatgpt is active but exports no public event subscription API.",
        };
  }

  public async stop(): Promise<void> {}
}
