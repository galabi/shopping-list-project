-- Lists and their products. Only the server reads or writes them, with the secret key.

create table public.lists (
  -- 128 random bits made by the server. The id is the only thing protecting a list, so it is never sequential.
  id text primary key check (id ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key,
  list_id text not null references public.lists (id) on delete cascade,
  -- Keeps the order products were typed in, also within one pasted list.
  position bigint generated always as identity,
  name text not null check (char_length(name) between 1 and 100),
  -- Null means Unsorted. The closed list of departments lives in shared/departments.ts.
  department text,
  placed_by text not null default 'nobody' check (placed_by in ('nobody', 'gemini', 'person')),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index items_by_list on public.items (list_id, position);

-- No policies on purpose: the browser's public key can read nothing.
alter table public.lists enable row level security;
alter table public.items enable row level security;
revoke all on public.lists, public.items from anon, authenticated;
grant select, insert, update, delete on public.lists, public.items to service_role;

-- Adds products in one step. Locking the list row keeps two phones adding at once under the limit.
-- An id that already exists is skipped, so repeating a request after a lost reply adds nothing twice.
create function public.add_items(p_list_id text, p_items jsonb, p_max integer)
returns text
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.lists where id = p_list_id for update;
  if not found then
    return 'missing';
  end if;

  if (select count(*) from public.items where list_id = p_list_id)
     + (select count(*) from jsonb_array_elements(p_items) as new
        where not exists (select 1 from public.items where id = (new ->> 'id')::uuid))
     > p_max then
    return 'full';
  end if;

  insert into public.items (id, list_id, name)
  select (new ->> 'id')::uuid, p_list_id, new ->> 'name'
  from jsonb_array_elements(p_items) with ordinality as entries (new, place)
  order by place
  on conflict (id) do nothing;

  return 'ok';
end;
$$;

revoke execute on function public.add_items from public, anon, authenticated;
grant execute on function public.add_items to service_role;
