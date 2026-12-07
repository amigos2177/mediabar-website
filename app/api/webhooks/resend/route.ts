import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SVIX_TOLERANCE_SECONDS = 300; // 5 minutes

function verifySvixSignature(
  rawBody: string,
  headers: Headers,
  secret: string
): boolean {
  const svixId = headers.get("svix-id")?.trim();
  const svixTimestamp = headers.get("svix-timestamp")?.trim();
  const svixSignature = headers.get("svix-signature")?.trim();

  if (!svixId || !svixTimestamp || !svixSignature) {
    return false;
  }

  const timestampSec = Number(svixTimestamp);
  if (!Number.isFinite(timestampSec)) {
    return false;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestampSec) > SVIX_TOLERANCE_SECONDS) {
    return false;
  }

  const rawSecret = secret.startsWith("whsec_")
    ? secret.slice("whsec_".length)
    : secret;
  const secretBytes = Buffer.from(rawSecret, "base64");
  if (secretBytes.length === 0) {
    return false;
  }

  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedBase64 = createHmac("sha256", secretBytes)
    .update(signedContent, "utf8")
    .digest("base64");
  const expectedBuf = Buffer.from(expectedBase64, "utf8");

  const candidates = svixSignature.split(/\s+/);
  for (const candidate of candidates) {
    const [version, sig] = candidate.split(",", 2);
    if (version !== "v1" || !sig) continue;
    const sigBuf = Buffer.from(sig, "utf8");
    if (
      sigBuf.length === expectedBuf.length &&
      timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return true;
    }
  }

  return false;
}

interface ResendWebhookEvent {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[];
    bounce?: {
      message?: string;
      type?: string;
      subType?: string;
    };
    error?: string;
  };
}

export async function POST(req: Request) {
  const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET || "").trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "RESEND_WEBHOOK_SECRET is not configured." },
      { status: 503 }
    );
  }

  const rawBody = await req.text();
  if (!verifySvixSignature(rawBody, req.headers, webhookSecret)) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 401 }
    );
  }

  let event: ResendWebhookEvent;
  try {
    event = JSON.parse(rawBody) as ResendWebhookEvent;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const eventType = (event.type || "").trim();
  const emailId = (event.data?.email_id || "").trim();

  if (!eventType || !emailId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: logRow, error: lookupErr } = await supabase
    .from("outreach_logs")
    .select("id, prospect_id, delivery_status, delivered_at, opened_at, clicked_at")
    .eq("resend_email_id", emailId)
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lookupErr) {
    return NextResponse.json({ error: lookupErr.message }, { status: 500 });
  }

  // Not an outreach email tracked in outreach_logs (e.g., contact form notification)
  if (!logRow) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const nowIso = new Date().toISOString();

  if (eventType === "email.delivered") {
    const nextStatus =
      logRow.delivery_status === "opened" ||
      logRow.delivery_status === "clicked" ||
      logRow.delivery_status === "bounced" ||
      logRow.delivery_status === "complained"
        ? logRow.delivery_status
        : "delivered";

    const { error } = await supabase
      .from("outreach_logs")
      .update({
        delivery_status: nextStatus,
        delivered_at: logRow.delivered_at || nowIso,
      })
      .eq("id", logRow.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, event: eventType, logId: logRow.id });
  }

  if (eventType === "email.opened") {
    const nextStatus =
      logRow.delivery_status === "clicked" ? "clicked" : "opened";

    const { error } = await supabase
      .from("outreach_logs")
      .update({
        delivery_status: nextStatus,
        opened_at: logRow.opened_at || nowIso,
      })
      .eq("id", logRow.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, event: eventType, logId: logRow.id });
  }

  if (eventType === "email.clicked") {
    const { error } = await supabase
      .from("outreach_logs")
      .update({
        delivery_status: "clicked",
        clicked_at: logRow.clicked_at || nowIso,
      })
      .eq("id", logRow.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, event: eventType, logId: logRow.id });
  }

  if (eventType === "email.bounced") {
    const bounceReason =
      event.data?.bounce?.message ||
      [event.data?.bounce?.type, event.data?.bounce?.subType]
        .filter(Boolean)
        .join(" / ") ||
      event.data?.error ||
      "Email bounced";

    const { error: logErr } = await supabase
      .from("outreach_logs")
      .update({
        delivery_status: "bounced",
        bounced_at: nowIso,
        error_message: bounceReason,
      })
      .eq("id", logRow.id);

    if (logErr) {
      return NextResponse.json({ error: logErr.message }, { status: 500 });
    }

    const { data: prospect } = await supabase
      .from("outreach_prospects")
      .select("notes")
      .eq("id", logRow.prospect_id)
      .maybeSingle();

    const dateTag = nowIso.slice(0, 10);
    const bounceLine = `[Bounced ${dateTag}]: ${bounceReason}`;
    const updatedNotes = prospect?.notes
      ? `${prospect.notes.trim()}\n${bounceLine}`
      : bounceLine;

    const { error: prospectErr } = await supabase
      .from("outreach_prospects")
      .update({
        auto_follow_up: false,
        status: "closed",
        notes: updatedNotes,
      })
      .eq("id", logRow.prospect_id);

    if (prospectErr) {
      return NextResponse.json({ error: prospectErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, event: eventType, logId: logRow.id });
  }

  if (eventType === "email.complained") {
    const { error: logErr } = await supabase
      .from("outreach_logs")
      .update({
        delivery_status: "complained",
      })
      .eq("id", logRow.id);

    if (logErr) {
      return NextResponse.json({ error: logErr.message }, { status: 500 });
    }

    const { error: prospectErr } = await supabase
      .from("outreach_prospects")
      .update({
        auto_follow_up: false,
        unsubscribed_at: nowIso,
        status: "closed",
      })
      .eq("id", logRow.prospect_id);

    if (prospectErr) {
      return NextResponse.json({ error: prospectErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, event: eventType, logId: logRow.id });
  }

  return NextResponse.json({ ok: true, ignored: true, event: eventType });
}
