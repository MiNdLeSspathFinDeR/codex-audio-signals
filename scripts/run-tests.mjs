import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

async function findTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await findTests(target));
    } else if (entry.name.endsWith(".test.js")) {
      files.push(target);
    }
  }
  return files;
}

const tests = (await findTests(resolve("out-test", "test"))).sort();
if (tests.length === 0) {
  throw new Error("No compiled tests were found.");
}

const child = spawn(process.execPath, ["--test", ...tests], {
  stdio: "inherit",
  windowsHide: true,
});
child.once("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  if (signal) {
    console.error(`Test process stopped by ${signal}.`);
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 1;
  }
});
