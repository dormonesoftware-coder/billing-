-- Menu prices include GST again (Vada Pav Rs 20 is Rs 20 with GST). bills.gst keeps the GST inside the bill.
-- Bills made with GST added on top (0009, 10 Dec 2026) are still accepted and still read correctly.

create or replace function create_bill(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare no bigint; sub int; inc numeric; top numeric;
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
  -- GST per rate, in paise. Included in the price (the app since 0010): taxable = gross x 100 / (100 + rate).
  -- Added on top (app versions from 0009, still on some phones until reopened): round(taxable x rate / 2) each half.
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
  return no;
end $$;
-- Postgres lets everyone run a new function by default; only signed-in staff should.
revoke execute on function create_bill(jsonb) from public, anon;
grant execute on function create_bill(jsonb) to authenticated;


-- sales_report from 0009, now reading both kinds of bill.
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
    -- GST by rate, worked per bill exactly as on the bill: included in the price when the total equals the items,
    -- otherwise added on top (bills from 0009)
    'gst', (select coalesce(jsonb_agg(g order by g.rate), '[]') from (
        select rate, sum(taxable) / 100.0 taxable, sum(cgst) / 100.0 cgst, sum(tax - cgst) / 100.0 sgst from (
          select rate, taxable, tax, case when incl then round(tax / 2) else tax / 2 end cgst from (
            select rate, incl, case when incl then round(gp * 100 / (100 + rate)) else gp end taxable,
                   case when incl then gp - round(gp * 100 / (100 + rate)) else round(gp * rate / 200) * 2 end tax
            from (select i.gst_rate rate, b.total = s.sub incl, sum(i.amount) * 100.0 gp
                  from bill_items i join b on b.id = i.bill_id
                  join (select bill_id, sum(amount) sub from bill_items group by bill_id) s on s.bill_id = b.id
                  where b.gst > 0 and i.gst_rate > 0 group by i.bill_id, i.gst_rate, b.total, s.sub) x) y) z
        group by rate) g),
    'periods', (select coalesce(jsonb_agg(p order by p.period), '[]') from (
        select to_char(date_trunc(p_unit, created_at at time zone p_tz), case p_unit when 'month' then 'YYYY-MM' else 'YYYY-MM-DD' end) period,
               sum(total) total, count(*) bills
        from b group by 1) p))
$$;
revoke execute on function sales_report(timestamptz, timestamptz, text, text) from public, anon;
grant execute on function sales_report(timestamptz, timestamptz, text, text) to authenticated;
