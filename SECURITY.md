# Security and privacy

## Supported versions

Security fixes are provided for the latest GitHub release.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Report it through a
[private GitHub security advisory](https://github.com/MiNdLeSspathFinDeR/codex-audio-signals/security/advisories/new).

Codex Audio Signals must never persist or emit prompt text, assistant output,
reasoning content, command arguments, tool input/output, file content, or
environment secrets. Diagnostics are restricted to event kinds, timestamps,
provider health, technical error codes, and shortened hashed identifiers.

The extension never modifies the installed `openai.chatgpt` package and never
injects code into its webview. User lifecycle hooks require Codex trust review.
