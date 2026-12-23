# Календарь звонков

[![hexlet-check](https://github.com/AgamirzoevR/ai-for-developers-project-387/actions/workflows/hexlet-check.yml/badge.svg)](https://github.com/AgamirzoevR/ai-for-developers-project-387/actions)

«Запись на звонок» — упрощённый сервис бронирования времени по мотивам Cal.com: владелец публикует типы встреч и доступное время, гость без регистрации выбирает свободный слот и записывается на звонок.

Учебный проект Хекслета: https://ru.hexlet.io/programs/ai-for-developers
Как это должно работать: https://files.hexlet.app/a/2ipc5m
Опубликованный сервис: https://cal-com-qixs.onrender.com/

## Стек

- **Frontend:** TypeScript, React, Vite, Tailwind CSS, shadcn/ui.
- **Backend:** Node.js, TypeScript, Fastify.
- **Контракт:** TypeSpec → OpenAPI → сгенерированный клиентский SDK для фронтенда (`@hey-api/openapi-ts`).
- **Пакетный менеджер и инструменты:** pnpm, mise, oxlint, TypeScript (`tsc --noEmit`).
- **Тесты:** Vitest (backend и frontend), Playwright (браузерный сценарий в Chromium).
- **Деплой:** Docker, Blueprint `render.yaml` для Render.

## Установка

```bash
git clone https://github.com/AgamirzoevR/ai-for-developers-project-387.git
cd ai-for-developers-project-387
mise install
mise run install
mise run playwright:install
```

`mise run playwright:install` нужен один раз локально для браузерного сценария Playwright (Chromium не скачивается при `mise run install`).

## Использование

Запуск серверов разработки в отдельных терминалах:

```bash
mise run dev:backend
mise run dev:frontend
```

Или через фоновые daemons: `mise daemons start`, `mise daemons status`, `mise daemons logs backend`, `mise daemons stop`.

Проверка перед коммитом (линтер, типы, Vitest и Playwright):

```bash
mise run check
```

Генерация контрактных артефактов после правки `contract/main.tsp`:

```bash
mise run generate
```

### Сценарий гостя и владельца

Страница владельца доступна по отдельному адресу `/owner` без входа; если типов встреч ещё нет, страница записи `/book` показывает пустое состояние со ссылкой «Создать тип встречи» на неё.

1. Владелец создаёт тип встречи: `id`, название, описание и длительность в минутах.
2. Гость открывает каталог типов встреч: для каждого типа видны название, описание и длительность.
3. Гость выбирает тип встречи и открывает календарь на ближайшие 14 календарных дней.
4. Гость выбирает день и свободный слот; слот длится столько же, сколько выбранный тип встречи.
5. Гость записывается на звонок на выбранный слот.
6. Запись появляется в списке предстоящих встреч владельца, где в одном списке показаны встречи всех типов.

Сверено с Cal.com: путь владельца начинается с создания ссылки (Title, Description, Length в минутах), гость на публичной странице видит данные мероприятия и календарь, выбирает дату и свободный слот, а созданная бронь по умолчанию сразу подтверждена и попадает во вкладку Upcoming. Возможности Cal.com вне рамок задания (URL/slug, локации, расписания и буферы, несколько длительностей, выбор часового пояса, подтверждение брони, отмена, внешние календари и уведомления) в сценарий не входят.

### Обязательные функции

**Владелец** — один заранее заданный профиль, без авторизации:

- создаёт типы встреч, задавая `id`, название, описание и длительность в минутах;
- просматривает список предстоящих встреч всех типов.

**Гость** — без регистрации и входа:

- просматривает каталог типов встреч (название, описание, длительность);
- выбирает тип встречи, открывает календарь на ближайшие 14 дней, выбирает свободный слот и создаёт запись;
- при попытке занять уже занятое время видит понятное сообщение о конфликте.

### Ограничения приложения

- Нет авторизации, личных кабинетов, регистрации, интеграций с внешними календарями и уведомлений.
- Окно записи — 14 календарных дней, сдвигается с течением времени.
- Слот длится столько же, сколько выбранный тип встречи.
- Интервалы записей не пересекаются, включая частичное наложение встреч разных типов и одновременные запросы; примыкание впритык разрешено (следующая встреча может начинаться в момент окончания предыдущей). Правила бронирования проверяются на сервере.
- При конфликте времени гость получает понятную ошибку.
- Данные хранятся в памяти процесса: перезапуск приложения сбрасывает записи и остальные данные.

### Контракт и генерация

- Подход Design First: источник правды — TypeSpec-контракт. Обязательная цепочка: **TypeSpec → OpenAPI → клиентский SDK для фронтенда**.
- OpenAPI-спецификация генерируется из TypeSpec. Фронтенд (TypeScript/React) обращается к API только через сгенерированный клиентский SDK; рукописные вызовы `fetch` рядом с SDK не допускаются.
- При изменении контракта порядок такой: правка TypeSpec → генерация → изменения на фронтенде и сервере.
- Серверные артефакты (типы, схемы валидации, маршруты) генерируются, только если для выбранного Fastify/Node есть подходящий генератор. Иначе сервер реализуется по контракту и проверяется тестами на совпадение путей, методов, полей, успешных ответов и ошибок данных и конфликта.
- Команды всей генерации объединены в `mise run generate`; генерируемые пути (`contract/openapi/openapi.yaml` и `frontend/src/api/generated/`) закоммичены, ручные правки запрещены, а CI повторяет генерацию и проверяет отсутствие расхождений.
- Параметры бронирования (окно записи, рабочие часы, часовой пояс, шаг стартов, данные гостя, устройство API и ошибки) зафиксированы в TypeSpec-контракте `contract/main.tsp` и сгенерированной OpenAPI-спецификации.

### Проверка генераторов (актуально на 20.12.2026)

**Клиентский SDK из OpenAPI для TypeScript/React**

- **openapi-typescript / openapi-ts (openapi-ts.dev)** — проверен: на сайте с 19.09.2026 указано, что проект в режиме поддержки (maintenance mode) и обновлений больше не будет ([issue #2874](https://github.com/openapi-ts/openapi-typescript/issues/2874)). Не выбираем.
- **Выбран `@hey-api/openapi-ts` (Hey API)** — активно развиваемый генератор TypeScript-типов и SDK из OpenAPI 3.0/3.1: по умолчанию генерирует типизированный Fetch-клиент и функции вызова эндпоинтов, подходит для React/Vite, есть плагины клиентов (Fetch, Axios и др.) и Vite-плагин. Документация: [Get Started](https://heyapi.dev/docs/openapi/typescript/get-started), [Output](https://heyapi.dev/docs/openapi/typescript/output), [Clients](https://heyapi.dev/docs/openapi/typescript/clients).

**Серверные артефакты для Fastify/Node**

- **Официальный TypeSpec-эмиттер [`@typespec/http-server-js`](https://github.com/microsoft/typespec/tree/main/packages/http-server-js)** — экспериментальный (alpha, версия `0.58.0-alpha.30`): генерирует роутер для Node.js HTTP, интерфейсы операций, модели и разбор/валидацию запросов; опционально умеет Express-middleware, но не Fastify.
- **Генератора для Fastify нет:** официального эмиттера TypeSpec для Fastify не существует. Есть ранний community-эмиттер [`@typespec-dev/emitter-fastify`](https://github.com/JordanHood/typespec-emitters/tree/main/packages/fastify) (`0.1.1`), но его README прямо говорит, что проект в ранней разработке и не готов к продакшену.
- **OpenAPI Generator** в списке серверных генераторов содержит `nodejs-express-server (beta)` и `typescript-nestjs-server (beta)`; генератора для Fastify нет ([Generators List](https://openapi-generator.tech/docs/generators/)).
- **Итог:** подходящего официального и зрелого генератора серверных артефактов для Fastify/Node не найдено. Бэкенд на Fastify реализуется по TypeSpec/OpenAPI-контракту и проверяется API-тестами на совпадение с контрактом.

### Docker и деплой

Приложение собирается в Docker-образ по `Dockerfile` в корне репозитория (multi-stage сборка pnpm-воркспейса). В контейнере приложение стартует автоматически, слушает `PORT` из переменной окружения (по умолчанию `3000`) и `HOST=0.0.0.0`, работает без базы данных и внешних сервисов. Backend раздаёт собранный frontend: статические файлы сборки отдаются как файлы, на неизвестные пути страниц (`/book`, `/book/<id>`, `/owner` и др.) возвращается `index.html` для клиентского роутера (SPA-fallback по ADR-0001), а `/health` и `/api/...` обслуживаются без fallback.

```bash
docker build -t calendar-slot-code:local -f Dockerfile .
docker run --rm -p 8080:8080 -e PORT=8080 calendar-slot-code:local
```

Для Render в репозитории лежит Blueprint `render.yaml`: web-сервис `runtime: docker` на бесплатном плане, сборка из `Dockerfile`, health check `/health`; Render сам передаёт `PORT`.

Публичный стенд: <https://cal-com-qixs.onrender.com/> — web-сервис `cal-com` на Render (Docker, бесплатный план, ветка `main`, запуск по `PORT`, health check `/health`).

Ограничение хранения данных: типы встреч и записи хранятся в памяти процесса. Перезапуск контейнера или сервиса (в том числе перезапуск после сна бесплатного тарифа Render) сбрасывает все созданные типы встреч и записи.

### MCP-сервер Render в OpenCode

В проектной конфигурации `opencode.json` подключён удалённый MCP-сервер Render (`https://mcp.render.com/mcp`) с входом по OAuth; секретов в файле нет.

1. Выполните `opencode mcp auth render` (или откройте `/mcps` в OpenCode, выберите `render` и нажмите войти).
2. Завершите авторизацию Render в браузере. Токены сессии OpenCode хранит вне репозитория; не переносите их в проект.
3. Проверьте подключение командой `opencode mcp list` — у сервера должен быть статус `connected`.
4. После подключения агент может создать сервис Render из `render.yaml` (Docker-образ, запуск по `PORT`, health check `/health`) и проверить приложение по публичной ссылке.

Вариант с API-ключом: создайте ключ в Render Dashboard (Account Settings → API Keys), храните его только в переменной окружения `RENDER_API_KEY` и используйте локальную конфигурацию OpenCode (не коммитить) с `"oauth": false` и заголовком `"Authorization": "Bearer {env:RENDER_API_KEY}"`. Файлы `.env*`, `opencode.local.json` и `opencode.local.jsonc` исключены из Git; реальные ключи и токены в репозиторий не добавляются.

## Агент OpenCode в GitHub Actions

Интерактивный воркфлоу `.github/workflows/opencode.yml` запускает OpenCode CLI по команде в комментарии issue или pull request. Воркфлоу должен находиться в основной ветке (`main`), чтобы реагировать на комментарии.

- **События:** `issue_comment` (обсуждение issue или pull request) и `pull_request_review_comment` (комментарий к строке diff), только `types: [created]` — редактирование комментария не запускает агента повторно.
- **Команды вызова:** `/oc` и `/opencode` в тексте комментария. Запуск разрешён только автору `AgamirzoevR`; комментарии ботов и остальных пользователей игнорируются.
- **Модель и инструменты:** `opencode/deepseek-v4.1-flash`, CLI `@opencode/cli@2.5.1` на Node 24; на раннере глобально устанавливаются скиллы `mattpocock/skills` (в `~/.agents/skills`), доступны `AGENTS.md` и настройки трекера из `docs/agents/`.
- **Назначение:** агент читает задачу из комментария, `AGENTS.md`, `docs/agents/` и обсуждение issue/PR, отвечает комментарием и при необходимости готовит ветку, коммиты и pull request; в pull request вносит правки в его ветку. Коммиты подписываются `opencode-agent`, сообщения — по Conventional Commits.
- **Результаты:** ответ агента появляется комментарием в issue или pull request, а ход выполнения и логи видны в Actions на воркфлоу `OpenCode Agent`. Созданный агентом PR запускает обычные CI-проверки.
- **Секреты и токены:** ключ модели `OPENCODE_API_KEY` и fine-grained PAT `AGENT_GITHUB_TOKEN` (права только Contents и Pull requests) хранятся в Settings → Secrets and variables → Actions. Комментарии и issue агент публикует через `GITHUB_TOKEN`, а ветку, `git push` и `gh pr create` выполняет через `AGENT_GITHUB_TOKEN`.
- **Ограничения:** у задания заданы `timeout-minutes` и `concurrency` по номеру issue/PR; вопросы на раннере запрещены правилом `question: deny`; `opencode.json` запрещает файловым инструментам выходить за пределы репозитория, кроме `~/.agents/skills/*` (оболочку агента это правило не ограничивает). Воркфлоу не использует `pull_request_target`, секреты не выдаются недоверенным fork.

Примеры команд в issue или pull request:

```text
/oc explain this issue
```

```text
/oc прочитай docs/agents/ и AGENTS.md, назови новый трекер, доступные скиллы и команду проверок
```

## Автотриаж новых обращений

Воркфлоу `.github/workflows/opencode-triage.yml` автоматически запускает OpenCode CLI для предварительного разбора новых issue. Воркфлоу должен находиться в основной ветке (`main`), чтобы реагировать на новые обращения.

- **Событие:** `issues`, тип `opened`. Запуск разрешён только владельцу `AgamirzoevR`; боты и остальные авторы игнорируются. Подготовленные скиллами `to-spec` и `to-tickets` тикеты с метками `ready-for-agent` и `ready-for-human` пропускаются; issue, созданные агентом через `GITHUB_TOKEN`, события воркфлоу не запускают.
- **Модель и инструменты:** `opencode/deepseek-v4.1-flash`, CLI `@opencode/cli@2.5.1` на Node 24; на раннере глобально устанавливаются скиллы `mattpocock/skills`. Инструкция агенту передаётся в тексте запроса `opencode run`, а не комментарием.
- **Назначение:** агент читает новое обращение, `AGENTS.md`, `docs/agents/` и код приложения, проверяет, что уже умеет приложение, предлагает категорию и следующий шаг и оставляет вопросы, когда данных не хватает; код не меняет.
- **Права и токены:** `contents: read`, `issues: write`; комментарии и issue публикуются через `GITHUB_TOKEN` (`GH_TOKEN`). Токен `AGENT_GITHUB_TOKEN` не используется — ветки и PR автотриаж не создаёт.
- **Результаты и прогоны:** разбор и вопросы появляются комментарием в новом issue; ход выполнения и логи видны в Actions на воркфлоу `OpenCode Triage`. У задания заданы `timeout-minutes` и `concurrency` по номеру issue; вопрос на раннере запрещён правилом `question: deny`, `opencode.json` запрещает файловым инструментам выходить за пределы репозитория.

## Ссылки

- Репозиторий: <https://github.com/AgamirzoevR/ai-for-developers-project-387>
- История работы в `cal-com`:
  - карта решений: <https://github.com/AgamirzoevR/cal-com/issues/1> (редиректит на перенесённый [#2](https://github.com/AgamirzoevR/ai-for-developers-project-386/issues/2));
  - спецификация: <https://github.com/AgamirzoevR/cal-com/issues/14> (редиректит на перенесённый [#15](https://github.com/AgamirzoevR/ai-for-developers-project-386/issues/15));
  - PR реализации: <https://github.com/AgamirzoevR/cal-com/pull/27>.
- История проектирования (карта решений, спецификация, тикеты): <https://github.com/AgamirzoevR/ai-for-developers-project-387/issues>.
- Словарь предметной области: `GLOSSARY.md`.
- Архитектурные решения: `docs/adr/`.
- Правила для агентов и команды разработки: `AGENTS.md`.

---

<details>
<summary>Автоматические тесты Хекслета</summary>

Тесты запускаются на каждый коммит. За запуск отвечает файл `.github/workflows/hexlet-check.yml` — не удаляйте и не переименовывайте ни его, ни репозиторий.

</details>

## О Хекслете

[Хекслет](https://ru.hexlet.io/) — школа программирования: авторские программы обучения с практикой, поддержкой наставников и реальными проектами, которые остаются в резюме. Этот репозиторий — один из таких проектов.
