# Карта об’єктів та обслуговування України (`ukraine-security-map`)

Веб-додаток зі спільною базою даних PostgreSQL для охоронного підприємства:
- **Інтерактивна карта України** (Leaflet + OpenStreetMap + контур України, фільтри за областю, місяцем та статусом виконання).
- **Вхід за електронною поштою через Firebase Auth** (Email + Password та вхід за посиланням на пошту / Magic Link) із серверною перевіркою токена через `firebase-admin`.
- **Контроль доступу (білий список компанії)** — карту бачать лише співробітники, чия пошта додана до таблиці `authorized_users` (адміністратор може додавати й видаляти пошти колег прямо з інтерфейсу).
- **Облік технічного обслуговування (ТО)** — для кожної точки зберігається історія: *де було обслуговування, у якому місяці (`YYYY-MM`), коли і ким виконано, статус (`Заплановано` / `Виконано`) та технічні замітки*.
- **Коментарі по об’єктах** — спільна стрічка робочих нотаток із фіксацією автора й часу.
- **Синхронізація наживо (SSE)** — усі відкриті вкладки різних співробітників миттєво бачать зміни один одного без перезавантаження сторінки.

---

## Швидкий старт (локально без Docker)

Проєкт за замовчуванням налаштований на вбудований PostgreSQL (`@electric-sql/pglite` з файловим збереженням у `./data/postgres`) та локальний Dev-вхід за поштою, щоб запуститися за одну команду:

```bash
pnpm install
pnpm dev
```

- Веб-інтерфейс: `http://localhost:5173`
- API сервер: `http://localhost:3001`

При першому запуску база автоматично наповнюється демонстраційними об’єктами охоронного підприємства (Київ, Львів, Дніпро, Одеса, Вінниця) та тестовими поштами:
- `admin@security.ua` — Головний інженер (Адмін)
- `engineer@security.ua` — Інженер ТО
- `dispatcher@security.ua` — Диспетчер ПЦС

> Сесія в Dev-режимі зберігається у `sessionStorage` вкладки: відкрийте дві вкладки браузера під різними співробітниками, відмітьте виконання ТО або додайте точку — інша вкладка оновиться миттєво.

---

## Підключення окремого сервера PostgreSQL (Docker або зовнішня БД)

1. Запустіть PostgreSQL 16 через Docker Compose:
   ```bash
   docker compose up -d
   ```
2. У файлі `.env` змініть `DATABASE_URL`:
   ```env
   DATABASE_URL=postgresql://security_user:security_pass@localhost:5432/ukraine_security_map
   ```
3. Застосуйте міграції та (за потреби) початкові дані:
   ```bash
   pnpm db:migrate
   pnpm db:seed
   ```

---

## Підключення реального Firebase Email Auth

1. У консолі Firebase увімкніть **Authentication → Sign-in method → Email/Password** (та за бажанням **Email link (passwordless sign-in)**).
2. Заповніть у `.env` змінні фронтенду (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`) та бекенду (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` або `FIREBASE_SERVICE_ACCOUNT_JSON`).
3. Вимкніть локальний dev-режим для продакшену:
   ```env
   ALLOW_DEV_AUTH=false
   VITE_ALLOW_DEV_AUTH=false
   ```

---

## Перевірка та збірка

```bash
pnpm test        # Інтеграційні тести PostgreSQL + REST API + Auth Gate
pnpm typecheck   # Перевірка типів TypeScript
pnpm build       # Production-збірка клієнта (dist/client) та сервера (dist/server)
pnpm start       # Запуск зібраного production-сервера
```
