-- Money given to staff ahead of their pay, kept apart from wages so the Staff page can show both.
alter table expenses add column advance bool not null default false;
