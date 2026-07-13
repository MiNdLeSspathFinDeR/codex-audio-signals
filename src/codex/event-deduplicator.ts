import { CodexEvent, eventKey } from "./events";

export interface EventDeduplicatorOptions {
  enabled?: boolean;
  maxEntries?: number;
  ttlMs?: number;
  now?: () => number;
}

export class EventDeduplicator {
  private readonly entries = new Map<string, number>();
  private enabled: boolean;
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  public constructor(options: EventDeduplicatorOptions = {}) {
    this.enabled = options.enabled ?? true;
    this.maxEntries = Math.max(32, options.maxEntries ?? 4096);
    this.ttlMs = Math.max(1_000, options.ttlMs ?? 3_600_000);
    this.now = options.now ?? Date.now;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.entries.clear();
    }
  }

  public accept(event: CodexEvent): boolean {
    if (!this.enabled) {
      return true;
    }
    const now = this.now();
    this.prune(now);
    const key = eventKey(event);
    if (this.entries.has(key)) {
      return false;
    }
    this.entries.set(key, now);
    if (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest) {
        this.entries.delete(oldest);
      }
    }
    return true;
  }

  public clear(): void {
    this.entries.clear();
  }

  private prune(now: number): void {
    const cutoff = now - this.ttlMs;
    for (const [key, timestamp] of this.entries) {
      if (timestamp >= cutoff) {
        break;
      }
      this.entries.delete(key);
    }
  }
}
