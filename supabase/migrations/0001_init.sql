-- Mithai billing: schema, security, bill function, report view, seed menu.
-- Run once in Supabase SQL editor (or `supabase db push`).

create table products (
  id bigint generated always as identity primary key,
  name_en text not null,
  name_mr text,                                    -- optional Marathi name
  category text not null check (category in ('nashta','farsan','mithai')),
  unit text not null check (unit in ('plate','piece','250g')),
  price int not null check (price >= 0),          -- rupees per unit, as on the menu board
  active bool not null default true,
  sort int not null default 0
);

create table bills (
  id uuid primary key,                             -- made on the device: offline retries can't duplicate
  bill_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  total int not null check (total >= 0),
  cash int not null default 0,
  upi int not null default 0,
  status text not null default 'paid' check (status in ('paid','void')),
  void_reason text,
  customer_phone text,
  created_by uuid references auth.users default auth.uid(),
  check (cash >= 0 and upi >= 0 and cash + upi = total)
);

create table bill_items (
  bill_id uuid not null references bills on delete cascade,
  product_id bigint references products,
  name text not null,                              -- snapshot (English): price/name edits never rewrite old bills
  name_mr text,                                    -- snapshot (Marathi)
  unit text not null,
  qty numeric not null check (qty > 0),            -- plates/pieces, or grams for 250g items
  rate int not null,
  amount int not null
);
create index on bill_items (bill_id);
create index on bills (created_at);

-- Any signed-in shop user may bill and edit the menu (one small shop: owner + cashier).
alter table products   enable row level security;
alter table bills      enable row level security;
alter table bill_items enable row level security;
create policy staff_all on products   for all to authenticated using (true) with check (true);
create policy staff_read on bills     for select to authenticated using (true);
create policy staff_void on bills     for update to authenticated using (true) with check (true);
create policy staff_read on bill_items for select to authenticated using (true);
-- Inserts only through create_bill (below), never deletes: honest cash records.
-- New Supabase projects don't auto-grant table access, so grant exactly what the app uses.
grant select, insert, update on products to authenticated;     -- menu page (hide, don't delete)
grant select on bills, bill_items to authenticated;
grant update (status, void_reason) on bills to authenticated;  -- cancelling a bill; totals can't be edited

-- Bill + items in one transaction. Re-sending the same id is a no-op (offline queue retry).
create function create_bill(p jsonb) returns bigint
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

  insert into bill_items (bill_id, product_id, name, name_mr, unit, qty, rate, amount)
  select (p->>'id')::uuid, (i->>'product_id')::bigint, i->>'name', i->>'name_mr', i->>'unit',
         (i->>'qty')::numeric, (i->>'rate')::int, (i->>'amount')::int
  from jsonb_array_elements(p->'items') i;

  if (select coalesce(sum(amount),0) from bill_items where bill_id = (p->>'id')::uuid) <> (p->>'total')::int then
    raise exception 'total does not match items';
  end if;
  return no;
end $$;
grant execute on function create_bill(jsonb) to authenticated;

-- Seed: menu from the shop's notebook. Fix doubtful ones on the Menu screen.
insert into products (name_mr, name_en, category, unit, price, sort) values
('मिसळ','Misal','nashta','plate',90,1),
('वडा सांबार','Vada Sambar','nashta','plate',90,2),
('पुरी भाजी','Puri Bhaji','nashta','plate',90,3),
('पावभाजी','Pav Bhaji','nashta','plate',90,4),
('खिचडी','Khichdi','nashta','plate',50,5),
('साबुदाणा वडा','Sabudana Vada','nashta','plate',60,6),
('पोहा','Poha','nashta','plate',40,7),
('भजी','Bhaji','nashta','plate',40,8),
('वडा पाव','Vada Pav','nashta','piece',20,9),
('पॅटिस','Pattice','nashta','piece',20,10),
('समोसा','Samosa','nashta','piece',20,11),
('कचोरी','Kachori','nashta','piece',30,12),
('पाव','Pav','nashta','piece',10,13),
('फरसाण','Farsan','farsan','250g',100,20),
('भेळ','Bhel','farsan','250g',90,21),
('चकली','Chakli','farsan','250g',60,22),
('ढोकळा','Dhokla','farsan','250g',60,23),
('भाकरवडी','Bhakarwadi','farsan','250g',90,24),
('शंकरपाळी','Shankarpali','farsan','250g',60,25),
('काजू कतली','Kaju Katli','mithai','250g',300,30),
('मलई बर्फी','Malai Barfi','mithai','250g',200,31),
('कलाकंद','Kalakand','mithai','250g',200,32),
('(नाव तपासा)','Check name','mithai','250g',200,33),
('पेढा','Pedha','mithai','250g',180,34),
('खवा पेढा','Khava Pedha','mithai','250g',160,35),
('बालूशाही','Balushahi','mithai','250g',80,36),
('बुंदी','Boondi','mithai','250g',60,37),
('गुलाब जामुन','Gulab Jamun','mithai','250g',90,38),
('हलवा','Halwa','mithai','250g',80,39),
('लाडू','Ladoo','mithai','250g',80,40);
