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

export interface OutreachLog {
  id: string;
  prospect_id: string;
  step_number: number;
  channel: string;
  rendered_subject: string;
  rendered_body: string;
  sent_at: string;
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
  proof_client: string;
  status: ProspectStatus;
  reply_tag: ReplyTag | null;
  current_step: number;
  next_touch_at: string;
  notes: string;
  created_at: string;
  logs?: OutreachLog[];
}

export interface OutreachKpis {
  activeCount: number;
  dueTodayCount: number;
  replyRatePct: number;
  softNoCount: number;
  bookedCount: number;
  totalProspects: number;
}
