import { BlockEvent, CodexEvent, TurnStatus } from "./events";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : undefined;
}

function text(...values: unknown[]): string | undefined {
  return values.find((candidate): candidate is string => typeof candidate === "string" && candidate.length > 0);
}

function toolItemType(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("apply_patch") || lower === "edit" || lower === "write") {
    return "fileChange";
  }
  if (lower.includes("shell") || lower.includes("command") || lower === "bash") {
    return "commandExecution";
  }
  if (lower.startsWith("mcp__")) {
    return "mcpToolCall";
  }
  if (lower.includes("collab") || lower.includes("agent")) {
    return "collabToolCall";
  }
  if (lower.includes("web_search") || lower === "websearch") {
    return "webSearch";
  }
  if (lower.includes("view_image") || lower === "imageview") {
    return "imageView";
  }
  return "dynamicToolCall";
}

export interface TranscriptAdapterOptions {
  sessionId?: string;
  blockItemTypes: ReadonlySet<string>;
  now?: () => number;
  onUnsupportedReasoning?: () => void;
}

export class TranscriptAdapter {
  private sessionId: string;
  private turnId = "unknown-turn";
  private readonly reasoningIndexByTurn = new Map<string, number>();
  private readonly pendingTools = new Map<string, { name: string; itemType: string }>();
  private blockItemTypes: ReadonlySet<string>;
  private readonly now: () => number;
  private readonly onUnsupportedReasoning: () => void;
  private warnedUnsupportedReasoning = false;

  public constructor(options: TranscriptAdapterOptions) {
    this.sessionId = options.sessionId ?? "unknown-session";
    this.blockItemTypes = options.blockItemTypes;
    this.now = options.now ?? Date.now;
    this.onUnsupportedReasoning = options.onUnsupportedReasoning ?? (() => {});
  }

  public setBlockItemTypes(types: ReadonlySet<string>): void {
    this.blockItemTypes = types;
  }

  public parseLine(line: string): CodexEvent[] {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return [];
    }
    const envelope = record(parsed);
    const payload = record(envelope?.payload);
    if (!envelope || !payload) {
      return [];
    }
    const envelopeType = text(envelope.type);
    if (envelopeType === "session_meta") {
      this.sessionId = text(payload.id, payload.session_id) ?? this.sessionId;
      return [];
    }
    if (envelopeType === "turn_context") {
      this.turnId = text(payload.turn_id) ?? this.turnId;
      return [];
    }
    if (envelopeType === "response_item") {
      return this.responseItem(payload);
    }
    if (envelopeType !== "event_msg") {
      return [];
    }
    return this.eventMessage(payload);
  }

  private responseItem(payload: JsonRecord): CodexEvent[] {
    const type = text(payload.type);
    const callId = text(payload.call_id, payload.id);
    if (type === "reasoning") {
      const summaries = Array.isArray(payload.summary) ? payload.summary : [];
      if (summaries.length === 0) {
        if (!this.warnedUnsupportedReasoning) {
          this.warnedUnsupportedReasoning = true;
          this.onUnsupportedReasoning();
        }
        return [];
      }
      const itemId = text(payload.id) ?? `visible-summary-${this.turnId}`;
      return summaries.map((_summary, summaryIndex) => ({
        kind: "reasoning" as const,
        timestamp: this.now(),
        sessionId: this.sessionId,
        turnId: this.turnId,
        itemId,
        summaryIndex,
        provider: "transcript" as const,
      }));
    }
    if ((type === "function_call" || type === "custom_tool_call") && callId) {
      const name = text(payload.name) ?? "dynamic-tool";
      this.pendingTools.set(callId, { name, itemType: toolItemType(name) });
      return [];
    }
    if ((type === "function_call_output" || type === "custom_tool_call_output") && callId) {
      const pending = this.pendingTools.get(callId) ?? { name: "dynamic-tool", itemType: "dynamicToolCall" };
      this.pendingTools.delete(callId);
      return this.block(callId, pending.itemType, pending.name);
    }
    return [];
  }

  private eventMessage(payload: JsonRecord): CodexEvent[] {
    const type = text(payload.type);
    const messageTurnId = text(payload.turn_id);
    if (messageTurnId) {
      this.turnId = messageTurnId;
    }
    switch (type) {
      case "task_started":
        return [];
      case "agent_reasoning": {
        const index = this.reasoningIndexByTurn.get(this.turnId) ?? 0;
        this.reasoningIndexByTurn.set(this.turnId, index + 1);
        return [{
          kind: "reasoning",
          timestamp: this.now(),
          sessionId: this.sessionId,
          turnId: this.turnId,
          itemId: `visible-summary-${this.turnId}`,
          summaryIndex: index,
          provider: "transcript",
        }];
      }
      case "exec_command_end":
        return this.block(text(payload.call_id) ?? `command-${this.now()}`, "commandExecution");
      case "patch_apply_end":
        return this.block(text(payload.call_id) ?? `patch-${this.now()}`, "fileChange");
      case "web_search_end":
        return this.block(text(payload.call_id) ?? `search-${this.now()}`, "webSearch");
      case "view_image_tool_call":
        return this.block(text(payload.call_id) ?? `image-${this.now()}`, "imageView");
      case "task_complete":
        return [this.turn("completed")];
      case "turn_aborted":
        return [this.turn("interrupted")];
      default:
        return [];
    }
  }

  private block(itemId: string, itemType: string, toolName?: string): BlockEvent[] {
    if (!this.blockItemTypes.has(itemType)) {
      return [];
    }
    return [{
      kind: "block",
      timestamp: this.now(),
      sessionId: this.sessionId,
      turnId: this.turnId,
      itemId,
      itemType,
      toolName,
      provider: "transcript",
    }];
  }

  private turn(status: TurnStatus): CodexEvent {
    return {
      kind: "turn",
      timestamp: this.now(),
      sessionId: this.sessionId,
      turnId: this.turnId,
      status,
      provider: "transcript",
    };
  }
}
