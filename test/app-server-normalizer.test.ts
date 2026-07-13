import assert from "node:assert/strict";
import test from "node:test";
import { AppServerEventNormalizer } from "../src/codex/app-server-normalizer";
import { BLOCK_ITEM_TYPES } from "../src/codex/events";

test("normalizes App Server reasoning, block, and turn events", () => {
  const normalizer = new AppServerEventNormalizer({
    blockItemTypes: new Set(BLOCK_ITEM_TYPES),
    now: () => 42,
  });
  const reasoning = normalizer.normalize({
    method: "item/reasoning/summaryPartAdded",
    params: { threadId: "s", turnId: "t", itemId: "r", summaryIndex: 3 },
  });
  assert.deepEqual(reasoning, [{
    kind: "reasoning",
    timestamp: 42,
    sessionId: "s",
    turnId: "t",
    itemId: "r",
    summaryIndex: 3,
    provider: "app-server",
  }]);

  const block = normalizer.normalize({
    method: "item/completed",
    params: { threadId: "s", turnId: "t", item: { id: "b", type: "commandExecution" } },
  });
  assert.equal(block[0]?.kind, "block");

  const turn = normalizer.normalize({
    method: "turn/completed",
    params: { threadId: "s", turn: { id: "t", status: "failed" } },
  });
  assert.equal(turn[0]?.kind, "turn");
  assert.equal(turn[0]?.kind === "turn" ? turn[0].status : undefined, "failed");
});

test("detects each reasoning section once and ignores text deltas with the same index", () => {
  const normalizer = new AppServerEventNormalizer({ blockItemTypes: new Set(BLOCK_ITEM_TYPES) });
  const first = normalizer.normalize({
    method: "item/reasoning/summaryTextDelta",
    params: { threadId: "s", turnId: "t", itemId: "r", summaryIndex: 0, delta: "synthetic" },
  });
  const duplicate = normalizer.normalize({
    method: "item/reasoning/summaryTextDelta",
    params: { threadId: "s", turnId: "t", itemId: "r", summaryIndex: 0, delta: "synthetic" },
  });
  const next = normalizer.normalize({
    method: "item/reasoning/summaryTextDelta",
    params: { threadId: "s", turnId: "t", itemId: "r", summaryIndex: 1, delta: "synthetic" },
  });
  assert.equal(first.length, 1);
  assert.equal(duplicate.length, 0);
  assert.equal(next.length, 1);
});

test("does not treat messages or reasoning items as blocks", () => {
  const normalizer = new AppServerEventNormalizer({ blockItemTypes: new Set(BLOCK_ITEM_TYPES) });
  for (const type of ["userMessage", "agentMessage", "reasoning"]) {
    assert.deepEqual(normalizer.normalize({
      method: "item/completed",
      params: { threadId: "s", turnId: "t", item: { id: type, type } },
    }), []);
  }
});
