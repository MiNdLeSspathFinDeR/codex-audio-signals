# Codex Audio Signals

[![CI](https://github.com/MiNdLeSspathFinDeR/codex-audio-signals/actions/workflows/ci.yml/badge.svg)](https://github.com/MiNdLeSspathFinDeR/codex-audio-signals/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/MiNdLeSspathFinDeR/codex-audio-signals?display_name=tag)](https://github.com/MiNdLeSspathFinDeR/codex-audio-signals/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An unofficial, local VS Code extension for Windows that plays audio cues while
the official OpenAI Codex extension is working.

**[Русская документация](README_RU.md)**

## Signals

| Signal | Default file | Trigger |
| --- | --- | --- |
| Reasoning | `reasoning.wav` | A new structurally visible reasoning-summary section |
| Block | `block.wav` | A supported command, file change, MCP call, or other work item completes |
| Turn | `turn.wav` | The complete Codex turn stops |

The three WAV files are replaceable. Playback is serialized by one persistent
PowerShell worker, so overlapping events remain distinct and sounds do not play
on top of each other.

## Privacy model

Codex Audio Signals does **not** extract hidden chain-of-thought. It processes
event boundaries and short technical identifiers only. Prompt text, assistant
output, reasoning content, command arguments, tool input/output, file content,
and secrets are not written to its event bus or diagnostics.

```text
Codex lifecycle hooks ─┐
                      ├─> normalized metadata events ─> deduplication ─> audio queue
Rollout structure ─────┘
```

Transcript fallback starts at the current EOF, discards text payloads, and
never replays historical events. Local state is stored under:

```text
%USERPROFILE%\.codex\audio-signals\
```

## Requirements

- Windows 10 or newer;
- VS Code 1.96 or newer;
- the official OpenAI Codex VS Code extension;
- Node.js 18 or newer available as `node` in `PATH` for the lifecycle bridge.

The extension was locally validated with Windows 10, VS Code 1.127.0,
`openai.chatgpt@26.707.41301`, and `codex-cli 0.144.0-alpha.4`. See
[the validation record](docs/LOCAL_VALIDATION_RU.md).

## Install

1. Download `codex-audio-signals-<version>.vsix` from
   [GitHub Releases](https://github.com/MiNdLeSspathFinDeR/codex-audio-signals/releases).
2. Install it and reload VS Code:

   ```powershell
   code --install-extension .\codex-audio-signals-0.1.0.vsix --force
   ```

3. Start an **interactive Codex CLI** session and enter `/hooks`:

   ```powershell
   codex
   ```

4. Review and trust the four definitions named `Codex Audio Signals`:
   `SessionStart`, `UserPromptSubmit`, `PostToolUse`, and `Stop`.

`/hooks` is a Codex CLI command. Typing it into the VS Code chat sends a normal
prompt and does not open the hook manager. The extension never bypasses Codex
hook trust. See the [Codex hooks documentation](https://learn.chatgpt.com/docs/hooks).

On first activation, existing user hooks are preserved and a timestamped backup
is created before an existing `~/.codex/hooks.json` is changed.

## Use

The status bar contains a persistent mute/unmute control. The same control is
also contributed to the Codex view title when that view is available.

Useful Command Palette entries:

- `Codex Audio: Toggle`;
- `Codex Audio: Open Sound Folder`;
- `Codex Audio: Reload Sounds`;
- `Codex Audio: Test Reasoning Sound`;
- `Codex Audio: Test Block Sound`;
- `Codex Audio: Test Turn Sound`;
- `Codex Audio: Show Diagnostics`.

Replace `reasoning.wav`, `block.wav`, or `turn.wav` in the sound folder, then
run `Codex Audio: Reload Sounds`. A different directory can be selected with
`codexAudio.soundDirectory`.

## Remove safely

Before uninstalling the VSIX, run:

```text
Codex Audio: Safely Remove Codex Hooks
```

That command validates `hooks.json`, creates a backup, removes only handlers
owned by this extension, and preserves every other hook. Then uninstall:

```powershell
code --uninstall-extension local.codex-audio-signals
```

The sound directory is intentionally retained so custom WAV files are not lost.

## Known limitations

- Version 0.1.0 has a Windows audio backend. The provider interface can support
  macOS and Linux backends later.
- The official Codex extension currently exposes no public live event API to
  other extensions, so this project uses trusted lifecycle hooks plus a
  structural rollout fallback.
- If a rollout contains encrypted reasoning with an empty public summary, the
  reasoning cue is deliberately skipped. Block and turn cues continue to work.
- Codex lifecycle and rollout schemas may evolve; adapters are isolated and
  covered by synthetic fixtures to make updates explicit.

## Development

```powershell
npm ci
npm run lint
npm test
npm run build
npm run package
```

`npm run test:audio` plays the three real sounds on Windows. The live integration
test is intentionally opt-in because it starts one real Codex turn, consumes
account usage, and uses the active user's Codex configuration:

```powershell
$env:CODEX_AUDIO_RUN_LIVE_INTEGRATION = "1"
npm run test:integration
Remove-Item Env:CODEX_AUDIO_RUN_LIVE_INTEGRATION
```

Normal unit tests and GitHub CI use synthetic metadata only and do not start a
Codex model turn.

## Releases

Pushes and pull requests run lint, unit tests, and builds on Windows and Linux.
A tag matching the package version, such as `v0.1.0`, builds a Windows VSIX and
attaches it to a GitHub release. See [PUBLISHING.md](PUBLISHING.md).

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Report
security issues through a private GitHub security advisory as described in
[SECURITY.md](SECURITY.md).

## License and trademark notice

MIT; see [LICENSE](LICENSE).

This community project is not affiliated with, endorsed by, or maintained by
OpenAI. OpenAI, Codex, and related names are trademarks of their respective
owners.
