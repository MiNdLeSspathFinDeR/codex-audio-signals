import * as crypto from "node:crypto";
import * as os from "node:os";
import * as vscode from "vscode";
import { CodexAudioSettings } from "./settings";
import { CodexAudioPaths } from "./paths";
import { CodexEvent, EventProviderHealth, EventProviderName } from "./codex/events";

function anonymousId(value: string): string {
  return value.startsWith("unknown-") ? value : crypto.createHash("sha256").update(value).digest("hex").slice(0, 10);
}

export class Diagnostics implements vscode.Disposable {
  private readonly output = vscode.window.createOutputChannel("Codex Audio Signals");
  private readonly providers = new Map<EventProviderName, EventProviderHealth>();
  private readonly counts = { reasoning: 0, block: 0, turn: 0 };
  private enabled = false;
  private warning = false;

  public configure(settings: CodexAudioSettings): void {
    this.enabled = settings.diagnostics;
  }

  public provider(name: EventProviderName, health: EventProviderHealth): void {
    this.providers.set(name, health);
    this.warning ||= Boolean(health.warning);
    if (this.enabled) {
      this.output.appendLine(`${new Date().toISOString()} provider=${name} available=${health.available} detail=${health.detail}`);
    }
  }

  public event(event: CodexEvent, accepted: boolean): void {
    if (accepted) {
      this.counts[event.kind] += 1;
    }
    if (this.enabled) {
      this.output.appendLine([
        new Date(event.timestamp).toISOString(),
        `event=${event.kind}`,
        `provider=${event.provider}`,
        `accepted=${accepted}`,
        `session=${anonymousId(event.sessionId)}`,
        `turn=${anonymousId(event.turnId)}`,
      ].join(" "));
    }
  }

  public technicalWarning(code: string): void {
    this.warning = true;
    this.output.appendLine(`${new Date().toISOString()} warning=${code.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 180)}`);
  }

  public async show(paths: CodexAudioPaths, settings: CodexAudioSettings, queueSize: number): Promise<void> {
    this.output.appendLine("");
    this.output.appendLine("=== Codex Audio Signals diagnostics ===");
    this.output.appendLine(`extension=Codex Audio Signals 0.1.0`);
    this.output.appendLine(`platform=${process.platform} ${os.release()} arch=${process.arch}`);
    this.output.appendLine(`vscode=${vscode.version} remote=${vscode.env.remoteName ?? "local"}`);
    this.output.appendLine(`codexHome=${paths.codexHome}`);
    this.output.appendLine(`sounds=${settings.soundDirectory}`);
    this.output.appendLine(`eventBus=${paths.eventBus}`);
    this.output.appendLine(`enabled=${settings.enabled} queue=${queueSize}`);
    this.output.appendLine(`accepted reasoning=${this.counts.reasoning} block=${this.counts.block} turn=${this.counts.turn}`);
    for (const [name, health] of this.providers) {
      this.output.appendLine(`provider ${name}: available=${health.available}; ${health.detail}`);
    }
    this.output.appendLine("Privacy: text payloads, commands, tool input/output, file contents, and secrets are never recorded.");
    this.output.show(true);
  }

  public get hasWarning(): boolean {
    return this.warning;
  }

  public dispose(): void {
    this.output.dispose();
  }
}
