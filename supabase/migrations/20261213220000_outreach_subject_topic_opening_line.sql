-- Per-prospect tailoring for the first cold email.
-- subject_topic: the words after "{{company}}'s" in the subject, e.g. "carport projects" or "spring gala".
-- opening_line: the first sentence of Email #1, written for this one company.
alter table public.outreach_prospects
  add column if not exists subject_topic text not null default '',
  add column if not exists opening_line text not null default '';

alter table public.outreach_lead_candidates
  add column if not exists subject_topic text not null default '',
  add column if not exists opening_line text not null default '';
