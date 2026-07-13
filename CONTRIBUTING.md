# Contributing

Thanks for helping improve Codex Audio Signals.

## Before opening a pull request

1. Keep the extension independent from the installed `openai.chatgpt` package.
   Do not patch its files or inject into its webview.
2. Do not persist or print prompts, assistant output, reasoning content,
   command arguments, tool payloads, file content, credentials, or secrets.
3. Use synthetic fixtures for normal tests. Never copy a real Codex rollout
   into the repository.
4. Preserve unrelated user hooks when changing the hook installer.
5. Add or update tests for behavior changes.

Run the standard checks:

```powershell
npm ci
npm run lint
npm test
npm run build
npm run package
```

`npm run test:audio` intentionally plays real sounds on Windows.

The live integration test is not part of normal validation. It starts one real
Codex turn, consumes account usage, and uses the active user's Codex
configuration. Run it only after reviewing the test and opting in explicitly:

```powershell
$env:CODEX_AUDIO_RUN_LIVE_INTEGRATION = "1"
npm run test:integration
Remove-Item Env:CODEX_AUDIO_RUN_LIVE_INTEGRATION
```

## Pull requests

- Keep each change focused.
- Explain user-visible behavior and privacy implications.
- Include test results.
- Update `README.md`, `README_RU.md`, and `CHANGELOG.md` when appropriate.

By contributing, you agree that your contribution is licensed under the MIT
License included in this repository.
