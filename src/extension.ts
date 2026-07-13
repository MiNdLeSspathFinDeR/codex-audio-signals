import * as vscode from "vscode";
import { AudioController } from "./audio/audio-controller";
import { ensureSounds } from "./audio/ensure-sounds";
import { UnavailableAudioBackend } from "./audio/unavailable-audio-backend";
import { WindowsAudioBackend } from "./audio/windows-audio-backend";
import { AppServerProvider } from "./codex/app-server-provider";
import { EventDeduplicator } from "./codex/event-deduplicator";
import { CodexEvent, EventProvider } from "./codex/events";
import { ExtensionApiProvider } from "./codex/extension-api-provider";
import { HookEventProvider } from "./codex/hook-event-provider";
import { TranscriptProvider } from "./codex/transcript-provider";
import { Diagnostics } from "./diagnostics";
import { HookInstaller } from "./hooks/installer";
import { createPaths, ensureStateDirectories } from "./paths";
import { CodexAudioSettings, readSettings, setEnabled } from "./settings";
import { RuntimeStateStore } from "./state";
import { updateCodexViewContext } from "./ui/codex-view-actions";
import { StatusBarController } from "./ui/status-bar";

let shutdown: (() => Promise<void>) | undefined;

function controllerSettings(settings: CodexAudioSettings) {
  return {
    enabled: settings.enabled,
    signalEnabled: settings.signalEnabled,
    minIntervalMs: settings.minIntervalMs,
    maxQueueSize: settings.maxQueueSize,
  };
}

function shouldPlayTurn(event: Extract<CodexEvent, { kind: "turn" }>, settings: CodexAudioSettings): boolean {
  return event.status === "unknown" ? settings.turnStatuses.completed : settings.turnStatuses[event.status];
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const paths = createPaths();
  await ensureStateDirectories(paths);
  let settings = readSettings(paths);
  await ensureSounds(context.extensionPath, paths.sounds);
  await ensureSounds(context.extensionPath, settings.soundDirectory);
  const runtimeState = new RuntimeStateStore(paths, settings);
  await runtimeState.configure(settings);

  const diagnostics = new Diagnostics();
  diagnostics.configure(settings);
  const statusBar = new StatusBarController();
  context.subscriptions.push(diagnostics, statusBar);

  const backend = process.platform === "win32"
    ? new WindowsAudioBackend(context.extensionPath)
    : new UnavailableAudioBackend();
  const audio = new AudioController(
    backend,
    controllerSettings(settings),
    (message) => {
      diagnostics.technicalWarning(message);
      statusBar.update(settings.enabled, settings.soundDirectory, true);
    },
  );
  try {
    await audio.start(settings.soundDirectory);
  } catch {
    diagnostics.technicalWarning("audio-worker-start-failed");
  }

  const installer = new HookInstaller(paths, context.extensionPath);
  try {
    const result = await installer.install();
    if (result.changed) {
      void vscode.window.showInformationMessage(
        "Codex Audio Signals added lifecycle hooks. Open an interactive Codex CLI (not the VS Code chat), enter /hooks, then review and trust them.",
      );
    }
  } catch {
    diagnostics.technicalWarning("hook-install-failed-hooks-json-left-unchanged");
  }

  const deduplicator = new EventDeduplicator({ enabled: settings.dropDuplicateEvents });
  const transcript = new TranscriptProvider(
    paths,
    settings.blockItemTypes,
    settings.monitorAllThreads,
    () => diagnostics.technicalWarning("transcript-provider-read-failed"),
  );
  const providers: EventProvider[] = [
    new ExtensionApiProvider(),
    new AppServerProvider(),
    new HookEventProvider(paths, () => diagnostics.technicalWarning("hook-event-bus-read-failed")),
    transcript,
  ];

  const route = (event: CodexEvent): void => {
    const accepted = deduplicator.accept(event);
    diagnostics.event(event, accepted);
    void runtimeState.record(event, accepted).catch(() => diagnostics.technicalWarning("state-write-failed"));
    if (!accepted) {
      return;
    }
    if (event.kind === "turn" && !shouldPlayTurn(event, settings)) {
      return;
    }
    audio.enqueue(event.kind);
  };

  for (const provider of providers) {
    try {
      diagnostics.provider(provider.name, await provider.start(route));
    } catch {
      diagnostics.provider(provider.name, {
        available: false,
        detail: "Provider failed to start; no user payload was logged.",
        warning: true,
      });
    }
  }

  const refreshUi = async (): Promise<void> => {
    await updateCodexViewContext(settings.enabled);
    statusBar.update(settings.enabled, settings.soundDirectory, diagnostics.hasWarning);
  };
  await refreshUi();

  const setAudioEnabled = async (enabled: boolean): Promise<void> => {
    await setEnabled(enabled);
  };
  const playTest = (kind: "reasoning" | "block" | "turn"): void => {
    audio.enqueue(kind, { force: true, ignoreInterval: true });
  };
  const registrations: Array<[string, (...args: any[]) => unknown]> = [
    ["codexAudio.toggle", () => setAudioEnabled(!settings.enabled)],
    ["codexAudio.enable", () => setAudioEnabled(true)],
    ["codexAudio.disable", () => setAudioEnabled(false)],
    ["codexAudio.openSoundFolder", () => vscode.env.openExternal(vscode.Uri.file(settings.soundDirectory))],
    ["codexAudio.reloadSounds", async () => {
      await ensureSounds(context.extensionPath, settings.soundDirectory);
      await audio.reload(settings.soundDirectory);
      void vscode.window.showInformationMessage("Codex Audio Signals reloaded reasoning.wav, block.wav, and turn.wav.");
    }],
    ["codexAudio.testReasoning", () => playTest("reasoning")],
    ["codexAudio.testBlock", () => playTest("block")],
    ["codexAudio.testTurn", () => playTest("turn")],
    ["codexAudio.simulateEventSequence", () => {
      for (const kind of ["reasoning", "reasoning", "block", "reasoning", "block", "turn"] as const) {
        audio.enqueue(kind, { force: true, ignoreInterval: true });
      }
    }],
    ["codexAudio.showDiagnostics", () => diagnostics.show(paths, settings, audio.queueSize)],
    ["codexAudio.uninstallHooks", async () => {
      const choice = await vscode.window.showWarningMessage(
        "Remove only the Codex Audio Signals handlers from the user hooks.json? Other hooks will be preserved and a backup will be created.",
        { modal: true },
        "Remove Codex Audio hooks",
      );
      if (choice === "Remove Codex Audio hooks") {
        const result = await installer.uninstall();
        void vscode.window.showInformationMessage(result.changed
          ? `Codex Audio hooks removed. Backup: ${result.backupPath ?? "not required"}`
          : "Codex Audio hooks were not installed.");
      }
    }],
  ];
  for (const [command, handler] of registrations) {
    context.subscriptions.push(vscode.commands.registerCommand(command, handler));
  }

  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(async (event) => {
    if (!event.affectsConfiguration("codexAudio")) {
      return;
    }
    const previousDirectory = settings.soundDirectory;
    settings = readSettings(paths);
    diagnostics.configure(settings);
    deduplicator.setEnabled(settings.dropDuplicateEvents);
    transcript.configure(settings.blockItemTypes, settings.monitorAllThreads);
    audio.configure(controllerSettings(settings));
    await ensureSounds(context.extensionPath, settings.soundDirectory);
    await runtimeState.configure(settings);
    if (previousDirectory !== settings.soundDirectory) {
      await audio.reload(settings.soundDirectory);
    }
    await refreshUi();
  }));

  shutdown = async () => {
    await Promise.allSettled(providers.map((provider) => provider.stop()));
    await audio.stop();
  };
}

export async function deactivate(): Promise<void> {
  await shutdown?.();
  shutdown = undefined;
}
