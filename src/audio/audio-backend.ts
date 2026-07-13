import { SignalKind } from "../codex/events";

export interface AudioBackend {
  start(soundDirectory: string): Promise<void>;
  play(kind: SignalKind): Promise<void>;
  reload(soundDirectory: string): Promise<void>;
  shutdown(): Promise<void>;
}
