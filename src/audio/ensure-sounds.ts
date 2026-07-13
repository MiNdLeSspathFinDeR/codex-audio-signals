import * as path from "node:path";
import { constants } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";

const SOUND_FILES = ["reasoning.wav", "block.wav", "turn.wav"] as const;

async function copyIfMissing(source: string, destination: string): Promise<void> {
  try {
    await copyFile(source, destination, constants.COPYFILE_EXCL);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code !== "EEXIST") {
      throw error;
    }
  }
}

export async function ensureSounds(extensionPath: string, directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  const defaults = path.join(extensionPath, "resources", "default-sounds");
  await Promise.all(SOUND_FILES.map((file) => copyIfMissing(
    path.join(defaults, file),
    path.join(directory, file),
  )));
}
