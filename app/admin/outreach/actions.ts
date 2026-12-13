"use server";

import { revalidatePath } from "next/cache";
import {
  clearAdminSessionCookie,
  createAdminSessionCookie,
  isAdminPasswordConfigured,
  requireAdminSession,
  verifyAdminPasscode,
} from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  researchCompanyHookWithAi,
  rewriteOutreachEmailWithAi,
  type RewriteEmailInput,
} from "@/lib/outreach/ai-qualifier";
import {
  findDecisionMakerWithHunter,
  isGenericEmail,
  isHunterConfigured,
} from "@/lib/outreach/hunter";
import { sendOutreachEmail } from "@/lib/outreach/resend-sender";
import {
  computeNextTouchAt,
  DEFAULT_SA_COMMERCIAL_PLAYBOOK,
  sortPlaybookSteps,
} from "@/lib/outreach/templates";
import {
  buildTrackedReelUrl,
  generateTrackedReelSlug,
  inferReelVertical,
} from "@/lib/outreach/tracked-reels";
import type {
  PlaybookStep,
  ProspectStatus,
  ReplyTag,
  TrackedReelVertical,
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
  subject_topic?: string;
  opening_line?: string;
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
        subject_topic: (input.subject_topic || "").trim(),
        opening_line: (input.opening_line || "").trim(),
        proof_client: (input.proof_client || "MK Marlow").trim(),
        status: "active",
        auto_follow_up: false,
        email_source: "manual",
        is_generic_email: isGenericEmail(email),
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

    if (input.status !== "active") {
      updatePayload.auto_follow_up = false;
    }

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
    if (input.status !== "active") {
      payload.auto_follow_up = false;
    }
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

export async function researchProspectNoteAction(input: {
  company: string;
  email?: string;
  contactRole?: string;
  vertical?: string;
}): Promise<
  ActionResult<{
    triggerNote: string;
    subjectTopic: string;
    openingLine: string;
    proofClient: string;
    provider: string;
  }>
> {
  try {
    await requireAdminSession();
    const company = input.company.trim();
    if (!company) {
      return {
        ok: false,
        error: "Enter a company name first so AI knows who to look up.",
      };
    }

    const result = await researchCompanyHookWithAi({
      company,
      email: input.email,
      contactRole: input.contactRole,
      vertical: input.vertical,
    });

    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to research company with AI.",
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

export async function toggleAutoFollowUpAction(input: {
  prospectId: string;
  autoFollowUp: boolean;
}): Promise<ActionResult<{ autoFollowUp: boolean }>> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    if (input.autoFollowUp) {
      const { data: prospect, error: fetchErr } = await supabase
        .from("outreach_prospects")
        .select("status, unsubscribed_at, email")
        .eq("id", input.prospectId)
        .single();

      if (fetchErr || !prospect) {
        return {
          ok: false,
          error: fetchErr?.message || "Prospect not found.",
        };
      }
      if (prospect.status !== "active") {
        return {
          ok: false,
          error: `Auto follow-up can only be enabled on active prospects (currently "${prospect.status}").`,
        };
      }
      if (prospect.unsubscribed_at) {
        return {
          ok: false,
          error: "Cannot enable auto follow-up on an unsubscribed prospect.",
        };
      }
      if (!prospect.email || !String(prospect.email).includes("@")) {
        return {
          ok: false,
          error: "Prospect needs a valid email address for auto follow-up.",
        };
      }
    }

    const { error } = await supabase
      .from("outreach_prospects")
      .update({ auto_follow_up: input.autoFollowUp })
      .eq("id", input.prospectId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true, data: { autoFollowUp: input.autoFollowUp } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to toggle auto follow-up.",
    };
  }
}

export async function updateProspectPlaybookAction(input: {
  prospectId: string;
  playbookId: string | null;
}): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("outreach_prospects")
      .update({ playbook_id: input.playbookId || null })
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
          : "Failed to update prospect playbook.",
    };
  }
}

export async function markProspectRepliedAction(
  prospectId: string
): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("outreach_prospects")
      .update({
        status: "replied",
        auto_follow_up: false,
      })
      .eq("id", prospectId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to mark prospect replied.",
    };
  }
}

export async function pauseProspectAction(
  prospectId: string
): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("outreach_prospects")
      .update({
        status: "closed",
        auto_follow_up: false,
      })
      .eq("id", prospectId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateOutreach();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to pause/close prospect.",
    };
  }
}

export async function sendEmailAndMarkTouchAction(input: {
  prospectId: string;
  toEmail?: string;
  stepNumber: number;
  channel: string;
  renderedSubject: string;
  renderedBody: string;
  bypassDailyCap?: boolean;
  includeSignature?: boolean;
}): Promise<
  ActionResult<{
    completedCadence: boolean;
    nextStep: number;
    resendEmailId?: string;
    sentTodayCount?: number;
  }>
> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: prospect, error: prospectErr } = await supabase
      .from("outreach_prospects")
      .select(
        "id, playbook_id, company, email, status, unsubscribed_at, current_step, tracked_reel_slug, tracked_reel_vertical"
      )
      .eq("id", input.prospectId)
      .single();

    if (prospectErr || !prospect) {
      return {
        ok: false,
        error: prospectErr?.message || "Prospect not found.",
      };
    }

    let finalSubject = input.renderedSubject;
    let finalBody = input.renderedBody;

    // Auto-generate tracked reel slug if template token {{tracked_reel_url}} is still present
    if (
      finalBody.includes("{{tracked_reel_url}}") ||
      finalSubject.includes("{{tracked_reel_url}}")
    ) {
      let slug = prospect.tracked_reel_slug as string | null;
      if (!slug) {
        slug = generateTrackedReelSlug(prospect.company);
        let vertical: TrackedReelVertical = "commercial";
        if (prospect.playbook_id) {
          const { data: pb } = await supabase
            .from("outreach_playbooks")
            .select("name, vertical")
            .eq("id", prospect.playbook_id)
            .maybeSingle();
          vertical = inferReelVertical(pb?.name, pb?.vertical);
        }
        await supabase
          .from("outreach_prospects")
          .update({
            tracked_reel_slug: slug,
            tracked_reel_vertical: prospect.tracked_reel_vertical || vertical,
          })
          .eq("id", prospect.id);
      }
      const reelUrl = buildTrackedReelUrl(slug);
      finalBody = finalBody.replace(/\{\{\s*tracked_reel_url\s*\}\}/gi, reelUrl);
      finalSubject = finalSubject.replace(
        /\{\{\s*tracked_reel_url\s*\}\}/gi,
        reelUrl
      );
    }

    const result = await sendOutreachEmail({
      supabase,
      prospect: {
        id: prospect.id,
        playbook_id: prospect.playbook_id,
        email: (input.toEmail || prospect.email || "").trim(),
        status: prospect.status,
        unsubscribed_at: prospect.unsubscribed_at,
        current_step: prospect.current_step,
      },
      stepNumber: input.stepNumber,
      channel: input.channel,
      renderedSubject: finalSubject,
      renderedBody: finalBody,
      bypassDailyCap: Boolean(input.bypassDailyCap),
      includeSignature: input.includeSignature,
    });

    revalidateOutreach();

    if (!result.ok) {
      return {
        ok: false,
        error: result.error || "Failed to send email.",
      };
    }

    return {
      ok: true,
      data: {
        completedCadence: Boolean(result.completedCadence),
        nextStep: result.nextStep ?? input.stepNumber,
        resendEmailId: result.resendEmailId,
        sentTodayCount: result.sentTodayCount,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send email.",
    };
  }
}

export async function enrichProspectWithHunterAction(
  prospectId: string
): Promise<
  ActionResult<{
    found: boolean;
    contactName?: string;
    contactRole?: string;
    email?: string;
    linkedinUrl?: string;
    confidence?: number;
  }>
> {
  try {
    await requireAdminSession();
    if (!isHunterConfigured()) {
      return {
        ok: false,
        error:
          "HUNTER_API_KEY is not configured in Vercel Environment Variables.",
      };
    }

    const supabase = getSupabaseAdmin();
    const { data: prospect, error: fetchErr } = await supabase
      .from("outreach_prospects")
      .select("id, email, notes, contact_role, linkedin_url")
      .eq("id", prospectId)
      .single();

    if (fetchErr || !prospect) {
      return { ok: false, error: fetchErr?.message || "Prospect not found." };
    }

    const websiteMatch = (prospect.notes || "").match(/Website:\s*(\S+)/i);
    const domainInput = websiteMatch?.[1] || prospect.email || "";
    if (!domainInput) {
      return {
        ok: false,
        error: "No company domain found on this prospect for Hunter lookup.",
      };
    }

    const match = await findDecisionMakerWithHunter(domainInput);
    if (!match) {
      return { ok: true, data: { found: false } };
    }

    const { error: updErr } = await supabase
      .from("outreach_prospects")
      .update({
        contact_name: match.contact_name,
        contact_role: match.contact_role || prospect.contact_role || "",
        email: match.email,
        linkedin_url: match.linkedin_url || prospect.linkedin_url || "",
        email_source: "hunter",
        is_generic_email: false,
      })
      .eq("id", prospectId);

    if (updErr) {
      return { ok: false, error: updErr.message };
    }

    revalidateOutreach();
    return {
      ok: true,
      data: {
        found: true,
        contactName: match.contact_name,
        contactRole: match.contact_role,
        email: match.email,
        linkedinUrl: match.linkedin_url,
        confidence: match.email_confidence,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Hunter.io enrichment failed.",
    };
  }
}

export async function refreshProspectTriggerAction(
  prospectId: string
): Promise<
  ActionResult<{
    triggerNote: string;
    subjectTopic: string;
    openingLine: string;
    proofClient: string;
  }>
> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: prospect, error: fetchErr } = await supabase
      .from("outreach_prospects")
      .select("id, company, email, contact_role, notes, playbook_id")
      .eq("id", prospectId)
      .single();

    if (fetchErr || !prospect) {
      return { ok: false, error: fetchErr?.message || "Prospect not found." };
    }

    let vertical: string | undefined;
    if (prospect.playbook_id) {
      const { data: pb } = await supabase
        .from("outreach_playbooks")
        .select("vertical")
        .eq("id", prospect.playbook_id)
        .maybeSingle();
      vertical = pb?.vertical || undefined;
    }

    const websiteMatch = (prospect.notes || "").match(/Website:\s*(\S+)/i);
    const result = await researchCompanyHookWithAi({
      company: prospect.company,
      website: websiteMatch?.[1],
      email: prospect.email || undefined,
      contactRole: prospect.contact_role || undefined,
      vertical,
    });

    const { error: updErr } = await supabase
      .from("outreach_prospects")
      .update({
        trigger_note: result.triggerNote,
        ...(result.subjectTopic ? { subject_topic: result.subjectTopic } : {}),
        ...(result.openingLine ? { opening_line: result.openingLine } : {}),
        proof_client: result.proofClient,
      })
      .eq("id", prospectId);

    if (updErr) {
      return { ok: false, error: updErr.message };
    }

    revalidateOutreach();
    return {
      ok: true,
      data: {
        triggerNote: result.triggerNote,
        subjectTopic: result.subjectTopic,
        openingLine: result.openingLine,
        proofClient: result.proofClient,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to refresh trigger with AI.",
    };
  }
}

export async function updateProspectProofClientAction(input: {
  prospectId: string;
  proofClient: string;
}): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("outreach_prospects")
      .update({ proof_client: input.proofClient.trim() || "MK Marlow" })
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
        err instanceof Error ? err.message : "Failed to update proof client.",
    };
  }
}

export async function attachTrackedReelAction(input: {
  prospectId: string;
  vertical?: TrackedReelVertical;
}): Promise<
  ActionResult<{ slug: string; url: string; vertical: TrackedReelVertical }>
> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: prospect, error: fetchErr } = await supabase
      .from("outreach_prospects")
      .select("id, company, playbook_id, tracked_reel_slug, tracked_reel_vertical")
      .eq("id", input.prospectId)
      .single();

    if (fetchErr || !prospect) {
      return { ok: false, error: fetchErr?.message || "Prospect not found." };
    }

    let vertical: TrackedReelVertical =
      input.vertical ||
      (prospect.tracked_reel_vertical as TrackedReelVertical | null) ||
      "commercial";

    if (!input.vertical && !prospect.tracked_reel_vertical && prospect.playbook_id) {
      const { data: pb } = await supabase
        .from("outreach_playbooks")
        .select("name, vertical")
        .eq("id", prospect.playbook_id)
        .maybeSingle();
      vertical = inferReelVertical(pb?.name, pb?.vertical);
    }

    const slug =
      (prospect.tracked_reel_slug as string | null) ||
      generateTrackedReelSlug(prospect.company);

    const { error: updErr } = await supabase
      .from("outreach_prospects")
      .update({
        tracked_reel_slug: slug,
        tracked_reel_vertical: vertical,
      })
      .eq("id", input.prospectId);

    if (updErr) {
      return { ok: false, error: updErr.message };
    }

    revalidateOutreach();
    return {
      ok: true,
      data: {
        slug,
        url: buildTrackedReelUrl(slug),
        vertical,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to generate tracked reel link.",
    };
  }
}

export async function approveCandidateAndSendAction(input: {
  candidateId: string;
  playbookId: string | null;
  proofClient: string;
  renderedSubject: string;
  renderedBody: string;
  includeSignature?: boolean;
  bypassDailyCap?: boolean;
  attachTrackedReel?: boolean;
}): Promise<
  ActionResult<{
    prospectId: string;
    completedCadence: boolean;
    nextStep: number;
    sentTodayCount?: number;
  }>
> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: candidate, error: candErr } = await supabase
      .from("outreach_lead_candidates")
      .select("*")
      .eq("id", input.candidateId)
      .single();

    if (candErr || !candidate) {
      return { ok: false, error: candErr?.message || "Candidate not found." };
    }

    const email = String(candidate.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return {
        ok: false,
        error: "Candidate needs a valid email before sending.",
      };
    }

    const effectivePlaybookId =
      input.playbookId || candidate.playbook_id || null;
    let trackedSlug: string | null = null;
    let trackedVertical: TrackedReelVertical | null = null;

    if (
      input.attachTrackedReel ||
      input.renderedBody.includes("{{tracked_reel_url}}")
    ) {
      trackedSlug = generateTrackedReelSlug(candidate.company);
      if (effectivePlaybookId) {
        const { data: pb } = await supabase
          .from("outreach_playbooks")
          .select("name, vertical")
          .eq("id", effectivePlaybookId)
          .maybeSingle();
        trackedVertical = inferReelVertical(pb?.name, pb?.vertical);
      } else {
        trackedVertical = "commercial";
      }
    }

    const { data: prospect, error: insertErr } = await supabase
      .from("outreach_prospects")
      .insert({
        playbook_id: effectivePlaybookId,
        company: candidate.company,
        contact_name: candidate.contact_name || "Leadership Team",
        contact_role: candidate.contact_role || "",
        email,
        linkedin_url: candidate.linkedin_url || "",
        trigger_note: candidate.trigger_note || "",
        subject_topic: candidate.subject_topic || "",
        opening_line: candidate.opening_line || "",
        proof_client: input.proofClient.trim() || candidate.proof_client || "MK Marlow",
        status: "active",
        auto_follow_up: false,
        email_source: candidate.email_source || "apify",
        is_generic_email: isGenericEmail(email),
        tracked_reel_slug: trackedSlug,
        tracked_reel_vertical: trackedVertical,
        reply_tag: null,
        current_step: 1,
        next_touch_at: new Date().toISOString(),
        notes: [
          candidate.website ? `Website: ${candidate.website}` : "",
          candidate.phone ? `Phone: ${candidate.phone}` : "",
          candidate.ai_rationale
            ? `AI Fit (${candidate.tier} · ${candidate.fit_score}/100): ${candidate.ai_rationale}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      })
      .select("id, playbook_id, email, status, unsubscribed_at, current_step")
      .single();

    if (insertErr || !prospect) {
      return {
        ok: false,
        error: insertErr?.message || "Failed to approve candidate.",
      };
    }

    await supabase
      .from("outreach_lead_candidates")
      .update({ status: "approved", prospect_id: prospect.id })
      .eq("id", input.candidateId);

    const reelUrl = buildTrackedReelUrl(trackedSlug);
    const finalSubject = input.renderedSubject.replace(
      /\{\{\s*tracked_reel_url\s*\}\}/gi,
      reelUrl
    );
    const finalBody = input.renderedBody.replace(
      /\{\{\s*tracked_reel_url\s*\}\}/gi,
      reelUrl
    );

    const sendRes = await sendOutreachEmail({
      supabase,
      prospect,
      stepNumber: 1,
      channel: "email",
      renderedSubject: finalSubject,
      renderedBody: finalBody,
      bypassDailyCap: Boolean(input.bypassDailyCap),
      includeSignature: Boolean(input.includeSignature),
    });

    revalidateOutreach();
    revalidatePath("/admin/outreach/discover");

    if (!sendRes.ok) {
      return {
        ok: false,
        error: sendRes.error || "Approved prospect, but email failed to send.",
      };
    }

    return {
      ok: true,
      data: {
        prospectId: prospect.id,
        completedCadence: Boolean(sendRes.completedCadence),
        nextStep: sendRes.nextStep ?? 2,
        sentTodayCount: sendRes.sentTodayCount,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to approve and send email.",
    };
  }
}
