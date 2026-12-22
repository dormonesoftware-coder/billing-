-- Dine-in tables. An order that is still running (customer eating, may add more) is an open order: every phone sees it.
-- When it is paid it becomes a normal bill (create_bill removes the open order in the same step).
create table open_orders (
  id uuid primary key,
  table_name text not null,          -- as named in Settings, e.g. "4"
  part text not null default 'A',    -- A, B, C… : different customers at one table
  name text,                         -- main customer's name, when the shop asks for it
  guests int not null default 1,     -- how many people in this party
  items jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table open_orders enable row level security;
create policy staff_all on open_orders for all to authenticated using (true) with check (true);
grant select, insert, update, delete on open_orders to authenticated; -- this project gives new tables no rights by default

-- The table on the bill, e.g. "4-B · Ramesh".
alter table bills add column table_name text;

-- create_bill from 0010, now also saving table_name and closing the open order it came from.
create or replace function create_bill(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare no bigint; sub int; inc numeric; top numeric;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select bill_no into no from bills where id = (p->>'id')::uuid;
  if found then return no; end if;

  insert into bills (id, created_at, total, cash, upi, customer_phone, order_type, table_name, gst, created_by)
  values ((p->>'id')::uuid, coalesce((p->>'created_at')::timestamptz, now()),
          (p->>'total')::int, (p->>'cash')::int, (p->>'upi')::int,
          nullif(p->>'customer_phone',''), nullif(p->>'order_type',''), nullif(p->>'table_name',''), 0, auth.uid())
  returning bill_no into no;

  insert into bill_items (bill_id, product_id, name, name_mr, unit, qty, rate, amount, gst_rate)
  select (p->>'id')::uuid, (i->>'product_id')::bigint, i->>'name', i->>'name_mr', i->>'unit',
         (i->>'qty')::numeric, (i->>'rate')::int, (i->>'amount')::int, coalesce((i->>'gst_rate')::numeric, 0)
  from jsonb_array_elements(p->'items') i;

  select coalesce(sum(amount),0) into sub from bill_items where bill_id = (p->>'id')::uuid;
  select coalesce(sum(g - round(g * 100 / (100 + gst_rate))), 0) / 100, coalesce(sum(round(g / 100 * gst_rate / 2) * 2), 0) / 100
    into inc, top from (select gst_rate, sum(amount) * 100.0 g from bill_items
      where bill_id = (p->>'id')::uuid and gst_rate > 0 group by gst_rate) r;
  if sub = (p->>'total')::int then
    update bills set gst = inc where id = (p->>'id')::uuid;
  elsif round(sub + top) = (p->>'total')::int then
    update bills set gst = top where id = (p->>'id')::uuid;
  else
    raise exception 'total does not match items';
  end if;

  if p ? 'replaces' then
    update bills set status = 'void', void_reason = 'Edited -> #' || no
    where id = (p->>'replaces')::uuid and status = 'paid';
  end if;
  if p ? 'open_order' then
    delete from open_orders where id = (p->>'open_order')::uuid;
  end if;
  return no;
end $$;
revoke execute on function create_bill(jsonb) from public, anon;
grant execute on function create_bill(jsonb) to authenticated;
