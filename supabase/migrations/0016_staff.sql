-- Staff: who works here, which days they came, and what they are owed.
-- Money paid to a person is an ordinary expense on their own wage item, so Expenses and the report stay complete.
create table staff (
  id bigint generated always as identity primary key,
  name text not null check (trim(name) <> ''),
  phone text,
  role text,
  photo text,                                            -- small picture (data:image/jpeg;base64,…)
  pay_type text not null default 'day' check (pay_type in ('day', 'month')),
  rate int not null default 0 check (rate >= 0),         -- ₹ per day, or ₹ per month
  joined date,
  since date not null default current_date,              -- pay is counted from this day: older wages were paid by hand
  aadhaar_last4 text check (aadhaar_last4 ~ '^[0-9]{4}$'), -- only the last 4 digits: the full number is never kept
  aadhaar_photo text,                                    -- a photo of the masked Aadhaar (first 8 digits hidden)
  pan text check (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  bank text,                                             -- account + IFSC, or UPI id
  emergency text,                                        -- name and phone of someone to call
  notes text,
  item_id bigint unique references expense_items,        -- this person's wage item in Expenses
  active bool not null default true,                     -- left the job: hidden, never deleted
  created_at timestamptz not null default now()
);

create table attendance (
  staff_id bigint not null references staff,
  day date not null,
  status text not null check (status in ('P', 'H', 'A', 'L')), -- present, half day, absent, paid leave
  extra int not null default 0,                          -- ₹ added (overtime) or taken off (fine) that day
  primary key (staff_id, day)
);

alter table staff      enable row level security;
alter table attendance enable row level security;
create policy staff_all on staff      for all to authenticated using (true) with check (true);
create policy staff_all on attendance for all to authenticated using (true) with check (true);
grant select, insert, update on staff to authenticated;          -- no delete: old wages point here
grant select, insert, update, delete on attendance to authenticated; -- delete = day not marked

-- Every person gets a wage item of their own, named after them, and it follows a change of name.
create function staff_wage_item() returns trigger language plpgsql set search_path = public as $$
begin
  if new.item_id is null then
    insert into expense_items (name_en, name_mr, icon, unit, amount, ask, daily, sort)
    values (new.name || ' wage', new.name || ' पगार', '👤', null, 0, true, false, 60)
    returning id into new.item_id;
  elsif tg_op = 'UPDATE' and new.name <> old.name then
    update expense_items set name_en = new.name || ' wage', name_mr = new.name || ' पगार' where id = new.item_id;
  end if;
  return new;
end $$;
create trigger wage_item before insert or update on staff for each row execute function staff_wage_item();

-- The wage items already in Expenses become the first staff, paid by the day at their last wage.
insert into staff (name, rate, item_id)
select regexp_replace(name_en, '\s*wage$', '', 'i'), amount, id from expense_items
where icon = '👤' and name_en ~* 'wage$' and active order by sort, id;

-- The Staff page asks for the lock password wherever the shop already uses one.
update shop set app = jsonb_set(app, '{lock,on}', (app -> 'lock' -> 'on') || '"navStaff"')
where app ? 'lock' and not (app -> 'lock' -> 'on') ? 'navStaff';
