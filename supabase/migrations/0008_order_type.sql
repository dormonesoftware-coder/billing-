-- Dine in or take away, chosen on the billing screen and printed on the bill. Old bills stay empty.
alter table bills add column order_type text check (order_type in ('dine_in', 'takeaway'));

-- create_bill from 0004, now also saving order_type.
create or replace function create_bill(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare no bigint;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select bill_no into no from bills where id = (p->>'id')::uuid;
  if found then return no; end if;

  insert into bills (id, created_at, total, cash, upi, customer_phone, order_type, created_by)
  values ((p->>'id')::uuid, coalesce((p->>'created_at')::timestamptz, now()),
          (p->>'total')::int, (p->>'cash')::int, (p->>'upi')::int,
          nullif(p->>'customer_phone',''), nullif(p->>'order_type',''), auth.uid())
  returning bill_no into no;

  insert into bill_items (bill_id, product_id, name, name_mr, unit, qty, rate, amount, gst_rate)
  select (p->>'id')::uuid, (i->>'product_id')::bigint, i->>'name', i->>'name_mr', i->>'unit',
         (i->>'qty')::numeric, (i->>'rate')::int, (i->>'amount')::int, coalesce((i->>'gst_rate')::numeric, 0)
  from jsonb_array_elements(p->'items') i;

  if (select coalesce(sum(amount),0) from bill_items where bill_id = (p->>'id')::uuid) <> (p->>'total')::int then
    raise exception 'total does not match items';
  end if;

  if p ? 'replaces' then
    update bills set status = 'void', void_reason = 'Edited -> #' || no
    where id = (p->>'replaces')::uuid and status = 'paid';
  end if;
  return no;
end $$;
-- Postgres lets everyone run a new function by default; only signed-in staff should.
revoke execute on function create_bill(jsonb) from public, anon;
grant execute on function create_bill(jsonb) to authenticated;
