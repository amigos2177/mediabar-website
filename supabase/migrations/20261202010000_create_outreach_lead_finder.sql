-- AI + Apify Lead Finder staging tables for /admin/outreach/discover
-- Tables: outreach_lead_runs, outreach_lead_candidates
-- Security: RLS enabled, restricted to authenticated Media Bar admins

create table if not exists public.outreach_lead_runs (
  id uuid primary key default gen_random_uuid(),
  apify_run_id text not null,
  dataset_id text not null default '',
  search_query text not null,
  location text not null default 'San Antonio, TX',
  vertical text not null default 'San Antonio Commercial B2B',
  playbook_id uuid references public.outreach_playbooks(id) on delete set null,
  max_results integer not null default 20,
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'imported', 'failed')),
  raw_count integer not null default 0,
  qualified_count integer not null default 0,
  error_message text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.outreach_lead_candidates (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.outreach_lead_runs(id) on delete set null,
  playbook_id uuid references public.outreach_playbooks(id) on delete set null,
  company text not null,
  website text not null default '',
  phone text not null default '',
  city text not null default '',
  category text not null default '',
  rating numeric(3, 2) null,
  reviews_count integer not null default 0,
  has_homepage_video boolean not null default false,
  contact_name text not null default '',
  contact_role text not null default '',
  email text not null default '',
  linkedin_url text not null default '',
  trigger_note text not null default '',
  proof_client text not null default 'MK Marlow',
  tier text not null default 'B' check (tier in ('A', 'B', 'C')),
  fit_score integer not null default 70 check (fit_score between 0 and 100),
  ai_rationale text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  prospect_id uuid references public.outreach_prospects(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_outreach_lead_candidates_status_tier
  on public.outreach_lead_candidates (status, tier, fit_score desc);

create index if not exists idx_outreach_lead_candidates_company
  on public.outreach_lead_candidates (lower(company));

create index if not exists idx_outreach_lead_runs_created
  on public.outreach_lead_runs (created_at desc);

alter table public.outreach_lead_runs enable row level security;
alter table public.outreach_lead_candidates enable row level security;

create policy "Admin full access to outreach_lead_runs"
  on public.outreach_lead_runs
  for all
  to authenticated
  using (public.is_mediabar_admin())
  with check (public.is_mediabar_admin());

create policy "Admin full access to outreach_lead_candidates"
  on public.outreach_lead_candidates
  for all
  to authenticated
  using (public.is_mediabar_admin())
  with check (public.is_mediabar_admin());
