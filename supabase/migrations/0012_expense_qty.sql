-- How much was bought: 25 kg of sugar, 10 breads. Optional, so a quick entry needs only the amount.
alter table expense_items add column unit text default 'pc' check (unit in ('pc', 'kg', 'g', 'l', 'pkt', 'box')); -- empty = no quantity (wages, rent)
alter table expenses
  add column qty numeric(8, 3) check (qty > 0),
  add column unit text check (unit in ('pc', 'kg', 'g', 'l', 'pkt', 'box')),
  add check (qty is null or unit is not null);

update expense_items set unit = 'kg' where name_en in ('Market vegetables', 'Bhaji', 'Atta', 'Chilli', 'Khava', 'Chakka', 'Potato', 'Onion',
  'Cauliflower, spinach', 'Chivda', 'Butter', 'Bhakarwadi', 'Cucumber', 'Ghee', 'Halwa', 'Peanuts', 'Sugar');
update expense_items set unit = 'l' where name_en in ('Diesel', 'Petrol', 'Milk');
update expense_items set unit = 'box' where name_en in ('Water boxes', 'Sweet boxes', 'Cold drinks');
update expense_items set unit = null where icon in ('👤', '🏪') or name_en in ('Rent', 'Tempo hire');

-- The item remembers the newest price, and now also the unit it was bought in.
create or replace function remember_expense_price() returns trigger language plpgsql set search_path = public as $$
begin
  update expense_items i set amount = e.amount, unit = coalesce(e.unit, i.unit)
  from (select amount, unit from expenses where item_id = new.item_id and kind = 'buy' and not removed
        order by day desc, created_at desc limit 1) e
  where i.id = new.item_id and (i.amount <> e.amount or i.unit is distinct from coalesce(e.unit, i.unit));
  return null;
end $$;
