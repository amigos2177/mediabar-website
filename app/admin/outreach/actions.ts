"use server";

import { revalidatePath } from "next/cache";
import { Resend } from "resend";
import {
  clearAdminSessionCookie,
  createAdminSessionCookie,
  isAdminPasswordConfigured,
  requireAdminSession,
  verifyAdminPasscode,
} from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  rewriteOutreachEmailWithAi,
  type RewriteEmailInput,
} from "@/lib/outreach/ai-qualifier";
import { buildOutreachEmailHtml } from "@/lib/outreach/email-html";
import {
  computeNextTouchAt,
  DEFAULT_SA_COMMERCIAL_PLAYBOOK,
  sortPlaybookSteps,
} from "@/lib/outreach/templates";
import type {
  PlaybookStep,
  ProspectStatus,
  ReplyTag,
} from "@/lib/outreach/types";

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

function revalidateOutreach() {
  revalidatePath("/admin/outreach");
  revalidatePath("/admin/outreach/playbooks");
}

export async function unlockAdminAction(passcode: string): Promise<ActionResult> {
  if (!isAdminPasswordConfigured()) {
    return {
      ok: false,
      error:
        "MEDIABAR_ADMIN_PASSWORD is not configured in your environment variables.",
    };
  }
  if (!verifyAdminPasscode(passcode)) {
    return { ok: false, error: "Invalid admin passcode." };
  }
  await createAdminSessionCookie();
  revalidateOutreach();
  return { ok: true };
}

export async function lockAdminAction(): Promise<ActionResult> {
  await clearAdminSessionCookie();
  revalidateOutreach();
  return { ok: true };
}

export async function seedDefaultPlaybookAction(): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: existing, error: fetchErr } = await supabase
      .from("outreach_playbooks")
      .select("id")
      .eq("name", DEFAULT_SA_COMMERCIAL_PLAYBOOK.name)
      .maybeSingle();

    if (fetchErr) {
      return { ok: false, error: fetchErr.message };
    }

    if (existing) {
      revalidateOutreach();
      return { ok: true };
    }

    const { error: insertErr } = await supabase
      .from("outreach_playbooks")
      .insert({
        name: DEFAULT_SA_COMMERCIAL_PLAYBOOK.name,
        vertical: DEFAULT_SA_COMMERCIAL_PLAYBOOK.vertical,
        default_proof_client:
          DEFAULT_SA_COMMERCIAL_PLAYBOOK.default_proof_client,
        steps: DEFAULT_SA_COMMERCIAL_PLAYBOOK.steps,
      });

    if (insertErr) {
      return { ok: false, error: insertErr.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to seed playbook.",
    };
  }
}

export interface CreateProspectInput {
  company: string;
  contact_name: string;
  contact_role?: string;
  email: string;
  linkedin_url?: string;
  trigger_note: string;
  proof_client: string;
  playbook_id: string | null;
  notes?: string;
}

export async function createProspectAction(
  input: CreateProspectInput
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdminSession();
    const company = input.company.trim();
    const contactName = input.contact_name.trim();
    const email = input.email.trim().toLowerCase();
    const triggerNote = input.trigger_note.trim();

    if (!company || !contactName || !email.includes("@")) {
      return {
        ok: false,
        error: "Company, Contact Name, and a valid Email are required.",
      };
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("outreach_prospects")
      .insert({
        playbook_id: input.playbook_id || null,
        company,
        contact_name: contactName,
        contact_role: (input.contact_role || "").trim(),
        email,
        linkedin_url: (input.linkedin_url || "").trim(),
        trigger_note: triggerNote,
        proof_client: (input.proof_client || "MK Marlow").trim(),
        status: "active",
        reply_tag: null,
        current_step: 1,
        next_touch_at: new Date().toISOString(),
        notes: (input.notes || "").trim(),
      })
      .select("id")
      .single();

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true, data: { id: data.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to add prospect.",
    };
  }
}

export interface MarkTouchSentInput {
  prospectId: string;
  stepNumber: number;
  channel: string;
  renderedSubject: string;
  renderedBody: string;
}

export async function markTouchSentAction(
  input: MarkTouchSentInput
): Promise<ActionResult<{ completedCadence: boolean; nextStep: number }>> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    // 1. Fetch prospect and its playbook
    const { data: prospect, error: prospectErr } = await supabase
      .from("outreach_prospects")
      .select("id, playbook_id, current_step")
      .eq("id", input.prospectId)
      .single();

    if (prospectErr || !prospect) {
      return {
        ok: false,
        error: prospectErr?.message || "Prospect not found.",
      };
    }

    let steps: PlaybookStep[] = [];
    if (prospect.playbook_id) {
      const { data: playbook } = await supabase
        .from("outreach_playbooks")
        .select("steps")
        .eq("id", prospect.playbook_id)
        .maybeSingle();
      if (playbook?.steps && Array.isArray(playbook.steps)) {
        steps = sortPlaybookSteps(playbook.steps as PlaybookStep[]);
      }
    }

    // 2. Insert outreach_logs row
    const { error: logErr } = await supabase.from("outreach_logs").insert({
      prospect_id: input.prospectId,
      step_number: input.stepNumber,
      channel: input.channel,
      rendered_subject: input.renderedSubject,
      rendered_body: input.renderedBody,
      sent_at: new Date().toISOString(),
    });

    if (logErr) {
      return { ok: false, error: logErr.message };
    }

    // 3. Determine next step or close after final step
    const currentIdx = steps.findIndex(
      (s) => s.step_number === input.stepNumber
    );
    const currentStepObj =
      currentIdx >= 0
        ? steps[currentIdx]
        : {
            step_number: input.stepNumber,
            day_offset: 0,
            channel: input.channel,
            label: `Step ${input.stepNumber}`,
            subject_template: "",
            body_template: "",
          };
    const nextStepObj =
      currentIdx >= 0 && currentIdx + 1 < steps.length
        ? steps[currentIdx + 1]
        : steps.find((s) => s.step_number > input.stepNumber);

    if (!nextStepObj) {
      // Completed final step -> set status = 'closed'
      const { error: updateErr } = await supabase
        .from("outreach_prospects")
        .update({
          status: "closed",
        })
        .eq("id", input.prospectId);

      if (updateErr) {
        return { ok: false, error: updateErr.message };
      }

      revalidateOutreach();
      return {
        ok: true,
        data: { completedCadence: true, nextStep: input.stepNumber },
      };
    }

    const nextTouchAt = computeNextTouchAt(currentStepObj, nextStepObj);
    const { error: updateErr } = await supabase
      .from("outreach_prospects")
      .update({
        current_step: nextStepObj.step_number,
        next_touch_at: nextTouchAt,
      })
      .eq("id", input.prospectId);

    if (updateErr) {
      return { ok: false, error: updateErr.message };
    }

    revalidateOutreach();
    return {
      ok: true,
      data: { completedCadence: false, nextStep: nextStepObj.step_number },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to mark touch as sent.",
    };
  }
}

export interface LogReplyPivotInput {
  prospectId: string;
  replyTag: ReplyTag;
  status: ProspectStatus;
  notes?: string;
  nurtureDate?: string | null; // YYYY-MM-DD
}

export async function logReplyPivotAction(
  input: LogReplyPivotInput
): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const updatePayload: Record<string, unknown> = {
      status: input.status,
      reply_tag: input.replyTag,
    };

    if (input.notes !== undefined) {
      updatePayload.notes = input.notes.trim();
    }

    if (input.nurtureDate) {
      const parsed = new Date(`${input.nurtureDate}T14:00:00.000Z`);
      if (!Number.isNaN(parsed.getTime())) {
        updatePayload.next_touch_at = parsed.toISOString();
      }
    }

    const { error } = await supabase
      .from("outreach_prospects")
      .update(updatePayload)
      .eq("id", input.prospectId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to log reply.",
    };
  }
}

export async function updateProspectStatusAction(input: {
  prospectId: string;
  status: ProspectStatus;
  nextTouchAt?: string;
}): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const payload: Record<string, unknown> = { status: input.status };
    if (input.nextTouchAt) {
      payload.next_touch_at = input.nextTouchAt;
    }

    const { error } = await supabase
      .from("outreach_prospects")
      .update(payload)
      .eq("id", input.prospectId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update prospect status.",
    };
  }
}

export async function deleteProspectAction(
  prospectId: string
): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("outreach_prospects")
      .delete()
      .eq("id", prospectId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete prospect.",
    };
  }
}

export interface UpsertPlaybookInput {
  name: string;
  vertical: string;
  default_proof_client: string;
  steps: PlaybookStep[];
}

function normalizeSteps(steps: PlaybookStep[]): PlaybookStep[] {
  return [...steps]
    .sort((a, b) => a.day_offset - b.day_offset || a.step_number - b.step_number)
    .map((step, idx) => ({
      step_number: idx + 1,
      day_offset: Math.max(0, Number(step.day_offset) || 0),
      channel: (step.channel || "email").trim(),
      label: (step.label || `Step ${idx + 1}`).trim(),
      subject_template: (step.subject_template || "").trim(),
      body_template: (step.body_template || "").trim(),
    }));
}

export async function createPlaybookAction(
  input: UpsertPlaybookInput
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdminSession();
    const name = input.name.trim();
    if (!name) {
      return { ok: false, error: "Playbook name is required." };
    }
    if (!Array.isArray(input.steps) || input.steps.length === 0) {
      return { ok: false, error: "At least one cadence step is required." };
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("outreach_playbooks")
      .insert({
        name,
        vertical: (input.vertical || "San Antonio Commercial B2B").trim(),
        default_proof_client: (
          input.default_proof_client || "MK Marlow"
        ).trim(),
        steps: normalizeSteps(input.steps),
      })
      .select("id")
      .single();

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true, data: { id: data.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to create playbook.",
    };
  }
}

export async function updatePlaybookAction(
  id: string,
  input: UpsertPlaybookInput
): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const name = input.name.trim();
    if (!name) {
      return { ok: false, error: "Playbook name is required." };
    }
    if (!Array.isArray(input.steps) || input.steps.length === 0) {
      return { ok: false, error: "At least one cadence step is required." };
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("outreach_playbooks")
      .update({
        name,
        vertical: (input.vertical || "San Antonio Commercial B2B").trim(),
        default_proof_client: (
          input.default_proof_client || "MK Marlow"
        ).trim(),
        steps: normalizeSteps(input.steps),
      })
      .eq("id", id);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update playbook.",
    };
  }
}

export async function duplicatePlaybookAction(
  id: string
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: source, error: fetchErr } = await supabase
      .from("outreach_playbooks")
      .select("*")
      .eq("id", id)
      .single();

    if (fetchErr || !source) {
      return { ok: false, error: fetchErr?.message || "Playbook not found." };
    }

    const { data: created, error: insertErr } = await supabase
      .from("outreach_playbooks")
      .insert({
        name: `${source.name} (Copy)`,
        vertical: source.vertical,
        default_proof_client: source.default_proof_client,
        steps: source.steps,
      })
      .select("id")
      .single();

    if (insertErr || !created) {
      return {
        ok: false,
        error: insertErr?.message || "Failed to duplicate playbook.",
      };
    }

    revalidateOutreach();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to duplicate playbook.",
    };
  }
}

export async function deletePlaybookAction(id: string): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("outreach_playbooks")
      .delete()
      .eq("id", id);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete playbook.",
    };
  }
}

export async function rewriteTouchWithAiAction(
  input: RewriteEmailInput
): Promise<ActionResult<{ subject: string; body: string; provider: string }>> {
  try {
    await requireAdminSession();
    const instruction = input.instruction.trim();
    if (!instruction) {
      return {
        ok: false,
        error: "Tell the AI what kind of email you want it to write.",
      };
    }

    const result = await rewriteOutreachEmailWithAi({
      ...input,
      instruction,
    });

    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to generate email with AI.",
    };
  }
}

function getOutreachSender() {
  const raw = (
    process.env.MEDIABAR_OUTREACH_FROM || "hello@mediabarproductions.com"
  ).trim();
  const from = raw.includes("<") ? raw : `Ruben Garcia <${raw}>`;
  const replyTo = (
    process.env.MEDIABAR_OUTREACH_REPLY_TO ||
    (raw.includes("<") ? raw.match(/<([^>]+)>/)?.[1] : raw) ||
    "hello@mediabarproductions.com"
  ).trim();
  return { from, replyTo };
}

export async function sendEmailAndMarkTouchAction(input: {
  prospectId: string;
  toEmail: string;
  stepNumber: number;
  channel: string;
  renderedSubject: string;
  renderedBody: string;
}): Promise<ActionResult<{ completedCadence: boolean; nextStep: number }>> {
  try {
    await requireAdminSession();

    const apiKey = (process.env.RESEND_API_KEY || "").trim();
    if (!apiKey) {
      return {
        ok: false,
        error: "RESEND_API_KEY is not configured in Vercel Environment Variables.",
      };
    }

    const to = input.toEmail.trim().toLowerCase();
    if (!to || !to.includes("@")) {
      return { ok: false, error: "Prospect does not have a valid email address." };
    }

    const subject = input.renderedSubject.trim();
    const text = input.renderedBody.trim();
    if (!subject || !text) {
      return { ok: false, error: "Subject and email body cannot be empty." };
    }

    const resend = new Resend(apiKey);
    const { from, replyTo } = getOutreachSender();
    const html = buildOutreachEmailHtml(text);

    const { error: sendError } = await resend.emails.send({
      from,
      to,
      replyTo,
      subject,
      html,
      text,
    });

    if (sendError) {
      return { ok: false, error: sendError.message };
    }

    // Email sent successfully — now log in outreach_logs and advance cadence
    return await markTouchSentAction({
      prospectId: input.prospectId,
      stepNumber: input.stepNumber,
      channel: input.channel,
      renderedSubject: subject,
      renderedBody: text,
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send email.",
    };
  }
}
