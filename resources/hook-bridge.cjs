"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

function codexHome() {
  return process.env.CODEX_HOME && process.env.CODEX_HOME.trim()
    ? path.resolve(process.env.CODEX_HOME)
    : path.join(os.homedir(), ".codex");
}

function safeString(value, maxLength = 256) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, value) {
  const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temporary, filePath);
}

function registerSession(filePath, input, timestamp) {
  const sessionId = safeString(input.session_id);
  if (!sessionId) {
    return;
  }
  const current = readJson(filePath, { version: 1, sessions: {} });
  const sessions = current && typeof current.sessions === "object" && current.sessions !== null
    ? current.sessions
    : {};
  sessions[sessionId] = {
    sessionId,
    turnId: safeString(input.turn_id),
    transcriptPath: safeString(input.transcript_path, 4096),
    updatedAt: timestamp,
  };
  const entries = Object.values(sessions)
    .filter((entry) => entry && typeof entry === "object")
    .sort((left, right) => Number(right.updatedAt || 0) - Number(left.updatedAt || 0))
    .slice(0, 128);
  writeJsonAtomic(filePath, {
    version: 1,
    sessions: Object.fromEntries(entries.map((entry) => [entry.sessionId, entry])),
  });
}

function appendEvent(filePath, event) {
  fs.appendFileSync(filePath, `${JSON.stringify(event)}\n`, { encoding: "utf8", mode: 0o600 });
}

function main() {
  const root = path.join(codexHome(), "audio-signals");
  fs.mkdirSync(root, { recursive: true });
  const state = readJson(path.join(root, "state.json"), {
    enabled: false,
    signals: { block: false, turn: false },
  });
  const raw = fs.readFileSync(0, "utf8");
  const input = raw.trim() ? JSON.parse(raw) : {};
  const timestamp = Date.now();
  const eventName = safeString(input.hook_event_name);

  if (eventName === "SessionStart" || eventName === "UserPromptSubmit") {
    registerSession(path.join(root, "active-sessions.json"), input, timestamp);
  } else if (eventName === "PostToolUse" && state.enabled && state.signals && state.signals.block) {
    const toolName = safeString(input.tool_name || input.name);
    const itemId = safeString(input.tool_use_id || input.tool_call_id || input.call_id)
      || `${toolName || "tool"}-${timestamp}`;
    appendEvent(path.join(root, "events.jsonl"), {
      timestamp,
      kind: "block",
      sessionId: safeString(input.session_id),
      turnId: safeString(input.turn_id),
      itemId,
      toolName,
    });
  } else if (eventName === "Stop" && state.enabled && state.signals && state.signals.turn) {
    const status = ["completed", "failed", "interrupted"].includes(input.status)
      ? input.status
      : "completed";
    appendEvent(path.join(root, "events.jsonl"), {
      timestamp,
      kind: "turn",
      sessionId: safeString(input.session_id),
      turnId: safeString(input.turn_id),
      itemId: "",
      toolName: "",
      status,
    });
  }

  if (eventName === "Stop") {
    process.stdout.write("{}\n");
  }
}

try {
  main();
} catch {
  // Hooks must never block or leak payloads through logs. A zero exit keeps Codex running.
  if (process.argv.includes("--stop")) {
    process.stdout.write("{}\n");
  }
}
