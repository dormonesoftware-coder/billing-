-- Menu sections the owner can add to. The first three were fixed in the app until now.
create sequence menu_section_no;
create table menu_sections (
  id text primary key default 's' || nextval('menu_section_no'), -- the number also picks the section's colour
  name_en text not null check (name_en <> ''),
  name_mr text,
  sort int not null default 100,
  created_at timestamptz not null default now()
);
alter sequence menu_section_no owned by menu_sections.id;
insert into menu_sections (id, name_en, name_mr, sort) values
  ('nashta', 'Snacks', 'नाश्ता', 10), ('farsan', 'Farsan', 'फरसाण', 20), ('mithai', 'Sweets', 'मिठाई', 30);

alter table products drop constraint products_category_check,
  add constraint products_category_fkey foreign key (category) references menu_sections; -- a section in use cannot be deleted

alter table menu_sections enable row level security;
create policy staff_all on menu_sections for all to authenticated using (true) with check (true);
grant select, insert, delete on menu_sections to authenticated;
grant usage on sequence menu_section_no to authenticated;
