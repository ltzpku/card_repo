-- 球星卡价格记录：在 Supabase 后台 SQL Editor 里整段运行一次即可。
-- 标准 PostgreSQL，以后迁移到别的 Postgres（如阿里云 / 腾讯云）只需去掉 RLS 部分或换成自己的权限方案。

create extension if not exists pgcrypto;

-- 卡种：一个球员的一种卡（系列 + 限编 + 是否签字）
create table if not exists public.card_types (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  player      text not null check (length(trim(player)) > 0),
  series      text not null default 'TC',          -- TC / TCU / 其他系列名
  print_run   integer check (print_run is null or print_run > 0),  -- 空 = 无编号
  is_auto     boolean not null default false,
  note        text,
  created_at  timestamptz not null default now(),
  unique nulls not distinct (user_id, player, series, print_run, is_auto)
);

-- 成交记录
create table if not exists public.sales (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  card_type_id  uuid not null references public.card_types(id) on delete restrict,
  serial        integer check (serial is null or serial > 0),       -- 空 = 序号未知
  price         numeric(12,2) not null check (price >= 0),           -- 原币价格
  currency      text not null default 'CNY' check (currency in ('CNY','USD','EUR')),
  sold_on       date not null,
  platform      text,
  grade         text,
  note          text,
  created_at    timestamptz not null default now()
);

create index if not exists sales_card_type_idx on public.sales (card_type_id, sold_on desc);
create index if not exists sales_user_idx on public.sales (user_id, sold_on desc);

-- 设置：汇率（1 单位外币 = 多少人民币）
create table if not exists public.settings (
  user_id     uuid primary key default auth.uid(),
  usd_cny     numeric(10,4) not null default 6.6934,
  eur_cny     numeric(10,4) not null default 7.1872,
  updated_at  timestamptz not null default now()
);

-- 表权限：新版 Supabase 新建的表默认不对网页端开放，只授权给已登录用户
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.card_types, public.sales, public.settings to authenticated;

-- 行级权限：每个人只能看、改自己的数据
alter table public.card_types enable row level security;
alter table public.sales      enable row level security;
alter table public.settings   enable row level security;

drop policy if exists "own card_types" on public.card_types;
create policy "own card_types" on public.card_types
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own sales" on public.sales;
create policy "own sales" on public.sales
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own settings" on public.settings;
create policy "own settings" on public.settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- v1.2 球员分档（已建好表的项目单独运行这一行即可）
alter table public.settings add column if not exists player_tiers jsonb not null default '{}'::jsonb;
