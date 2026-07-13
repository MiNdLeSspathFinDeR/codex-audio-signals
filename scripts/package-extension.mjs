import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";

const manifest = JSON.parse(await readFile(path.resolve("package.json"), "utf8"));
if (typeof manifest.version !== "string" || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(manifest.version)) {
  throw new Error("package.json contains an invalid extension version.");
}

const executable = path.resolve("node_modules", "@vscode", "vsce", "vsce");
const output = `codex-audio-signals-${manifest.version}.vsix`;
const result = spawnSync(process.execPath, [
  executable,
  "package",
  "--no-dependencies",
  "-o",
  output,
], {
  cwd: path.resolve("."),
  stdio: "inherit",
  windowsHide: true,
});

if (result.error) {
  throw result.error;
}
if (result.status !== 0) {
  throw new Error(`vsce exited with code ${String(result.status)}.`);
}
