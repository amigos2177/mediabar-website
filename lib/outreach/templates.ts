import type {
  OutreachProspect,
  PlaybookStep,
  ProspectStatus,
  ReplyTag,
} from "./types";

export const PROOF_CLIENT_PRESETS = [
  "MK Marlow",
  "RBFCU",
  "Alamo Heights School Foundation",
  "ATMA Energy",
  "Guadalupe Regional Medical Center",
] as const;

export const CHANNEL_OPTIONS = [
  { value: "email", label: "Email" },
  { value: "linkedin_connect", label: "LinkedIn Connect" },
  { value: "email_thread", label: "Email Thread" },
  { value: "linkedin_voice", label: "LinkedIn Voice / DM" },
  { value: "email_breakup", label: "Email Breakup" },
  { value: "phone", label: "Phone" },
  { value: "other", label: "Other" },
] as const;

export function formatChannelLabel(channel: string): string {
  const found = CHANNEL_OPTIONS.find((c) => c.value === channel);
  if (found) return found.label;
  return channel
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export const DEFAULT_SA_COMMERCIAL_PLAYBOOK: {
  name: string;
  vertical: string;
  default_proof_client: string;
  steps: PlaybookStep[];
} = {
  name: "Commercial & Brand Video — San Antonio",
  vertical: "San Antonio Commercial B2B",
  default_proof_client: "MK Marlow",
  steps: [
    {
      step_number: 1,
      day_offset: 0,
      channel: "email",
      label: "Email #1 — Problem -> Proof -> 12-Min Ask",
      subject_template: "quick question re: {{trigger_note}}",
      body_template: `Hi {{contact_name}},

Noticed {{trigger_note}} — impressive momentum for {{company}}.

A lot of established San Antonio teams doing standout work in the field still rely on outdated visuals when prospects, recruits, or partners check them out.

We help local organizations like {{proof_client}} produce cinema-grade brand films, project showcases, and recruiting videos that show the real scale of their work.

Open to a quick 12-minute call next week to share a couple of tailored video ideas for {{company}}?

Best,
Ruben Garcia
Media Bar Productions | San Antonio, TX`,
    },
    {
      step_number: 2,
      day_offset: 2,
      channel: "linkedin_connect",
      label: "LinkedIn Connect — Local SA Note",
      subject_template: "LinkedIn Connection Request",
      body_template: `Hi {{contact_name}} — fellow San Antonio business owner here at Media Bar Productions. Saw {{trigger_note}} and wanted to connect and follow what you and the {{company}} team are building locally.`,
    },
    {
      step_number: 3,
      day_offset: 5,
      channel: "email_thread",
      label: "Email #2 (Thread) — Case Study + Proof Link",
      subject_template: "Re: quick question re: {{trigger_note}}",
      body_template: `Hi {{contact_name}},

Bumping this with one quick proof point: we produced flagship commercial video, project showcase, and brand film assets for {{proof_client}} right here in San Antonio so their visual presence matched the scale of their real-world work.

Here is our 90-second San Antonio commercial & brand reel: https://www.mediabarproductions.com/work

Worth a quick 12-minute walkthrough on Tuesday or Thursday?

— Ruben`,
    },
    {
      step_number: 4,
      day_offset: 10,
      channel: "linkedin_voice",
      label: "LinkedIn Voice/DM — 25s Script + Reel",
      subject_template: "25-Second Voice Note / DM Script",
      body_template: `[25-sec voice note script]
Hey {{contact_name}}, Ruben here in San Antonio. I looked at {{company}} after seeing {{trigger_note}} — your real-world work is way ahead of what a first-time visitor sees online. We recently filmed brand and project showcase videos for local teams like {{proof_client}} to close that gap. Want me to drop a quick link to our San Antonio reel?`,
    },
    {
      step_number: 5,
      day_offset: 17,
      channel: "email_breakup",
      label: "Email #3 — Clean File-Close Breakup",
      subject_template: "Re: quick question re: {{trigger_note}}",
      body_template: `Hi {{contact_name}},

I will close the file on this for now so I am not cluttering your inbox. If a brand film, project showcase, recruiting video, or event/gala capture lands on {{company}}'s roadmap this season, just reply here and I will send over fresh production ideas.

Wishing you and the {{company}} team a strong quarter.

— Ruben Garcia
Media Bar Productions`,
    },
  ],
};

export interface ReplyPivotConfig {
  tag: ReplyTag;
  label: string;
  shortDesc: string;
  defaultStatus: ProspectStatus;
  suggest90DayNurture: boolean;
  subjectTemplate: string;
  bodyTemplate: string;
}

export const REPLY_PIVOT_TEMPLATES: ReplyPivotConfig[] = [
  {
    tag: "interested",
    label: "Interested / Pricing",
    shortDesc: "Warm reply asking for times, pricing, or scope",
    defaultStatus: "booked",
    suggest90DayNurture: false,
    subjectTemplate: "Re: quick question re: {{trigger_note}}",
    bodyTemplate: `Awesome, {{contact_name}} — appreciate the quick reply.

Our San Antonio commercial, brand film, and event video engagements typically run $5k–$25k depending on shoot days, crew size, and deliverables (flagship film, project showcases, recruiting cuts, and social cutdowns).

Let's grab 12 minutes on Zoom so I can share a couple of production concepts for {{company}} and give you a ballpark range on the spot. Do either of these work?
- Tuesday at 10:30 AM CST
- Thursday at 2:00 PM CST

Or grab any slot here: https://www.mediabarproductions.com/contact

— Ruben`,
  },
  {
    tag: "referral",
    label: "Referral",
    shortDesc: "Pointed you to the right decision-maker",
    defaultStatus: "replied",
    suggest90DayNurture: false,
    subjectTemplate: "Thanks for the pointer, {{contact_name}}",
    bodyTemplate: `Thanks so much for pointing me in the right direction, {{contact_name}} — really appreciate it.

I will reach out to them directly and keep it brief. If it helps to forward a 2-sentence context note, we are a San Antonio commercial video production studio (recent work with {{proof_client}}) reaching out with a few brand film & project showcase ideas for {{company}}.

Thanks again!
— Ruben`,
  },
  {
    tag: "existing_vendor",
    label: "Existing Video Guy",
    shortDesc: "Already have an agency or in-house videographer",
    defaultStatus: "soft_no",
    suggest90DayNurture: true,
    subjectTemplate: "Re: quick question re: {{trigger_note}}",
    bodyTemplate: `Totally respect that, {{contact_name}} — glad {{company}} already has a team you trust.

Most of our San Antonio clients (including teams with in-house shooters) bring us in as a dedicated cinema crew for flagship commercials, multi-camera event/gala coverage, or high-stakes brand and recruiting films.

No pitch right now — mind if I stay on your radar and check back in a quarter in case an overflow shoot pops up?

— Ruben`,
  },
  {
    tag: "budget_timing",
    label: "Not in Budget",
    shortDesc: "Timing or budget isn't lined up this quarter",
    defaultStatus: "soft_no",
    suggest90DayNurture: true,
    subjectTemplate: "Re: quick question re: {{trigger_note}}",
    bodyTemplate: `Completely understand, {{contact_name}} — appreciate the transparency.

I will put a quiet note on my calendar to check back in ~90 days ahead of next quarter's planning cycle. In the meantime, I am rooting for {{company}} and will keep an eye on what you all are building here in San Antonio.

— Ruben`,
  },
  {
    tag: "send_info",
    label: "Send Info",
    shortDesc: "Asked for a link, deck, or quick overview first",
    defaultStatus: "replied",
    suggest90DayNurture: false,
    subjectTemplate: "Media Bar Productions — quick overview for {{company}}",
    bodyTemplate: `Here is the 60-second version, {{contact_name}}:

- 90-Second San Antonio Commercial Reel: https://www.mediabarproductions.com/work
- Recent Local Proof: {{proof_client}} (commercial video, brand films & story production)
- Typical Scope: Creative direction, 1–2 shoot days in San Antonio, flagship brand film or project showcase + recruiting/social cutdowns.

If anything sparks an idea for {{company}}, just reply "12 min" and I will send two times for a quick call.

— Ruben`,
  },
];

export function interpolateTemplate(
  template: string,
  prospect: Pick<
    OutreachProspect,
    | "contact_name"
    | "contact_role"
    | "company"
    | "email"
    | "trigger_note"
    | "proof_client"
  >
): string {
  const fullName = (prospect.contact_name || "").trim() || "there";
  const lowerFull = fullName.toLowerCase();
  const isGenericContact =
    lowerFull === "team" ||
    lowerFull === "leadership team" ||
    lowerFull === "leadership" ||
    lowerFull === "owner" ||
    lowerFull === "marketing team";
  const firstName = isGenericContact
    ? "there"
    : fullName.split(/\s+/)[0] || "there";
  const values: Record<string, string> = {
    contact_name: firstName,
    contact_full_name: fullName,
    first_name: firstName,
    contact_role: (prospect.contact_role || "").trim(),
    company: (prospect.company || "").trim() || "your team",
    email: (prospect.email || "").trim(),
    trigger_note:
      (prospect.trigger_note || "").trim() || "your recent work in San Antonio",
    proof_client: (prospect.proof_client || "").trim() || "MK Marlow",
  };

  return (template || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const k = String(key).toLowerCase();
    return k in values ? values[k] : `{{${key}}}`;
  });
}

export function sortPlaybookSteps(steps: PlaybookStep[]): PlaybookStep[] {
  return [...(steps || [])].sort((a, b) => a.step_number - b.step_number);
}

export function computeNextTouchAt(
  currentStep: PlaybookStep,
  nextStep: PlaybookStep,
  fromDate: Date = new Date()
): string {
  const dayDelta = Math.max(1, nextStep.day_offset - currentStep.day_offset);
  const next = new Date(fromDate.getTime() + dayDelta * 24 * 60 * 60 * 1000);
  return next.toISOString();
}

export function addDaysIsoDate(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}
