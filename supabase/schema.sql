-- =====================================================================
-- Схема базы для приложения Kcalm.
-- Как применить: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Файл можно запускать повторно: он ничего не ломает и не удаляет данные.
-- =====================================================================

-- ---------- Записи дневника ----------
create table if not exists public.entries (
  id                uuid primary key,
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date              date not null,
  food_id           text,
  name              text not null,
  kcal              numeric not null,
  p                 numeric not null,
  f                 numeric not null,
  c                 numeric not null,
  grams             numeric not null,
  unit              text not null check (unit in ('g', 'piece')),
  pieces            numeric,
  piece_grams       numeric,
  piece_name        text,
  created_at        bigint not null,          -- мс, время на устройстве
  updated_at        bigint not null,          -- мс, по нему «последнее изменение побеждает»
  deleted_at        bigint,                   -- мягкое удаление
  server_updated_at timestamptz not null default now()  -- для докачки изменений
);
create index if not exists entries_user_sync on public.entries (user_id, server_updated_at);

-- ---------- Свои продукты ----------
create table if not exists public.custom_foods (
  id                uuid primary key,
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name              text not null,
  kcal              numeric not null,
  p                 numeric not null,
  f                 numeric not null,
  c                 numeric not null,
  piece             numeric,
  piece_name        text,
  updated_at        bigint not null,
  deleted_at        bigint,
  server_updated_at timestamptz not null default now()
);
-- штрих-код (добавлен позже; строка безопасна для уже существующей таблицы)
alter table public.custom_foods add column if not exists barcode text;
create index if not exists custom_foods_user_sync on public.custom_foods (user_id, server_updated_at);

-- ---------- Цели (одна строка на человека) ----------
create table if not exists public.goals (
  user_id           uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  kcal              numeric not null,
  p                 numeric not null,
  f                 numeric not null,
  c                 numeric not null,
  updated_at        bigint not null,
  server_updated_at timestamptz not null default now()
);

-- ---------- «Последнее изменение побеждает» прямо в базе ----------
-- Если с другого устройства пришла более старая версия записи, база её просто не применит.
-- Владелец строки всегда тот, кто вошёл: подменить user_id нельзя.
create or replace function public.kalorii_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.user_id := auth.uid();
  if tg_op = 'UPDATE' then
    if new.updated_at <= old.updated_at then
      return null;  -- пришла не более новая версия: пропускаем
    end if;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists entries_before_write on public.entries;
create trigger entries_before_write before insert or update on public.entries
  for each row execute function public.kalorii_before_write();

drop trigger if exists custom_foods_before_write on public.custom_foods;
create trigger custom_foods_before_write before insert or update on public.custom_foods
  for each row execute function public.kalorii_before_write();

drop trigger if exists goals_before_write on public.goals;
create trigger goals_before_write before insert or update on public.goals
  for each row execute function public.kalorii_before_write();

-- ---------- Row Level Security: каждый видит и меняет только свои строки ----------
alter table public.entries      enable row level security;
alter table public.custom_foods enable row level security;
alter table public.goals        enable row level security;

drop policy if exists "own rows" on public.entries;
create policy "own rows" on public.entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own rows" on public.custom_foods;
create policy "own rows" on public.custom_foods
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own rows" on public.goals;
create policy "own rows" on public.goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Анонимным (не вошедшим) пользователям доступа нет вообще
revoke all on public.entries, public.custom_foods, public.goals from anon;
grant select, insert, update on public.entries, public.custom_foods, public.goals to authenticated;

-- ---------- Realtime: изменения сразу прилетают на другие устройства ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'entries') then
    alter publication supabase_realtime add table public.entries;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'custom_foods') then
    alter publication supabase_realtime add table public.custom_foods;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'goals') then
    alter publication supabase_realtime add table public.goals;
  end if;
end $$;

-- =====================================================================
-- Избранные продукты (добавлено позже). Безопасно запускать повторно.
-- Пока этой таблицы нет, приложение хранит избранное только на устройстве.
-- =====================================================================
create table if not exists public.favorites (
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_id           text not null,             -- id продукта: встроенного или своего
  name              text not null,
  updated_at        bigint not null,
  deleted_at        bigint,                    -- убрали из избранного
  server_updated_at timestamptz not null default now(),
  primary key (user_id, food_id)
);
create index if not exists favorites_user_sync on public.favorites (user_id, server_updated_at);

drop trigger if exists favorites_before_write on public.favorites;
create trigger favorites_before_write before insert or update on public.favorites
  for each row execute function public.kalorii_before_write();

alter table public.favorites enable row level security;

drop policy if exists "own rows" on public.favorites;
create policy "own rows" on public.favorites
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.favorites from anon;
grant select, insert, update on public.favorites to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'favorites') then
    alter publication supabase_realtime add table public.favorites;
  end if;
end $$;
