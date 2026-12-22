-- ContextBridge PostgreSQL / Supabase Schema (Phase 6)
-- Requires pgcrypto / uuid-ossp enabled in Supabase
-- Run this first, then every file in migrations/ in order.

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.capsules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  source_platform text not null check (source_platform in ('chatgpt', 'gemini', 'claude', 'copilot', 'perplexity', 'deepseek', 'grok', 'other')),
  original_conversation_title text not null,
  summary jsonb not null default '{}'::jsonb,
  continuation_prompt text not null,
  message_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_favorite boolean not null default false
);

create table if not exists public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  capsule_id uuid not null references public.capsules(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  sequence_number integer not null,
  created_at timestamptz not null default now()
);

create table if not exists public.capsule_activity (
  id uuid primary key default gen_random_uuid(),
  capsule_id uuid not null references public.capsules(id) on delete cascade,
  action text not null,
  platform text not null check (platform in ('chatgpt', 'gemini', 'claude', 'copilot', 'perplexity', 'deepseek', 'grok', 'other')),
  created_at timestamptz not null default now()
);

create index if not exists idx_capsules_user_updated on public.capsules(user_id, updated_at desc);
create index if not exists idx_messages_capsule_seq on public.conversation_messages(capsule_id, sequence_number);
create index if not exists idx_activity_capsule_created on public.capsule_activity(capsule_id, created_at desc);

alter table public.users enable row level security;
alter table public.capsules enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.capsule_activity enable row level security;

create policy "Users can view own profile"
  on public.users for select
  using (auth.uid() = id);

create policy "Users can manage own capsules"
  on public.capsules for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage messages of own capsules"
  on public.conversation_messages for all
  using (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = auth.uid()
    )
  );

create policy "Users can view activity of own capsules"
  on public.capsule_activity for all
  using (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = auth.uid()
    )
  );
