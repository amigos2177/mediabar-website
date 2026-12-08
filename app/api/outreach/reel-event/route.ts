import { NextResponse } from "next/server";
import { Resend } from "resend";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { getOutreachSenderConfig } from "@/lib/outreach/resend-sender";
import { buildTrackedReelUrl } from "@/lib/outreach/tracked-reels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_EVENTS = new Set([
  "page_open",
  "video_play",
  "video_complete",
  "cta_click",
]);

const ALERT_RECIPIENT = "ruben@mediabarproductions.com";

export async function POST(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  let body: { slug?: string; event_type?: string };
  try {
    body = (await req.json()) as { slug?: string; event_type?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const slug = (body.slug || "").trim();
  const eventType = (body.event_type || "").trim();

  if (!slug || !ALLOWED_EVENTS.has(eventType)) {
    return NextResponse.json(
      { error: "Valid slug and event_type are required." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: prospect, error: lookupErr } = await supabase
    .from("outreach_prospects")
    .select("id, company, contact_name, email, reel_view_count, tracked_reel_vertical")
    .eq("tracked_reel_slug", slug)
    .maybeSingle();

  if (lookupErr) {
    return NextResponse.json({ error: lookupErr.message }, { status: 500 });
  }
  if (!prospect) {
    return NextResponse.json({ error: "Reel not found." }, { status: 404 });
  }

  // Check if this is the first video_play or cta_click before inserting
  let shouldAlert = false;
  if (eventType === "video_play" || eventType === "cta_click") {
    const { count } = await supabase
      .from("outreach_reel_events")
      .select("id", { count: "exact", head: true })
      .eq("prospect_id", prospect.id)
      .eq("event_type", eventType);
    shouldAlert = (count ?? 0) === 0;
  }

  const nowIso = new Date().toISOString();
  const userAgent = (req.headers.get("user-agent") || "").slice(0, 300);

  const { error: insertErr } = await supabase
    .from("outreach_reel_events")
    .insert({
      prospect_id: prospect.id,
      slug,
      event_type: eventType,
      user_agent: userAgent,
      occurred_at: nowIso,
    });

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  const currentCount = Number(prospect.reel_view_count || 0);
  const nextCount =
    eventType === "page_open" || (eventType === "video_play" && currentCount === 0)
      ? currentCount + 1
      : currentCount;

  await supabase
    .from("outreach_prospects")
    .update({
      reel_view_count: nextCount,
      reel_last_viewed_at: nowIso,
    })
    .eq("id", prospect.id);

  // Instant Resend alert on first video_play or cta_click
  if (shouldAlert) {
    const apiKey = (process.env.RESEND_API_KEY || "").trim();
    if (apiKey) {
      try {
        const resend = new Resend(apiKey);
        const { from } = getOutreachSenderConfig();
        const reelUrl = buildTrackedReelUrl(slug);
        await resend.emails.send({
          from,
          to: ALERT_RECIPIENT,
          subject: `Reel Watched: ${prospect.company} (${prospect.contact_name})`,
          text: [
            `${prospect.contact_name} at ${prospect.company} just triggered "${eventType}" on their custom Media Bar reel page.`,
            "",
            `Company: ${prospect.company}`,
            `Contact: ${prospect.contact_name} (${prospect.email})`,
            `Event: ${eventType}`,
            `Reel Page: ${reelUrl}`,
            `Open Command Center: https://www.mediabarproductions.com/admin/outreach`,
          ].join("\n"),
        });
      } catch {
        // Non-fatal: event is already logged in Supabase
      }
    }
  }

  return NextResponse.json({ ok: true, reel_view_count: nextCount });
}
