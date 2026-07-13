import assert from "node:assert/strict";
import test from "node:test";
import { AudioBackend } from "../src/audio/audio-backend";
import { AudioController, AudioControllerSettings } from "../src/audio/audio-controller";
import { SignalKind } from "../src/codex/events";

class FakeBackend implements AudioBackend {
  public readonly played: SignalKind[] = [];
  public hold: Promise<void> | undefined;
  public async start(_soundDirectory: string): Promise<void> {}
  public async play(kind: SignalKind): Promise<void> {
    this.played.push(kind);
    await this.hold;
  }
  public async reload(_soundDirectory: string): Promise<void> {}
  public async shutdown(): Promise<void> {}
}

function settings(overrides: Partial<AudioControllerSettings> = {}): AudioControllerSettings {
  return {
    enabled: true,
    signalEnabled: { reasoning: true, block: true, turn: true },
    minIntervalMs: { reasoning: 250, block: 150, turn: 0 },
    maxQueueSize: 64,
    ...overrides,
  };
}

test("does not enqueue audio while disabled", async () => {
  const backend = new FakeBackend();
  const controller = new AudioController(backend, settings({ enabled: false }), () => {});
  await controller.start("synthetic");
  assert.equal(controller.enqueue("turn"), false);
  assert.deepEqual(backend.played, []);
  await controller.stop();
});

test("bounds the queue and reports overflow", async () => {
  const backend = new FakeBackend();
  let release!: () => void;
  backend.hold = new Promise<void>((resolve) => { release = resolve; });
  const warnings: string[] = [];
  const controller = new AudioController(backend, settings({ maxQueueSize: 2 }), (message) => warnings.push(message));
  await controller.start("synthetic");
  assert.equal(controller.enqueue("reasoning"), true);
  assert.equal(controller.enqueue("block"), true);
  assert.equal(controller.enqueue("turn"), false);
  assert.equal(warnings.length, 1);
  release();
  await new Promise((resolve) => setImmediate(resolve));
  await controller.stop();
});

test("keeps simultaneous block and turn signals in order", async () => {
  const backend = new FakeBackend();
  const controller = new AudioController(backend, settings(), () => {});
  await controller.start("synthetic");
  assert.equal(controller.enqueue("block"), true);
  assert.equal(controller.enqueue("turn"), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(backend.played, ["block", "turn"]);
  await controller.stop();
});
