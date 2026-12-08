# Karaoke Community Platform — Архітектура та план реалізації

> Відповідь на PRD v2.0, розділ 17.1. Після погодження цього документа починається Фаза 1.
> Мова інтерфейсу — англійська (з винесенням рядків у словник для майбутньої локалізації); код і коментарі — англійською.

---

## 1. Аналіз специфікації — ключові висновки

- Ядро продукту — **CRUD + права доступу + realtime-черга + голосування**. Найбільше ризиків не в UI, а в **RLS і цілісності даних** (самоголосування, дублікати, приватність контактів, видалення акаунта без руйнування історії).
- У PRD один «статус» виступає у двох ролях: **статус заявки** (на розгляді / схвалено / відхилено / скасовано) і **статус у черзі** (Waiting / Next / Performing / Completed / Skipped). Розділяю їх на два окремі поля — інакше логіка «відхилену заявку не показувати в черзі» стає крихкою.
- Вимога «адмін не бачить email» + «видалення акаунта зберігає історію» визначають схему: email живе тільки в `auth.users`, а імена учасників зберігаються **знімком** у виступі, щоб історія не залежала від існування профілю.
- Karaoke Mode не блокує MVP, але вже зараз закладаю: поле `lyrics_status` у виступі, стабільні UUID виступів, окремий маршрут `/karaoke/[performanceId]` і realtime-канали.

## 2. Архітектура застосунку

```
Browser (Next.js React, Tailwind)
   │  Supabase JS (anon key + JWT користувача)  ── Realtime (postgres_changes)
   ▼
Next.js on Vercel
   ├─ Server Components  — читання даних (з JWT користувача, RLS діє)
   ├─ Server Actions      — усі мутації; валідація Zod; перевірка ролі
   ├─ Route Handlers      — CSV-експорт, auth callback
   └─ middleware.ts       — оновлення сесії, захист /admin і /me
   ▼
Supabase
   ├─ Auth (Email OTP)    — єдине місце, де зберігається email
   ├─ Postgres + RLS      — остаточна лінія захисту
   ├─ RPC (plpgsql)       — атомарні операції: голос, перестановка черги, зміна статусу
   └─ Realtime
```

**Принципи**
- **Сервісний ключ (service role) не використовується для звичайних операцій.** Навіть адмінські дії виконуються з JWT адміна, тож RLS діє завжди. Service role потрібен лише в одному серверному модулі — для остаточного видалення користувача з `auth.users`.
- **Подвійний захист:** роль перевіряється в Server Action (зрозуміла помилка для UI) *і* в RLS/RPC (захист, якщо хтось звернеться до API напряму).
- **Бізнес-логіка окремо від UI:** `src/lib/domain/*` (правила, валідація), `src/lib/data/*` (запити), `src/components/ui/*` (дизайн-система без бізнес-логіки).

**Стек:** Next.js 15 (App Router) · React · TypeScript (strict) · Tailwind CSS v4 + CSS-змінні як дизайн-токени · `@supabase/ssr` · Zod · `@dnd-kit` (drag-and-drop) · Vitest + Playwright.

**Структура репозиторію**
```
src/
  app/
    (public)/            page.tsx (event), queue/, leaderboard/, u/[id]/
    (auth)/login/
    me/                  profile/, application/
    admin/               dashboard, users, applications, queue, media, voting, event, logs
    karaoke/[id]/        (Фаза 5)
    api/export/[kind]/   CSV
  components/ui/         Button, Card, Badge, Dialog, Input, RatingPicker …
  components/features/   QueueList, LeaderboardTable, ApplicationForm …
  lib/domain/  lib/data/  lib/supabase/  lib/i18n/
  styles/tokens.css
supabase/
  migrations/  seed.sql  tests/ (pgTAP)
docs/
```

## 3. Схема бази даних

Перелічення (enum): `user_role` (user, admin) · `account_status` (active, disabled, deletion_requested) · `event_status` (draft, registration_open, registration_closed, live, completed) · `performance_type` (solo, duet, group) · `application_status` (pending, approved, rejected, cancelled) · `queue_status` (waiting, next, performing, completed, skipped) · `lyrics_status` (not_available, pending, draft, ready, verified).

| Таблиця | Ключові поля | Примітки |
|---|---|---|
| `profiles` | id (PK, FK → auth.users **on delete cascade**), display_name, discord_nickname, twitch_nickname, avatar_url, role, status, timestamps | Без email/пароля. Створюється тригером на `auth.users` insert |
| `profile_contacts` | user_id (PK/FK), contact_information, is_public | Окрема таблиця: RLS працює по рядках, а не по колонках — так приватний контакт фізично не потрапить у публічний запит |
| `events` | id, name, description, starts_at, registration_start/end, max_performances, cover_url, status, is_public, voting_open, rating_min (1), rating_max (10), results_finalized_at, timestamps | |
| `performances` | id, event_id, owner_user_id (FK, **on delete set null**), owner_display_name (знімок), song_title, artist, track_url, source_platform, performance_type, application_status, queue_status, queue_position, additional_notes, lyrics_status, timestamps | unique (event_id, owner_user_id) де заявка не скасована → «одна заявка на подію» |
| `performance_participants` | id, performance_id (cascade), user_id (nullable, on delete set null), display_name (знімок) | Учасники без акаунтів підтримуються |
| `votes` | id, performance_id, voter_user_id (on delete set null), rating, timestamps | **unique (performance_id, voter_user_id)**; check rating у межах шкали події (тригер) |
| `performance_scores` | performance_id (PK), vote_count, total_points, average_rating | Оновлюється тригером на `votes`. Публіка бачить агрегати, а не окремі голоси; таблиця ж є джерелом realtime для лідерборду |
| `event_results` | event_id, performance_id, position, average_rating, vote_count, total_points | Знімок під час фіналізації — результати більше не змінюються |
| `admin_activity_logs` | id, admin_user_id, action, entity_type, entity_id, details (jsonb), created_at | Тільки insert, без update/delete |
| `account_deletion_requests` | user_id, requested_at, processed_at | |

**Додаткові обмеження цілісності**
- Частковий unique-індекс: щонайбільше **один `performing`** і **один `next`** на подію.
- `track_url` — check на `^https?://`; повна валідація й визначення `source_platform` (youtube / spotify / soundcloud / other) — у Zod.
- Самоголосування та голосування за незавершені виступи блокуються **в базі** (тригер `before insert/update on votes`), а не лише в UI.

**Видалення акаунта:** користувач створює запит → адмін (або автоматично) запускає серверну дію: профіль і контакти видаляються, `auth.users` видаляється через service role, а у `performances`/`votes`/`participants` посилання стають `NULL`. Знімки імен лишаються (за бажанням їх можна замінити на «Deleted user»). Оцінки й лідерборд історично зберігаються.

## 4. Автентифікація та авторизація

1. `/login` → email → `signInWithOtp({ email, shouldCreateUser: true })`.
2. Користувач вводить 6-значний код → `verifyOtp({ type: 'email' })` → сесія в httpOnly cookie (`@supabase/ssr`).
3. Тригер `on_auth_user_created` створює `profiles` (display_name за замовчуванням — `Singer-XXXX`, **не** частина email) і `profile_contacts`.
4. Перший вхід → м'яке перенаправлення на заповнення display name.
5. `middleware.ts` оновлює сесію; `/me/*` вимагає входу; `/admin/*` вимагає `role = admin` (перевірка через БД, а не через клієнтські дані). Акаунти зі статусом `disabled` отримують відмову на рівні RLS (`is_active_user()`).

**Перший адмін:** призначається одним SQL-рядком (`update profiles set role='admin' where id = …`), далі адміни керують ролями через панель. Адмін не може зняти роль сам із себе, якщо він останній адмін.

**Rate limiting:** вбудовані ліміти Supabase Auth на OTP (налаштовуються в дашборді) + опційно Cloudflare Turnstile CAPTCHA на формі входу; для мутацій застосунку — легкий лімітер у Postgres (таблиця `rate_limits`, перевірка в RPC голосування й подачі заявки).

## 5. RLS-політики

Допоміжні функції (`security definer`, `stable`): `is_admin()`, `is_active_user()`, `is_performance_member(perf_id)`.

| Таблиця | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | усі (публічні колонки) | лише тригер | власник — тільки display_name, nicknames, avatar (**column-level GRANT**: role/status змінити неможливо); адмін — усе | адмін |
| profile_contacts | `is_public` або власник або адмін | тригер | власник | — |
| events | усі, якщо `is_public` і не draft; адмін — усі | адмін | адмін | адмін |
| performances | усі — схвалені в публічних подіях; власник — свої; адмін — усі | автор = auth.uid(), реєстрація відкрита, активний користувач | власник — поки реєстрація відкрита і тільки «свої» поля (через RPC); адмін — усе | адмін (власник лише скасовує) |
| performance_participants | як для батьківського виступу | власник виступу / адмін | власник / адмін | власник / адмін |
| votes | власник — свої; адмін — усі | через RPC `cast_vote` (voter = auth.uid()) | власник, поки голосування відкрите | адмін |
| performance_scores, event_results | усі | — (тригер / RPC) | — | — |
| admin_activity_logs | адмін | адмін (через RPC) | — | — |

Тести RLS пишуться на pgTAP і запускаються від імені різних ролей (anon, user, owner, admin).

## 6. Realtime-черга

- Клієнтські компоненти `QueueList` / `LeaderboardTable` підписуються на `postgres_changes` для `performances` (filter `event_id=eq.X`), `performance_scores` та `events`.
- Отримавши подію, клієнт **перезапитує** дані через звичайний запит з RLS, а не довіряє вмісту повідомлення — простіше, безпечніше й стійкіше до пропущених подій. Debounce ~300 мс.
- Перестановка черги — одна RPC `reorder_queue(event_id, uuid[])` в одній транзакції → усі клієнти бачать консистентний порядок. На стороні адміна — оптимістичне оновлення під час drag-and-drop.
- Зміна статусу — RPC `set_queue_status(perf_id, status)`: атомарно знімає попередній `performing`/`next`, пише в лог.
- Фолбек: якщо WebSocket розірвано, після перепідключення робиться повний перезапит.

## 7. Голосування та підрахунок

- `cast_vote(performance_id, rating)` — upsert, тобто можна змінити оцінку. Перевіряє: активний користувач, виступ `completed`, `voting_open`, результати не фіналізовано, не учасник виступу, рейтинг у межах шкали.
- Тригер на `votes` перераховує `performance_scores` (count, sum, avg з `numeric(4,2)`).
- Лідерборд — функція `get_leaderboard(event_id)`: сортування avg desc, votes desc; `rank()` по обох полях дає **однакові місця** при повному збігу. Адмін може вручну розв'язати нічию під час фіналізації.
- `finalize_results(event_id)` закриває голосування, записує `event_results`, ставить `results_finalized_at`. Скидання/видалення голосів після фіналізації заборонене (крім явного «unfinalize» з записом у лог).

## 8. Як вписується майбутній Karaoke Mode

- Таблиці `lyrics` → `lyrics_lines` → `lyrics_words` (мс-таймінги, `display_order`) створюються міграцією у Фазі 5; FK на `performances.id` уже можливий, бо UUID стабільні.
- `performances.lyrics_status` додається вже в MVP (за замовчуванням `not_available`).
- Доступ: RLS «учасник виступу або адмін, і виступ у статусі `performing`» — повторно використовується `is_performance_member()`.
- Синхронізація — **еталон часу задає плеєр сайту** (YouTube IFrame API `getCurrentTime()` у requestAnimationFrame). Для спільного перегляду — Realtime Broadcast-канал `karaoke:{perfId}` з подіями `{state, position_ms, server_ts}` від адміна; клієнти компенсують затримку. Автоматичної синхронізації з Discord-аудіо **не буде**.
- Тексти пісень — тільки ручний ввід / LRC-імпорт / ліцензований провайдер. Жодного скрейпінгу.
- Перший крок Фази 5 — окремий PoC на `/karaoke/poc`.

## 9. Ризики та зовнішні залежності

| Ризик | Вплив | Що робимо |
|---|---|---|
| Ліміти вбудованої пошти Supabase (кілька листів на годину) | Користувачі не отримають OTP на події | Перед запуском підключити SMTP (Resend / Brevo, безкоштовні тарифи) |
| Free-план Supabase призупиняє проєкт після ~7 днів неактивності; ліміт одночасних realtime-підключень | Сайт «засинає» між подіями; при великій аудиторії realtime обмежений | Відкрити дашборд перед подією або перейти на Pro; фолбек на перезапит |
| Репозиторій **публічний** | Код видно всім (секретів у ньому не буде) | Зробити приватним — рекомендую |
| Не всі YouTube-відео дозволяють вбудовування | Karaoke Mode не запуститься для частини треків | Фолбек «відкрити в новій вкладці»; перевірка в PoC |
| Discord і сайт — різні системи | Неможлива автоматична синхронізація | Чесно позначено в UI; єдиний еталон — плеєр сайту |
| Ручне розв'язання нічиїх і фіналізація | Суперечки | Знімок результатів + повний журнал дій адмінів |

Зовнішні сервіси: Supabase (Auth, DB, Realtime), Vercel (хостинг), SMTP-провайдер, у майбутньому YouTube IFrame API.

## 10. Поетапний план

| Фаза | Що входить | Результат / як перевіряємо |
|---|---|---|
| **1. Фундамент** | Next.js + TS + Tailwind, дизайн-токени, базовий layout і навігація; міграція №1 (усі таблиці MVP, enum, RLS, тригери); Email OTP; автоматичний профіль; редагування профілю й видимості контактів; захист /admin; seed-дані | Вхід через OTP працює на Vercel preview; pgTAP-тести RLS зелені |
| **2. Ядро** | Налаштування події; форма заявки (solo/duet/group, URL, учасники); редагування / скасування; публічна сторінка; черга з realtime; адмін-керування чергою (drag-and-drop, статуси) | Дві вкладки браузера бачать зміни черги без перезавантаження |
| **3. Голосування** | RatingPicker 1–10; `cast_vote`; агрегати; живий лідерборд; відкриття/закриття голосування; фіналізація | Тести: самоголос, дубль, голос за незавершений виступ — відхиляються БД |
| **4. Адмін-панель** | Дашборд зі статистикою, користувачі, заявки, медіа, голоси, налаштування події, CSV-експорт, журнал дій, видалення акаунтів | Подію можна провести від початку до кінця без доступу до БД |
| **5. Karaoke Mode** | PoC → екран, LRC, синхронізація, редактор | Окремий чекліст |
| **6. Тестування і запуск** | E2E (Playwright), мобільні брейкпоінти, security review (Supabase advisors), документація, продакшн-деплой | Чекліст MVP з розділу 16 PRD |

Кожна фаза — окрема гілка та pull request у GitHub із preview-деплоєм на Vercel, щоб ви могли «помацати» результат перед злиттям.

## 11. Погоджені рішення (2026-12-08)

1. **Модерація:** налаштування події `auto_approve`, за замовчуванням увімкнене — заявка одразу потрапляє в чергу. Адмін може вимкнути й модерувати вручну.
2. **Учасники:** дует = рівно 1 додатковий учасник, група = 2–9 додаткових.
3. **Мови:** англійська (за замовчуванням) + українська; перемикач мови в шапці, вибір зберігається в cookie.
4. **Видалення акаунта:** автоматично з 7-денним періодом, протягом якого користувач може скасувати запит.
5. **Підрахунок:** місце визначається **сумою балів** (змінено 2026-12-08 замість середньої оцінки).
6. **Нічиї та бали:** ручного розв'язання немає — однакові результати отримують однакове місце (`rank()`). Середня оцінка, кількість голосів і сума балів **видні лише адмінам**; публічний лідерборд показує місце, виконавця й пісню. Тому `performance_scores` закрита RLS для не-адмінів, а публіка отримує рейтинг через функцію `get_public_leaderboard()`, яка повертає лише місце.
