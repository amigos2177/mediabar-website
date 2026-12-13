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
  "AugustHeart",
  "Alamo Heights School Foundation",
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
      label: "Email #1 - Tailored Opening + Low-Friction Reply CTA",
      subject_template: "{{company_possessive}} {{subject_topic}}",
      body_template: `Hi {{contact_name}},

{{opening_line}}

I'm the owner of Media Bar Productions, a video production company here in San Antonio. In one shoot day, with about 90 minutes of your team's time, we make a short film of a real project that you can put on your site and in every quote you send.

Mind if I send a 60-second one we did for {{proof_client}}?

Ruben`,
    },
    {
      step_number: 2,
      day_offset: 2,
      channel: "linkedin_connect",
      label: "LinkedIn Connect - Local SA Note",
      subject_template: "LinkedIn Connection Request",
      body_template: `Hi {{contact_name}}, I run Media Bar Productions here in San Antonio. Saw {{trigger_note}} and wanted to connect and follow what you and the {{company}} team are working on.`,
    },
    {
      step_number: 3,
      day_offset: 5,
      channel: "email_thread",
      label: "Email #2 - Work Link Follow-Up",
      subject_template: "Re: {{company_possessive}} {{subject_topic}}",
      body_template: `Hi {{contact_name}},

Following up on my note from earlier this week. Here is a link to some of the work we have shot around San Antonio for teams like {{proof_client}}:

https://www.mediabarproductions.com/work

Most shoots take one day on site and give you a main company video plus shorter cuts for your site and social. Let me know if you want to chat for 10 minutes next week.

Thanks,
Ruben`,
    },
    {
      step_number: 4,
      day_offset: 10,
      channel: "linkedin_voice",
      label: "LinkedIn Voice / DM",
      subject_template: "LinkedIn Voice Note / DM",
      body_template: `Hey {{contact_name}}, Ruben here with Media Bar Productions in San Antonio. I sent you a quick email after seeing {{trigger_note}}. We shoot commercial and brand videos for local companies like {{proof_client}}. If video is on your list for {{company}} this year, happy to send over a couple of ideas.`,
    },
    {
      step_number: 5,
      day_offset: 17,
      channel: "email_breakup",
      label: "Email #3 - Short Close",
      subject_template: "Re: {{company_possessive}} {{subject_topic}}",
      body_template: `Hi {{contact_name}},

I will leave it here for now. If {{company}} ever needs a local crew in San Antonio for a commercial, company video, or recruiting shoot, just reply to this thread anytime.

Best,
Ruben Garcia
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
    subjectTemplate: "Re: quick question about {{company}}",
    bodyTemplate: `Thanks for getting back to me, {{contact_name}}.

Most of our San Antonio commercial, brand film, and event projects run between $5k and $25k depending on shoot days, crew size, and what cuts you need.

Let's grab 10 minutes on Zoom so I can hear what you have in mind for {{company}} and give you a ballpark right on the call. Do either of these work?
- Tuesday at 10:30 AM CST
- Thursday at 2:00 PM CST

Or grab a time here: https://www.mediabarproductions.com/contact

Thanks,
Ruben`,
  },
  {
    tag: "referral",
    label: "Referral",
    shortDesc: "Pointed you to the right decision-maker",
    defaultStatus: "replied",
    suggest90DayNurture: false,
    subjectTemplate: "Thanks for the pointer, {{contact_name}}",
    bodyTemplate: `Thanks for pointing me in the right direction, {{contact_name}}. I really appreciate it.

I will reach out to them directly and keep it short. If you want to forward a quick note, we are a San Antonio commercial video production crew (recent work with {{proof_client}}) with a couple of video ideas for {{company}}.

Thanks again,
Ruben`,
  },
  {
    tag: "existing_vendor",
    label: "Existing Video Guy",
    shortDesc: "Already have an agency or in-house videographer",
    defaultStatus: "soft_no",
    suggest90DayNurture: true,
    subjectTemplate: "Re: quick question about {{company}}",
    bodyTemplate: `Totally understand, {{contact_name}}. Glad {{company}} already has a team you trust.

A lot of our San Antonio clients (including teams with in-house shooters) bring us in as an extra crew for larger commercials, multi-camera event coverage, or company story shoots.

No pitch right now. Mind if I check back in a quarter in case an overflow shoot pops up?

Thanks,
Ruben`,
  },
  {
    tag: "budget_timing",
    label: "Not in Budget",
    shortDesc: "Timing or budget isn't lined up this quarter",
    defaultStatus: "soft_no",
    suggest90DayNurture: true,
    subjectTemplate: "Re: quick question about {{company}}",
    bodyTemplate: `Completely understand, {{contact_name}}. Appreciate you letting me know.

I will put a reminder on my calendar to check back in about 90 days ahead of next quarter. Good luck with everything you all have going on at {{company}}.

Best,
Ruben`,
  },
  {
    tag: "send_info",
    label: "Send Info",
    shortDesc: "Asked for a link, deck, or quick overview first",
    defaultStatus: "replied",
    suggest90DayNurture: false,
    subjectTemplate: "Media Bar Productions - quick overview for {{company}}",
    bodyTemplate: `Here is the short version, {{contact_name}}:

- Recent San Antonio Work: https://www.mediabarproductions.com/work
- Local Clients: {{proof_client}} and other San Antonio organizations
- Typical Project: Creative planning, 1 to 2 shoot days in San Antonio, main brand or project video plus shorter cuts for your site and social.

If anything sparks an idea for {{company}}, just reply here and I will send over two times for a quick call.

Thanks,
Ruben`,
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
    | "tracked_reel_slug"
  > &
    Partial<Pick<OutreachProspect, "subject_topic" | "opening_line">>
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
  const trackedReelSlug = (prospect.tracked_reel_slug || "").trim();
  const trackedReelUrl = trackedReelSlug
    ? `https://www.mediabarproductions.com/r/${encodeURIComponent(trackedReelSlug)}`
    : "https://www.mediabarproductions.com/work";
  const companyName = (prospect.company || "").trim() || "your team";
  const companyPossessive =
    companyName === "your team"
      ? "your team's"
      : /s$/i.test(companyName)
      ? `${companyName}'`
      : `${companyName}'s`;
  const triggerNote =
    (prospect.trigger_note || "").trim() || "your work around San Antonio";
  const subjectTopic = (prospect.subject_topic || "").trim() || "projects";
  const openingLine =
    (prospect.opening_line || "").trim() ||
    `I came across ${companyName} and noticed ${triggerNote}.`;
  const values: Record<string, string> = {
    contact_name: firstName,
    contact_full_name: fullName,
    first_name: firstName,
    contact_role: (prospect.contact_role || "").trim(),
    company: companyName,
    company_possessive: companyPossessive,
    email: (prospect.email || "").trim(),
    trigger_note: triggerNote,
    subject_topic: subjectTopic,
    opening_line: openingLine,
    proof_client: (prospect.proof_client || "").trim() || "MK Marlow",
    tracked_reel_url: trackedReelUrl,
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
