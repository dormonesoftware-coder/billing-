-- When a person came and went on a day. Shown as hours worked; pay stays by the day or the month.
alter table attendance add column in_time time, add column out_time time;
