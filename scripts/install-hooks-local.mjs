import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const { HookInstaller } = require("../out/hooks/installer.js");
const { createPaths, ensureStateDirectories } = require("../out/paths.js");
const { ensureSounds } = require("../out/audio/ensure-sounds.js");
const { writeHookState } = require("../out/state.js");

const extensionPath = resolve(".");
const paths = createPaths();
await ensureStateDirectories(paths);
await ensureSounds(extensionPath, paths.sounds);
await writeHookState(paths, {
  enabled: true,
  signalEnabled: { reasoning: true, block: true, turn: true },
});
const result = await new HookInstaller(paths, extensionPath).install();
console.log(JSON.stringify({
  changed: result.changed,
  configPath: result.configPath,
  bridgePath: result.bridgePath,
  backupPath: result.backupPath ?? null,
  events: result.events,
  sounds: paths.sounds,
}, null, 2));
