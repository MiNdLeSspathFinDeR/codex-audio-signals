export const BLOCK_ITEM_TYPES = [
  "commandExecution",
  "fileChange",
  "mcpToolCall",
  "dynamicToolCall",
  "collabToolCall",
  "webSearch",
  "imageView",
] as const;

export type SignalKind = "reasoning" | "block" | "turn";
export type TurnStatus = "completed" | "failed" | "interrupted" | "unknown";
export type EventProviderName = "extension-api" | "app-server" | "hooks" | "transcript" | "simulation";

interface BaseCodexEvent {
  kind: SignalKind;
  timestamp: number;
  sessionId: string;
  turnId: string;
  provider: EventProviderName;
}

export interface ReasoningEvent extends BaseCodexEvent {
  kind: "reasoning";
  itemId: string;
  summaryIndex: number;
}

export interface BlockEvent extends BaseCodexEvent {
  kind: "block";
  itemId: string;
  itemType?: string;
  toolName?: string;
}

export interface TurnEvent extends BaseCodexEvent {
  kind: "turn";
  status: TurnStatus;
}

export type CodexEvent = ReasoningEvent | BlockEvent | TurnEvent;

export interface EventProviderHealth {
  available: boolean;
  detail: string;
  warning?: boolean;
}

export interface EventProvider {
  readonly name: EventProviderName;
  start(onEvent: (event: CodexEvent) => void): Promise<EventProviderHealth>;
  stop(): Promise<void>;
}

export function eventKey(event: CodexEvent): string {
  switch (event.kind) {
    case "reasoning":
      return `reasoning:${event.sessionId}:${event.turnId}:${event.itemId}:${event.summaryIndex}`;
    case "block":
      return `block:${event.sessionId}:${event.turnId}:${event.itemId}`;
    case "turn":
      return `turn:${event.sessionId}:${event.turnId}`;
  }
}
