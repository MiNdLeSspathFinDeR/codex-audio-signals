import * as os from "node:os";
import * as path from "node:path";
import { mkdir } from "node:fs/promises";

export interface CodexAudioPaths {
  codexHome: string;
  root: string;
  sounds: string;
  hooks: string;
  backups: string;
  logs: string;
  eventBus: string;
  activeSessions: string;
  state: string;
  hooksConfig: string;
}

export function resolveCodexHome(environment: NodeJS.ProcessEnv = process.env): string {
  const configured = environment.CODEX_HOME?.trim();
  return configured ? path.resolve(configured) : path.join(os.homedir(), ".codex");
}

export function createPaths(codexHome = resolveCodexHome()): CodexAudioPaths {
  const root = path.join(codexHome, "audio-signals");
  return {
    codexHome,
    root,
    sounds: path.join(root, "sounds"),
    hooks: path.join(root, "hooks"),
    backups: path.join(root, "backups"),
    logs: path.join(root, "logs"),
    eventBus: path.join(root, "events.jsonl"),
    activeSessions: path.join(root, "active-sessions.json"),
    state: path.join(root, "state.json"),
    hooksConfig: path.join(codexHome, "hooks.json"),
  };
}

export async function ensureStateDirectories(paths: CodexAudioPaths): Promise<void> {
  await Promise.all([
    mkdir(paths.root, { recursive: true }),
    mkdir(paths.sounds, { recursive: true }),
    mkdir(paths.hooks, { recursive: true }),
    mkdir(paths.backups, { recursive: true }),
    mkdir(paths.logs, { recursive: true }),
  ]);
}
