import { rename, writeFile } from "node:fs/promises";
import { CodexAudioPaths } from "./paths";
import { CodexAudioSettings } from "./settings";
import { CodexEvent } from "./codex/events";

interface HookReadableSettings {
  enabled: boolean;
  signalEnabled: {
    reasoning: boolean;
    block: boolean;
    turn: boolean;
  };
}

interface StateEventEntry {
  timestamp: number;
  kind: CodexEvent["kind"];
  provider: CodexEvent["provider"];
}

async function writeState(paths: CodexAudioPaths, value: unknown): Promise<void> {
  const temporary = `${paths.state}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await rename(temporary, paths.state);
}

function settingsValue(settings: HookReadableSettings) {
  return {
    version: 1,
    enabled: settings.enabled,
    signals: {
      reasoning: settings.signalEnabled.reasoning,
      block: settings.signalEnabled.block,
      turn: settings.signalEnabled.turn,
    },
    updatedAt: Date.now(),
  };
}

export async function writeHookState(paths: CodexAudioPaths, settings: HookReadableSettings): Promise<void> {
  await writeState(paths, settingsValue(settings));
}

export class RuntimeStateStore {
  private settings: HookReadableSettings;
  private counts = { reasoning: 0, block: 0, turn: 0 };
  private sequence: StateEventEntry[] = [];
  private pending: Promise<void> = Promise.resolve();

  public constructor(
    private readonly paths: CodexAudioPaths,
    settings: CodexAudioSettings,
  ) {
    this.settings = settings;
  }

  public configure(settings: CodexAudioSettings): Promise<void> {
    this.settings = settings;
    return this.persist();
  }

  public record(event: CodexEvent, accepted: boolean): Promise<void> {
    if (!accepted) {
      return this.pending;
    }
    this.counts[event.kind] += 1;
    this.sequence.push({ timestamp: event.timestamp, kind: event.kind, provider: event.provider });
    this.sequence = this.sequence.slice(-32);
    return this.persist();
  }

  private persist(): Promise<void> {
    const snapshot = {
      ...settingsValue(this.settings),
      acceptedEventCounts: { ...this.counts },
      recentEventSequence: [...this.sequence],
    };
    this.pending = this.pending.then(() => writeState(this.paths, snapshot));
    return this.pending;
  }
}
