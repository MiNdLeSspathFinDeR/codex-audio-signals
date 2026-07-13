import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { HookInstaller } from "../src/hooks/installer";
import { createPaths } from "../src/paths";

test("merges hooks without losing handlers and is idempotent", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "codex-audio-hooks-"));
  const paths = createPaths(home);
  try {
    await mkdir(paths.backups, { recursive: true });
    const existing = {
      custom: { preserved: true },
      hooks: {
        PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "existing-handler" }] }],
        UserPromptSubmit: [{
          hooks: [{
            type: "command",
            command: "old audio-signals bridge.cjs",
            commandWindows: "old audio-signals bridge.cjs",
            timeout: 5,
            statusMessage: "Codex Audio Signals",
          }],
        }],
      },
    };
    await writeFile(paths.hooksConfig, `${JSON.stringify(existing, null, 2)}\n`, "utf8");
    const installer = new HookInstaller(paths, process.cwd());
    const first = await installer.install();
    assert.equal(first.changed, true);
    assert.ok(first.backupPath);
    const merged = JSON.parse(await readFile(paths.hooksConfig, "utf8")) as typeof existing;
    assert.deepEqual(merged.custom, { preserved: true });
    assert.equal(merged.hooks.PostToolUse[0]?.hooks[0]?.command, "existing-handler");
    const generated = merged as unknown as {
      hooks: {
        UserPromptSubmit: Array<{ hooks: Array<{ commandWindows?: string }> }>;
      };
    };
    const commandWindows = generated.hooks.UserPromptSubmit[0]?.hooks[0]?.commandWindows;
    assert.match(commandWindows ?? "", /^& "/);
    assert.doesNotMatch(commandWindows ?? "", /old audio-signals/);
    if (process.platform === "win32") {
      const hookRun = spawnSync(
        "powershell.exe",
        ["-NoProfile", "-Command", commandWindows ?? ""],
        {
          encoding: "utf8",
          env: { ...process.env, CODEX_HOME: home },
          input: JSON.stringify({
            hook_event_name: "UserPromptSubmit",
            session_id: "windows-command-test",
          }),
        },
      );
      assert.equal(hookRun.status, 0, hookRun.stderr);
    }
    const second = await installer.install();
    assert.equal(second.changed, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("leaves an invalid hooks.json unchanged", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "codex-audio-hooks-invalid-"));
  const paths = createPaths(home);
  try {
    await mkdir(paths.backups, { recursive: true });
    await writeFile(paths.hooksConfig, "{invalid", "utf8");
    const installer = new HookInstaller(paths, process.cwd());
    await assert.rejects(installer.install(), /invalid/);
    assert.equal(await readFile(paths.hooksConfig, "utf8"), "{invalid");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
