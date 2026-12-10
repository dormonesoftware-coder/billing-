-- One switch for the whole shop: GST on bills or not. Prices don't change; only the tax lines on bills do.
alter table shop add column gst_on boolean not null default true;
