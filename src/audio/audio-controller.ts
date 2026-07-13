import { AudioBackend } from "./audio-backend";
import { SignalKind } from "../codex/events";

export interface AudioControllerSettings {
  enabled: boolean;
  signalEnabled: Record<SignalKind, boolean>;
  minIntervalMs: Record<SignalKind, number>;
  maxQueueSize: number;
}

type QueueItem =
  | { type: "signal"; kind: SignalKind }
  | { type: "reload"; soundDirectory: string; resolve: () => void; reject: (error: Error) => void };

export interface EnqueueOptions {
  force?: boolean;
  ignoreInterval?: boolean;
}

export class AudioController {
  private settings: AudioControllerSettings;
  private readonly queue: QueueItem[] = [];
  private readonly lastEnqueuedAt: Partial<Record<SignalKind, number>> = {};
  private draining = false;
  private stopped = false;

  public constructor(
    private readonly backend: AudioBackend,
    settings: AudioControllerSettings,
    private readonly onWarning: (message: string) => void,
    private readonly now: () => number = Date.now,
  ) {
    this.settings = settings;
  }

  public async start(soundDirectory: string): Promise<void> {
    this.stopped = false;
    await this.backend.start(soundDirectory);
  }

  public configure(settings: AudioControllerSettings): void {
    this.settings = settings;
  }

  public enqueue(kind: SignalKind, options: EnqueueOptions = {}): boolean {
    if (this.stopped || (!options.force && (!this.settings.enabled || !this.settings.signalEnabled[kind]))) {
      return false;
    }
    const now = this.now();
    const last = this.lastEnqueuedAt[kind];
    if (!options.ignoreInterval && last !== undefined && now - last < this.settings.minIntervalMs[kind]) {
      return false;
    }
    if (this.queueSize >= this.settings.maxQueueSize) {
      this.onWarning(`Audio queue limit (${this.settings.maxQueueSize}) reached; a ${kind} signal was dropped.`);
      return false;
    }
    this.lastEnqueuedAt[kind] = now;
    this.queue.push({ type: "signal", kind });
    void this.drain();
    return true;
  }

  public reload(soundDirectory: string): Promise<void> {
    if (this.stopped) {
      return Promise.reject(new Error("Audio controller is stopped."));
    }
    return new Promise<void>((resolve, reject) => {
      if (this.queueSize >= this.settings.maxQueueSize) {
        reject(new Error("Audio queue is full; sounds were not reloaded."));
        return;
      }
      this.queue.push({ type: "reload", soundDirectory, resolve, reject });
      void this.drain();
    });
  }

  public async stop(): Promise<void> {
    this.stopped = true;
    for (const item of this.queue.splice(0)) {
      if (item.type === "reload") {
        item.reject(new Error("Audio controller stopped before reload."));
      }
    }
    await this.backend.shutdown();
  }

  public get queueSize(): number {
    return this.queue.length + (this.draining ? 1 : 0);
  }

  private async drain(): Promise<void> {
    if (this.draining || this.stopped) {
      return;
    }
    this.draining = true;
    try {
      while (!this.stopped) {
        const item = this.queue.shift();
        if (!item) {
          break;
        }
        try {
          if (item.type === "signal") {
            await this.backend.play(item.kind);
          } else {
            await this.backend.reload(item.soundDirectory);
            item.resolve();
          }
        } catch (error) {
          const technical = error instanceof Error ? error : new Error(String(error));
          if (item.type === "reload") {
            item.reject(technical);
          }
          this.onWarning(technical.message);
        }
      }
    } finally {
      this.draining = false;
      if (!this.stopped && this.queue.length > 0) {
        void this.drain();
      }
    }
  }
}
