import { CodexEvent, EventProvider, EventProviderHealth } from "./events";

/**
 * The official VS Code extension owns a private stdio App Server. Starting a
 * second server would create a different Codex session, so this provider is a
 * capability report rather than an unsafe attach attempt.
 */
export class AppServerProvider implements EventProvider {
  public readonly name = "app-server" as const;

  public async start(_onEvent: (event: CodexEvent) => void): Promise<EventProviderHealth> {
    return {
      available: false,
      detail: "The running IDE App Server uses private stdio and exposes no supported attach endpoint.",
    };
  }

  public async stop(): Promise<void> {}
}
