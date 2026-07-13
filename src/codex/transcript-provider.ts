import * as path from "node:path";
import { readdir, readFile, stat } from "node:fs/promises";
import { CodexAudioPaths } from "../paths";
import { CodexEvent, EventProvider, EventProviderHealth } from "./events";
import { JsonlFileTail } from "./jsonl-tail";
import { TranscriptAdapter } from "./transcript-adapter";
import { WslPathResolver } from "./wsl-path";

interface ActiveSessionEntry {
  sessionId?: string;
  transcriptPath?: string;
  updatedAt?: number;
}

interface WatchedTranscript {
  tail: JsonlFileTail;
  adapter: TranscriptAdapter;
}

export class TranscriptProvider implements EventProvider {
  public readonly name = "transcript" as const;
  private readonly watched = new Map<string, WatchedTranscript>();
  private readonly resolver = new WslPathResolver();
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private monitorAllThreads: boolean;
  private warnedUnsupportedReasoning = false;

  public constructor(
    private readonly paths: CodexAudioPaths,
    private blockItemTypes: ReadonlySet<string>,
    monitorAllThreads: boolean,
    private readonly onTechnicalError: (message: string) => void,
  ) {
    this.monitorAllThreads = monitorAllThreads;
  }

  public configure(blockItemTypes: ReadonlySet<string>, monitorAllThreads: boolean): void {
    this.blockItemTypes = blockItemTypes;
    this.monitorAllThreads = monitorAllThreads;
    for (const transcript of this.watched.values()) {
      transcript.adapter.setBlockItemTypes(blockItemTypes);
    }
  }

  public async start(onEvent: (event: CodexEvent) => void): Promise<EventProviderHealth> {
    this.running = true;
    const poll = async (): Promise<void> => {
      if (!this.running) {
        return;
      }
      try {
        await this.discover();
        for (const watched of this.watched.values()) {
          for (const line of await watched.tail.poll()) {
            for (const event of watched.adapter.parseLine(line)) {
              onEvent(event);
            }
          }
        }
      } catch (error) {
        this.onTechnicalError(error instanceof Error ? error.message : String(error));
      } finally {
        if (this.running) {
          this.timer = setTimeout(() => void poll(), 250);
        }
      }
    };
    await this.discover();
    this.timer = setTimeout(() => void poll(), 100);
    return {
      available: true,
      detail: "Tailing active Codex rollout JSONL from current EOF; text payloads are discarded.",
      warning: this.watched.size === 0,
    };
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.watched.clear();
  }

  private async discover(): Promise<void> {
    for (const session of await this.activeSessions()) {
      if (session.transcriptPath) {
        const resolved = await this.resolver.resolve(session.transcriptPath);
        if (resolved) {
          await this.add(resolved, session.sessionId);
        }
      }
    }
    if (this.monitorAllThreads) {
      const sessionsRoot = path.join(this.paths.codexHome, "sessions");
      for (const transcript of await this.recentRollouts(sessionsRoot, Date.now() - 10 * 60_000)) {
        await this.add(transcript);
      }
    }
  }

  private async activeSessions(): Promise<ActiveSessionEntry[]> {
    try {
      const parsed = JSON.parse(await readFile(this.paths.activeSessions, "utf8")) as { sessions?: unknown };
      if (!parsed.sessions || typeof parsed.sessions !== "object" || Array.isArray(parsed.sessions)) {
        return [];
      }
      return Object.values(parsed.sessions).filter((entry): entry is ActiveSessionEntry => (
        entry !== null && typeof entry === "object"
      ));
    } catch {
      return [];
    }
  }

  private async recentRollouts(root: string, cutoff: number): Promise<string[]> {
    const found: string[] = [];
    const visit = async (directory: string, depth: number): Promise<void> => {
      if (depth > 4) {
        return;
      }
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch {
        return;
      }
      await Promise.all(entries.map(async (entry) => {
        const target = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          await visit(target, depth + 1);
        } else if (entry.name.startsWith("rollout-") && entry.name.endsWith(".jsonl")) {
          try {
            if ((await stat(target)).mtimeMs >= cutoff) {
              found.push(target);
            }
          } catch {
            // The session may rotate between enumeration and stat.
          }
        }
      }));
    };
    await visit(root, 0);
    return found;
  }

  private async add(filePath: string, sessionId?: string): Promise<void> {
    const normalized = path.normalize(filePath);
    if (this.watched.has(normalized)) {
      return;
    }
    try {
      const tail = new JsonlFileTail(normalized, { startAtEnd: true });
      await tail.initialize();
      this.watched.set(normalized, {
        tail,
        adapter: new TranscriptAdapter({
          sessionId,
          blockItemTypes: this.blockItemTypes,
          onUnsupportedReasoning: () => {
            if (!this.warnedUnsupportedReasoning) {
              this.warnedUnsupportedReasoning = true;
              this.onTechnicalError("reasoning-boundary-unavailable-encrypted-only");
            }
          },
        }),
      });
    } catch {
      // A just-announced transcript can appear a moment after the hook runs.
    }
  }
}
