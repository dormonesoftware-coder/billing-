-- Expenses: the things the shop buys again and again, and what was spent each day.
create table expense_items (
  id bigint generated always as identity primary key,
  name_en text not null,
  name_mr text,
  icon text not null default '🛒',
  amount int not null default 0 check (amount >= 0), -- last price paid: the next tap starts from it
  ask bool not null default false,                   -- price changes each time: ask for the amount
  daily bool not null default false,                 -- part of the one-tap daily list
  active bool not null default true,                 -- hide, don't delete: old entries point here
  sort int not null default 1000
);

create table expenses (
  id uuid primary key,                               -- made on the device: offline retries can't duplicate
  item_id bigint not null references expense_items,
  name text not null,                                -- snapshot: renaming an item never rewrites old entries
  name_mr text,
  kind text not null default 'buy' check (kind in ('buy', 'pay')), -- pay = settling earlier credit, not a new expense
  method text not null default 'cash' check (method in ('cash', 'phonepe', 'credit')),
  amount int not null check (amount > 0),
  day date not null,                                 -- the shop's day, chosen on the device
  created_at timestamptz not null default now(),
  removed bool not null default false,               -- taken off by the user; kept for an honest record
  created_by uuid references auth.users default auth.uid(),
  check (not (kind = 'pay' and method = 'credit'))
);
create index on expenses (day);
create index on expenses (item_id, day desc);

alter table expense_items enable row level security;
alter table expenses      enable row level security;
create policy staff_all on expense_items for all to authenticated using (true) with check (true);
create policy staff_all on expenses      for all to authenticated using (true) with check (true);
grant select, insert, update on expense_items, expenses to authenticated; -- no delete

-- The item remembers the newest price paid, also after a correction or an old day filled in later.
create function remember_expense_price() returns trigger language plpgsql set search_path = public as $$
begin
  update expense_items i set amount = e.amount
  from (select amount from expenses where item_id = new.item_id and kind = 'buy' and not removed
        order by day desc, created_at desc limit 1) e
  where i.id = new.item_id and i.amount <> e.amount;
  return null;
end $$;
create trigger remember_price after insert or update on expenses for each row execute function remember_expense_price();
