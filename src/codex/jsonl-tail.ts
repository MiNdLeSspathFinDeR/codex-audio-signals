import { FileHandle, open, stat } from "node:fs/promises";

export class JsonlAccumulator {
  private partial = "";

  public push(chunk: Buffer | string): string[] {
    const combined = this.partial + chunk.toString();
    const lines = combined.split(/\r?\n/);
    this.partial = lines.pop() ?? "";
    return lines.filter((line) => line.trim().length > 0);
  }

  public reset(): void {
    this.partial = "";
  }

  public get pendingLength(): number {
    return this.partial.length;
  }
}

export interface JsonlFileTailOptions {
  startAtEnd?: boolean;
  maxReadBytes?: number;
}

export class JsonlFileTail {
  private offset = 0;
  private initialized = false;
  private identity = "";
  private readonly accumulator = new JsonlAccumulator();
  private readonly startAtEnd: boolean;
  private readonly maxReadBytes: number;

  public constructor(
    public readonly filePath: string,
    options: JsonlFileTailOptions = {},
  ) {
    this.startAtEnd = options.startAtEnd ?? true;
    this.maxReadBytes = Math.max(4096, options.maxReadBytes ?? 1024 * 1024);
  }

  public async initialize(): Promise<void> {
    const info = await stat(this.filePath);
    this.identity = this.fileIdentity(info.ino, info.birthtimeMs);
    this.offset = this.startAtEnd ? info.size : 0;
    this.initialized = true;
    this.accumulator.reset();
  }

  public async poll(): Promise<string[]> {
    if (!this.initialized) {
      await this.initialize();
      return [];
    }
    const info = await stat(this.filePath);
    const nextIdentity = this.fileIdentity(info.ino, info.birthtimeMs);
    const rotated = nextIdentity !== this.identity || info.size < this.offset;
    if (rotated) {
      this.identity = nextIdentity;
      this.offset = 0;
      this.accumulator.reset();
    }
    if (info.size <= this.offset) {
      return [];
    }
    const bytes = Math.min(info.size - this.offset, this.maxReadBytes);
    let handle: FileHandle | undefined;
    try {
      handle = await open(this.filePath, "r");
      const buffer = Buffer.alloc(bytes);
      const result = await handle.read(buffer, 0, bytes, this.offset);
      this.offset += result.bytesRead;
      return this.accumulator.push(buffer.subarray(0, result.bytesRead));
    } finally {
      await handle?.close();
    }
  }

  private fileIdentity(inode: number | bigint, birthtimeMs: number): string {
    return `${String(inode)}:${birthtimeMs}`;
  }
}
