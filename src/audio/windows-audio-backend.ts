import * as path from "node:path";
import * as readline from "node:readline";
import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { AudioBackend } from "./audio-backend";
import { SignalKind } from "../codex/events";

interface PendingCommand {
  resolve: () => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

export class WindowsAudioBackend implements AudioBackend {
  private child: ChildProcessWithoutNullStreams | undefined;
  private reader: readline.Interface | undefined;
  private pending: PendingCommand | undefined;
  private readyResolve: (() => void) | undefined;
  private readyReject: ((error: Error) => void) | undefined;
  private readyTimer: NodeJS.Timeout | undefined;
  private soundDirectory = "";

  public constructor(private readonly extensionPath: string) {}

  public async start(soundDirectory: string): Promise<void> {
    if (this.child) {
      return;
    }
    this.soundDirectory = soundDirectory;
    const worker = path.join(this.extensionPath, "resources", "windows-audio-worker.ps1");
    const ready = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
      this.readyTimer = setTimeout(() => reject(new Error("Audio worker did not become ready in time.")), 10_000);
    });
    const child = spawn("powershell.exe", [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      worker,
      "-SoundDirectory",
      soundDirectory,
    ], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    this.reader = readline.createInterface({ input: child.stdout });
    this.reader.on("line", (line) => this.handleLine(line));
    child.once("error", (error) => this.handleFailure(error));
    child.once("exit", (code) => {
      if (code !== 0) {
        this.handleFailure(new Error(`Audio worker exited with code ${String(code)}.`));
      }
      this.child = undefined;
    });
    await ready;
  }

  public async play(kind: SignalKind): Promise<void> {
    await this.send(kind);
  }

  public async reload(soundDirectory: string): Promise<void> {
    if (path.resolve(soundDirectory) !== path.resolve(this.soundDirectory)) {
      await this.shutdown();
      await this.start(soundDirectory);
      return;
    }
    await this.send("reload");
  }

  public async shutdown(): Promise<void> {
    const child = this.child;
    if (!child) {
      return;
    }
    try {
      await this.send("shutdown");
      child.stdin.end();
    } catch {
      child.kill();
    } finally {
      this.reader?.close();
      this.reader = undefined;
      this.child = undefined;
    }
  }

  private async send(command: SignalKind | "reload" | "shutdown"): Promise<void> {
    if (!this.child || !this.child.stdin.writable) {
      throw new Error("Audio worker is not running.");
    }
    if (this.pending) {
      throw new Error("Audio backend received overlapping commands.");
    }
    const completion = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending = undefined;
        reject(new Error("Audio worker command timed out."));
      }, 10_000);
      this.pending = { resolve, reject, timeout };
    });
    this.child.stdin.write(`${command}\n`, "utf8");
    await completion;
  }

  private handleLine(line: string): void {
    let message: { type?: string };
    try {
      message = JSON.parse(line) as { type?: string };
    } catch {
      return;
    }
    if (message.type === "ready") {
      if (this.readyTimer) {
        clearTimeout(this.readyTimer);
      }
      this.readyResolve?.();
      this.readyResolve = undefined;
      this.readyReject = undefined;
      return;
    }
    if (message.type === "busy") {
      this.handleFailure(new Error("Another VS Code window owns the shared Codex audio worker."));
      return;
    }
    if (message.type === "played" || message.type === "reloaded" || message.type === "shutdown") {
      const pending = this.pending;
      this.pending = undefined;
      if (pending) {
        clearTimeout(pending.timeout);
        pending.resolve();
      }
      return;
    }
    if (message.type === "error") {
      this.handleFailure(new Error("Audio worker reported a technical failure."));
    }
  }

  private handleFailure(error: Error): void {
    if (this.readyTimer) {
      clearTimeout(this.readyTimer);
    }
    this.readyReject?.(error);
    this.readyResolve = undefined;
    this.readyReject = undefined;
    const pending = this.pending;
    this.pending = undefined;
    if (pending) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
  }
}
