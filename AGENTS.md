# AGENTS.md

## Команды

Инструменты и версии зафиксированы в `mise.toml` и `mise.lock`. Команды запускаются через `mise`:

- `mise install` — установить инструменты (Node, pnpm, hk, pitchfork).
- `mise run install` — установить зависимости pnpm-воркспейса, включая генераторы контракта (Chromium для Playwright не скачивает).
- `mise run generate` — сгенерировать `contract/openapi/openapi.yaml` из TypeSpec и SDK `frontend/src/api/generated/` из OpenAPI (также доступно как `pnpm run generate`).
- `mise run check` — `lint` (oxlint) → `typecheck` (`tsc --noEmit`) → `test`: Vitest backend (дымовой тест `/health`, API- и модульные тесты), Vitest frontend (компонентные тесты) и браузерный сценарий Playwright в Chromium (обязателен перед коммитом; та же команда в CI и Git-хуке). Линтер также запрещает прямые `fetch`, `XMLHttpRequest` и ручные HTTP-запросы во фронтенде вне `frontend/src/api/generated/`.
- `mise run test:e2e` — отдельный запуск браузерного сценария Playwright в Chromium; `mise run playwright:install` — однократная локальная установка Chromium (`pnpm exec playwright install chromium`, не входит в `mise run install`).
- `mise run lint`, `mise run typecheck`, `mise run test`, `mise run build` — отдельные проверки и сборка.
- `mise run dev:backend`, `mise run dev:frontend` — запуск серверов вручную.

Фоновые серверы (`mise daemons`, pitchfork; `experimental = true` в `mise.toml`):

- `mise daemons start` / `mise daemons stop` — запустить/остановить backend и frontend.
- `mise daemons status` (или `mise daemons ls`) — состояние серверов.
- `mise daemons logs <name>` — логи (`backend` или `frontend`).
- `mise daemons restart <name>` — перезапуск.

Git-хуки: `mise exec -- hk install --mise` устанавливает pre-commit хук (`hk.pkl`), вызывающий `mise run check`. Ручной запуск: `mise exec -- hk check --all`.

## Устройство проекта

- pnpm-воркспейс: `backend/` — Fastify + TypeScript (ESM, сборка через `tsc`, dev через `tsx`); `contract/` — TypeSpec-контракт (`main.tsp`, `tspconfig.yaml`) и конфигурация `@hey-api/openapi-ts`; `frontend/` — Vite + React + TypeScript + Tailwind CSS + shadcn/ui, маршруты `/` (Главная страница), `/book` (Страница записи), `/book/:id` (Календарь), `/owner` (Страница владельца), остальные адреса, включая `/owner/...`, — «Страница не найдена»; тема переключается классом `dark` на `<html>` и хранится в `localStorage`.
- Контракт Design First: TypeSpec → OpenAPI → SDK. Генерируемые пути: `contract/openapi/openapi.yaml` и `frontend/src/api/generated/` (оба закоммичены). Ручные правки этих файлов запрещены: меняйте `contract/main.tsp` и запускайте `mise run generate`; CI повторяет генерацию и проверяет отсутствие расхождений.
- Генератора серверных артефактов для Fastify нет, поэтому backend реализуется по контракту и проверяется API-тестами на совпадение с OpenAPI. Фронтенд обращается к API только через сгенерированный SDK; прямые `fetch`, `XMLHttpRequest` и ручной HTTP вне `frontend/src/api/generated/` запрещены и отклоняются проверкой `mise run check`.
- Тесты: Vitest в `backend/test/` (дымовой тест `/health`, API-тесты по OpenAPI и модульные тесты), `frontend/test/` (компонентные, Testing Library + jsdom) и `e2e/` (браузерный сценарий Playwright в Chromium; локально перед первым запуском — `mise run playwright:install`).
- Линтер: `oxlint` (корневой `.oxlintrc.json`); проверка типов: `tsc --noEmit`.
- Backend слушает `HOST`/`PORT` из `[env]` в `mise.toml` (`127.0.0.1:3100`), frontend — `127.0.0.1:5173`.
- CI: `.github/workflows/ci.yml` на каждый push/PR: один job `check` на `ubuntu-latest` устанавливает зависимости и Chromium с системными зависимостями, проверяет воспроизводимость генерации контракта и вызывает `mise run check`.
- GitHub-агент: `.github/workflows/opencode.yml` запускает OpenCode CLI на Node 24 с моделью `opencode/deepseek-v4.1-flash` по команде `/oc` или `/opencode` в комментарии issue/PR; вызывать может только `AgamirzoevR`. Секреты `OPENCODE_API_KEY` и `AGENT_GITHUB_TOKEN` хранятся только в GitHub Secrets.

## Правила

- Коммиты — по Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`, `ci:` и т. п. (например, `feat: add booking form`).
- Коммит реализации ссылается на тикет, который он закрывает, например: `feat: запись на свободный слот (#12)`.
- Разработка — в коротких ветках от актуального `main`; вливать в `main` только после зелёных `mise run check` и CI.
- Описание PR оформляется по `.github/pull_request_template.md` и обязательно сохраняет разделы «Проверки», «Риск» и «Способ отката». В разделе «Проверки» обязательны прямые ссылки на прогоны CI и `hexlet-check` с указанием проверенного SHA, ссылка на браузерный артефакт (Playwright trace/скриншот) с SHA артефакта, а также доказательство отказа проверки при отсутствии нового поведения на базовом коммите и успешный прогон после реализации. PR без этих доказательств не готов к мержу.
- Не коммитить `docs/implementation_plan.md` (локальный рабочий план) и секреты/токены.
- Сохранять `.github/workflows/hexlet-check.yml` без изменений: это сгенерированный workflow автоматической проверки Хекслета, его нельзя удалять, переименовывать или редактировать.

## Agent skills

Скиллы — набор `mattpocock/skills`, установленный глобально: `npx --yes skills@latest add mattpocock/skills --skill '*' --agent opencode --global --yes` (эта же команда выполняется на раннере в `.github/workflows/opencode.yml`). Скиллы с `disable-model-invocation` (`setup-matt-pocock-skills`, `grill-with-docs`, `wayfinder`, `to-spec`, `to-tickets`, `implement`, `implement-spec`, `triage` и др.) не показываются в списке доступных скиллов: их вызывают просьбой по имени («Запусти скилл `wayfinder`»).

### Issue tracker

Задачи, карты решений, спецификации и тикеты — GitHub Issues репозитория `AgamirzoevR/ai-for-developers-project-387` (через `gh`). См. `docs/agents/issue-tracker.md`.

### Triage labels

Метки разбора задач — значения по умолчанию: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. См. `docs/agents/triage-labels.md`.

### Domain docs

Один контекст: словарь — `GLOSSARY.md` в корне репозитория, решения — `docs/adr/`. См. `docs/agents/domain.md`.
