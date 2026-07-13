import { SignalKind } from "../codex/events";
import { AudioBackend } from "./audio-backend";

export class UnavailableAudioBackend implements AudioBackend {
  public async start(_soundDirectory: string): Promise<void> {
    throw new Error("Audio playback is currently implemented for Windows only.");
  }

  public async play(_kind: SignalKind): Promise<void> {
    throw new Error("Audio playback is unavailable on this platform.");
  }

  public async reload(_soundDirectory: string): Promise<void> {
    throw new Error("Audio playback is unavailable on this platform.");
  }

  public async shutdown(): Promise<void> {}
}
