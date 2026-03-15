-- ============================================================
-- IncidentIQ — Supabase Schema
-- Run this in your Supabase SQL editor
-- ============================================================

-- Core incident record
create table incidents (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz default now(),
  declared_at timestamptz default now(),

  -- Facility
  facility_id text not null,
  facility_name text not null,
  facility_address text,
  policy_number text,

  -- Status lifecycle
  status text default 'active' check (status in ('active','contained','resolved')),

  -- Auto-captured at declaration time
  btc_price_usd numeric,
  hash_rate_baseline_ths numeric,        -- 90-day avg from pool API
  hash_rate_at_incident_ths numeric,     -- snapshot at T+0
  weather_data jsonb,                    -- open-meteo snapshot
  bittensor_state jsonb,                 -- subnet metagraph snapshot

  -- Triage fields (populated progressively by AI conversation)
  incident_type text check (incident_type in ('fire','water','power','cooling','equipment','unknown')),
  affected_area text,
  asic_count_affected integer,
  asic_models text[],
  cooling_status text,
  electrical_status text,
  personnel_safe boolean,
  fire_suppression_activated boolean,
  access_restricted boolean,
  fire_dept_called boolean,
  utilities_shut_off boolean,

  -- Computed by BI calculator
  bi_loss_per_hour_usd numeric,
  estimated_recovery_days_min integer,
  estimated_recovery_days_max integer,

  -- Coverage applicability flags
  -- Each field: 'applies' | 'review' | 'excluded' | 'unknown'
  coverage_property text default 'unknown',
  coverage_equipment_breakdown text default 'unknown',
  coverage_business_interruption text default 'unknown',
  coverage_flood text default 'unknown',
  coverage_notes text,

  -- Full structured claim document (grows as conversation progresses)
  claim_data jsonb default '{}'::jsonb
);

-- Triage conversation messages
create table incident_messages (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz default now(),
  incident_id uuid references incidents(id) on delete cascade not null,
  role text not null check (role in ('assistant','user')),
  content text not null,
  -- Structured fields extracted from this specific message
  extracted_fields jsonb default '{}'::jsonb
);

-- Documentation checklist items
create table incident_documents (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz default now(),
  incident_id uuid references incidents(id) on delete cascade not null,
  doc_type text not null,    -- 'hash_rate_history' | 'btc_price' | 'weather' | 'bittensor_state'
                              -- | 'sov' | 'photos' | 'fire_report' | 'utility_statements'
                              -- | 'financial_statements' | 'asic_inventory'
  label text not null,
  status text default 'missing' check (status in ('auto_collected','pending','missing','uploaded')),
  source text,               -- 'coingecko' | 'pool_api' | 'open_meteo' | 'bittensor' | 'operator'
  data jsonb,                -- structured data for auto-collected docs
  file_url text,             -- for uploaded files
  instructions text,         -- shown to operator when status = 'missing' or 'pending'
  required_for_claim boolean default true,
  priority integer default 5  -- 1 = critical, 5 = supporting
);

-- ============================================================
-- Row Level Security (open for hackathon demo)
-- ============================================================
alter table incidents enable row level security;
alter table incident_messages enable row level security;
alter table incident_documents enable row level security;

create policy "Allow all" on incidents for all using (true) with check (true);
create policy "Allow all" on incident_messages for all using (true) with check (true);
create policy "Allow all" on incident_documents for all using (true) with check (true);

-- ============================================================
-- Realtime (required for live multi-party dashboard)
-- ============================================================
alter publication supabase_realtime add table incidents;
alter publication supabase_realtime add table incident_messages;
alter publication supabase_realtime add table incident_documents;

-- ============================================================
-- Seed: demo facility for presentation
-- ============================================================
insert into incidents (
  facility_id, facility_name, facility_address, policy_number, status,
  btc_price_usd, hash_rate_baseline_ths,
  incident_type, personnel_safe
) values (
  'NV-SITE-3',
  'Nevada Site 3',
  '4820 Industrial Pkwy, Henderson, NV 89002',
  'CRC-2024-BTC-00847',
  'active',
  67240,
  142.5,
  'fire',
  true
);
