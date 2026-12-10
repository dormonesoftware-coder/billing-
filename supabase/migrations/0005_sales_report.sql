-- Report for any date range (day, month, year, custom), summed on the server so a whole year stays one small answer.
-- periods: sales per day or per month in the shop's time zone (p_unit = 'day' | 'month').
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
    'periods', (select coalesce(jsonb_agg(p order by p.period), '[]') from (
        select to_char(date_trunc(p_unit, created_at at time zone p_tz), case p_unit when 'month' then 'YYYY-MM' else 'YYYY-MM-DD' end) period,
               sum(total) total, count(*) bills
        from b group by 1) p))
$$;
revoke execute on function sales_report(timestamptz, timestamptz, text, text) from public, anon;
grant execute on function sales_report(timestamptz, timestamptz, text, text) to authenticated;
