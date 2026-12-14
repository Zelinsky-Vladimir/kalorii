# Kcalm

Дневник калорий и БЖУ (kcal + calm: спокойный подсчёт калорий).

Личное приложение для подсчёта калорий и БЖУ. Работает на iPhone (PWA с экрана «Домой») и на Windows
(приложение, установленное через Edge или Chrome). Все данные сначала сохраняются на устройстве (IndexedDB),
поэтому приложение работает без интернета.

## Этапы

1. ✅ Локальное приложение со встроенной базой продуктов.
2. ✅ Вход через Google и синхронизация через Supabase.
   Как настроить: [SETUP.md](SETUP.md). Без ключей Supabase приложение работает только на устройстве.
3. ✅ Опубликовано на Vercel: **https://kalorii-rouge.vercel.app**. Установка на iPhone и Windows: [INSTALL.md](INSTALL.md).
4. ✅ Приложение для Windows (Electron, папка `electron/`): значок в трее и автообновление из GitHub Releases.
   Запуск из исходников: `npm run desktop`, установщик локально: `npm run dist:desktop`.
   Новая версия публикуется сама после `git push` в ветку `main`.

### Где что настроено

| Сервис | Что там | Где |
|---|---|---|
| GitHub | код (публичный репозиторий; ключей в нём нет) | github.com/Zelinsky-Vladimir/kalorii |
| GitHub Actions | сборка приложения для Windows, секреты `VITE_SUPABASE_URL` и `VITE_SUPABASE_PUBLISHABLE_KEY` | репозиторий → Settings → Secrets and variables → Actions |
| GitHub Releases | установщики для Windows, отсюда же приходят автообновления | github.com/Zelinsky-Vladimir/kalorii/releases |
| Vercel | сайт, переменные `VITE_SUPABASE_URL` и `VITE_SUPABASE_PUBLISHABLE_KEY` | vercel.com → проект kalorii → Settings → Environment Variables |
| Supabase | база и вход; Site URL и Redirect URLs (сайт + `http://localhost:5173/**`) | supabase.com → проект kalorii → Authentication → URL Configuration |
| Google Cloud | вход через Google: проект Kalorii, клиент «Kalorii web», список тестовых пользователей | console.cloud.google.com → Google Auth Platform |

Если адрес сайта поменяется (например, свой домен), добавьте новый адрес в Supabase (Site URL и Redirect URLs)
и в Google (Authorized JavaScript origins).

## Запуск на компьютере

Нужен Node.js (уже установлен). В PowerShell, в папке проекта:

```powershell
npm install
```

```powershell
npm run dev
```

Откройте адрес, который покажет команда (обычно http://localhost:5173). Остановить: `Ctrl+C` в окне PowerShell.

Проверить, что поиск работает правильно:

```powershell
npm test
```

Собрать готовую версию для публикации (папка `dist`):

```powershell
npm run build
```

### Посмотреть на телефоне до публикации

Телефон и компьютер должны быть в одной сети Wi-Fi. После `npm run dev` в окне будет строка `Network: http://192.168.…:5173`:
откройте этот адрес в Safari на iPhone. Так можно посмотреть интерфейс, но установить на экран «Домой» как
настоящее приложение получится только после публикации (этап 3): для этого нужен https.

## Управление с клавиатуры (компьютер)

| Клавиши | Действие |
|---|---|
| сразу при открытии | курсор в поиске |
| `↑` `↓` | выбрать продукт |
| `Tab` | перейти к количеству |
| `Enter` | добавить в дневник |
| `Esc` | очистить поиск |
| `Ctrl` + `K` или `/` | вернуться в поиск |
| `Alt` + `←` `→` | предыдущий / следующий день |

## Структура

```
src/
  App.tsx              раскладка для телефона и компьютера, переходы между экранами
  screens/             Дневник, График, Свои продукты, Настройки
  components/          поиск, ввод количества, шторки, мелкие элементы
  lib/search.ts        поиск по-русски с учётом падежей (стеммер Snowball)
  lib/db.ts            локальная база (IndexedDB через Dexie)
  lib/data.ts          добавление, изменение, мягкое удаление записей
  lib/backup.ts        экспорт и импорт JSON
  lib/supabase.ts      подключение к Supabase, вход через Google и по коду
  lib/sync.ts          синхронизация: очередь, докачка, realtime
  lib/syncCore.ts      правило «последнее изменение побеждает» (проверяется тестами)
  data/foods.json      встроенная база продуктов (значения на 100 г)
supabase/schema.sql    таблицы и Row Level Security для Supabase
tests/                 проверки поиска, базы продуктов и синхронизации
scripts/make-icons.mjs иконки приложения (npm run icons)
```

## Как устроены данные

У каждой записи есть `updated_at` (время изменения) и `deleted_at` (время удаления). Удаление «мягкое»:
запись помечается удалённой, а не стирается, чтобы на этапе 2 удаление дошло до других устройств. При
синхронизации и импорте из двух версий одной записи остаётся более новая.

В запись дневника копируются значения продукта на 100 г. Поэтому если потом поменять свой продукт, старые
дни не изменятся.
