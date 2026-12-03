import type {
  OutreachProspect,
  PlaybookStep,
  ProspectStatus,
  ReplyTag,
} from "./types";

export const PROOF_CLIENT_PRESETS = [
  "MK Marlow",
  "ATMA Energy",
  "RBFCU",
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
  name: "Video + Google & AI Search Dominance",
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

Most San Antonio leaders doing top-tier work in the field still look invisible or outdated when buyers vet them on Google and AI search.

We help local teams like {{proof_client}} pair cinema-grade brand & proof video with structured Google + AI search visibility so high-value buyers trust you before the first call.

Open to a 12-minute screen share next week to show you what we spotted for {{company}}?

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

Bumping this with one quick proof point: we produced flagship commercial video & digital proof assets for {{proof_client}} right here in San Antonio so their online presence matched the scale of their real-world work.

Here is our 90-second San Antonio commercial reel & search proof: https://www.mediabarproductions.com/work

Worth a quick 12-minute walkthrough on Tuesday or Thursday?

— Ruben`,
    },
    {
      step_number: 4,
      day_offset: 10,
      channel: "linkedin_voice",
      label: "LinkedIn Voice/DM — 25s Script + 1-Page Proof",
      subject_template: "25-Second Voice Note / DM Script",
      body_template: `[25-sec voice note script]
Hey {{contact_name}}, Ruben here in San Antonio. I looked at {{company}} after seeing {{trigger_note}} — your real-world work is way ahead of what shows up right now on Google and AI search. I put together a quick 1-page visual proof sheet showing how local brands like {{proof_client}} bridge that gap with video + search authority. Want me to drop the link here?`,
    },
    {
      step_number: 5,
      day_offset: 17,
      channel: "email_breakup",
      label: "Email #3 — Clean File-Close Breakup",
      subject_template: "Re: quick question re: {{trigger_note}}",
      body_template: `Hi {{contact_name}},

I will close the file on this for now so I am not cluttering your inbox. If video production or upgrading how {{company}} shows up across Google and AI search lands on your roadmap this season, just reply here and I will send over fresh ideas.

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

Our San Antonio commercial & brand video engagements typically run $5k–$25k depending on shoot days, deliverables, and whether we pair the video with Google + AI search optimization.

Let's grab 12 minutes on Zoom so I can show you the exact gaps we spotted for {{company}} and give you a ballpark range on the spot. Do either of these work?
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

I will reach out to them directly and keep it brief. If it helps to forward a 2-sentence context note, we are a San Antonio commercial video & search authority studio (recent work with {{proof_client}}) with a quick 12-minute visual audit for {{company}}.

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

Most of our San Antonio clients (including teams with in-house shooters) bring us in as a backup cinema crew for flagship commercial shoots or specifically to turn existing video into Google + AI search authority so it actually ranks and drives inbound RFPs.

No pitch right now — mind if I stay on your radar and check back in a quarter in case an overflow project pops up?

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
- Recent Local Proof: {{proof_client}} (commercial video + digital trust assets)
- Typical Scope: Strategy, 1–2 shoot days in San Antonio, flagship brand film + vertical/LinkedIn cutdowns + Google/AI search video schema.

If anything sparks an idea for {{company}}, just reply "12 min" and I will send two times for a quick screen share.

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
