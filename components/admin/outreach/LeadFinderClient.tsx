"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  approveAllATierAction,
  approveCandidateAction,
  bulkEnrichMissingCandidatesAction,
  enrichCandidateWithHunterAction,
  launchLeadFinderRunAction,
  refreshCandidateTriggerAction,
  rejectCandidateAction,
  syncAndQualifyRunAction,
} from "@/app/admin/outreach/discover/actions";
import { isGenericEmail } from "@/lib/outreach/hunter";
import { PROOF_CLIENT_PRESETS } from "@/lib/outreach/templates";
import type {
  OutreachLeadCandidate,
  OutreachLeadRun,
  OutreachPlaybook,
} from "@/lib/outreach/types";

interface LeadFinderClientProps {
  configured: boolean;
  apifyConfigured: boolean;
  hunterConfigured: boolean;
  aiProvider: "gemini" | "openai" | null;
  dbError: string | null;
  playbooks: OutreachPlaybook[];
  runs: OutreachLeadRun[];
  candidates: OutreachLeadCandidate[];
}

const SEARCH_PRESETS = [
  {
    label: "Commercial Construction",
    query: "commercial general contractor",
    location: "San Antonio, TX",
    vertical: "Commercial Construction",
  },
  {
    label: "Orthopedic & Medical",
    query: "orthopedic clinic",
    location: "San Antonio, TX",
    vertical: "Medical / Orthopedic",
  },
  {
    label: "Personal Injury Law",
    query: "personal injury law firm",
    location: "San Antonio, TX",
    vertical: "Personal Injury Law",
  },
  {
    label: "Med Spas",
    query: "med spa",
    location: "San Antonio, TX",
    vertical: "Med Spa",
  },
  {
    label: "Commercial Solar / HVAC",
    query: "commercial hvac solar contractor",
    location: "San Antonio, TX",
    vertical: "Commercial Trades & Energy",
  },
];

type InboxFilter = "pending_all" | "pending_A" | "pending_B" | "approved" | "rejected";

interface CandidateEdits {
  contactName: string;
  contactRole: string;
  email: string;
  linkedinUrl: string;
  triggerNote: string;
  subjectTopic: string;
  openingLine: string;
  proofClient: string;
}

export function LeadFinderClient({
  configured,
  apifyConfigured,
  hunterConfigured,
  aiProvider,
  dbError,
  playbooks,
  runs,
  candidates,
}: LeadFinderClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [enrichingId, setEnrichingId] = useState<string | null>(null);
  const [refreshingTriggerId, setRefreshingTriggerId] = useState<string | null>(null);
  const [bulkEnriching, setBulkEnriching] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Launch form state
  const [searchQuery, setSearchQuery] = useState("commercial general contractor");
  const [location, setLocation] = useState("San Antonio, TX");
  const [vertical, setVertical] = useState("Commercial Construction");
  const [maxResults, setMaxResults] = useState(20);
  const [playbookId, setPlaybookId] = useState(playbooks[0]?.id || "");

  // Inbox filter & per-card inline edits
  const [filter, setFilter] = useState<InboxFilter>("pending_all");
  const [edits, setEdits] = useState<Record<string, CandidateEdits>>({});

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  }

  const runningRun = useMemo(
    () => runs.find((r) => r.status === "running") || null,
    [runs]
  );

  // Auto-poll any active Apify run every 10 seconds
  useEffect(() => {
    if (!runningRun || !apifyConfigured) return;
    const interval = setInterval(() => {
      syncAndQualifyRunAction(runningRun.id).then((res) => {
        if (res.ok && res.data?.status === "imported") {
          showToast(
            `Imported & AI-qualified ${res.data.importedCount} leads (${res.data.providerUsed || "ai"}).`
          );
          router.refresh();
        }
      });
    }, 10_000);
    return () => clearInterval(interval);
  }, [runningRun, apifyConfigured, router]);

  function getEdits(c: OutreachLeadCandidate): CandidateEdits {
    return (
      edits[c.id] || {
        contactName: c.contact_name || "Leadership Team",
        contactRole: c.contact_role || "Owner / Marketing Lead",
        email: c.email || "",
        linkedinUrl: c.linkedin_url || "",
        triggerNote: c.trigger_note || "",
        subjectTopic: c.subject_topic || "",
        openingLine: c.opening_line || "",
        proofClient: c.proof_client || "MK Marlow",
      }
    );
  }

  function patchEdits(c: OutreachLeadCandidate, patch: Partial<CandidateEdits>) {
    const current = getEdits(c);
    setEdits((prev) => ({
      ...prev,
      [c.id]: { ...current, ...patch },
    }));
  }

  function handleLaunchRun(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const res = await launchLeadFinderRunAction({
        searchQuery,
        location,
        vertical,
        playbookId: playbookId || playbooks[0]?.id || null,
        maxResults,
      });

      if (!res.ok) {
        setError(res.error || "Could not start Apify scrape.");
        return;
      }

      showToast(
        `Apify scrape started for "${searchQuery}" in ${location}. Auto-checking status...`
      );
      router.refresh();
    });
  }

  function handleSyncRun(runId: string) {
    setBusyId(runId);
    setError(null);
    startTransition(async () => {
      const res = await syncAndQualifyRunAction(runId);
      setBusyId(null);
      if (!res.ok) {
        setError(res.error || "Failed to sync Apify run.");
        return;
      }
      if (res.data?.status === "running") {
        showToast("Apify is still scraping Google Maps & websites — check again in ~15 seconds.");
      } else if (res.data?.status === "imported") {
        showToast(
          `Done! Imported ${res.data.importedCount} fresh AI-qualified leads (from ${res.data.rawCount} scraped).`
        );
      }
      router.refresh();
    });
  }

  function handleApproveOne(c: OutreachLeadCandidate) {
    const e = getEdits(c);
    if (!e.email.trim().includes("@")) {
      setError(
        `Add a valid email for ${c.company} before approving to Due Today.`
      );
      return;
    }
    setBusyId(c.id);
    setError(null);
    startTransition(async () => {
      const res = await approveCandidateAction({
        candidateId: c.id,
        contactName: e.contactName,
        contactRole: e.contactRole,
        email: e.email,
        linkedinUrl: e.linkedinUrl,
        triggerNote: e.triggerNote,
        subjectTopic: e.subjectTopic,
        openingLine: e.openingLine,
        proofClient: e.proofClient,
        playbookId: playbookId || playbooks[0]?.id || null,
      });
      setBusyId(null);
      if (!res.ok) {
        setError(res.error || "Failed to approve lead.");
        return;
      }
      showToast(`Approved ${c.company} → added to Due Today queue!`);
      router.refresh();
    });
  }

  function handleApproveAllATier() {
    setError(null);
    startTransition(async () => {
      const res = await approveAllATierAction(
        playbookId || playbooks[0]?.id || null
      );
      if (!res.ok) {
        setError(res.error || "Batch approve failed.");
        return;
      }
      showToast(
        `Approved ${res.data?.approvedCount || 0} A-Tier leads to Due Today${
          res.data?.skippedNoEmail
            ? ` (${res.data.skippedNoEmail} skipped — missing email)`
            : ""
        }.`
      );
      router.refresh();
    });
  }

  function handleRejectOne(c: OutreachLeadCandidate) {
    setBusyId(c.id);
    startTransition(async () => {
      const res = await rejectCandidateAction(c.id);
      setBusyId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to reject lead.");
        return;
      }
      showToast(`Dismissed ${c.company}.`);
      router.refresh();
    });
  }

  function handleEnrichCandidate(c: OutreachLeadCandidate) {
    setEnrichingId(c.id);
    setError(null);
    startTransition(async () => {
      const res = await enrichCandidateWithHunterAction(c.id);
      setEnrichingId(null);
      if (!res.ok) {
        showToast(res.error || "Hunter enrichment failed.");
        return;
      }
      if (!res.data?.found) {
        showToast(`No direct decision-maker email found in Hunter for ${c.company}.`);
        return;
      }
      patchEdits(c, {
        contactName: res.data.contactName || getEdits(c).contactName,
        contactRole: res.data.contactRole || getEdits(c).contactRole,
        email: res.data.email || getEdits(c).email,
        linkedinUrl: res.data.linkedinUrl || getEdits(c).linkedinUrl,
      });
      showToast(
        `Found ${res.data.contactName} (${res.data.email}) via Hunter (${res.data.confidence || 0}% confidence)!`
      );
      router.refresh();
    });
  }

  function handleBulkEnrichMissing() {
    setBulkEnriching(true);
    setError(null);
    startTransition(async () => {
      const res = await bulkEnrichMissingCandidatesAction(15);
      setBulkEnriching(false);
      if (!res.ok || !res.data) {
        showToast(res.error || "Bulk Hunter enrichment failed.");
        return;
      }
      showToast(
        `Hunter checked ${res.data.checked} leads: ${res.data.enriched} enriched, ${res.data.noMatch} no match${
          res.data.failed ? `, ${res.data.failed} errors` : ""
        }.`
      );
      router.refresh();
    });
  }

  function handleRefreshTrigger(c: OutreachLeadCandidate) {
    setRefreshingTriggerId(c.id);
    setError(null);
    startTransition(async () => {
      const res = await refreshCandidateTriggerAction(c.id);
      setRefreshingTriggerId(null);
      if (!res.ok || !res.data) {
        showToast(res.error || "Failed to refresh trigger.");
        return;
      }
      patchEdits(c, {
        triggerNote: res.data.triggerNote,
        ...(res.data.subjectTopic ? { subjectTopic: res.data.subjectTopic } : {}),
        ...(res.data.openingLine ? { openingLine: res.data.openingLine } : {}),
        proofClient: res.data.proofClient,
      });
      showToast(`Refreshed natural trigger for ${c.company}.`);
      router.refresh();
    });
  }

  const counts = useMemo(() => {
    const pending = candidates.filter((c) => c.status === "pending");
    const needsEnrichment = pending.filter((c) => {
      const em = (c.email || "").trim();
      const name = (c.contact_name || "").trim().toLowerCase();
      return (
        !em ||
        Boolean(c.is_generic_email) ||
        isGenericEmail(em) ||
        !name ||
        name === "leadership team"
      );
    }).length;
    return {
      pendingAll: pending.length,
      pendingA: pending.filter((c) => c.tier === "A").length,
      pendingAWithEmail: pending.filter(
        (c) => c.tier === "A" && c.email && c.email.includes("@")
      ).length,
      pendingB: pending.filter((c) => c.tier === "B").length,
      approved: candidates.filter((c) => c.status === "approved").length,
      rejected: candidates.filter((c) => c.status === "rejected").length,
      needsEnrichment,
    };
  }, [candidates]);

  const visibleCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (filter === "pending_all") return c.status === "pending";
      if (filter === "pending_A") return c.status === "pending" && c.tier === "A";
      if (filter === "pending_B") return c.status === "pending" && c.tier === "B";
      if (filter === "approved") return c.status === "approved";
      if (filter === "rejected") return c.status === "rejected";
      return true;
    });
  }, [candidates, filter]);

  return (
    <div>
      {/* Configuration Status Banners */}
      {(!apifyConfigured || !aiProvider || !hunterConfigured) && (
        <div className="outreach-alert outreach-alert-warn">
          <strong>Lead Finder API Keys:</strong>{" "}
          {!apifyConfigured && (
            <span>
              Add <code>APIFY_API_TOKEN</code> to Vercel Environment Variables.{" "}
            </span>
          )}
          {!hunterConfigured && (
            <span>
              Add <code>HUNTER_API_KEY</code> to enable 1-click Hunter.io decision-maker enrichment.{" "}
            </span>
          )}
          {!aiProvider && (
            <span>
              Add <code>GEMINI_API_KEY</code> (recommended) or{" "}
              <code>OPENAI_API_KEY</code> to enable AI trigger generation.
            </span>
          )}
        </div>
      )}

      {dbError && (
        <div className="outreach-alert outreach-alert-error">
          <strong>Database error:</strong> {dbError}
        </div>
      )}

      {error && (
        <div className="outreach-alert outreach-alert-error">{error}</div>
      )}

      {/* 1. Launch Apify + AI Lead Finder Panel */}
      <section className="outreach-panel">
        <div className="outreach-panel-header">
          <div>
            <p className="outreach-eyebrow">
              Apify Google Maps + Website Video Scan +{" "}
              {aiProvider === "gemini"
                ? "Gemini 3.8 Flash"
                : aiProvider === "openai"
                ? "OpenAI GPT-4o-mini"
                : "AI Qualifier"}
            </p>
            <h2 className="outreach-section-title">
              Find &amp; AI-Qualify Local B2B Leads
            </h2>
          </div>
          <Link href="/admin/outreach" className="outreach-btn outreach-btn-sm">
            ← Back to Due Today Queue
          </Link>
        </div>

        {/* One-Click Vertical Presets */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
          {SEARCH_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSearchQuery(preset.query);
                setLocation(preset.location);
                setVertical(preset.vertical);
              }}
              className="outreach-btn outreach-btn-sm"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleLaunchRun}>
          <div className="outreach-form-grid">
            <div className="outreach-field">
              <label className="outreach-label" htmlFor="lf-query">
                Google Maps Search Query *
              </label>
              <input
                id="lf-query"
                required
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. commercial general contractor"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="lf-location">
                Target City / Market *
              </label>
              <input
                id="lf-location"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. San Antonio, TX"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="lf-vertical">
                Vertical Label
              </label>
              <input
                id="lf-vertical"
                value={vertical}
                onChange={(e) => setVertical(e.target.value)}
                placeholder="e.g. Commercial Construction"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="lf-max">
                Max Leads to Scrape
              </label>
              <select
                id="lf-max"
                value={maxResults}
                onChange={(e) => setMaxResults(Number(e.target.value))}
                className="outreach-select"
              >
                <option value={10}>10 leads (Fastest)</option>
                <option value={20}>20 leads (Recommended)</option>
                <option value={30}>30 leads</option>
              </select>
            </div>

            <div className="outreach-field outreach-field-span-2">
              <label className="outreach-label" htmlFor="lf-playbook">
                Assign Playbook on Approval
              </label>
              <select
                id="lf-playbook"
                value={playbookId || playbooks[0]?.id || ""}
                onChange={(e) => setPlaybookId(e.target.value)}
                className="outreach-select"
              >
                {playbooks.map((pb) => (
                  <option key={pb.id} value={pb.id}>
                    {pb.name} ({pb.steps.length} steps)
                  </option>
                ))}
              </select>
            </div>

            <div
              className="outreach-field outreach-field-span-2"
              style={{ justifyContent: "flex-end" }}
            >
              <button
                type="submit"
                disabled={isPending || !configured || !apifyConfigured}
                className="outreach-btn outreach-btn-primary"
                style={{ height: 38 }}
              >
                {isPending
                  ? "Starting Apify Run..."
                  : "Launch Apify + AI Lead Scrape"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* 2. Recent Scrape Runs */}
      {runs.length > 0 && (
        <section className="outreach-panel">
          <p className="outreach-eyebrow" style={{ marginBottom: 10 }}>
            Recent Apify Scrape Runs
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {runs.slice(0, 5).map((run) => (
              <div
                key={run.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "10px 12px",
                  background: "#0a0a0a",
                  border: "1px solid #242424",
                  fontSize: 12,
                }}
              >
                <div>
                  <strong style={{ color: "#ffffff" }}>
                    {run.search_query}
                  </strong>{" "}
                  <span style={{ color: "#999999" }}>in {run.location}</span>
                  {" · "}
                  <span
                    className={`outreach-badge ${
                      run.status === "imported"
                        ? "outreach-badge-green"
                        : run.status === "running"
                        ? "outreach-badge-gold"
                        : "outreach-badge-red"
                    }`}
                  >
                    {run.status}
                  </span>
                  {run.status === "imported" && (
                    <span style={{ color: "#999999", marginLeft: 8 }}>
                      {run.qualified_count} new qualified (from {run.raw_count} scraped)
                    </span>
                  )}
                </div>

                {run.status === "running" && (
                  <button
                    type="button"
                    disabled={busyId === run.id || isPending}
                    onClick={() => handleSyncRun(run.id)}
                    className="outreach-btn outreach-btn-gold outreach-btn-sm"
                  >
                    {busyId === run.id
                      ? "Checking & AI-Qualifying..."
                      : "Sync & AI-Qualify Now"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Staging Lead Inbox */}
      <section className="outreach-panel">
        <div className="outreach-panel-header">
          <div>
            <p className="outreach-eyebrow">AI-Qualified Staging Inbox</p>
            <h2 className="outreach-section-title">
              Review &amp; Push to Quick-Add Queue ({visibleCandidates.length})
            </h2>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {counts.needsEnrichment > 0 && (
              <button
                type="button"
                disabled={bulkEnriching || isPending}
                onClick={handleBulkEnrichMissing}
                className="outreach-btn outreach-btn-sm"
                style={{
                  borderColor: "rgba(214, 182, 92, 0.45)",
                  color: "#e4c670",
                }}
              >
                {bulkEnriching
                  ? "Enriching up to 15..."
                  : `Enrich Missing Contacts (${Math.min(15, counts.needsEnrichment)} / ${counts.needsEnrichment})`}
              </button>
            )}
            {counts.pendingAWithEmail > 0 && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleApproveAllATier}
                className="outreach-btn outreach-btn-gold"
              >
                Approve All A-Tier With Email ({counts.pendingAWithEmail}) → Due Today
              </button>
            )}
          </div>
        </div>

        <div className="outreach-tabs" style={{ marginBottom: 16 }}>
          <button
            type="button"
            onClick={() => setFilter("pending_all")}
            className={`outreach-tab ${
              filter === "pending_all" ? "outreach-tab-active" : ""
            }`}
          >
            Pending ({counts.pendingAll})
          </button>
          <button
            type="button"
            onClick={() => setFilter("pending_A")}
            className={`outreach-tab ${
              filter === "pending_A" ? "outreach-tab-active" : ""
            }`}
          >
            A-Tier ({counts.pendingA})
          </button>
          <button
            type="button"
            onClick={() => setFilter("pending_B")}
            className={`outreach-tab ${
              filter === "pending_B" ? "outreach-tab-active" : ""
            }`}
          >
            B-Tier ({counts.pendingB})
          </button>
          <button
            type="button"
            onClick={() => setFilter("approved")}
            className={`outreach-tab ${
              filter === "approved" ? "outreach-tab-active" : ""
            }`}
          >
            Approved ({counts.approved})
          </button>
          <button
            type="button"
            onClick={() => setFilter("rejected")}
            className={`outreach-tab ${
              filter === "rejected" ? "outreach-tab-active" : ""
            }`}
          >
            Rejected ({counts.rejected})
          </button>
        </div>

        {visibleCandidates.length === 0 ? (
          <div
            style={{
              padding: "36px 16px",
              textAlign: "center",
              color: "#888888",
              border: "1px dashed #262626",
              fontSize: 13,
            }}
          >
            No leads in this view yet. Pick a vertical preset above and click{" "}
            <strong>Launch Apify + AI Lead Scrape</strong> to pull fresh San
            Antonio prospects.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {visibleCandidates.map((c) => {
              const e = getEdits(c);
              const isBusy = busyId === c.id;
              return (
                <div
                  key={c.id}
                  style={{
                    background: "#0b0b0b",
                    border: `1px solid ${
                      c.tier === "A" ? "rgba(201,168,76,0.45)" : "#242424"
                    }`,
                    padding: 16,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 16, color: "#ffffff" }}>
                          {c.company}
                        </strong>
                        <span
                          className={`outreach-badge ${
                            c.tier === "A"
                              ? "outreach-badge-green"
                              : c.tier === "B"
                              ? "outreach-badge-gold"
                              : ""
                          }`}
                        >
                          Tier {c.tier} · {c.fit_score}/100
                        </span>
                        {c.email_source === "hunter" && (
                          <span className="outreach-badge outreach-badge-green">
                            Hunter Direct
                            {c.email_confidence ? ` · ${c.email_confidence}%` : ""}
                          </span>
                        )}
                        {(c.is_generic_email || (e.email && isGenericEmail(e.email))) && (
                          <span className="outreach-badge outreach-badge-gold">
                            Generic Inbox
                          </span>
                        )}
                        {!c.has_homepage_video && (
                          <span className="outreach-badge outreach-badge-red">
                            No Homepage Video
                          </span>
                        )}
                        {c.reviews_count > 0 && (
                          <span className="outreach-badge">
                            {c.reviews_count} reviews
                            {c.rating ? ` · ★ ${c.rating}` : ""}
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 12, color: "#999999", marginTop: 4 }}>
                        {c.category}
                        {c.city ? ` · ${c.city}` : ""}
                        {c.website && (
                          <>
                            {" · "}
                            <a
                              href={
                                /^https?:\/\//i.test(c.website)
                                  ? c.website
                                  : `https://${c.website}`
                              }
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                color: "#c9a84c",
                                textDecoration: "underline",
                              }}
                            >
                              {c.website.replace(/^https?:\/\/(www\.)?/i, "")} ↗
                            </a>
                          </>
                        )}
                        {c.phone ? ` · ${c.phone}` : ""}
                      </p>
                      {c.ai_rationale && (
                        <p style={{ fontSize: 12, color: "#cfcfcf", marginTop: 4 }}>
                          <strong style={{ color: "#c9a84c" }}>AI Note:</strong>{" "}
                          {c.ai_rationale}
                        </p>
                      )}
                    </div>

                    {c.status === "pending" && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        <button
                          type="button"
                          disabled={enrichingId === c.id || isBusy || isPending}
                          onClick={() => handleEnrichCandidate(c)}
                          className="outreach-btn outreach-btn-sm"
                          style={{
                            borderColor: "rgba(214, 182, 92, 0.45)",
                            color: "#e4c670",
                          }}
                        >
                          {enrichingId === c.id
                            ? "Searching Hunter..."
                            : c.is_generic_email || !e.email
                            ? "Find Direct Email"
                            : "Enrich via Hunter"}
                        </button>
                        <button
                          type="button"
                          disabled={refreshingTriggerId === c.id || isBusy || isPending}
                          onClick={() => handleRefreshTrigger(c)}
                          className="outreach-btn outreach-btn-sm"
                        >
                          {refreshingTriggerId === c.id
                            ? "Refreshing..."
                            : "Refresh Trigger"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || isPending}
                          onClick={() => handleApproveOne(c)}
                          className="outreach-btn outreach-btn-primary outreach-btn-sm"
                        >
                          {isBusy ? "Adding..." : "Approve → Due Today"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || isPending}
                          onClick={() => handleRejectOne(c)}
                          className="outreach-btn outreach-btn-danger outreach-btn-sm"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>

                  {c.status === "pending" && (
                    <div className="outreach-form-grid" style={{ marginTop: 10 }}>
                      <div className="outreach-field">
                        <label className="outreach-label">Contact Name</label>
                        <input
                          value={e.contactName}
                          onChange={(ev) =>
                            patchEdits(c, { contactName: ev.target.value })
                          }
                          className="outreach-input"
                        />
                      </div>

                      <div className="outreach-field">
                        <label className="outreach-label">
                          Email {!e.email && "(Required to approve)"}
                        </label>
                        <input
                          type="email"
                          value={e.email}
                          onChange={(ev) =>
                            patchEdits(c, { email: ev.target.value })
                          }
                          placeholder="Enter email if not scraped..."
                          className="outreach-input outreach-mono"
                        />
                      </div>

                      <div className="outreach-field">
                        <label className="outreach-label">LinkedIn URL</label>
                        <input
                          value={e.linkedinUrl}
                          onChange={(ev) =>
                            patchEdits(c, { linkedinUrl: ev.target.value })
                          }
                          placeholder="https://linkedin.com/..."
                          className="outreach-input"
                        />
                      </div>

                      <div className="outreach-field">
                        <label className="outreach-label">
                          Local Proof Client
                        </label>
                        <select
                          value={e.proofClient}
                          onChange={(ev) =>
                            patchEdits(c, { proofClient: ev.target.value })
                          }
                          className="outreach-select"
                        >
                          {PROOF_CLIENT_PRESETS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="outreach-field outreach-field-span-2">
                        <label className="outreach-label">
                          AI-Written 3x3 Trigger Note (editable)
                        </label>
                        <input
                          value={e.triggerNote}
                          onChange={(ev) =>
                            patchEdits(c, { triggerNote: ev.target.value })
                          }
                          className="outreach-input"
                        />
                      </div>

                      <div className="outreach-field">
                        <label className="outreach-label">
                          Subject Topic (First Email)
                        </label>
                        <input
                          value={e.subjectTopic}
                          onChange={(ev) =>
                            patchEdits(c, { subjectTopic: ev.target.value })
                          }
                          placeholder="e.g. carport projects"
                          className="outreach-input"
                        />
                      </div>

                      <div className="outreach-field outreach-field-span-2">
                        <label className="outreach-label">
                          Opening Line (First Email)
                        </label>
                        <textarea
                          value={e.openingLine}
                          onChange={(ev) =>
                            patchEdits(c, { openingLine: ev.target.value })
                          }
                          rows={2}
                          className="outreach-textarea"
                        />
                      </div>

                      <div className="outreach-field outreach-field-span-2">
                        <label className="outreach-label">Contact Role</label>
                        <input
                          value={e.contactRole}
                          onChange={(ev) =>
                            patchEdits(c, { contactRole: ev.target.value })
                          }
                          className="outreach-input"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {toast && (
        <div className="outreach-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
