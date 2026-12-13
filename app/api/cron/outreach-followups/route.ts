import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import {
  DAILY_SEND_CAP,
  getSentTodayCount,
  isAutoEmailChannel,
  sendOutreachEmail,
} from "@/lib/outreach/resend-sender";
import {
  interpolateTemplate,
  sortPlaybookSteps,
} from "@/lib/outreach/templates";
import {
  generateTrackedReelSlug,
  inferReelVertical,
} from "@/lib/outreach/tracked-reels";
import type { OutreachProspect, PlaybookStep } from "@/lib/outreach/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(req: Request): boolean {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;

  const authHeader = (req.headers.get("authorization") || "").trim();
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

interface JoinedProspectRow extends OutreachProspect {
  outreach_playbooks?:
    | {
        id: string;
        name: string;
        vertical?: string;
        steps: PlaybookStep[] | null;
      }
    | Array<{
        id: string;
        name: string;
        vertical?: string;
        steps: PlaybookStep[] | null;
      }>
    | null;
}

async function handleCronFollowUps(req: Request) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const sentTodayCount = await getSentTodayCount(supabase);
    let remainingDailyCap = Math.max(0, DAILY_SEND_CAP - sentTodayCount);

    if (remainingDailyCap === 0) {
      return NextResponse.json({
        checked: 0,
        sent: 0,
        skippedManual: 0,
        failed: 0,
        remainingDailyCap: 0,
      });
    }

    const nowIso = new Date().toISOString();
    const { data: rows, error: queryErr } = await supabase
      .from("outreach_prospects")
      .select(
        `
        id,
        playbook_id,
        company,
        contact_name,
        contact_role,
        email,
        linkedin_url,
        trigger_note,
        subject_topic,
        opening_line,
        proof_client,
        status,
        reply_tag,
        current_step,
        next_touch_at,
        notes,
        created_at,
        auto_follow_up,
        last_sent_at,
        last_resend_email_id,
        unsubscribed_at,
        tracked_reel_slug,
        tracked_reel_vertical,
        outreach_playbooks (
          id,
          name,
          vertical,
          steps
        )
      `
      )
      .eq("status", "active")
      .eq("auto_follow_up", true)
      .is("unsubscribed_at", null)
      .lte("next_touch_at", nowIso)
      .order("next_touch_at", { ascending: true })
      .limit(remainingDailyCap);

    if (queryErr) {
      return NextResponse.json({ error: queryErr.message }, { status: 500 });
    }

    const prospects = (rows || []) as unknown as JoinedProspectRow[];
    let checked = 0;
    let sent = 0;
    let skippedManual = 0;
    let failed = 0;

    for (const prospect of prospects) {
      if (remainingDailyCap <= 0) break;
      checked++;

      const joinedPlaybook = Array.isArray(prospect.outreach_playbooks)
        ? prospect.outreach_playbooks[0]
        : prospect.outreach_playbooks;

      const rawSteps = Array.isArray(joinedPlaybook?.steps)
        ? joinedPlaybook.steps
        : [];
      const steps = sortPlaybookSteps(rawSteps);
      const step = steps.find((s) => s.step_number === prospect.current_step);

      if (!step) {
        skippedManual++;
        continue;
      }

      // Only auto-send email channels (skip LinkedIn / manual steps so they stay in queue)
      if (!isAutoEmailChannel(step.channel)) {
        skippedManual++;
        continue;
      }

      // Auto-attach a tracked vertical reel slug before sending any step that references {{tracked_reel_url}}
      if (
        !prospect.tracked_reel_slug &&
        (step.body_template.includes("tracked_reel_url") ||
          step.subject_template.includes("tracked_reel_url"))
      ) {
        const slug = generateTrackedReelSlug(prospect.company);
        const vertical =
          prospect.tracked_reel_vertical ||
          inferReelVertical(joinedPlaybook?.name, joinedPlaybook?.vertical);
        const { error: slugErr } = await supabase
          .from("outreach_prospects")
          .update({
            tracked_reel_slug: slug,
            tracked_reel_vertical: vertical,
          })
          .eq("id", prospect.id);
        if (!slugErr) {
          prospect.tracked_reel_slug = slug;
          prospect.tracked_reel_vertical = vertical;
        }
      }

      const renderedSubject = interpolateTemplate(
        step.subject_template,
        prospect
      );
      const renderedBody = interpolateTemplate(step.body_template, prospect);

      const res = await sendOutreachEmail({
        supabase,
        prospect,
        playbookSteps: steps,
        stepNumber: step.step_number,
        channel: step.channel,
        renderedSubject,
        renderedBody,
        bypassDailyCap: false,
        includeSignature: step.step_number >= 3,
      });

      if (res.ok) {
        sent++;
        remainingDailyCap = Math.max(0, remainingDailyCap - 1);
      } else {
        failed++;
      }
    }

    return NextResponse.json({
      checked,
      sent,
      skippedManual,
      failed,
      remainingDailyCap,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to process automated follow-ups.",
      },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  return handleCronFollowUps(req);
}

export async function POST(req: Request) {
  return handleCronFollowUps(req);
}
