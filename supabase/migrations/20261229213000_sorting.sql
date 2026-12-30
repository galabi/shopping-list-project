-- Sorting with Gemini: which products are being asked about, and a record of every call.

-- Set while a call is asking about the product, so two phones do not pay for the same question.
alter table public.items add column sorting_since timestamptz;

create table public.gemini_calls (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  model text not null,
  products integer not null,
  -- Null while the call runs, or if the server stopped before it ended. No product names are kept.
  outcome text check (outcome in ('ok', 'timeout', 'quota', 'bad_answer', 'error')),
  duration_ms integer,
  input_tokens integer,
  output_tokens integer
);
create index gemini_calls_by_time on public.gemini_calls (created_at);
alter table public.gemini_calls enable row level security;
revoke all on public.gemini_calls from anon, authenticated;
grant select, insert, update, delete on public.gemini_calls to service_role;

create function public.claim_products(p_list_id text, p_model text, p_daily_calls integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_products jsonb;
  v_call bigint;
begin
  perform 1 from public.lists where id = p_list_id for update;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if not exists (select 1 from public.items
                 where list_id = p_list_id and department is null and placed_by = 'nobody') then
    return jsonb_build_object('status', 'nothing');
  end if;

  -- A claim older than 30 seconds belongs to a request that died.
  select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by position) into v_products
  from (select id, name, position from public.items
        where list_id = p_list_id and department is null and placed_by = 'nobody'
          and (sorting_since is null or sorting_since < now() - interval '30 seconds')
        order by position limit 50) as free;
  if v_products is null then
    return jsonb_build_object('status', 'busy');
  end if;

  -- One at a time, so calls started together cannot pass the limit. Google's day starts at midnight Pacific.
  perform pg_advisory_xact_lock(hashtext('gemini_calls'));
  if (select count(*) from public.gemini_calls
      where created_at >= date_trunc('day', now(), 'America/Los_Angeles')) >= p_daily_calls then
    return jsonb_build_object('status', 'limit');
  end if;

  insert into public.gemini_calls (model, products)
  values (p_model, jsonb_array_length(v_products)) returning id into v_call;
  update public.items set sorting_since = now()
  where id in (select (product ->> 'id')::uuid from jsonb_array_elements(v_products) as product);
  return jsonb_build_object('status', 'ok', 'call', v_call, 'products', v_products);
end;
$$;

create function public.finish_call(
  p_list_id text, p_call bigint, p_claimed uuid[], p_outcome text, p_duration_ms integer,
  p_input_tokens integer, p_output_tokens integer, p_placements jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.gemini_calls
  set outcome = p_outcome, duration_ms = p_duration_ms, input_tokens = p_input_tokens, output_tokens = p_output_tokens
  where id = p_call;

  -- placed_by = 'nobody' is what lets a person win over a late answer.
  update public.items
  set department = placement ->> 'department', placed_by = 'gemini'
  from jsonb_array_elements(p_placements) as placement
  where items.id = (placement ->> 'id')::uuid and items.list_id = p_list_id and items.placed_by = 'nobody';

  update public.items set sorting_since = null where list_id = p_list_id and id = any (p_claimed);
end;
$$;

revoke execute on function public.claim_products, public.finish_call from public, anon, authenticated;
grant execute on function public.claim_products, public.finish_call to service_role;
