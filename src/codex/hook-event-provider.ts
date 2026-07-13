import { open } from "node:fs/promises";
import { CodexAudioPaths } from "../paths";
import { CodexEvent, EventProvider, EventProviderHealth, TurnStatus } from "./events";
import { JsonlFileTail } from "./jsonl-tail";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : undefined;
}

function value(object: JsonRecord, key: string): string {
  return typeof object[key] === "string" ? object[key] as string : "";
}

export class HookEventProvider implements EventProvider {
  public readonly name = "hooks" as const;
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private tail: JsonlFileTail | undefined;

  public constructor(
    private readonly paths: CodexAudioPaths,
    private readonly onTechnicalError: (message: string) => void,
  ) {}

  public async start(onEvent: (event: CodexEvent) => void): Promise<EventProviderHealth> {
    await (await open(this.paths.eventBus, "a")).close();
    this.tail = new JsonlFileTail(this.paths.eventBus, { startAtEnd: true });
    await this.tail.initialize();
    this.running = true;
    const poll = async (): Promise<void> => {
      if (!this.running || !this.tail) {
        return;
      }
      try {
        for (const line of await this.tail.poll()) {
          const event = this.parse(line);
          if (event) {
            onEvent(event);
          }
        }
      } catch (error) {
        this.onTechnicalError(error instanceof Error ? error.message : String(error));
      } finally {
        if (this.running) {
          this.timer = setTimeout(() => void poll(), 100);
        }
      }
    };
    this.timer = setTimeout(() => void poll(), 100);
    return { available: true, detail: "Watching the metadata-only Codex lifecycle hook event bus." };
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private parse(line: string): CodexEvent | undefined {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return undefined;
    }
    const event = record(parsed);
    if (!event) {
      return undefined;
    }
    const kind = value(event, "kind");
    const timestamp = typeof event.timestamp === "number" ? event.timestamp : Date.now();
    const sessionId = value(event, "sessionId") || "unknown-session";
    const turnId = value(event, "turnId") || "unknown-turn";
    if (kind === "block") {
      return {
        kind,
        timestamp,
        sessionId,
        turnId,
        itemId: value(event, "itemId") || `hook-${timestamp}`,
        toolName: value(event, "toolName") || undefined,
        provider: this.name,
      };
    }
    if (kind === "turn") {
      const rawStatus = value(event, "status");
      const status: TurnStatus = rawStatus === "completed" || rawStatus === "failed" || rawStatus === "interrupted"
        ? rawStatus
        : "unknown";
      return { kind, timestamp, sessionId, turnId, status, provider: this.name };
    }
    return undefined;
  }
}
