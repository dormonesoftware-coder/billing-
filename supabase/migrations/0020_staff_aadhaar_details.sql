-- Read from the Aadhaar photo, or typed. Never the full Aadhaar number.
alter table staff add column dob date, add column gender text check (gender in ('M','F','O')), add column address text;
