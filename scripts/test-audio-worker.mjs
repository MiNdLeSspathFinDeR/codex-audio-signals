import { createRequire } from "node:module";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

if (process.platform !== "win32") {
  console.log(JSON.stringify({ skipped: true, reason: "windows-only" }));
  process.exit(0);
}

const require = createRequire(import.meta.url);
const { WindowsAudioBackend } = require("../out/audio/windows-audio-backend.js");
const extensionPath = path.resolve(".");
const sounds = path.resolve(await mkdtemp(path.join(os.tmpdir(), "codex-audio-worker-test-")));
const allowedRoot = `${path.resolve(os.tmpdir())}${path.sep}`.toLowerCase();
if (!`${sounds}${path.sep}`.toLowerCase().startsWith(allowedRoot)) {
  throw new Error(`Refusing to use unexpected audio test path: ${sounds}`);
}
await Promise.all(["reasoning.wav", "block.wav", "turn.wav"].map((name) =>
  copyFile(path.join(extensionPath, "resources", "default-sounds", name), path.join(sounds, name))
));
const primary = new WindowsAudioBackend(extensionPath);
const competing = new WindowsAudioBackend(extensionPath);
let mutexRejectedSecondWorker = false;

try {
  await primary.start(sounds);
  try {
    await competing.start(sounds);
  } catch {
    mutexRejectedSecondWorker = true;
  }
  await primary.play("reasoning");
  await primary.play("block");
  await primary.play("turn");
  await primary.reload(sounds);
} finally {
  await Promise.allSettled([primary.shutdown(), competing.shutdown()]);
  await rm(sounds, { recursive: true, force: true });
}

if (!mutexRejectedSecondWorker) {
  throw new Error("The Windows mutex did not reject a second audio worker.");
}
console.log(JSON.stringify({
  ready: true,
  sequence: ["reasoning", "block", "turn"],
  reload: true,
  mutexRejectedSecondWorker,
}));
