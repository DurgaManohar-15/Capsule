-- ContextBridge migration 0002: make cloud sync work.
-- Run once in the Supabase SQL editor, after schema.sql. Safe to run again.
-- It only adds columns, a trigger and a function; no stored data is removed.

-- 1. Every signed-in account needs a row in public.users, or saving a capsule fails.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email)
  values (new.id, coalesce(new.email, new.id::text))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.users (id, email)
select id, coalesce(email, id::text) from auth.users
on conflict (id) do nothing;

-- 2. Fields the app has but the tables did not, so they were lost after a sync.
alter table public.capsules add column if not exists status text not null default 'active';
alter table public.capsules add column if not exists last_used_at timestamptz;
alter table public.capsules add column if not exists schema_version integer not null default 1;
alter table public.capsules add column if not exists capture jsonb;

alter table public.capsules drop constraint if exists capsules_status_check;
alter table public.capsules
  add constraint capsules_status_check check (status in ('active', 'paused', 'completed'));

-- Message ids come from the AI sites ("cb-pos-3", "turn:2:user") and are not UUIDs.
alter table public.conversation_messages add column if not exists client_id text;
alter table public.conversation_messages add column if not exists code_snippets jsonb;
alter table public.conversation_messages add column if not exists message_timestamp text;

-- 3. Save one capsule and its messages together, or not at all.
-- Runs with the caller's rights, so row level security still applies.
-- Returns 'saved', or 'stale' when the stored copy is the same age or newer.
create or replace function public.sync_capsule(payload jsonb)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target uuid := (payload ->> 'id')::uuid;
  changed integer;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  insert into public.capsules as c (
    id, user_id, title, source_platform, original_conversation_title, summary,
    continuation_prompt, message_count, created_at, updated_at, is_favorite,
    status, last_used_at, schema_version, capture
  )
  values (
    target,
    auth.uid(),
    payload ->> 'title',
    payload ->> 'sourcePlatform',
    payload ->> 'originalConversationTitle',
    payload -> 'summary',
    payload ->> 'continuationPrompt',
    jsonb_array_length(payload -> 'messages'),
    (payload ->> 'createdAt')::timestamptz,
    (payload ->> 'updatedAt')::timestamptz,
    coalesce((payload ->> 'isFavorite')::boolean, false),
    coalesce(payload ->> 'status', 'active'),
    (payload ->> 'lastUsedAt')::timestamptz,
    coalesce((payload ->> 'schemaVersion')::integer, 1),
    nullif(payload -> 'capture', 'null'::jsonb)
  )
  on conflict (id) do update set
    title = excluded.title,
    source_platform = excluded.source_platform,
    original_conversation_title = excluded.original_conversation_title,
    summary = excluded.summary,
    continuation_prompt = excluded.continuation_prompt,
    message_count = excluded.message_count,
    updated_at = excluded.updated_at,
    is_favorite = excluded.is_favorite,
    status = excluded.status,
    last_used_at = excluded.last_used_at,
    schema_version = excluded.schema_version,
    capture = excluded.capture
  where c.updated_at < excluded.updated_at;

  get diagnostics changed = row_count;
  if changed = 0 then
    return 'stale';
  end if;

  delete from public.conversation_messages where capsule_id = target;
  insert into public.conversation_messages (
    capsule_id, client_id, role, content, sequence_number, code_snippets, message_timestamp
  )
  select
    target,
    m.value ->> 'id',
    m.value ->> 'role',
    m.value ->> 'content',
    m.ordinality::integer,
    nullif(m.value -> 'codeSnippets', 'null'::jsonb),
    m.value ->> 'timestamp'
  from jsonb_array_elements(payload -> 'messages') with ordinality as m;

  return 'saved';
end;
$$;

revoke all on function public.sync_capsule(jsonb) from public;
grant execute on function public.sync_capsule(jsonb) to authenticated;
