import type { SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { buildOutreachEmailHtml } from "./email-html";
import { computeNextTouchAt, sortPlaybookSteps } from "./templates";
import type { OutreachProspect, PlaybookStep } from "./types";

export const DAILY_SEND_CAP = 15;
export const OUTREACH_TIMEZONE = "America/Chicago";

export const AUTO_EMAIL_CHANNELS = new Set([
  "email",
  "email_thread",
  "email_breakup",
]);

export function isAutoEmailChannel(channel: string): boolean {
  return AUTO_EMAIL_CHANNELS.has((channel || "").trim().toLowerCase());
}

export function isEmailChannel(channel: string): boolean {
  return (channel || "").trim().toLowerCase().startsWith("email");
}

function getTimeZoneOffsetMs(timeZone: string, date: Date): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, p.value])
  );
  const asUtcMs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return asUtcMs - date.getTime();
}

/**
 * Returns the UTC ISO timestamp corresponding to 00:00:00 of the current
 * calendar day in America/Chicago (handling CST/CDT transitions accurately).
 */
export function getChicagoDayStartUtcIso(now: Date = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: OUTREACH_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(now).map((p) => [p.type, p.value])
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);

  const approxUtc = new Date(Date.UTC(year, month - 1, day, 6, 0, 0));
  const initialOffsetMs = getTimeZoneOffsetMs(OUTREACH_TIMEZONE, approxUtc);
  const candidateUtc = new Date(
    Date.UTC(year, month - 1, day, 0, 0, 0) - initialOffsetMs
  );
  const refinedOffsetMs = getTimeZoneOffsetMs(OUTREACH_TIMEZONE, candidateUtc);
  return new Date(
    Date.UTC(year, month - 1, day, 0, 0, 0) - refinedOffsetMs
  ).toISOString();
}

/**
 * Counts email outreach sends logged since 00:00 America/Chicago today
 * (excluding failed attempts).
 */
export async function getSentTodayCount(
  supabase: SupabaseClient,
  now: Date = new Date()
): Promise<number> {
  const dayStartIso = getChicagoDayStartUtcIso(now);
  const { count, error } = await supabase
    .from("outreach_logs")
    .select("id", { count: "exact", head: true })
    .gte("sent_at", dayStartIso)
    .ilike("channel", "email%")
    .or("delivery_status.is.null,delivery_status.neq.failed");

  if (error) {
    throw new Error(`Failed to compute daily send count: ${error.message}`);
  }

  return count ?? 0;
}

export function getOutreachSenderConfig(): {
  from: string;
  replyTo: string;
} {
  const rawFrom = (
    process.env.MEDIABAR_OUTREACH_FROM || "Ruben Garcia <hello@mediabarproductions.com>"
  ).trim();
  const from = rawFrom.includes("<") ? rawFrom : `Ruben Garcia <${rawFrom}>`;
  const replyTo = (
    process.env.MEDIABAR_OUTREACH_REPLY_TO ||
    (rawFrom.includes("<") ? rawFrom.match(/<([^>]+)>/)?.[1] : rawFrom) ||
    "hello@mediabarproductions.com"
  ).trim();
  return { from, replyTo };
}

export interface SendOutreachEmailParams {
  supabase: SupabaseClient;
  prospect: Pick<
    OutreachProspect,
    "id" | "playbook_id" | "email" | "status" | "unsubscribed_at" | "current_step"
  >;
  playbookSteps?: PlaybookStep[];
  stepNumber: number;
  channel: string;
  renderedSubject: string;
  renderedBody: string;
  bypassDailyCap?: boolean;
  includeSignature?: boolean;
}

export interface SendOutreachEmailResult {
  ok: boolean;
  error?: string;
  resendEmailId?: string;
  completedCadence?: boolean;
  nextStep?: number;
  sentTodayCount?: number;
}

export async function sendOutreachEmail(
  params: SendOutreachEmailParams
): Promise<SendOutreachEmailResult> {
  const {
    supabase,
    prospect,
    stepNumber,
    channel,
    bypassDailyCap = false,
  } = params;

  // 1. Pre-send guardrails
  if (prospect.status !== "active") {
    return {
      ok: false,
      error: `Cannot send to prospect with status "${prospect.status}". Only active prospects can be emailed.`,
    };
  }

  if (prospect.unsubscribed_at) {
    return {
      ok: false,
      error: "Cannot send: this prospect has unsubscribed.",
    };
  }

  const toEmail = (prospect.email || "").trim().toLowerCase();
  if (!toEmail || !toEmail.includes("@")) {
    return {
      ok: false,
      error: "Prospect does not have a valid email address.",
    };
  }

  const subject = (params.renderedSubject || "").trim();
  const text = (params.renderedBody || "").trim();
  if (!subject || !text) {
    return {
      ok: false,
      error: "Subject and email body cannot be empty.",
    };
  }

  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  if (!apiKey) {
    return {
      ok: false,
      error: "RESEND_API_KEY is not configured in Vercel Environment Variables.",
    };
  }

  // Enforce 15 emails/day cap (America/Chicago) unless explicitly overridden
  const sentTodayCount = await getSentTodayCount(supabase);
  if (!bypassDailyCap && sentTodayCount >= DAILY_SEND_CAP) {
    return {
      ok: false,
      error: `Daily send cap reached (${sentTodayCount}/${DAILY_SEND_CAP} sent today CST). Check the override box if you intentionally want to send more today.`,
      sentTodayCount,
    };
  }

  // Load playbook steps if not already provided
  let steps: PlaybookStep[] = params.playbookSteps
    ? sortPlaybookSteps(params.playbookSteps)
    : [];
  if (steps.length === 0 && prospect.playbook_id) {
    const { data: playbook } = await supabase
      .from("outreach_playbooks")
      .select("steps")
      .eq("id", prospect.playbook_id)
      .maybeSingle();
    if (playbook?.steps && Array.isArray(playbook.steps)) {
      steps = sortPlaybookSteps(playbook.steps as PlaybookStep[]);
    }
  }

  // 2. Send via Resend: Step 1 is strictly plain-text by default; Step 3+ (or explicit toggle) includes studio signature
  const resend = new Resend(apiKey);
  const { from, replyTo } = getOutreachSenderConfig();
  const shouldIncludeSignature =
    typeof params.includeSignature === "boolean"
      ? params.includeSignature
      : stepNumber >= 3;
  const now = new Date();
  const nowIso = now.toISOString();

  let resendEmailId: string | null = null;
  let sendErrorMessage: string | null = null;

  try {
    const emailPayload = shouldIncludeSignature
      ? {
          from,
          replyTo,
          to: toEmail,
          subject,
          html: buildOutreachEmailHtml(text),
          text,
          tags: [
            { name: "prospect_id", value: prospect.id },
            { name: "step", value: String(stepNumber) },
          ],
        }
      : {
          from,
          replyTo,
          to: toEmail,
          subject,
          text,
          tags: [
            { name: "prospect_id", value: prospect.id },
            { name: "step", value: String(stepNumber) },
          ],
        };

    const { data, error } = await resend.emails.send(emailPayload);

    if (error) {
      sendErrorMessage = error.message || "Resend failed to send email.";
    } else {
      resendEmailId = data?.id ?? null;
    }
  } catch (err) {
    sendErrorMessage =
      err instanceof Error ? err.message : "Unexpected Resend send error.";
  }

  // 3a. On Resend error: log failed attempt without advancing current_step
  if (sendErrorMessage) {
    await supabase.from("outreach_logs").insert({
      prospect_id: prospect.id,
      step_number: stepNumber,
      channel,
      rendered_subject: subject,
      rendered_body: text,
      sent_at: nowIso,
      delivery_status: "failed",
      error_message: sendErrorMessage,
    });

    return {
      ok: false,
      error: sendErrorMessage,
      sentTodayCount,
    };
  }

  // 3b. On success: insert outreach_logs row
  const { error: logErr } = await supabase.from("outreach_logs").insert({
    prospect_id: prospect.id,
    step_number: stepNumber,
    channel,
    rendered_subject: subject,
    rendered_body: text,
    sent_at: nowIso,
    resend_email_id: resendEmailId,
    delivery_status: "sent",
  });

  if (logErr) {
    return {
      ok: false,
      error: `Email sent via Resend (${resendEmailId ?? "ok"}), but failed to write outreach_logs: ${logErr.message}`,
      resendEmailId: resendEmailId ?? undefined,
      sentTodayCount: sentTodayCount + 1,
    };
  }

  // 3c. Advance current_step & compute next_touch_at (or close if final step)
  const currentIdx = steps.findIndex((s) => s.step_number === stepNumber);
  const currentStepObj: PlaybookStep =
    currentIdx >= 0
      ? steps[currentIdx]
      : {
          step_number: stepNumber,
          day_offset: 0,
          channel,
          label: `Step ${stepNumber}`,
          subject_template: "",
          body_template: "",
        };

  const nextStepObj =
    currentIdx >= 0 && currentIdx + 1 < steps.length
      ? steps[currentIdx + 1]
      : steps.find((s) => s.step_number > stepNumber);

  if (!nextStepObj) {
    const { error: updateErr } = await supabase
      .from("outreach_prospects")
      .update({
        last_sent_at: nowIso,
        last_resend_email_id: resendEmailId,
        status: "closed",
        auto_follow_up: false,
      })
      .eq("id", prospect.id);

    if (updateErr) {
      return {
        ok: false,
        error: `Email sent and logged, but failed to update prospect: ${updateErr.message}`,
        resendEmailId: resendEmailId ?? undefined,
        sentTodayCount: sentTodayCount + 1,
      };
    }

    return {
      ok: true,
      resendEmailId: resendEmailId ?? undefined,
      completedCadence: true,
      nextStep: stepNumber,
      sentTodayCount: sentTodayCount + 1,
    };
  }

  const nextTouchAt = computeNextTouchAt(currentStepObj, nextStepObj, now);
  const { error: updateErr } = await supabase
    .from("outreach_prospects")
    .update({
      last_sent_at: nowIso,
      last_resend_email_id: resendEmailId,
      current_step: nextStepObj.step_number,
      next_touch_at: nextTouchAt,
    })
    .eq("id", prospect.id);

  if (updateErr) {
    return {
      ok: false,
      error: `Email sent and logged, but failed to advance prospect: ${updateErr.message}`,
      resendEmailId: resendEmailId ?? undefined,
      sentTodayCount: sentTodayCount + 1,
    };
  }

  return {
    ok: true,
    resendEmailId: resendEmailId ?? undefined,
    completedCadence: false,
    nextStep: nextStepObj.step_number,
    sentTodayCount: sentTodayCount + 1,
  };
}
