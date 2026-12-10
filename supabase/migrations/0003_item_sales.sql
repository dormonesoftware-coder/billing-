-- Most sold items: item totals over a time range, summed on the server so months of bills stay one small reply.
create or replace function item_sales(p_from timestamptz, p_to timestamptz)
returns table (name text, name_mr text, unit text, qty numeric, amount int)
language sql stable security invoker set search_path = public as $$
  select i.name, max(i.name_mr), i.unit, sum(i.qty), sum(i.amount)::int
  from bill_items i join bills b on b.id = i.bill_id
  where b.status = 'paid' and b.created_at >= p_from and b.created_at < p_to
  group by i.name, i.unit
  order by sum(i.amount) desc
$$;
revoke execute on function item_sales(timestamptz, timestamptz) from public, anon;
grant execute on function item_sales(timestamptz, timestamptz) to authenticated;
