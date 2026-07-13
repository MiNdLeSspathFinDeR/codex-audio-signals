import assert from "node:assert/strict";
import test from "node:test";
import { TranscriptAdapter } from "../src/codex/transcript-adapter";
import { BLOCK_ITEM_TYPES } from "../src/codex/events";

test("normalizes the current synthetic rollout schema without retaining text", () => {
  const adapter = new TranscriptAdapter({
    blockItemTypes: new Set(BLOCK_ITEM_TYPES),
    now: () => 100,
  });
  const lines = [
    { timestamp: "synthetic", type: "session_meta", payload: { id: "session" } },
    { timestamp: "synthetic", type: "turn_context", payload: { turn_id: "turn" } },
    { timestamp: "synthetic", type: "event_msg", payload: { type: "agent_reasoning", text: "discarded synthetic text" } },
    { timestamp: "synthetic", type: "event_msg", payload: { type: "agent_reasoning", text: "discarded synthetic text" } },
    { timestamp: "synthetic", type: "event_msg", payload: { type: "exec_command_end", call_id: "call", aggregated_output: "discarded" } },
    { timestamp: "synthetic", type: "event_msg", payload: { type: "task_complete", turn_id: "turn", last_agent_message: "discarded" } },
  ];
  const events = lines.flatMap((line) => adapter.parseLine(JSON.stringify(line)));
  assert.deepEqual(events.map((event) => event.kind), ["reasoning", "reasoning", "block", "turn"]);
  assert.deepEqual(events.filter((event) => event.kind === "reasoning").map((event) => event.summaryIndex), [0, 1]);
  assert.equal(JSON.stringify(events).includes("discarded"), false);
});

test("uses only non-empty visible summary structure and rejects encrypted-only reasoning", () => {
  let unsupported = 0;
  const adapter = new TranscriptAdapter({
    sessionId: "session",
    blockItemTypes: new Set(BLOCK_ITEM_TYPES),
    onUnsupportedReasoning: () => { unsupported += 1; },
  });
  adapter.parseLine(JSON.stringify({
    timestamp: "synthetic",
    type: "turn_context",
    payload: { turn_id: "turn" },
  }));
  const hidden = adapter.parseLine(JSON.stringify({
    timestamp: "synthetic",
    type: "response_item",
    payload: { type: "reasoning", id: "hidden", encrypted_content: "discarded", summary: [] },
  }));
  const visible = adapter.parseLine(JSON.stringify({
    timestamp: "synthetic",
    type: "response_item",
    payload: { type: "reasoning", id: "visible", summary: [{ text: "discarded" }, { text: "discarded" }] },
  }));
  assert.deepEqual(hidden, []);
  assert.equal(unsupported, 1);
  assert.deepEqual(visible.map((event) => event.kind === "reasoning" ? event.summaryIndex : -1), [0, 1]);
  assert.equal(JSON.stringify(visible).includes("discarded"), false);
});
