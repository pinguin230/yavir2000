# Архітектура та специфікація: `ukraine-security-map`

## 1. Призначення системи

Веб-додаток для охоронного підприємства, який надає авторизованим співробітникам спільну інтерактивну карту України для обліку об'єктів охорони, планування й фіксації технічного обслуговування (де, у якому місяці, коли і ким виконано) та ведення робочих коментарів і заміток.

## 2. Ключові вимоги

1. **Спільна веб-карта з окремою БД (PostgreSQL)** — усі авторизовані співробітники працюють з єдиною базою даних і бачать зміни один одного в реальному часі (через Server-Sent Events `/api/stream`).
2. **Вхід за поштою через Firebase Auth + білий список доступу** — автентифікація через Firebase Email/Password (з верифікацією ID-токена через `firebase-admin`). Доступ до карти мають виключно користувачі, чия пошта внесена до таблиці `authorized_users` (або `ALLOWED_EMAILS` при ініціалізації).
3. **Облік точок та обслуговування на карті України**:
   - Додавання робочих точок (об'єктів охорони) кліком по карті України із зазначенням області, адреси та опису системи.
   - Створення записів обслуговування (`service_events`) з прив'язкою до місяця (`YYYY-MM`), запланованої дати, виконавця та замітки.
   - Відмітка про виконання івенту (`planned` → `completed`) із фіксацією часу виконання (`completed_at`) та співробітника (`performed_by_email`, `performed_by_name`).
   - Фільтрація карти за місяцем обслуговування, областю, відповідальним співробітником та статусом виконання.
   - Закріплення об'єктів за конкретними інженерами/колегами (`assigned_to_email`, `assigned_to_name`) для розподілу обов'язків.
   - Побудова та оптимізація маршрутів об'їзду між кількома об'єктами прямо на карті (Nearest-Neighbor + 2-Opt TSP + дорожня геометрія OSRM із розрахунком км і часу між точками, включно зі стартом від поточної GPS-позиції).
   - Додавання коментарів/заміток до точки з історією авторів та часу.

## 3. Схема бази даних (PostgreSQL / Drizzle ORM)

- `authorized_users`: `id`, `email` (unique, lowercase), `display_name`, `role` (`admin` | `member`), `created_at`
- `service_points`: `id`, `title`, `region`, `address`, `latitude`, `longitude`, `description`, `assigned_to_email`, `assigned_to_name`, `created_by_email`, `created_by_name`, `created_at`, `updated_at`
- `service_events`: `id`, `point_id` (FK cascade), `title`, `service_month` (`YYYY-MM`), `scheduled_date` (`YYYY-MM-DD`), `status` (`planned` | `completed`), `performed_by_email`, `performed_by_name`, `completed_at`, `notes`, `created_by_email`, `created_at`, `updated_at`
- `point_comments`: `id`, `point_id` (FK cascade), `content`, `author_email`, `author_name`, `created_at`

## 4. Технологічний стек

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Leaflet (інтерактивна карта України з межами та маркерами статусів), Firebase Web SDK (`firebase/auth`).
- **Backend**: Node.js, Fastify 5, Drizzle ORM, Zod, Firebase Admin SDK (`firebase-admin`), SSE для миттєвої синхронізації між користувачами.
- **Database**: PostgreSQL 16 (`pg` для зовнішньої/Docker БД + `@electric-sql/pglite` для миттєвого локального PostgreSQL та інтеграційних тестів без моків).
