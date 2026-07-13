# Локальная проверка 2026-07-13

## Окружение

- Windows 10 Pro 10.0.19045, локальный Windows host;
- VS Code 1.127.0 x64;
- официальный extension `openai.chatgpt@26.707.41301`;
- bundled/runtime CLI `codex-cli 0.144.0-alpha.4`;
- `CODEX_HOME` не задан, effective path: `%USERPROFILE%\.codex`;
- активный Codex view: `chatgpt.sidebarSecondaryView`;
- публичный `extension.exports` event API отсутствует;
- IDE App Server использует private stdio, attach endpoint отсутствует;
- stable feature `hooks=true` доступна;
- runtime и transcript находятся на Windows, пользовательский WSL не нужен.

## Проверки

```text
npm install          PASS, 0 vulnerabilities
npm run lint         PASS
npm test             PASS, 16/16
npm run build        PASS
npm run test:audio   PASS
npm run test:integration PASS
npm run package      PASS
```

Audio integration:

```json
{
  "sequence": ["reasoning", "block", "turn"],
  "reload": true,
  "mutexRejectedSecondWorker": true
}
```

Реальный Codex integration test был выполнен в отдельной временной директории
и не менял пользовательский проект. Stdout модели и инструментов не выводился;
проверялись только типы событий:

```json
{
  "cli": {
    "threadStarted": 1,
    "itemCompleted": 18,
    "turnCompleted": 1,
    "turnFailed": 0,
    "errors": 0
  },
  "extension": {
    "reasoning": 0,
    "block": 22,
    "turn": 1,
    "reasoningAvailable": false
  },
  "probeVerified": true
}
```

`block=22` включает параллельные активные threads при
`codexAudio.monitorAllThreads=true`; exact duplicates внутри каждого ключа
подавляются общим deduplicator.

## Подтверждённое ограничение reasoning

В текущих локальных rollout-файлах reasoning записывается как
`response_item.reasoning` с `encrypted_content`, `summary=[]` и без
`event_msg.agent_reasoning`. Из этого невозможно надёжно восстановить границы
видимых reasoning summaries, не затрагивая скрытое содержимое. Расширение
поэтому не имитирует их таймерами и показывает warning. Сигнал автоматически
начнёт работать для поддерживаемых структурных событий `agent_reasoning` или
непустого `reasoning.summary`; полностью live-решение требует публичного API
официального Codex extension.

## Конфигурация

Добавлены ровно по одному handler в пользовательский
`%USERPROFILE%\.codex\hooks.json` для:

- `SessionStart`;
- `UserPromptSubmit`;
- `PostToolUse`;
- `Stop`.

Файл до установки отсутствовал, поэтому backup первого создания не требовался.
Следующие изменения и безопасное удаление hooks создают timestamped backup в
`%USERPROFILE%\.codex\audio-signals\backups\`.

После исправления Windows-команды выполнена повторная проверка текущим App
Server: все четыре handler имеют `enabled=true`, `trustStatus=trusted`, без
warnings/errors. `UserPromptSubmit` зарегистрировал текущую IDE-сессию, а
`PostToolUse` записал реальные metadata-only block events. Windows
`commandWindows` начинается с PowerShell call operator `&`; отдельный
регрессионный тест запускает эту команду через
`powershell.exe -NoProfile -Command` и проверяет exit code 0.

Live integration test теперь требует явного
`CODEX_AUDIO_RUN_LIVE_INTEGRATION=1`, запускает не более одного настоящего
Codex turn и не входит в обычный CI, поскольку расходует usage аккаунта.
