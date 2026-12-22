-- Food log sync. Paste all of this into Supabase: SQL Editor > New query > Run.
-- It is safe to run more than once. Each person can only ever reach their own rows.

create table if not exists public.foodlog_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('entry', 'food', 'goals')),
  id text not null check (length(id) between 1 and 80),
  data jsonb check (octet_length(data::text) <= 4000),
  t bigint not null,                      -- when it was changed, in ms; the newest change wins
  deleted boolean not null default false, -- kept as a marker so other devices delete it too
  seq bigint not null,                    -- order of arrival, so devices can ask "what's new?"
  primary key (user_id, kind, id)
);
create index if not exists foodlog_items_new on public.foodlog_items (user_id, seq);
create sequence if not exists public.foodlog_seq;

alter table public.foodlog_items enable row level security;
drop policy if exists "Own rows: read" on public.foodlog_items;
drop policy if exists "Own rows: add" on public.foodlog_items;
drop policy if exists "Own rows: change" on public.foodlog_items;
create policy "Own rows: read" on public.foodlog_items for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own rows: add" on public.foodlog_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Own rows: change" on public.foodlog_items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.foodlog_items from anon, authenticated;
revoke all on sequence public.foodlog_seq from anon, authenticated;
grant select, insert, update on public.foodlog_items to authenticated;
grant usage on sequence public.foodlog_seq to authenticated;

-- Sends this device's changes and returns everything newer than what it has seen.
create or replace function public.foodlog_sync(changes jsonb, since bigint)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  latest bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint + 300000;
  out jsonb;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes) > 500 then
    raise exception 'bad changes' using errcode = '22023';
  end if;
  -- one device at a time per person, so nothing is skipped
  perform pg_advisory_xact_lock(hashtextextended(me::text, 7));
  -- rows are never removed one by one, so if this device has seen some and none are left, the account was deleted
  if since > 0 and not exists (select 1 from public.foodlog_items where user_id = me) then
    raise exception 'account deleted' using errcode = '23503';
  end if;
  insert into public.foodlog_items as i (user_id, kind, id, data, t, deleted, seq)
  select me, c ->> 'kind', c ->> 'id',
         case when coalesce((c ->> 'deleted')::boolean, false) then null else c -> 'data' end,
         least((c ->> 't')::bigint, latest), coalesce((c ->> 'deleted')::boolean, false),
         nextval('public.foodlog_seq')
  from jsonb_array_elements(changes) c
  on conflict (user_id, kind, id) do update
    set data = excluded.data, t = excluded.t, deleted = excluded.deleted, seq = excluded.seq
    where excluded.t > i.t;
  if (select count(*) from public.foodlog_items where user_id = me) > 100000 then
    raise exception 'log is full' using errcode = '54000';
  end if;
  select jsonb_build_object(
      'items', coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'data', data, 't', t, 'deleted', deleted) order by seq), '[]'),
      'next', coalesce(max(seq), since), 'more', count(*) = 1000)
    into out
    from (select * from public.foodlog_items where user_id = me and seq > since order by seq limit 1000) n;
  return out;
end $$;

-- Deletes the signed-in person's account and, with it, all their synced data.
create or replace function public.foodlog_delete_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '28000'; end if;
  delete from auth.users where id = (select auth.uid());
end $$;

revoke all on function public.foodlog_sync(jsonb, bigint) from public, anon;
revoke all on function public.foodlog_delete_account() from public, anon;
grant execute on function public.foodlog_sync(jsonb, bigint) to authenticated;
grant execute on function public.foodlog_delete_account() to authenticated;
notify pgrst, 'reload schema';
