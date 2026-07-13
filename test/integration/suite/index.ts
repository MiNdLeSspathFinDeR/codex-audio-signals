import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";

interface SafeCliCounts {
  threadStarted: number;
  itemCompleted: number;
  turnCompleted: number;
  turnFailed: number;
  errors: number;
}

function runCodex(workspace: string): Promise<SafeCliCounts> {
  const counts: SafeCliCounts = { threadStarted: 0, itemCompleted: 0, turnCompleted: 0, turnFailed: 0, errors: 0 };
  const prompt = [
    "Synthetic Codex Audio Signals integration check in this isolated temporary directory only.",
    "Work in several explicit stages so the UI emits multiple visible reasoning summaries.",
    "First use a read-only command to list the current directory, then wait about 1500 ms.",
    "Next create integration-probe.txt with exactly the text ok using the file-change tool.",
    "Then read the new file with a separate safe command, verify it, and finish with a short done response.",
    "Do not inspect or modify anything outside the current directory.",
  ].join(" ");

  return new Promise((resolve, reject) => {
    const child = spawn("codex", [
      "exec",
      "--json",
      "--color",
      "never",
      "--skip-git-repo-check",
      "--sandbox",
      "workspace-write",
      "--cd",
      workspace,
      "-",
    ], {
      cwd: workspace,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    let pending = "";
    const inspectLine = (line: string): void => {
      try {
        const event = JSON.parse(line) as { type?: unknown };
        if (event.type === "thread.started") {
          counts.threadStarted += 1;
        } else if (event.type === "item.completed") {
          counts.itemCompleted += 1;
        } else if (event.type === "turn.completed") {
          counts.turnCompleted += 1;
        } else if (event.type === "turn.failed") {
          counts.turnFailed += 1;
        } else if (event.type === "error") {
          counts.errors += 1;
        }
      } catch {
        // Non-JSON diagnostics are ignored and never copied into test output.
      }
    };
    child.stdout.on("data", (chunk: Buffer) => {
      const lines = `${pending}${chunk.toString("utf8")}`.split(/\r?\n/);
      pending = lines.pop() ?? "";
      for (const line of lines) {
        inspectLine(line);
      }
    });
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error("Timed out waiting for the synthetic Codex integration turn."));
    }, 180_000);
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      if (pending) {
        inspectLine(pending);
      }
      if (code === 0) {
        resolve(counts);
      } else {
        reject(new Error(`Synthetic Codex process exited with code ${String(code)}.`));
      }
    });
    child.stdin.end(prompt, "utf8");
  });
}

async function waitForExtensionEvents(statePath: string): Promise<{ reasoning: number; block: number; turn: number; sequence: string[] }> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const state = JSON.parse(await readFile(statePath, "utf8")) as {
        acceptedEventCounts?: { reasoning?: number; block?: number; turn?: number };
        recentEventSequence?: Array<{ kind?: string }>;
      };
      const result = {
        reasoning: state.acceptedEventCounts?.reasoning ?? 0,
        block: state.acceptedEventCounts?.block ?? 0,
        turn: state.acceptedEventCounts?.turn ?? 0,
        sequence: (state.recentEventSequence ?? []).flatMap((entry) => typeof entry.kind === "string" ? [entry.kind] : []),
      };
      if (result.block >= 2 && result.turn >= 1) {
        return result;
      }
    } catch {
      // The state file is atomically replaced; retry if this read races a rename.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Installed extension did not observe the required real block/turn events in time.");
}

export async function run(): Promise<void> {
  const workspace = process.env.CODEX_AUDIO_INTEGRATION_WORKSPACE;
  assert.ok(workspace, "CODEX_AUDIO_INTEGRATION_WORKSPACE must be set.");
  const extension = vscode.extensions.getExtension("local.codex-audio-signals");
  assert.ok(extension, "Codex Audio Signals extension was not loaded.");
  await extension.activate();

  const commands = await vscode.commands.getCommands(true);
  for (const command of [
    "codexAudio.toggle",
    "codexAudio.testReasoning",
    "codexAudio.testBlock",
    "codexAudio.testTurn",
    "codexAudio.simulateEventSequence",
    "codexAudio.showDiagnostics",
  ]) {
    assert.ok(commands.includes(command), `Missing registered command: ${command}`);
  }

  await vscode.commands.executeCommand("codexAudio.testReasoning");
  await vscode.commands.executeCommand("codexAudio.testBlock");
  await vscode.commands.executeCommand("codexAudio.testTurn");

  const cli = await runCodex(workspace);
  console.log(JSON.stringify({ safeCliCounts: cli }));
  assert.equal(cli.threadStarted, 1);
  assert.ok(cli.itemCompleted >= 3, "Codex did not complete the expected synthetic items.");
  assert.equal(cli.turnCompleted, 1);
  assert.equal((await readFile(path.join(workspace, "integration-probe.txt"), "utf8")).trim(), "ok");

  const codexHome = process.env.CODEX_HOME?.trim() || path.join(process.env.USERPROFILE ?? "", ".codex");
  const observed = await waitForExtensionEvents(path.join(codexHome, "audio-signals", "state.json"));
  assert.ok(observed.sequence.includes("block"));
  assert.ok(observed.sequence.includes("turn"));
  console.log(JSON.stringify({
    safeIntegrationResult: {
      cli,
      extension: {
        reasoning: observed.reasoning,
        block: observed.block,
        turn: observed.turn,
        reasoningAvailable: observed.reasoning > 0,
      },
      probeVerified: true,
    },
  }));
}
