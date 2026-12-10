-- Let the owner delete a menu item. Old bills keep their own copy of the name, unit and price,
-- so the link to the deleted item is just cleared; bills and reports stay the same.
alter table bill_items drop constraint bill_items_product_id_fkey,
  add constraint bill_items_product_id_fkey foreign key (product_id) references products on delete set null;
grant delete on products to authenticated;
