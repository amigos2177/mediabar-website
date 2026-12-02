-- B2B Cold Outreach Command Center for Media Bar Productions
-- Tables: outreach_playbooks, outreach_prospects, outreach_logs
-- Security: RLS enabled on all tables; restricted to authenticated Media Bar admin users
-- (Next.js Server Actions authenticated via MEDIABAR_ADMIN_PASSWORD use the server-only service role).

create extension if not exists pgcrypto;

-- 1. Playbooks
create table if not exists public.outreach_playbooks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  vertical text not null default 'San Antonio Commercial B2B',
  default_proof_client text not null default 'MK Marlow',
  steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 2. Prospects
create table if not exists public.outreach_prospects (
  id uuid primary key default gen_random_uuid(),
  playbook_id uuid references public.outreach_playbooks(id) on delete set null,
  company text not null,
  contact_name text not null,
  contact_role text not null default '',
  email text not null,
  linkedin_url text not null default '',
  trigger_note text not null default '',
  proof_client text not null default 'MK Marlow',
  status text not null default 'active'
    check (status in ('active', 'replied', 'soft_no', 'booked', 'closed')),
  reply_tag text null
    check (
      reply_tag is null
      or reply_tag in ('interested', 'existing_vendor', 'budget_timing', 'send_info', 'referral')
    ),
  current_step integer not null default 1 check (current_step >= 1),
  next_touch_at timestamptz not null default now(),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- 3. Outreach Logs
create table if not exists public.outreach_logs (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.outreach_prospects(id) on delete cascade,
  step_number integer not null check (step_number >= 1),
  channel text not null,
  rendered_subject text not null default '',
  rendered_body text not null,
  sent_at timestamptz not null default now()
);

-- Performance indexes
create index if not exists idx_outreach_prospects_due
  on public.outreach_prospects (status, next_touch_at);

create index if not exists idx_outreach_prospects_playbook
  on public.outreach_prospects (playbook_id);

create index if not exists idx_outreach_logs_prospect
  on public.outreach_logs (prospect_id, sent_at desc);

-- Enable Row Level Security
alter table public.outreach_playbooks enable row level security;
alter table public.outreach_prospects enable row level security;
alter table public.outreach_logs enable row level security;

-- Helper function: matches authenticated admin users (app_metadata.role = 'admin' or @mediabarproductions.com)
create or replace function public.is_mediabar_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.role() = 'authenticated'
    and (
      coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
      or lower(coalesce(auth.jwt() ->> 'email', '')) like '%@mediabarproductions.com'
    );
$$;

-- RLS Policies: outreach_playbooks
drop policy if exists "Admin full access to outreach_playbooks" on public.outreach_playbooks;
create policy "Admin full access to outreach_playbooks"
  on public.outreach_playbooks
  for all
  to authenticated
  using (public.is_mediabar_admin())
  with check (public.is_mediabar_admin());

-- RLS Policies: outreach_prospects
drop policy if exists "Admin full access to outreach_prospects" on public.outreach_prospects;
create policy "Admin full access to outreach_prospects"
  on public.outreach_prospects
  for all
  to authenticated
  using (public.is_mediabar_admin())
  with check (public.is_mediabar_admin());

-- RLS Policies: outreach_logs
drop policy if exists "Admin full access to outreach_logs" on public.outreach_logs;
create policy "Admin full access to outreach_logs"
  on public.outreach_logs
  for all
  to authenticated
  using (public.is_mediabar_admin())
  with check (public.is_mediabar_admin());

-- Seed default San Antonio Commercial Playbook (idempotent by name)
insert into public.outreach_playbooks (name, vertical, default_proof_client, steps)
select
  'Video + Google & AI Search Dominance',
  'San Antonio Commercial B2B',
  'MK Marlow',
  '[
    {
      "step_number": 1,
      "day_offset": 0,
      "channel": "email",
      "label": "Email #1 — Problem -> Proof -> 12-Min Ask",
      "subject_template": "quick question re: {{trigger_note}}",
      "body_template": "Hi {{contact_name}},\n\nNoticed {{trigger_note}} — impressive momentum for {{company}}.\n\nMost San Antonio leaders doing top-tier work in the field still look invisible or outdated when buyers vet them on Google and AI search.\n\nWe help local teams like {{proof_client}} pair cinema-grade brand & proof video with structured Google + AI search visibility so high-value buyers trust you before the first call.\n\nOpen to a 12-minute screen share next week to show you what we spotted for {{company}}?\n\nBest,\nRuben Garcia\nMedia Bar Productions | San Antonio, TX"
    },
    {
      "step_number": 2,
      "day_offset": 2,
      "channel": "linkedin_connect",
      "label": "LinkedIn Connect — Local SA Note",
      "subject_template": "LinkedIn Connection Request",
      "body_template": "Hi {{contact_name}} — fellow San Antonio business owner here at Media Bar Productions. Saw {{trigger_note}} and wanted to connect and follow what you and the {{company}} team are building locally."
    },
    {
      "step_number": 3,
      "day_offset": 5,
      "channel": "email_thread",
      "label": "Email #2 (Thread) — Case Study + Proof Link",
      "subject_template": "Re: quick question re: {{trigger_note}}",
      "body_template": "Hi {{contact_name}},\n\nBumping this with one quick proof point: we produced flagship commercial video & digital proof assets for {{proof_client}} right here in San Antonio so their online presence matched the scale of their real-world work.\n\nHere is our 90-second San Antonio commercial reel & search proof: https://www.mediabarproductions.com/work\n\nWorth a quick 12-minute walkthrough on Tuesday or Thursday?\n\n— Ruben"
    },
    {
      "step_number": 4,
      "day_offset": 10,
      "channel": "linkedin_voice",
      "label": "LinkedIn Voice/DM — 25s Script + 1-Page Proof",
      "subject_template": "25-Second Voice Note / DM Script",
      "body_template": "[25-sec voice note script]\nHey {{contact_name}}, Ruben here in San Antonio. I looked at {{company}} after seeing {{trigger_note}} — your real-world work is way ahead of what shows up right now on Google and AI search. I put together a quick 1-page visual proof sheet showing how local brands like {{proof_client}} bridge that gap with video + search authority. Want me to drop the link here?"
    },
    {
      "step_number": 5,
      "day_offset": 17,
      "channel": "email_breakup",
      "label": "Email #3 — Clean File-Close Breakup",
      "subject_template": "Re: quick question re: {{trigger_note}}",
      "body_template": "Hi {{contact_name}},\n\nI will close the file on this for now so I am not cluttering your inbox. If video production or upgrading how {{company}} shows up across Google and AI search lands on your roadmap this season, just reply here and I will send over fresh ideas.\n\nWishing you and the {{company}} team a strong quarter.\n\n— Ruben Garcia\nMedia Bar Productions"
    }
  ]'::jsonb
where not exists (
  select 1 from public.outreach_playbooks
  where name = 'Video + Google & AI Search Dominance'
);
