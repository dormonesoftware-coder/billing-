-- GST is now added on top of menu prices. bills.gst = the GST charged on that bill (0 = none; bills
-- from before this change had GST inside the price and keep 0).
alter table bills add column gst numeric(10,2) not null default 0;

-- create_bill from 0008: checks total = items + GST, rounded to the rupee, and stores the GST.
create or replace function create_bill(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare no bigint; sub int; tax numeric;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select bill_no into no from bills where id = (p->>'id')::uuid;
  if found then return no; end if;

  insert into bills (id, created_at, total, cash, upi, customer_phone, order_type, gst, created_by)
  values ((p->>'id')::uuid, coalesce((p->>'created_at')::timestamptz, now()),
          (p->>'total')::int, (p->>'cash')::int, (p->>'upi')::int,
          nullif(p->>'customer_phone',''), nullif(p->>'order_type',''), 0, auth.uid())
  returning bill_no into no;

  insert into bill_items (bill_id, product_id, name, name_mr, unit, qty, rate, amount, gst_rate)
  select (p->>'id')::uuid, (i->>'product_id')::bigint, i->>'name', i->>'name_mr', i->>'unit',
         (i->>'qty')::numeric, (i->>'rate')::int, (i->>'amount')::int, coalesce((i->>'gst_rate')::numeric, 0)
  from jsonb_array_elements(p->'items') i;

  select coalesce(sum(amount),0) into sub from bill_items where bill_id = (p->>'id')::uuid;
  if p ? 'gst' then
    -- GST added on top: per rate, CGST = SGST = round(taxable x rate / 2) paise, same as the app (lib/bill.ts gstOnTop).
    select coalesce(sum(half) * 2, 0) / 100 into tax from (
      select round(sum(amount) * gst_rate / 2) half from bill_items
      where bill_id = (p->>'id')::uuid and gst_rate > 0 group by gst_rate) g;
    if round(sub + tax) <> (p->>'total')::int then raise exception 'total does not match items plus GST'; end if;
    update bills set gst = tax where id = (p->>'id')::uuid;
  elsif sub <> (p->>'total')::int then
    -- an app version from before 0009 (prices included GST): its bills still save as before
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

-- sales_report from 0005, now also returning GST by rate.
create or replace function sales_report(p_from timestamptz, p_to timestamptz, p_tz text, p_unit text)
returns jsonb language sql stable security invoker set search_path = public as $$
  with b as (select * from bills where status = 'paid' and created_at >= p_from and created_at < p_to)
  select jsonb_build_object(
    'bills', (select count(*) from b),
    'total', (select coalesce(sum(total), 0) from b),
    'cash',  (select coalesce(sum(cash), 0) from b),
    'upi',   (select coalesce(sum(upi), 0) from b),
    'items', (select coalesce(jsonb_agg(x order by x.amount desc), '[]') from (
        select i.name, max(i.name_mr) name_mr, i.unit, i.gst_rate, sum(i.qty) qty, sum(i.amount) amount
        from bill_items i join b on b.id = i.bill_id group by i.name, i.unit, i.gst_rate) x),
    -- GST by rate, from bills that were charged GST; worked per bill exactly as on the bill itself
    'gst', (select coalesce(jsonb_agg(g order by g.rate), '[]') from (
        select rate, sum(taxable) taxable, sum(half) / 100.0 cgst, sum(half) / 100.0 sgst from (
          select i.gst_rate rate, sum(i.amount) taxable, round(sum(i.amount) * i.gst_rate / 2) half
          from bill_items i join b on b.id = i.bill_id where b.gst > 0 and i.gst_rate > 0 group by i.bill_id, i.gst_rate) x
        group by rate) g),
    'periods', (select coalesce(jsonb_agg(p order by p.period), '[]') from (
        select to_char(date_trunc(p_unit, created_at at time zone p_tz), case p_unit when 'month' then 'YYYY-MM' else 'YYYY-MM-DD' end) period,
               sum(total) total, count(*) bills
        from b group by 1) p))
$$;
revoke execute on function sales_report(timestamptz, timestamptz, text, text) from public, anon;
grant execute on function sales_report(timestamptz, timestamptz, text, text) to authenticated;
