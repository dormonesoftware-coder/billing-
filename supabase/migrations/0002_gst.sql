-- GST billing + shop details printed on bills.
-- Menu prices INCLUDE GST; the app takes the tax out of each price for the invoice and report.

alter table products   add column gst_rate numeric not null default 5 check (gst_rate between 0 and 28);
alter table bill_items add column gst_rate numeric not null default 0 check (gst_rate between 0 and 28); -- snapshot

-- One row: the shop. Edited on the Menu page by any signed-in staff user.
create table shop (
  id int primary key default 1 check (id = 1),
  name text not null default '',
  address text not null default '',
  phone text not null default '',
  upi_id text not null default '',
  fssai text not null default '',
  gstin text not null default '' check (gstin = '' or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  gst_scheme text not null default 'regular' check (gst_scheme in ('regular', 'composition'))
);
insert into shop (name) values ('Shree Sweets');
alter table shop enable row level security;
create policy staff_read on shop for select to authenticated using (true);
create policy staff_edit on shop for update to authenticated using (true) with check (true);
grant select, update on shop to authenticated;

-- Same as 0001, plus each line's GST rate.
create or replace function create_bill(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare no bigint;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select bill_no into no from bills where id = (p->>'id')::uuid;
  if found then return no; end if;

  insert into bills (id, created_at, total, cash, upi, customer_phone, created_by)
  values ((p->>'id')::uuid, coalesce((p->>'created_at')::timestamptz, now()),
          (p->>'total')::int, (p->>'cash')::int, (p->>'upi')::int,
          nullif(p->>'customer_phone',''), auth.uid())
  returning bill_no into no;

  insert into bill_items (bill_id, product_id, name, name_mr, unit, qty, rate, amount, gst_rate)
  select (p->>'id')::uuid, (i->>'product_id')::bigint, i->>'name', i->>'name_mr', i->>'unit',
         (i->>'qty')::numeric, (i->>'rate')::int, (i->>'amount')::int, coalesce((i->>'gst_rate')::numeric, 0)
  from jsonb_array_elements(p->'items') i;

  if (select coalesce(sum(amount),0) from bill_items where bill_id = (p->>'id')::uuid) <> (p->>'total')::int then
    raise exception 'total does not match items';
  end if;
  return no;
end $$;
