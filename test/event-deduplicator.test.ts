import assert from "node:assert/strict";
import test from "node:test";
import { EventDeduplicator } from "../src/codex/event-deduplicator";
import { BlockEvent, ReasoningEvent, TurnEvent } from "../src/codex/events";

const base = { timestamp: 1, sessionId: "session", turnId: "turn", provider: "hooks" as const };

test("deduplicates reasoning by session, turn, item, and summary index", () => {
  const dedupe = new EventDeduplicator();
  const event: ReasoningEvent = { ...base, provider: "transcript", kind: "reasoning", itemId: "item", summaryIndex: 2 };
  assert.equal(dedupe.accept(event), true);
  assert.equal(dedupe.accept({ ...event, provider: "app-server" }), false);
  assert.equal(dedupe.accept({ ...event, summaryIndex: 3 }), true);
});

test("deduplicates blocks by session, turn, and item", () => {
  const dedupe = new EventDeduplicator();
  const event: BlockEvent = { ...base, kind: "block", itemId: "item" };
  assert.equal(dedupe.accept(event), true);
  assert.equal(dedupe.accept({ ...event, provider: "transcript", toolName: "synthetic" }), false);
  assert.equal(dedupe.accept({ ...event, itemId: "other" }), true);
});

test("deduplicates turns independently from status or provider", () => {
  const dedupe = new EventDeduplicator();
  const event: TurnEvent = { ...base, kind: "turn", status: "completed" };
  assert.equal(dedupe.accept(event), true);
  assert.equal(dedupe.accept({ ...event, provider: "transcript", status: "failed" }), false);
});

test("can disable duplicate dropping", () => {
  const dedupe = new EventDeduplicator({ enabled: false });
  const event: TurnEvent = { ...base, kind: "turn", status: "completed" };
  assert.equal(dedupe.accept(event), true);
  assert.equal(dedupe.accept(event), true);
});
