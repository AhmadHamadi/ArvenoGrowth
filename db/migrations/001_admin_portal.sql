-- Arveno admin portal. Standard Postgres types only; runs unchanged on Neon and PGlite.
create table if not exists arveno_clients (
  id uuid primary key default gen_random_uuid(),
  drive_folder_id text,
  business_name text not null,
  contact_name text not null default '',
  contact_title text not null default 'Owner',
  email text not null default '',
  phone text not null default '',
  client_address text not null default '',
  status text not null default 'lead'
    check (status in ('lead','contract_sent','active','paused','churned')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists arveno_clients_name_idx on arveno_clients (lower(business_name));

create table if not exists arveno_contracts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references arveno_clients(id),
  reference text not null unique,
  package_key text not null,
  status text not null default 'draft'
    check (status in ('draft','sent','viewed','signed','expired','revoked','void')),
  currency text not null default 'USD' check (currency in ('USD','CAD')),
  monthly_fee numeric(12,2) not null default 0,
  regular_setup_fee numeric(12,2) not null default 0,
  setup_discount_percent numeric(5,2) not null default 0,
  setup_fee_due numeric(12,2) not null default 0,
  setup_payment_schedule text not null default 'full',
  term text not null default '',
  min_ad_budget text not null default '',
  agreement_date text not null default '',
  setup_start_date text not null default '',
  include_setup_promise boolean not null default false,
  roi_guarantee boolean not null default false,
  signer_key text not null default 'salman' check (signer_key in ('salman','ahmad')),
  fields_json jsonb not null default '{}'::jsonb,
  snapshot_json jsonb,
  snapshot_sha256 text,
  signed_variant text,
  token_hash text unique,
  token_expires_at timestamptz,
  link_revoked_at timestamptz,
  sent_at timestamptz,
  first_viewed_at timestamptz,
  signed_at timestamptz,
  signer_typed_name text,
  signer_typed_business text,
  signer_signature_png bytea,
  signer_ip text,
  signer_user_agent text,
  pdf_sha256 text,
  drive_folder_id text,
  drive_file_id text,
  drive_link text,
  drive_doc_id text,
  drive_doc_link text,
  drive_status text check (drive_status in ('not_configured','uploaded','partial','failed')),
  email_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists arveno_contracts_client_idx on arveno_contracts (client_id);
create index if not exists arveno_contracts_status_idx on arveno_contracts (status);

create table if not exists arveno_files (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid references arveno_contracts(id),
  kind text not null check (kind in ('signed_pdf','agency_signature')),
  mime text not null,
  bytes bytea not null,
  sha256 text not null,
  created_at timestamptz not null default now()
);
-- One official signed PDF per contract, even if two requests race to build it.
create unique index if not exists arveno_files_signed_pdf_idx
  on arveno_files (contract_id) where kind = 'signed_pdf';

create table if not exists arveno_contract_events (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid references arveno_contracts(id),
  type text not null,
  actor text not null check (actor in ('admin','client','system')),
  ip text,
  user_agent text,
  meta_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists arveno_events_contract_idx on arveno_contract_events (contract_id, created_at);
create index if not exists arveno_events_created_idx on arveno_contract_events (created_at desc);

create table if not exists arveno_settings (
  key text primary key,
  value_json jsonb not null
);

-- Login failures, plus request counters for the public signing endpoints (kind).
create table if not exists arveno_login_attempts (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'login',
  ip text not null,
  attempted_at timestamptz not null default now(),
  success boolean not null default false
);
create index if not exists arveno_attempts_idx on arveno_login_attempts (kind, ip, attempted_at);
