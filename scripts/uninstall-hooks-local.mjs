import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const { HookInstaller } = require("../out/hooks/installer.js");
const { createPaths, ensureStateDirectories } = require("../out/paths.js");

const paths = createPaths();
await ensureStateDirectories(paths);
const result = await new HookInstaller(paths, resolve(".")).uninstall();
console.log(JSON.stringify({
  changed: result.changed,
  configPath: result.configPath,
  backupPath: result.backupPath ?? null,
}, null, 2));
