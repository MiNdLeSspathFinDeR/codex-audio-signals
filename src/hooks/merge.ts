export type JsonRecord = Record<string, unknown>;

export interface HookHandler {
  type: "command";
  command: string;
  commandWindows: string;
  timeout: number;
  statusMessage: string;
}

export interface HookDefinition {
  event: "SessionStart" | "UserPromptSubmit" | "PostToolUse" | "Stop";
  matcher?: string;
  handler: HookHandler;
}

function record(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : undefined;
}

function isOwnHandler(value: unknown): boolean {
  const candidate = record(value);
  if (!candidate) {
    return false;
  }
  return candidate.statusMessage === "Codex Audio Signals"
    || (typeof candidate.command === "string" && candidate.command.includes("audio-signals") && candidate.command.includes("bridge.cjs"))
    || (typeof candidate.commandWindows === "string" && candidate.commandWindows.includes("audio-signals") && candidate.commandWindows.includes("bridge.cjs"));
}

export function mergeHookConfig(existing: unknown, definitions: readonly HookDefinition[]): JsonRecord {
  // Remove the extension's previous definitions first so upgrades can change
  // commands, matchers, and timeouts without duplicating or touching user hooks.
  const root = removeOwnHooks(existing);
  const hooks = record(root.hooks) ?? {};
  root.hooks = hooks;

  for (const definition of definitions) {
    const groups = Array.isArray(hooks[definition.event]) ? hooks[definition.event] as unknown[] : [];
    groups.push({
      ...(definition.matcher ? { matcher: definition.matcher } : {}),
      hooks: [definition.handler],
    });
    hooks[definition.event] = groups;
  }
  return root;
}

export function removeOwnHooks(existing: unknown): JsonRecord {
  const root = structuredClone(record(existing) ?? {});
  const hooks = record(root.hooks);
  if (!hooks) {
    return root;
  }
  for (const [event, value] of Object.entries(hooks)) {
    if (!Array.isArray(value)) {
      continue;
    }
    const groups = value.flatMap((groupValue) => {
      const group = record(groupValue);
      if (!group || !Array.isArray(group.hooks)) {
        return [groupValue];
      }
      const handlers = group.hooks.filter((handler) => !isOwnHandler(handler));
      return handlers.length === 0 ? [] : [{ ...group, hooks: handlers }];
    });
    if (groups.length === 0) {
      delete hooks[event];
    } else {
      hooks[event] = groups;
    }
  }
  return root;
}
