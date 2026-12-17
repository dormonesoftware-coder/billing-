-- The shop's own logo, menu icons and page locks: one small note per shop, so every phone and login follows it.
alter table shop add column if not exists app jsonb not null default '{}';
