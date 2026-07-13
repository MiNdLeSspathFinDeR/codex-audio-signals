import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  copyFile,
  readFile,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import { CodexAudioPaths, ensureStateDirectories } from "../paths";
import {
  HookDefinition,
  HookHandler,
  JsonRecord,
  mergeHookConfig,
  removeOwnHooks,
} from "./merge";

const execFileAsync = promisify(execFile);

export interface HookInstallResult {
  changed: boolean;
  configPath: string;
  bridgePath: string;
  backupPath?: string;
  events: readonly string[];
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function quoteWindows(value: string): string {
  return `"${value.replaceAll("\"", "\\\"")}"`;
}

function quotePosix(value: string): string {
  return `'${value.replaceAll("'", `'"'"'`)}'`;
}

async function resolveNodeExecutable(): Promise<string> {
  if (process.platform === "win32") {
    try {
      const { stdout } = await execFileAsync("where.exe", ["node"], { windowsHide: true });
      const first = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
      if (first) {
        return first;
      }
    } catch {
      // The generic node command remains a useful fallback.
    }
  }
  return "node";
}

function definitions(nodeExecutable: string, bridgePath: string): HookDefinition[] {
  const command = `${quotePosix(nodeExecutable)} ${quotePosix(bridgePath)}`;
  // Codex executes commandWindows through PowerShell. A quoted executable path
  // is only a string literal there; the call operator is required to run it.
  const commandWindows = `& ${quoteWindows(nodeExecutable)} ${quoteWindows(bridgePath)}`;
  const handler: HookHandler = {
    type: "command",
    command,
    commandWindows,
    timeout: 5,
    statusMessage: "Codex Audio Signals",
  };
  return [
    { event: "SessionStart", matcher: "startup|resume|clear|compact", handler },
    { event: "UserPromptSubmit", handler },
    { event: "PostToolUse", matcher: "*", handler },
    { event: "Stop", handler: { ...handler, command: `${command} --stop`, commandWindows: `${commandWindows} --stop` } },
  ];
}

function timestampForFile(date = new Date()): string {
  return date.toISOString().replaceAll(":", "-").replaceAll(".", "-");
}

export class HookInstaller {
  public constructor(
    private readonly paths: CodexAudioPaths,
    private readonly extensionPath: string,
  ) {}

  public async install(): Promise<HookInstallResult> {
    await ensureStateDirectories(this.paths);
    const bridgePath = path.join(this.paths.hooks, "bridge.cjs");
    await copyFile(path.join(this.extensionPath, "resources", "hook-bridge.cjs"), bridgePath);

    const { parsed, raw, present } = await this.readExisting();
    const nodeExecutable = await resolveNodeExecutable();
    const hookDefinitions = definitions(nodeExecutable, bridgePath);
    const merged = mergeHookConfig(parsed, hookDefinitions);
    const serialized = `${JSON.stringify(merged, null, 2)}\n`;
    if (present && raw === serialized) {
      return {
        changed: false,
        configPath: this.paths.hooksConfig,
        bridgePath,
        events: hookDefinitions.map((definition) => definition.event),
      };
    }
    const backupPath = present ? await this.backup() : undefined;
    await this.atomicWrite(this.paths.hooksConfig, serialized);
    return {
      changed: true,
      configPath: this.paths.hooksConfig,
      bridgePath,
      backupPath,
      events: hookDefinitions.map((definition) => definition.event),
    };
  }

  public async uninstall(): Promise<HookInstallResult> {
    const bridgePath = path.join(this.paths.hooks, "bridge.cjs");
    const { parsed, raw, present } = await this.readExisting();
    if (!present) {
      return { changed: false, configPath: this.paths.hooksConfig, bridgePath, events: [] };
    }
    const cleaned = removeOwnHooks(parsed);
    const serialized = `${JSON.stringify(cleaned, null, 2)}\n`;
    if (serialized === raw) {
      return { changed: false, configPath: this.paths.hooksConfig, bridgePath, events: [] };
    }
    const backupPath = await this.backup();
    await this.atomicWrite(this.paths.hooksConfig, serialized);
    return { changed: true, configPath: this.paths.hooksConfig, bridgePath, backupPath, events: [] };
  }

  private async readExisting(): Promise<{ parsed: JsonRecord; raw: string; present: boolean }> {
    const present = await exists(this.paths.hooksConfig);
    if (!present) {
      return { parsed: {}, raw: "", present: false };
    }
    const raw = await readFile(this.paths.hooksConfig, "utf8");
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("the root value is not an object");
      }
      return { parsed: parsed as JsonRecord, raw, present: true };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Codex hooks.json is invalid; it was not changed (${detail}).`);
    }
  }

  private async backup(): Promise<string> {
    const destination = path.join(this.paths.backups, `hooks.json.${timestampForFile()}.bak`);
    await copyFile(this.paths.hooksConfig, destination);
    return destination;
  }

  private async atomicWrite(destination: string, contents: string): Promise<void> {
    const temporary = `${destination}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, contents, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, destination);
  }
}
