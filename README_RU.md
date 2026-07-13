# Codex Audio Signals

Локальное расширение VS Code для Windows, которое воспроизводит три разных
звуковых сигнала во время работы официального расширения OpenAI Codex.

**[English README](README.md)**

Версия: **0.1.0**. Identifier: **`local.codex-audio-signals`**.

## Назначение

- `reasoning.wav` — один короткий сигнал на каждую новую видимую секцию
  reasoning summary;
- `block.wav` — сигнал после завершения поддерживаемого рабочего item;
- `turn.wav` — сигнал после полного завершения одного Codex turn.

Расширение не извлекает скрытые рассуждения. Оно видит только типы и границы
служебных событий. Тексты запросов и ответов, reasoning content, команды,
tool input/output, содержимое файлов и secrets не записываются в event bus или
диагностику.

## Требования

- Windows 10 или новее;
- VS Code 1.96 или новее;
- официальное расширение OpenAI Codex для VS Code;
- Node.js 18 или новее, доступный как `node` в `PATH` для lifecycle bridge.

## Установка

Скачайте `codex-audio-signals-<version>.vsix` со страницы
[GitHub Releases](https://github.com/MiNdLeSspathFinDeR/codex-audio-signals/releases),
затем установите его:

```powershell
code --install-extension .\codex-audio-signals-0.1.0.vsix --force
```

После первой установки один раз выполните **Developer: Reload Window**.
Расширение добавит пользовательские lifecycle hooks в
`%USERPROFILE%\.codex\hooks.json`, сохранив все существующие handlers.

Запустите **интерактивный Codex CLI** (не чат Codex внутри VS Code), введите
`/hooks`, проверьте четыре определения с подписью `Codex Audio Signals` и
разрешите их:

```powershell
codex
```

Ввод `/hooks` в чате VS Code отправляет обычный prompt и не открывает менеджер
хуков. Расширение намеренно не обходит механизм trust. До ручного разрешения
hook-сигналы `block` и `turn` могут приходить только из transcript fallback.

## Где находится кнопка

Постоянный fallback расположен в status bar справа:

- `$(unmute) Codex` — звуки включены;
- `$(mute) Codex` — звуки выключены;
- `$(warning)` — источник событий или audio worker сообщил техническую ошибку.

Такая же взаимоисключающая кнопка добавлена через официальный
`menus.view/title` в заголовок текущего Codex view:

- `chatgpt.sidebarSecondaryView` для VS Code 1.106 и новее;
- `chatgpt.sidebarView` для совместимого старого layout.

HTML webview Codex и файлы `openai.chatgpt` не изменяются.

## Включение и выключение

Доступны команды:

- `Codex Audio: Toggle`;
- `Codex Audio: Enable`;
- `Codex Audio: Disable`.

Параметр `codexAudio.enabled` и context key `codexAudio.enabled` обновляются без
перезапуска VS Code.

## Замена трёх звуков

Стандартная папка:

```text
%USERPROFILE%\.codex\audio-signals\sounds\
```

Файлы:

```text
reasoning.wav
block.wav
turn.wav
```

Замените нужный WAV-файл своей записью, сохранив имя, затем выполните
`Codex Audio: Reload Sounds`. Persistent worker перечитает все три файла без
перезапуска VS Code. Команда `Codex Audio: Open Sound Folder` открывает текущую
папку. Альтернативный каталог задаётся в `codexAudio.soundDirectory`.

Placeholder-сигналы генерируются программно и не используют сторонние звуки:
высокий пик для reasoning, два тона для block и более длинная завершающая
последовательность для turn.

## Проверка звука

Команды `Test Reasoning Sound`, `Test Block Sound` и `Test Turn Sound`
воспроизводят соответствующий WAV. `Simulate Event Sequence` ставит в одну
последовательную очередь:

1. reasoning;
2. reasoning;
3. block;
4. reasoning;
5. block;
6. turn.

Один постоянно работающий PowerShell worker использует
`System.Media.SoundPlayer` и `PlaySync()`. Звуки не накладываются. Процесс
завершается в `deactivate()`. Именованный Windows mutex не позволяет нескольким
открытым VS Code Extension Host одновременно создать дублирующие workers.

## Источники событий

Порядок проверки:

1. `vscode.extensions.getExtension("openai.chatgpt")` и публичный
   `extension.exports`;
2. поддерживаемый attach к App Server текущей IDE-сессии;
3. lifecycle hooks и metadata-only `events.jsonl`;
4. tail активных rollout transcript с текущего EOF.

В `openai.chatgpt@26.707.41301` публичного event API нет. App Server официального
IDE extension работает через приватные stdin/stdout pipes и не публикует attach
endpoint. Поэтому фактические providers этой версии — **hooks + transcript
fallback**.

Hook bridge получает JSON через stdin, извлекает только идентификаторы и тип
события, дописывает короткую JSONL-строку и сразу завершается. Установлены:

- `SessionStart` — регистрация transcript при startup/resume/clear/compact;
- `UserPromptSubmit` — регистрация `session_id`, `turn_id`, `transcript_path`;
- `PostToolUse` — событие `block`;
- `Stop` — событие `turn` и корректный пустой JSON-ответ.

`PostToolUse` текущего Codex покрывает shell/apply_patch и MCP tool names, но не
является полным перехватчиком всех новых unified-exec, WebSearch и внутренних
инструментов. Transcript adapter дополняет `exec_command_end`,
`patch_apply_end`, `web_search_end`, `view_image_tool_call` и tool outputs.

Reasoning определяется по структурному `event_msg.payload.type =
"agent_reasoning"` либо по непустому массиву `response_item.reasoning.summary`.
Текстовые элементы не сохраняются и не передаются в audio controller. Каждый
новый видимый record внутри turn получает собственный `summaryIndex`.
Исторические события не проигрываются: новый tail всегда начинается с текущего
EOF. Если transcript содержит только `encrypted_content` и пустой `summary`,
расширение не выдаёт этот скрытый item за видимую reasoning-секцию и показывает
технический warning.

## Настройки

- `codexAudio.enabled`;
- `codexAudio.soundDirectory`;
- `codexAudio.reasoning.enabled`;
- `codexAudio.block.enabled`;
- `codexAudio.turn.enabled`;
- `codexAudio.reasoning.minIntervalMs` (250);
- `codexAudio.block.minIntervalMs` (150);
- `codexAudio.turn.minIntervalMs` (0);
- `codexAudio.turn.playOnCompleted`;
- `codexAudio.turn.playOnFailed`;
- `codexAudio.turn.playOnInterrupted`;
- `codexAudio.block.itemTypes`;
- `codexAudio.monitorAllThreads`;
- `codexAudio.dropDuplicateEvents`;
- `codexAudio.maxQueueSize` (64);
- `codexAudio.diagnostics` (выключено по умолчанию).

Настройки применяются без reload. Точные дубликаты подавляются по ключам:

- reasoning: `sessionId + turnId + itemId + summaryIndex`;
- block: `sessionId + turnId + itemId`;
- turn: `sessionId + turnId`.

Разные `block` и `turn`, завершившиеся одновременно, остаются двумя элементами
очереди. При переполнении очередь ограничена и показывает warning.

## Состояние и диагностика

```text
%USERPROFILE%\.codex\audio-signals\
  active-sessions.json
  events.jsonl
  state.json
  backups\
  hooks\bridge.cjs
  logs\
  sounds\
```

Файловые логи выключены. `Codex Audio: Show Diagnostics` открывает Output
Channel с версиями, provider health, счётчиками типов и хешированными короткими
ID. Пользовательские payload туда не попадают.

## WSL

Расширение имеет `extensionKind: ["ui"]`, поэтому audio worker запускается на
локальном Windows UI host. Windows-пути и `/mnt/c/...` преобразуются локально.
Для Linux-пути расширение пытается определить единственный пользовательский
WSL-дистрибутив и использовать `\\wsl.localhost\<distro>\...`; технические
дистрибутивы `docker-desktop` игнорируются. Весь transcript на Windows не
копируется.

Если одновременно установлено несколько пользовательских WSL-дистрибутивов,
автоматический выбор намеренно не выполняется: активный transcript должен
зарегистрировать hook bridge в соответствующем host.

## Удаление

Сначала выполните `Codex Audio: Safely Remove Codex Hooks`. Команда:

1. проверит JSON;
2. создаст timestamped backup;
3. удалит только handlers Codex Audio Signals;
4. сохранит все остальные hooks.

Затем удалите extension:

```powershell
code --uninstall-extension local.codex-audio-signals
```

При необходимости вручную удалите служебную папку только после проверки:

```text
%USERPROFILE%\.codex\audio-signals\
```

Простое удаление VSIX намеренно не удаляет пользовательские WAV и hooks.

## Известные ограничения

- У официального Codex extension текущей версии нет публичного event API.
- К его уже запущенному приватному stdio App Server нельзя поддерживаемо
  подключить второе расширение. Отдельный App Server создал бы другую сессию.
- Rollout transcript не является стабильным публичным API; adapter изолирован и
  покрыт синтетическими fixtures текущей версии `codex-cli 0.144.0-alpha.4`.
- В проверенной локальной IDE/CLI-сессии reasoning items записывались только как
  `response_item.reasoning` с `encrypted_content` и пустым `summary`; надёжную
  границу видимой summary восстановить из такого transcript нельзя. Поэтому
  реальные `block`/`turn` работают, а reasoning event для этого формата честно
  отключён до появления `agent_reasoning`, непустого `summary` или публичного
  live API.
- `PostToolUse` не покрывает абсолютно все внутренние item types; transcript
  повышает полноту, но будущая схема Codex может потребовать обновления adapter.
- Hooks начинают работать только после ручной проверки/trust через `/hooks` в
  интерактивном Codex CLI.
- Persistent sound backend версии 0.1.0 реализован для Windows. Интерфейс
  backend допускает последующее добавление macOS/Linux.
- Без будущего публичного API нельзя гарантировать идеальную синхронизацию с
  каждой UI-анимацией reasoning или дать отдельному extension доступ к live
  notification stream официальной панели.

## Сборка и тесты

```powershell
npm install
npm run lint
npm test
npm run build
npm run test:audio
npm run package
```

Обычные тесты используют только синтетическую схему: реальные prompts, ответы,
reasoning, команды и tool output в fixtures не копируются. `test:audio` реально
воспроизводит три звука на Windows.

Live integration test запускает один настоящий Codex turn, расходует usage
аккаунта и использует активную пользовательскую конфигурацию Codex. Поэтому он
заблокирован без явного opt-in:

```powershell
$env:CODEX_AUDIO_RUN_LIVE_INTEGRATION = "1"
npm run test:integration
Remove-Item Env:CODEX_AUDIO_RUN_LIVE_INTEGRATION
```

Integration test создаёт отдельный временный workspace, подавляет текстовый
stdout Codex и выводит только счётчики типов событий.

## Лицензия и независимость проекта

Проект распространяется по лицензии MIT. Это независимое community-расширение,
не аффилированное с OpenAI и не поддерживаемое OpenAI.
