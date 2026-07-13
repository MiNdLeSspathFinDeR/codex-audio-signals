import {
  BlockEvent,
  CodexEvent,
  EventProviderName,
  ReasoningEvent,
  TurnStatus,
} from "./events";

type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : undefined;
}

function text(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === "string" && value.length > 0);
}

function number(...values: unknown[]): number | undefined {
  return values.find((value): value is number => typeof value === "number" && Number.isInteger(value));
}

function normalizeStatus(value: unknown): TurnStatus {
  return value === "completed" || value === "failed" || value === "interrupted" ? value : "unknown";
}

export interface AppServerNormalizerOptions {
  blockItemTypes: ReadonlySet<string>;
  provider?: EventProviderName;
  now?: () => number;
}

export class AppServerEventNormalizer {
  private readonly reasoningIndices = new Map<string, Set<number>>();
  private readonly nextReasoningIndex = new Map<string, number>();
  private blockItemTypes: ReadonlySet<string>;
  private readonly provider: EventProviderName;
  private readonly now: () => number;

  public constructor(options: AppServerNormalizerOptions) {
    this.blockItemTypes = options.blockItemTypes;
    this.provider = options.provider ?? "app-server";
    this.now = options.now ?? Date.now;
  }

  public setBlockItemTypes(types: ReadonlySet<string>): void {
    this.blockItemTypes = types;
  }

  public normalize(raw: unknown): CodexEvent[] {
    const envelope = object(raw);
    if (!envelope) {
      return [];
    }
    const method = text(envelope.method, envelope.type);
    const params = object(envelope.params) ?? object(envelope.payload) ?? envelope;
    if (!method || !params) {
      return [];
    }

    const item = object(params.item);
    const turn = object(params.turn);
    const sessionId = text(params.threadId, params.sessionId, params.session_id, envelope.threadId) ?? "unknown-session";
    const turnId = text(params.turnId, params.turn_id, turn?.id, envelope.turnId) ?? "unknown-turn";
    const itemId = text(params.itemId, params.item_id, item?.id, envelope.itemId) ?? "unknown-item";

    switch (method) {
      case "item/reasoning/summaryPartAdded": {
        const index = number(params.summaryIndex, params.summary_index, object(params.part)?.index)
          ?? this.allocateReasoningIndex(sessionId, turnId, itemId);
        return this.reasoning(sessionId, turnId, itemId, index);
      }
      case "item/reasoning/summaryTextDelta": {
        const index = number(params.summaryIndex, params.summary_index, object(params.delta)?.summaryIndex);
        return index === undefined ? [] : this.reasoning(sessionId, turnId, itemId, index);
      }
      case "item/completed": {
        const itemType = text(item?.type, params.itemType, params.item_type);
        if (!itemType || !this.blockItemTypes.has(itemType)) {
          return [];
        }
        const event: BlockEvent = {
          kind: "block",
          timestamp: this.now(),
          sessionId,
          turnId,
          itemId,
          itemType,
          toolName: text(item?.tool, item?.name, params.toolName, params.tool_name),
          provider: this.provider,
        };
        return [event];
      }
      case "turn/completed":
        return [{
          kind: "turn",
          timestamp: this.now(),
          sessionId,
          turnId,
          status: normalizeStatus(turn?.status ?? params.status),
          provider: this.provider,
        }];
      default:
        return [];
    }
  }

  private reasoning(sessionId: string, turnId: string, itemId: string, summaryIndex: number): ReasoningEvent[] {
    const base = `${sessionId}:${turnId}:${itemId}`;
    const seen = this.reasoningIndices.get(base) ?? new Set<number>();
    this.reasoningIndices.set(base, seen);
    if (seen.has(summaryIndex)) {
      return [];
    }
    seen.add(summaryIndex);
    return [{
      kind: "reasoning",
      timestamp: this.now(),
      sessionId,
      turnId,
      itemId,
      summaryIndex,
      provider: this.provider,
    }];
  }

  private allocateReasoningIndex(sessionId: string, turnId: string, itemId: string): number {
    const key = `${sessionId}:${turnId}:${itemId}`;
    const index = this.nextReasoningIndex.get(key) ?? 0;
    this.nextReasoningIndex.set(key, index + 1);
    return index;
  }
}
