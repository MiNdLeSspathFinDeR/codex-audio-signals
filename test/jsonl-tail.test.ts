import assert from "node:assert/strict";
import test from "node:test";
import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { JsonlAccumulator, JsonlFileTail } from "../src/codex/jsonl-tail";

test("buffers a partially written final JSONL line", () => {
  const accumulator = new JsonlAccumulator();
  assert.deepEqual(accumulator.push('{"kind":"block"'), []);
  assert.ok(accumulator.pendingLength > 0);
  assert.deepEqual(accumulator.push("}\n{\"kind\":\"turn\"}\n"), [
    '{"kind":"block"}',
    '{"kind":"turn"}',
  ]);
  assert.equal(accumulator.pendingLength, 0);
});

test("starts at EOF and handles truncation/rotation without replay", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "codex-audio-tail-"));
  const file = path.join(directory, "events.jsonl");
  try {
    await writeFile(file, "historical\n", "utf8");
    const tail = new JsonlFileTail(file, { startAtEnd: true });
    await tail.initialize();
    assert.deepEqual(await tail.poll(), []);
    await appendFile(file, "new-one\npartial", "utf8");
    assert.deepEqual(await tail.poll(), ["new-one"]);
    await appendFile(file, "-line\n", "utf8");
    assert.deepEqual(await tail.poll(), ["partial-line"]);
    await writeFile(file, "rotated\n", "utf8");
    assert.deepEqual(await tail.poll(), ["rotated"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
