import * as vscode from "vscode";
import * as path from "node:path";
import { BLOCK_ITEM_TYPES, SignalKind, TurnStatus } from "./codex/events";
import { CodexAudioPaths } from "./paths";

export interface CodexAudioSettings {
  enabled: boolean;
  soundDirectory: string;
  signalEnabled: Record<SignalKind, boolean>;
  minIntervalMs: Record<SignalKind, number>;
  turnStatuses: Record<Exclude<TurnStatus, "unknown">, boolean>;
  blockItemTypes: ReadonlySet<string>;
  monitorAllThreads: boolean;
  dropDuplicateEvents: boolean;
  maxQueueSize: number;
  diagnostics: boolean;
}

function nonNegative(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function readSettings(paths: CodexAudioPaths): CodexAudioSettings {
  const config = vscode.workspace.getConfiguration("codexAudio");
  const configuredDirectory = config.get<string>("soundDirectory", "").trim();
  const types = config.get<string[]>("block.itemTypes", [...BLOCK_ITEM_TYPES]);
  return {
    enabled: config.get<boolean>("enabled", true),
    soundDirectory: configuredDirectory ? path.resolve(configuredDirectory) : paths.sounds,
    signalEnabled: {
      reasoning: config.get<boolean>("reasoning.enabled", true),
      block: config.get<boolean>("block.enabled", true),
      turn: config.get<boolean>("turn.enabled", true),
    },
    minIntervalMs: {
      reasoning: nonNegative(config.get<number>("reasoning.minIntervalMs", 250), 250),
      block: nonNegative(config.get<number>("block.minIntervalMs", 150), 150),
      turn: nonNegative(config.get<number>("turn.minIntervalMs", 0), 0),
    },
    turnStatuses: {
      completed: config.get<boolean>("turn.playOnCompleted", true),
      failed: config.get<boolean>("turn.playOnFailed", true),
      interrupted: config.get<boolean>("turn.playOnInterrupted", true),
    },
    blockItemTypes: new Set(types),
    monitorAllThreads: config.get<boolean>("monitorAllThreads", true),
    dropDuplicateEvents: config.get<boolean>("dropDuplicateEvents", true),
    maxQueueSize: Math.max(4, Math.min(512, config.get<number>("maxQueueSize", 64))),
    diagnostics: config.get<boolean>("diagnostics", false),
  };
}

export async function setEnabled(enabled: boolean): Promise<void> {
  await vscode.workspace.getConfiguration("codexAudio").update(
    "enabled",
    enabled,
    vscode.ConfigurationTarget.Global,
  );
}
