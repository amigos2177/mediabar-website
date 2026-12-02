import { NextResponse } from "next/server";
import { Resend } from "resend";
import { buildMediaBarEmail, type MediaBarLead } from "@/lib/outreach-email";

function checkPasscode(req: Request) {
  const expected = (process.env.MEDIABAR_ADMIN_PASSWORD || "").trim();
  if (!expected) {
    return {
      ok: false,
      status: 500,
      error: "MEDIABAR_ADMIN_PASSWORD is not configured in Vercel Environment Variables.",
    };
  }
  const provided = (req.headers.get("x-admin-passcode") || "").trim();
  if (!provided || provided !== expected) {
    return { ok: false, status: 401, error: "Invalid admin passcode." };
  }
  return { ok: true };
}

function getResend() {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured.");
  return new Resend(apiKey);
}

function getSender() {
  const raw = (process.env.MEDIABAR_OUTREACH_FROM || "hello@mediabarproductions.com").trim();
  const from = raw.includes("<") ? raw : `Media Bar Productions <${raw}>`;
  const replyTo = (
    process.env.MEDIABAR_OUTREACH_REPLY_TO ||
    (raw.includes("<") ? raw.match(/<([^>]+)>/)?.[1] : raw) ||
    "hello@mediabarproductions.com"
  ).trim();
  return { from, replyTo };
}

export async function POST(req: Request) {
  const auth = checkPasscode(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: {
    action?: string;
    lead?: MediaBarLead;
    personalNote?: string;
    leads?: MediaBarLead[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.action === "verify") {
    return NextResponse.json({ ok: true });
  }

  if (body.action === "send") {
    const lead = body.lead;
    if (!lead?.email || !lead.email.includes("@")) {
      return NextResponse.json({ error: "Valid recipient email required." }, { status: 400 });
    }
    try {
      const resend = getResend();
      const { from, replyTo } = getSender();
      const { subject, html } = buildMediaBarEmail(
        lead,
        body.personalNote,
        (lead.sendCount || 0) > 0
      );
      const { error } = await resend.emails.send({
        from,
        to: lead.email.trim().toLowerCase(),
        replyTo,
        subject,
        html,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to send email." },
        { status: 500 }
      );
    }
  }

  if (body.action === "batch") {
    const leads = Array.isArray(body.leads) ? body.leads.slice(0, 10) : [];
    if (leads.length === 0) {
      return NextResponse.json({ error: "No leads provided." }, { status: 400 });
    }
    try {
      const resend = getResend();
      const { from, replyTo } = getSender();
      const sentIds: string[] = [];
      let failedCount = 0;

      for (const lead of leads) {
        if (!lead?.email || !lead.email.includes("@")) {
          failedCount++;
          continue;
        }
        const { subject, html } = buildMediaBarEmail(
          lead,
          lead.personalNote,
          (lead.sendCount || 0) > 0
        );
        const { error } = await resend.emails.send({
          from,
          to: lead.email.trim().toLowerCase(),
          replyTo,
          subject,
          html,
        });
        if (error) {
          failedCount++;
        } else {
          sentIds.push(lead.id);
        }
        await new Promise((r) => setTimeout(r, 350));
      }

      return NextResponse.json({ ok: true, sentIds, failedCount });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Batch send failed." },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
