-- The database of PistonPad accounts, for Supabase.
-- Run it once in an empty project: SQL Editor, paste, Run.
-- Accounts are made by the author only. The first account made after this is the author's.
begin;

-- helpers live here: this schema is not reachable from the internet
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  login text not null unique check (login ~ '^[a-z0-9._-]{2,40}$'),
  -- a small picture inside the row, no files anywhere else
  picture text check (picture ~ '^data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$' and length(picture) <= 40000),
  is_admin boolean not null default false,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.circuits (
  owner uuid not null default auth.uid() references public.accounts (id) on delete cascade,
  id uuid not null,
  name text not null check (length(name) <= 300),
  -- the circuit as in a .pstn file, packed
  data text not null,
  size integer not null generated always as (octet_length(data)) stored,
  -- grows with every change, so that two computers do not overwrite each other
  revision integer not null default 1,
  changed_at timestamptz not null default now(),
  primary key (owner, id)
);

alter table public.accounts enable row level security;
alter table public.circuits enable row level security;

-- nobody gets anything by default, then only what the program needs
revoke all on public.accounts, public.circuits from public, anon, authenticated;
grant select on public.accounts to authenticated;
grant update (picture) on public.accounts to authenticated;
grant select, delete on public.circuits to authenticated;
grant insert (id, name, data) on public.circuits to authenticated;
grant update (name, data) on public.circuits to authenticated;

create function private.is_open() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.accounts a where a.id = auth.uid() and not a.closed) $$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.accounts a where a.id = auth.uid() and a.is_admin and not a.closed) $$;

create policy "own account: read" on public.accounts for select to authenticated
  using (id = (select auth.uid()));
create policy "own account: picture" on public.accounts for update to authenticated
  using (id = (select auth.uid()) and (select private.is_open()))
  with check (id = (select auth.uid()));

create policy "own circuits: read" on public.circuits for select to authenticated
  using (owner = (select auth.uid()) and (select private.is_open()));
create policy "own circuits: add" on public.circuits for insert to authenticated
  with check (owner = (select auth.uid()) and (select private.is_open()));
create policy "own circuits: change" on public.circuits for update to authenticated
  using (owner = (select auth.uid()) and (select private.is_open()))
  with check (owner = (select auth.uid()));
create policy "own circuits: remove" on public.circuits for delete to authenticated
  using (owner = (select auth.uid()) and (select private.is_open()));

-- 100 circuits and 10 MB for an account
create function private.keep_limits() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  others integer;
  bytes bigint;
begin
  -- one at a time for an account, otherwise two computers could pass the limit together
  perform pg_advisory_xact_lock(hashtextextended(new.owner::text, 0));
  select count(*), coalesce(sum(c.size), 0) into others, bytes
    from public.circuits c where c.owner = new.owner and c.id <> new.id;
  if others >= 100 or bytes + octet_length(new.data) > 10 * 1024 * 1024 then
    raise exception 'account_full';
  end if;
  new.changed_at := now();
  new.revision := case when tg_op = 'UPDATE' then old.revision + 1 else 1 end;
  return new;
end $$;

create trigger keep_limits before insert or update on public.circuits
  for each row execute function private.keep_limits();

-- a new user gets a row in accounts. The login is what stands before @
create function private.open_account() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.accounts (id, login, is_admin)
  values (new.id, lower(split_part(new.email, '@', 1)), not exists (select 1 from public.accounts));
  return new;
end $$;

create trigger open_account after insert on auth.users
  for each row execute function private.open_account();

-- "Delete my account": the circuits go together with it
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or private.is_admin() then raise exception 'not_allowed'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- the page of the author. Every function asks first who calls it
create function public.admin_accounts()
returns table (id uuid, login text, picture text, is_admin boolean, closed boolean,
  created_at timestamptz, last_sign_in_at timestamptz, circuits bigint, bytes bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'not_allowed'; end if;
  return query
    select a.id, a.login, a.picture, a.is_admin, a.closed, a.created_at, u.last_sign_in_at,
      count(c.id), coalesce(sum(c.size), 0)::bigint
    from public.accounts a
    join auth.users u on u.id = a.id
    left join public.circuits c on c.owner = a.id
    group by a.id, u.last_sign_in_at
    order by a.is_admin desc, u.last_sign_in_at desc nulls last;
end $$;

create function public.admin_close(account uuid, shut boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'not_allowed'; end if;
  update public.accounts a set closed = shut where a.id = account and not a.is_admin;
end $$;

create function public.admin_delete(account uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'not_allowed'; end if;
  delete from auth.users u using public.accounts a where u.id = account and a.id = u.id and not a.is_admin;
end $$;

-- a copy of the database, one account at a time
create function public.admin_copy(account uuid)
returns table (id uuid, name text, data text, changed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'not_allowed'; end if;
  return query select c.id, c.name, c.data, c.changed_at from public.circuits c where c.owner = account;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_open(), private.is_admin() to authenticated;
revoke all on function public.delete_my_account(), public.admin_accounts(), public.admin_close(uuid, boolean),
  public.admin_delete(uuid), public.admin_copy(uuid) from public, anon, authenticated;
grant execute on function public.delete_my_account(), public.admin_accounts(), public.admin_close(uuid, boolean),
  public.admin_delete(uuid), public.admin_copy(uuid) to authenticated;

commit;

-- the answer to look at: both tables must say true
select c.relname as "table", c.relrowsecurity as "protected"
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;
