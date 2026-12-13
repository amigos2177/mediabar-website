export type OutreachChannel =
  | "email"
  | "linkedin_connect"
  | "email_thread"
  | "linkedin_voice"
  | "email_breakup"
  | "phone"
  | "other";

export interface PlaybookStep {
  step_number: number;
  day_offset: number;
  channel: OutreachChannel | string;
  label: string;
  subject_template: string;
  body_template: string;
}

export interface OutreachPlaybook {
  id: string;
  name: string;
  vertical: string;
  default_proof_client: string;
  steps: PlaybookStep[];
  created_at: string;
}

export type ProspectStatus =
  | "active"
  | "replied"
  | "soft_no"
  | "booked"
  | "closed";

export type ReplyTag =
  | "interested"
  | "existing_vendor"
  | "budget_timing"
  | "send_info"
  | "referral";

export type EmailSource = "apify" | "hunter" | "manual" | "website";

export type TrackedReelVertical =
  | "commercial"
  | "corporate"
  | "events"
  | "spotlight";

export type DeliveryStatus =
  | "queued"
  | "sent"
  | "delivered"
  | "opened"
  | "clicked"
  | "bounced"
  | "complained"
  | "failed";

export interface OutreachLog {
  id: string;
  prospect_id: string;
  step_number: number;
  channel: string;
  rendered_subject: string;
  rendered_body: string;
  sent_at: string;
  resend_email_id?: string | null;
  delivery_status?: DeliveryStatus | null;
  delivered_at?: string | null;
  opened_at?: string | null;
  clicked_at?: string | null;
  bounced_at?: string | null;
  error_message?: string | null;
}

export interface OutreachProspect {
  id: string;
  playbook_id: string | null;
  company: string;
  contact_name: string;
  contact_role: string;
  email: string;
  linkedin_url: string;
  trigger_note: string;
  subject_topic?: string;
  opening_line?: string;
  proof_client: string;
  status: ProspectStatus;
  reply_tag: ReplyTag | null;
  current_step: number;
  next_touch_at: string;
  notes: string;
  created_at: string;
  auto_follow_up?: boolean;
  last_sent_at?: string | null;
  last_resend_email_id?: string | null;
  unsubscribed_at?: string | null;
  email_source?: EmailSource | null;
  is_generic_email?: boolean;
  tracked_reel_slug?: string | null;
  tracked_reel_vertical?: string | null;
  reel_view_count?: number;
  reel_last_viewed_at?: string | null;
  logs?: OutreachLog[];
}

export interface OutreachKpis {
  activeCount: number;
  dueTodayCount: number;
  replyRatePct: number;
  softNoCount: number;
  bookedCount: number;
  totalProspects: number;
  sentTodayCount: number;
  dailySendCap: number;
}

export type LeadRunStatus = "running" | "succeeded" | "imported" | "failed";
export type LeadTier = "A" | "B" | "C";
export type LeadCandidateStatus = "pending" | "approved" | "rejected";

export interface OutreachLeadRun {
  id: string;
  apify_run_id: string;
  dataset_id: string;
  search_query: string;
  location: string;
  vertical: string;
  playbook_id: string | null;
  max_results: number;
  status: LeadRunStatus;
  raw_count: number;
  qualified_count: number;
  error_message: string;
  created_at: string;
}

export interface OutreachLeadCandidate {
  id: string;
  run_id: string | null;
  playbook_id: string | null;
  company: string;
  website: string;
  phone: string;
  city: string;
  category: string;
  rating: number | null;
  reviews_count: number;
  has_homepage_video: boolean;
  contact_name: string;
  contact_role: string;
  email: string;
  linkedin_url: string;
  trigger_note: string;
  subject_topic?: string;
  opening_line?: string;
  proof_client: string;
  tier: LeadTier;
  fit_score: number;
  ai_rationale: string;
  status: LeadCandidateStatus;
  prospect_id: string | null;
  email_source?: EmailSource | null;
  email_confidence?: number | null;
  is_generic_email?: boolean;
  enriched_at?: string | null;
  created_at: string;
}
