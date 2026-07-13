import { access, mkdtemp, mkdir, rm } from "node:fs/promises";
import { constants } from "node:fs";
import os from "node:os";
import path from "node:path";
import vscodeTestElectron from "@vscode/test-electron";

const { runTests } = vscodeTestElectron;

if (process.env.CODEX_AUDIO_RUN_LIVE_INTEGRATION !== "1") {
  throw new Error([
    "Live integration is disabled by default because it starts a real Codex turn,",
    "consumes account usage, and uses the active user's Codex configuration.",
    "Set CODEX_AUDIO_RUN_LIVE_INTEGRATION=1 only after reviewing the test.",
  ].join(" "));
}

const executable = process.env.VSCODE_EXECUTABLE_PATH
  ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code", "Code.exe");
await access(executable, constants.X_OK);

const tempRoot = path.resolve(await mkdtemp(path.join(os.tmpdir(), "codex-audio-vscode-")));
const workspace = path.join(tempRoot, "workspace");
const userData = path.join(tempRoot, "user-data");
await Promise.all([mkdir(workspace), mkdir(userData)]);
process.env.CODEX_AUDIO_INTEGRATION_WORKSPACE = workspace;
const allowedRoot = `${path.resolve(os.tmpdir())}${path.sep}`.toLowerCase();
if (!`${tempRoot}${path.sep}`.toLowerCase().startsWith(allowedRoot)) {
  throw new Error(`Refusing to use unexpected integration path: ${tempRoot}`);
}
const inheritedElectronNodeMode = process.env.ELECTRON_RUN_AS_NODE;
delete process.env.ELECTRON_RUN_AS_NODE;

try {
  await runTests({
    vscodeExecutablePath: executable,
    extensionDevelopmentPath: path.resolve("."),
    extensionTestsPath: path.resolve("out-test", "test", "integration", "suite", "index.js"),
    launchArgs: [
      workspace,
      "--disable-extensions",
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      "--user-data-dir",
      userData,
    ],
  });
} finally {
  if (inheritedElectronNodeMode !== undefined) {
    process.env.ELECTRON_RUN_AS_NODE = inheritedElectronNodeMode;
  }
  await rm(tempRoot, { recursive: true, force: true });
}
