-- One Drive filing at a time, so overlapping retries cannot create duplicate folders or files.
-- A lease that is never released (crash, timeout) expires by itself.
create table if not exists arveno_leases (
  name text primary key,
  holder text not null,
  expires_at timestamptz not null
);
