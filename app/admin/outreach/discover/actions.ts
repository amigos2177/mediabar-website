"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  fetchApifyDatasetItems,
  getApifyRunStatus,
  inspectBusinessWebsite,
  startGoogleMapsLeadRun,
} from "@/lib/outreach/apify";
import {
  qualifyLeadsWithAi,
  researchCompanyHookWithAi,
  type EnrichedScrapedBusiness,
} from "@/lib/outreach/ai-qualifier";
import {
  findDecisionMakerWithHunter,
  isGenericEmail,
  isHunterConfigured,
} from "@/lib/outreach/hunter";
import type { ActionResult } from "../actions";

function revalidateDiscover() {
  revalidatePath("/admin/outreach");
  revalidatePath("/admin/outreach/discover");
}

export async function launchLeadFinderRunAction(input: {
  searchQuery: string;
  location: string;
  vertical: string;
  playbookId: string | null;
  maxResults: number;
}): Promise<ActionResult<{ id: string; apifyRunId: string }>> {
  try {
    await requireAdminSession();

    const searchQuery = input.searchQuery.trim();
    const location = input.location.trim() || "San Antonio, TX";
    const vertical = input.vertical.trim() || searchQuery;
    const maxResults = Math.min(40, Math.max(5, Number(input.maxResults) || 20));

    if (!searchQuery) {
      return { ok: false, error: "Search query is required." };
    }

    const started = await startGoogleMapsLeadRun({
      searchQuery,
      location,
      maxResults,
    });

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("outreach_lead_runs")
      .insert({
        apify_run_id: started.runId,
        dataset_id: started.datasetId,
        search_query: searchQuery,
        location,
        vertical,
        playbook_id: input.playbookId || null,
        max_results: maxResults,
        status: "running",
      })
      .select("id")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "Failed to record Apify run.",
      };
    }

    revalidateDiscover();
    return { ok: true, data: { id: data.id, apifyRunId: started.runId } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to start Apify scrape.",
    };
  }
}

export async function syncAndQualifyRunAction(runRowId: string): Promise<
  ActionResult<{
    status: "running" | "imported" | "failed";
    rawCount: number;
    importedCount: number;
    providerUsed?: string;
  }>
> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: run, error: runErr } = await supabase
      .from("outreach_lead_runs")
      .select("*")
      .eq("id", runRowId)
      .single();

    if (runErr || !run) {
      return { ok: false, error: runErr?.message || "Run not found." };
    }

    if (run.status === "imported") {
      return {
        ok: true,
        data: {
          status: "imported",
          rawCount: run.raw_count,
          importedCount: run.qualified_count,
        },
      };
    }

    const apify = await getApifyRunStatus(run.apify_run_id);
    const datasetId = apify.datasetId || run.dataset_id;

    if (apify.status === "READY" || apify.status === "RUNNING") {
      return {
        ok: true,
        data: { status: "running", rawCount: 0, importedCount: 0 },
      };
    }

    if (apify.status !== "SUCCEEDED") {
      await supabase
        .from("outreach_lead_runs")
        .update({
          status: "failed",
          error_message: `Apify run ended with status: ${apify.status}`,
        })
        .eq("id", runRowId);
      revalidateDiscover();
      return {
        ok: false,
        error: `Apify run ended with status: ${apify.status}`,
      };
    }

    const rawItems = await fetchApifyDatasetItems(
      datasetId,
      Math.max(run.max_results || 20, 30)
    );

    // Deduplicate against existing prospects and existing candidates
    const [existingProspectsRes, existingCandidatesRes] = await Promise.all([
      supabase.from("outreach_prospects").select("company, email"),
      supabase.from("outreach_lead_candidates").select("company, email"),
    ]);

    const seenCompanies = new Set<string>();
    const seenEmails = new Set<string>();

    for (const row of existingProspectsRes.data || []) {
      if (row.company) seenCompanies.add(String(row.company).trim().toLowerCase());
      if (row.email) seenEmails.add(String(row.email).trim().toLowerCase());
    }
    for (const row of existingCandidatesRes.data || []) {
      if (row.company) seenCompanies.add(String(row.company).trim().toLowerCase());
      if (row.email) seenEmails.add(String(row.email).trim().toLowerCase());
    }

    const freshItems = rawItems.filter((item) => {
      const compKey = item.company.toLowerCase();
      if (seenCompanies.has(compKey)) return false;
      seenCompanies.add(compKey);
      return true;
    });

    // Inspect homepages in small concurrent batches (6 at a time)
    const enriched: EnrichedScrapedBusiness[] = [];
    const batchSize = 6;
    for (let i = 0; i < freshItems.length; i += batchSize) {
      const slice = freshItems.slice(i, i + batchSize);
      const signalsList = await Promise.all(
        slice.map((biz) => inspectBusinessWebsite(biz))
      );
      for (let j = 0; j < slice.length; j++) {
        const signals = signalsList[j];
        if (signals.foundEmail && seenEmails.has(signals.foundEmail)) {
          continue;
        }
        if (signals.foundEmail) {
          seenEmails.add(signals.foundEmail);
        }
        enriched.push({
          index: enriched.length,
          business: slice[j],
          signals,
        });
      }
    }

    const { results: aiMap, providerUsed } = await qualifyLeadsWithAi(
      enriched,
      run.vertical || run.search_query
    );

    const rowsToInsert = enriched.map(({ index, business, signals }) => {
      const ai = aiMap.get(index);
      const foundEmail = (signals.foundEmail || "").trim().toLowerCase();
      return {
        run_id: run.id,
        playbook_id: run.playbook_id || null,
        company: business.company,
        website: business.website,
        phone: business.phone,
        city: business.city,
        category: business.category,
        rating: business.rating,
        reviews_count: business.reviewsCount,
        has_homepage_video: signals.hasHomepageVideo,
        contact_name: ai?.contact_name || "Leadership Team",
        contact_role: ai?.contact_role || "Owner / Marketing Lead",
        email: foundEmail,
        linkedin_url: signals.foundLinkedIn,
        trigger_note:
          ai?.trigger_note ||
          `the ${(business.category || run.vertical || "local").toLowerCase()} work your team does around ${
            business.city || run.location
          }`,
        subject_topic: ai?.subject_topic || "",
        opening_line: ai?.opening_line || "",
        proof_client: ai?.proof_client || "MK Marlow",
        tier: ai?.tier || "B",
        fit_score: ai?.fit_score ?? 70,
        ai_rationale: ai?.ai_rationale || "",
        email_source: foundEmail ? "apify" : null,
        is_generic_email: foundEmail ? isGenericEmail(foundEmail) : false,
        status: "pending",
      };
    });

    if (rowsToInsert.length > 0) {
      const { data: insertedRows, error: insertErr } = await supabase
        .from("outreach_lead_candidates")
        .insert(rowsToInsert)
        .select("id, tier, website, email, is_generic_email, contact_name");

      if (insertErr) {
        return { ok: false, error: insertErr.message };
      }

      // Automatic Hunter enrichment on Tier A & Tier B rows missing a personal email
      if (isHunterConfigured() && Array.isArray(insertedRows)) {
        const targets = insertedRows
          .filter(
            (r) =>
              (r.tier === "A" || r.tier === "B") &&
              (!r.email || r.is_generic_email) &&
              (r.website || r.email)
          )
          .slice(0, 15);

        for (const target of targets) {
          try {
            const match = await findDecisionMakerWithHunter(
              target.website || target.email
            );
            if (match) {
              await supabase
                .from("outreach_lead_candidates")
                .update({
                  contact_name: match.contact_name,
                  contact_role: match.contact_role || "Owner / Marketing Lead",
                  email: match.email,
                  ...(match.linkedin_url
                    ? { linkedin_url: match.linkedin_url }
                    : {}),
                  email_source: "hunter",
                  email_confidence: match.email_confidence,
                  is_generic_email: false,
                  enriched_at: new Date().toISOString(),
                })
                .eq("id", target.id);
            }
          } catch {
            // Skip Hunter error on individual lead so import still succeeds cleanly
          }
        }
      }
    }

    await supabase
      .from("outreach_lead_runs")
      .update({
        status: "imported",
        dataset_id: datasetId,
        raw_count: rawItems.length,
        qualified_count: rowsToInsert.length,
      })
      .eq("id", runRowId);

    revalidateDiscover();
    return {
      ok: true,
      data: {
        status: "imported",
        rawCount: rawItems.length,
        importedCount: rowsToInsert.length,
        providerUsed,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to sync and qualify Apify leads.",
    };
  }
}

export async function approveCandidateAction(input: {
  candidateId: string;
  contactName: string;
  contactRole: string;
  email: string;
  linkedinUrl: string;
  triggerNote: string;
  subjectTopic?: string;
  openingLine?: string;
  proofClient: string;
  playbookId: string | null;
}): Promise<ActionResult<{ prospectId: string }>> {
  try {
    await requireAdminSession();
    const email = input.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return {
        ok: false,
        error: "Please enter a valid email address before approving.",
      };
    }

    const supabase = getSupabaseAdmin();
    const { data: candidate, error: candErr } = await supabase
      .from("outreach_lead_candidates")
      .select("*")
      .eq("id", input.candidateId)
      .single();

    if (candErr || !candidate) {
      return { ok: false, error: candErr?.message || "Candidate not found." };
    }

    const { data: prospect, error: insertErr } = await supabase
      .from("outreach_prospects")
      .insert({
        playbook_id: input.playbookId || candidate.playbook_id || null,
        company: candidate.company,
        contact_name: input.contactName.trim() || "Leadership Team",
        contact_role: input.contactRole.trim(),
        email,
        linkedin_url: input.linkedinUrl.trim(),
        trigger_note: input.triggerNote.trim(),
        subject_topic: (input.subjectTopic ?? candidate.subject_topic ?? "").trim(),
        opening_line: (input.openingLine ?? candidate.opening_line ?? "").trim(),
        proof_client: input.proofClient.trim() || "MK Marlow",
        status: "active",
        auto_follow_up: false,
        email_source: candidate.email_source || "manual",
        is_generic_email: isGenericEmail(email),
        reply_tag: null,
        current_step: 1,
        next_touch_at: new Date().toISOString(),
        notes: [
          candidate.website ? `Website: ${candidate.website}` : "",
          candidate.phone ? `Phone: ${candidate.phone}` : "",
          candidate.ai_rationale ? `AI Fit (${candidate.tier} · ${candidate.fit_score}/100): ${candidate.ai_rationale}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      })
      .select("id")
      .single();

    if (insertErr || !prospect) {
      return {
        ok: false,
        error: insertErr?.message || "Failed to add prospect to queue.",
      };
    }

    await supabase
      .from("outreach_lead_candidates")
      .update({
        status: "approved",
        prospect_id: prospect.id,
        contact_name: input.contactName.trim() || "Leadership Team",
        contact_role: input.contactRole.trim(),
        email,
        linkedin_url: input.linkedinUrl.trim(),
        trigger_note: input.triggerNote.trim(),
        subject_topic: (input.subjectTopic ?? candidate.subject_topic ?? "").trim(),
        opening_line: (input.openingLine ?? candidate.opening_line ?? "").trim(),
        proof_client: input.proofClient.trim() || "MK Marlow",
      })
      .eq("id", input.candidateId);

    revalidateDiscover();
    return { ok: true, data: { prospectId: prospect.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to approve lead.",
    };
  }
}

export async function approveAllATierAction(
  defaultPlaybookId: string | null
): Promise<ActionResult<{ approvedCount: number; skippedNoEmail: number }>> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { data: candidates, error: fetchErr } = await supabase
      .from("outreach_lead_candidates")
      .select("*")
      .eq("status", "pending")
      .eq("tier", "A");

    if (fetchErr) {
      return { ok: false, error: fetchErr.message };
    }

    let approvedCount = 0;
    let skippedNoEmail = 0;

    for (const c of candidates || []) {
      const email = String(c.email || "").trim().toLowerCase();
      if (!email || !email.includes("@")) {
        skippedNoEmail++;
        continue;
      }

      const { data: prospect, error: insErr } = await supabase
        .from("outreach_prospects")
        .insert({
          playbook_id: c.playbook_id || defaultPlaybookId || null,
          company: c.company,
          contact_name: c.contact_name || "Leadership Team",
          contact_role: c.contact_role || "",
          email,
          linkedin_url: c.linkedin_url || "",
          trigger_note: c.trigger_note || "",
          subject_topic: c.subject_topic || "",
          opening_line: c.opening_line || "",
          proof_client: c.proof_client || "MK Marlow",
          status: "active",
          auto_follow_up: false,
          email_source: c.email_source || "apify",
          is_generic_email: isGenericEmail(email),
          reply_tag: null,
          current_step: 1,
          next_touch_at: new Date().toISOString(),
          notes: c.ai_rationale
            ? `AI Fit (A · ${c.fit_score}/100): ${c.ai_rationale}`
            : "",
        })
        .select("id")
        .single();

      if (!insErr && prospect) {
        await supabase
          .from("outreach_lead_candidates")
          .update({ status: "approved", prospect_id: prospect.id })
          .eq("id", c.id);
        approvedCount++;
      }
    }

    revalidateDiscover();
    return { ok: true, data: { approvedCount, skippedNoEmail } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to batch-approve leads.",
    };
  }
}

export async function rejectCandidateAction(
  candidateId: string
): Promise<ActionResult> {
  try {
    await requireAdminSession();
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("outreach_lead_candidates")
      .update({ status: "rejected" })
      .eq("id", candidateId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidateDiscover();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to reject lead.",
    };
  }
}

export async function enrichCandidateWithHunterAction(
  candidateId: string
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
    const { data: candidate, error: fetchErr } = await supabase
      .from("outreach_lead_candidates")
      .select("id, website, email, linkedin_url, contact_role")
      .eq("id", candidateId)
      .single();

    if (fetchErr || !candidate) {
      return {
        ok: false,
        error: fetchErr?.message || "Candidate not found.",
      };
    }

    const domainInput = candidate.website || candidate.email || "";
    if (!domainInput) {
      return {
        ok: false,
        error: "Candidate has no website or email domain to search in Hunter.",
      };
    }

    const match = await findDecisionMakerWithHunter(domainInput);
    const nowIso = new Date().toISOString();

    if (!match) {
      await supabase
        .from("outreach_lead_candidates")
        .update({ enriched_at: nowIso })
        .eq("id", candidateId);
      revalidateDiscover();
      return { ok: true, data: { found: false } };
    }

    const { error: updateErr } = await supabase
      .from("outreach_lead_candidates")
      .update({
        contact_name: match.contact_name,
        contact_role: match.contact_role || candidate.contact_role || "",
        email: match.email,
        linkedin_url: match.linkedin_url || candidate.linkedin_url || "",
        email_source: "hunter",
        email_confidence: match.email_confidence,
        is_generic_email: false,
        enriched_at: nowIso,
      })
      .eq("id", candidateId);

    if (updateErr) {
      return { ok: false, error: updateErr.message };
    }

    revalidateDiscover();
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
        err instanceof Error
          ? err.message
          : "Hunter.io enrichment failed.",
    };
  }
}

export async function bulkEnrichMissingCandidatesAction(
  batchLimit = 15
): Promise<
  ActionResult<{
    checked: number;
    enriched: number;
    noMatch: number;
    failed: number;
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
    const { data: candidates, error: fetchErr } = await supabase
      .from("outreach_lead_candidates")
      .select("id, website, email, linkedin_url, contact_name, contact_role, is_generic_email")
      .eq("status", "pending")
      .order("fit_score", { ascending: false })
      .limit(100);

    if (fetchErr) {
      return { ok: false, error: fetchErr.message };
    }

    const eligible = (candidates || [])
      .filter((c) => {
        const email = (c.email || "").trim();
        const name = (c.contact_name || "").trim().toLowerCase();
        const needsEnrichment =
          !email ||
          Boolean(c.is_generic_email) ||
          isGenericEmail(email) ||
          !name ||
          name === "leadership team";
        return needsEnrichment && Boolean(c.website || email);
      })
      .slice(0, Math.min(15, Math.max(1, batchLimit)));

    let checked = 0;
    let enriched = 0;
    let noMatch = 0;
    let failed = 0;

    for (const c of eligible) {
      checked++;
      try {
        const match = await findDecisionMakerWithHunter(
          c.website || c.email || ""
        );
        const nowIso = new Date().toISOString();
        if (!match) {
          noMatch++;
          await supabase
            .from("outreach_lead_candidates")
            .update({ enriched_at: nowIso })
            .eq("id", c.id);
          continue;
        }
        const { error: updErr } = await supabase
          .from("outreach_lead_candidates")
          .update({
            contact_name: match.contact_name,
            contact_role: match.contact_role || c.contact_role || "",
            email: match.email,
            linkedin_url: match.linkedin_url || c.linkedin_url || "",
            email_source: "hunter",
            email_confidence: match.email_confidence,
            is_generic_email: false,
            enriched_at: nowIso,
          })
          .eq("id", c.id);
        if (updErr) {
          failed++;
        } else {
          enriched++;
        }
      } catch {
        failed++;
      }
    }

    revalidateDiscover();
    return {
      ok: true,
      data: { checked, enriched, noMatch, failed },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Bulk Hunter enrichment failed.",
    };
  }
}

export async function refreshCandidateTriggerAction(
  candidateId: string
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

    const { data: candidate, error: fetchErr } = await supabase
      .from("outreach_lead_candidates")
      .select("id, company, website, email, contact_role, category, playbook_id")
      .eq("id", candidateId)
      .single();

    if (fetchErr || !candidate) {
      return {
        ok: false,
        error: fetchErr?.message || "Candidate not found.",
      };
    }

    let vertical: string | undefined;
    if (candidate.playbook_id) {
      const { data: pb } = await supabase
        .from("outreach_playbooks")
        .select("vertical")
        .eq("id", candidate.playbook_id)
        .maybeSingle();
      vertical = pb?.vertical || undefined;
    }

    const result = await researchCompanyHookWithAi({
      company: candidate.company,
      website: candidate.website || undefined,
      email: candidate.email || undefined,
      contactRole: candidate.contact_role || undefined,
      category: candidate.category || undefined,
      vertical,
    });

    const { error: updErr } = await supabase
      .from("outreach_lead_candidates")
      .update({
        trigger_note: result.triggerNote,
        ...(result.subjectTopic ? { subject_topic: result.subjectTopic } : {}),
        ...(result.openingLine ? { opening_line: result.openingLine } : {}),
        proof_client: result.proofClient,
      })
      .eq("id", candidateId);

    if (updErr) {
      return { ok: false, error: updErr.message };
    }

    revalidateDiscover();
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
