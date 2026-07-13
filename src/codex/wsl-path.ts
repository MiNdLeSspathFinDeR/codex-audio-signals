import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function mountedWindowsPath(value: string): string | undefined {
  const match = /^\/mnt\/(?:host\/)?([a-zA-Z])\/(.*)$/.exec(value);
  return match ? `${match[1]?.toUpperCase()}:\\${match[2]?.replaceAll("/", "\\") ?? ""}` : undefined;
}

export class WslPathResolver {
  private distro: string | undefined;
  private inspected = false;

  public async resolve(value: string): Promise<string | undefined> {
    if (process.platform !== "win32" || !value.startsWith("/")) {
      return path.normalize(value);
    }
    const mounted = mountedWindowsPath(value);
    if (mounted) {
      return mounted;
    }
    const distro = await this.detectDistro();
    return distro ? `\\\\wsl.localhost\\${distro}\\${value.replace(/^\/+/, "").replaceAll("/", "\\")}` : undefined;
  }

  private async detectDistro(): Promise<string | undefined> {
    if (this.inspected) {
      return this.distro;
    }
    this.inspected = true;
    const configured = process.env.WSL_DISTRO_NAME?.trim();
    if (configured) {
      this.distro = configured;
      return this.distro;
    }
    try {
      const { stdout } = await execFileAsync("wsl.exe", ["--list", "--quiet"], { windowsHide: true });
      const candidates = stdout
        .replaceAll("\0", "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !/^docker-desktop(?:-data)?$/i.test(line));
      if (candidates.length === 1) {
        this.distro = candidates[0];
      }
    } catch {
      // A missing WSL installation is a supported local-Windows configuration.
    }
    return this.distro;
  }
}
