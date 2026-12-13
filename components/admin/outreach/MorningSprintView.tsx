"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  approveCandidateAndSendAction,
  attachTrackedReelAction,
  enrichProspectWithHunterAction,
  refreshProspectTriggerAction,
  sendEmailAndMarkTouchAction,
  updateProspectPlaybookAction,
  updateProspectProofClientAction,
} from "@/app/admin/outreach/actions";
import {
  enrichCandidateWithHunterAction,
  refreshCandidateTriggerAction,
} from "@/app/admin/outreach/discover/actions";
import { isGenericEmail } from "@/lib/outreach/hunter";
import {
  formatChannelLabel,
  interpolateTemplate,
  sortPlaybookSteps,
} from "@/lib/outreach/templates";
import type {
  OutreachKpis,
  OutreachLeadCandidate,
  OutreachPlaybook,
  OutreachProspect,
  PlaybookStep,
} from "@/lib/outreach/types";

const SPRINT_PROOF_PILLS = [
  "MK Marlow",
  "ATMA Energy",
  "RBFCU",
  "AugustHeart",
  "Alamo Heights School Foundation",
] as const;

interface MorningSprintViewProps {
  playbooks: OutreachPlaybook[];
  prospects: OutreachProspect[];
  pendingCandidates: OutreachLeadCandidate[];
  kpis: OutreachKpis;
  serverNowIso: string;
  onToast: (msg: string) => void;
}

type SprintSource = "queue" | "candidates";

function extractWebsite(
  website?: string | null,
  notes?: string | null,
  email?: string | null
): string | null {
  if (website && website.trim()) {
    const clean = website.trim();
    return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  }
  const match = (notes || "").match(/Website:\s*(\S+)/i);
  if (match?.[1]) {
    const clean = match[1].trim();
    return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  }
  if (email && email.includes("@")) {
    const domain = email.split("@")[1]?.trim().toLowerCase();
    if (
      domain &&
      !["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com"].includes(
        domain
      )
    ) {
      return `https://${domain}`;
    }
  }
  return null;
}

function getStepForNumber(
  playbook: OutreachPlaybook | undefined,
  stepNumber: number
): PlaybookStep | null {
  if (!playbook || !playbook.steps.length) return null;
  const sorted = sortPlaybookSteps(playbook.steps);
  return (
    sorted.find((s) => s.step_number === stepNumber) ||
    sorted[0] ||
    null
  );
}

export function MorningSprintView({
  playbooks,
  prospects,
  pendingCandidates,
  kpis,
  serverNowIso,
  onToast,
}: MorningSprintViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [source, setSource] = useState<SprintSource>("queue");
  const [skippedIds, setSkippedIds] = useState<Set<string>>(() => new Set());
  const [sending, setSending] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [attachingReel, setAttachingReel] = useState(false);
  const [bypassCap, setBypassCap] = useState(false);

  // Per-item draft overrides
  const [subjectDrafts, setSubjectDrafts] = useState<Record<string, string>>({});
  const [bodyDrafts, setBodyDrafts] = useState<Record<string, string>>({});
  const [signatureToggles, setSignatureToggles] = useState<Record<string, boolean>>({});
  const [candidatePlaybookOverrides, setCandidatePlaybookOverrides] = useState<
    Record<string, string>
  >({});
  const [candidateProofOverrides, setCandidateProofOverrides] = useState<
    Record<string, string>
  >({});
  const [candidateAttachReel, setCandidateAttachReel] = useState<
    Record<string, boolean>
  >({});

  const playbookMap = useMemo(() => {
    const map = new Map<string, OutreachPlaybook>();
    for (const pb of playbooks) map.set(pb.id, pb);
    return map;
  }, [playbooks]);

  const nowMs = Date.parse(serverNowIso);

  // Active email-ready prospects, prioritizing direct (non-generic) emails and due next_touch_at
  const sprintProspects = useMemo(() => {
    return prospects
      .filter((p) => {
        if (p.status !== "active" || p.unsubscribed_at) return false;
        if (!p.email || !p.email.includes("@")) return false;
        if (skippedIds.has(`p:${p.id}`)) return false;
        const pb = p.playbook_id ? playbookMap.get(p.playbook_id) : playbooks[0];
        const step = getStepForNumber(pb, p.current_step);
        if (step && !step.channel.startsWith("email")) return false;
        return true;
      })
      .sort((a, b) => {
        const aDue = Date.parse(a.next_touch_at) <= nowMs ? 0 : 1;
        const bDue = Date.parse(b.next_touch_at) <= nowMs ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;
        const aGen = a.is_generic_email || isGenericEmail(a.email) ? 1 : 0;
        const bGen = b.is_generic_email || isGenericEmail(b.email) ? 1 : 0;
        if (aGen !== bGen) return aGen - bGen;
        return Date.parse(a.next_touch_at) - Date.parse(b.next_touch_at);
      });
  }, [prospects, skippedIds, playbookMap, playbooks, nowMs]);

  // Tier A pending candidates with email, prioritizing direct emails
  const sprintCandidates = useMemo(() => {
    return pendingCandidates
      .filter((c) => {
        if (c.status !== "pending") return false;
        if (c.tier !== "A") return false;
        if (!c.email || !c.email.includes("@")) return false;
        if (skippedIds.has(`c:${c.id}`)) return false;
        return true;
      })
      .sort((a, b) => {
        const aGen = a.is_generic_email || isGenericEmail(a.email) ? 1 : 0;
        const bGen = b.is_generic_email || isGenericEmail(b.email) ? 1 : 0;
        if (aGen !== bGen) return aGen - bGen;
        return (b.fit_score || 0) - (a.fit_score || 0);
      });
  }, [pendingCandidates, skippedIds]);

  const currentProspect = source === "queue" ? sprintProspects[0] || null : null;
  const currentCandidate =
    source === "candidates" ? sprintCandidates[0] || null : null;

  const activeKey = currentProspect
    ? `p:${currentProspect.id}:${currentProspect.current_step}`
    : currentCandidate
    ? `c:${currentCandidate.id}:1`
    : null;

  const activePlaybookId = currentProspect
    ? currentProspect.playbook_id || playbooks[0]?.id || ""
    : currentCandidate
    ? candidatePlaybookOverrides[currentCandidate.id] ||
      currentCandidate.playbook_id ||
      playbooks[0]?.id ||
      ""
    : "";

  const activePlaybook = playbookMap.get(activePlaybookId) || playbooks[0];
  const activeStepNumber = currentProspect ? currentProspect.current_step : 1;
  const activeStep = getStepForNumber(activePlaybook, activeStepNumber);

  const effectiveProofClient = currentProspect
    ? currentProspect.proof_client || "MK Marlow"
    : currentCandidate
    ? candidateProofOverrides[currentCandidate.id] ||
      currentCandidate.proof_client ||
      "MK Marlow"
    : "MK Marlow";

  const defaultSubject = useMemo(() => {
    if (!activeStep) return "";
    if (currentProspect) {
      return interpolateTemplate(activeStep.subject_template, currentProspect);
    }
    if (currentCandidate) {
      return interpolateTemplate(activeStep.subject_template, {
        contact_name: currentCandidate.contact_name,
        contact_role: currentCandidate.contact_role,
        company: currentCandidate.company,
        email: currentCandidate.email,
        trigger_note: currentCandidate.trigger_note,
        subject_topic: currentCandidate.subject_topic,
        opening_line: currentCandidate.opening_line,
        proof_client: effectiveProofClient,
        tracked_reel_slug: null,
      });
    }
    return "";
  }, [activeStep, currentProspect, currentCandidate, effectiveProofClient]);

  const defaultBody = useMemo(() => {
    if (!activeStep) return "";
    if (currentProspect) {
      return interpolateTemplate(activeStep.body_template, currentProspect);
    }
    if (currentCandidate) {
      return interpolateTemplate(activeStep.body_template, {
        contact_name: currentCandidate.contact_name,
        contact_role: currentCandidate.contact_role,
        company: currentCandidate.company,
        email: currentCandidate.email,
        trigger_note: currentCandidate.trigger_note,
        subject_topic: currentCandidate.subject_topic,
        opening_line: currentCandidate.opening_line,
        proof_client: effectiveProofClient,
        tracked_reel_slug: null,
      });
    }
    return "";
  }, [activeStep, currentProspect, currentCandidate, effectiveProofClient]);

  const subjectValue = activeKey
    ? subjectDrafts[activeKey] ?? defaultSubject
    : "";
  const bodyValue = activeKey ? bodyDrafts[activeKey] ?? defaultBody : "";
  const includeSignature = activeKey
    ? signatureToggles[activeKey] ?? activeStepNumber >= 3
    : false;

  const atDailyCap = kpis.sentTodayCount >= kpis.dailySendCap;
  const remainingQueue =
    source === "queue" ? sprintProspects.length : sprintCandidates.length;

  const handleSkip = useCallback(() => {
    if (currentProspect) {
      setSkippedIds((prev) => {
        const next = new Set(prev);
        next.add(`p:${currentProspect.id}`);
        return next;
      });
      onToast(`Skipped ${currentProspect.company} for today.`);
    } else if (currentCandidate) {
      setSkippedIds((prev) => {
        const next = new Set(prev);
        next.add(`c:${currentCandidate.id}`);
        return next;
      });
      onToast(`Skipped ${currentCandidate.company} for today.`);
    }
  }, [currentProspect, currentCandidate, onToast]);

  const handleSendAndNext = useCallback(() => {
    if (sending || isPending) return;
    if (atDailyCap && !bypassCap) {
      onToast("Daily cap reached (15/15 CST). Check Override Cap to continue.");
      return;
    }

    if (currentProspect && activeStep) {
      setSending(true);
      startTransition(async () => {
        const res = await sendEmailAndMarkTouchAction({
          prospectId: currentProspect.id,
          toEmail: currentProspect.email,
          stepNumber: activeStep.step_number,
          channel: activeStep.channel,
          renderedSubject: subjectValue,
          renderedBody: bodyValue,
          bypassDailyCap: bypassCap,
          includeSignature,
        });
        setSending(false);
        if (!res.ok) {
          onToast(res.error || "Failed to send email.");
          return;
        }
        onToast(`Sent to ${currentProspect.company} (${currentProspect.email})!`);
        setBypassCap(false);
        router.refresh();
      });
      return;
    }

    if (currentCandidate) {
      setSending(true);
      startTransition(async () => {
        const res = await approveCandidateAndSendAction({
          candidateId: currentCandidate.id,
          playbookId: activePlaybookId || null,
          proofClient: effectiveProofClient,
          renderedSubject: subjectValue,
          renderedBody: bodyValue,
          includeSignature,
          bypassDailyCap: bypassCap,
          attachTrackedReel: Boolean(candidateAttachReel[currentCandidate.id]),
        });
        setSending(false);
        if (!res.ok) {
          onToast(res.error || "Failed to approve & send.");
          return;
        }
        onToast(
          `Approved & sent Step 1 to ${currentCandidate.company} (${currentCandidate.email})!`
        );
        setBypassCap(false);
        router.refresh();
      });
    }
  }, [
    sending,
    isPending,
    atDailyCap,
    bypassCap,
    currentProspect,
    currentCandidate,
    activeStep,
    subjectValue,
    bodyValue,
    includeSignature,
    activePlaybookId,
    effectiveProofClient,
    candidateAttachReel,
    onToast,
    router,
  ]);

  // Keyboard shortcuts: Cmd/Ctrl+Enter = Send & Next, Cmd/Ctrl+Shift+Right = Skip
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        handleSendAndNext();
      } else if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key === "ArrowRight"
      ) {
        e.preventDefault();
        handleSkip();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSendAndNext, handleSkip]);

  function clearCurrentDraft() {
    if (!activeKey) return;
    setSubjectDrafts((prev) => {
      const next = { ...prev };
      delete next[activeKey];
      return next;
    });
    setBodyDrafts((prev) => {
      const next = { ...prev };
      delete next[activeKey];
      return next;
    });
  }

  function handleEnrich() {
    if (currentProspect) {
      setEnriching(true);
      startTransition(async () => {
        const res = await enrichProspectWithHunterAction(currentProspect.id);
        setEnriching(false);
        if (!res.ok) {
          onToast(res.error || "Hunter enrichment failed.");
          return;
        }
        if (!res.data?.found) {
          onToast(`No direct email found in Hunter for ${currentProspect.company}.`);
          return;
        }
        clearCurrentDraft();
        onToast(`Found ${res.data.contactName} (${res.data.email}) via Hunter!`);
        router.refresh();
      });
    } else if (currentCandidate) {
      setEnriching(true);
      startTransition(async () => {
        const res = await enrichCandidateWithHunterAction(currentCandidate.id);
        setEnriching(false);
        if (!res.ok) {
          onToast(res.error || "Hunter enrichment failed.");
          return;
        }
        if (!res.data?.found) {
          onToast(`No direct email found in Hunter for ${currentCandidate.company}.`);
          return;
        }
        clearCurrentDraft();
        onToast(`Found ${res.data.contactName} (${res.data.email}) via Hunter!`);
        router.refresh();
      });
    }
  }

  function handleRefreshTrigger() {
    if (currentProspect) {
      setRefreshing(true);
      startTransition(async () => {
        const res = await refreshProspectTriggerAction(currentProspect.id);
        setRefreshing(false);
        if (!res.ok) {
          onToast(res.error || "Failed to refresh trigger.");
          return;
        }
        clearCurrentDraft();
        onToast(`Refreshed trigger for ${currentProspect.company}.`);
        router.refresh();
      });
    } else if (currentCandidate) {
      setRefreshing(true);
      startTransition(async () => {
        const res = await refreshCandidateTriggerAction(currentCandidate.id);
        setRefreshing(false);
        if (!res.ok) {
          onToast(res.error || "Failed to refresh trigger.");
          return;
        }
        clearCurrentDraft();
        onToast(`Refreshed trigger for ${currentCandidate.company}.`);
        router.refresh();
      });
    }
  }

  function handlePlaybookChange(newPlaybookId: string) {
    if (currentProspect) {
      startTransition(async () => {
        const res = await updateProspectPlaybookAction({
          prospectId: currentProspect.id,
          playbookId: newPlaybookId || null,
        });
        if (!res.ok) {
          onToast(res.error || "Failed to switch playbook.");
          return;
        }
        clearCurrentDraft();
        router.refresh();
      });
    } else if (currentCandidate) {
      setCandidatePlaybookOverrides((prev) => ({
        ...prev,
        [currentCandidate.id]: newPlaybookId,
      }));
      clearCurrentDraft();
    }
  }

  function handleProofPill(client: string) {
    if (currentProspect) {
      startTransition(async () => {
        const res = await updateProspectProofClientAction({
          prospectId: currentProspect.id,
          proofClient: client,
        });
        if (!res.ok) {
          onToast(res.error || "Failed to swap proof client.");
          return;
        }
        clearCurrentDraft();
        router.refresh();
      });
    } else if (currentCandidate) {
      setCandidateProofOverrides((prev) => ({
        ...prev,
        [currentCandidate.id]: client,
      }));
      clearCurrentDraft();
    }
  }

  function handleAttachReel() {
    if (currentProspect) {
      setAttachingReel(true);
      startTransition(async () => {
        const res = await attachTrackedReelAction({
          prospectId: currentProspect.id,
        });
        setAttachingReel(false);
        if (!res.ok || !res.data) {
          onToast(res.error || "Failed to attach tracked reel.");
          return;
        }
        clearCurrentDraft();
        onToast(`Tracked reel ready: ${res.data.url}`);
        router.refresh();
      });
    } else if (currentCandidate) {
      setCandidateAttachReel((prev) => ({
        ...prev,
        [currentCandidate.id]: !prev[currentCandidate.id],
      }));
    }
  }

  const companyName = currentProspect?.company || currentCandidate?.company || "";
  const contactName =
    currentProspect?.contact_name || currentCandidate?.contact_name || "";
  const contactRole =
    currentProspect?.contact_role || currentCandidate?.contact_role || "";
  const emailAddr = currentProspect?.email || currentCandidate?.email || "";
  const triggerNote =
    currentProspect?.trigger_note || currentCandidate?.trigger_note || "";
  const websiteUrl = extractWebsite(
    currentCandidate?.website,
    currentProspect?.notes,
    emailAddr
  );
  const genericInbox =
    Boolean(currentProspect?.is_generic_email) ||
    Boolean(currentCandidate?.is_generic_email) ||
    isGenericEmail(emailAddr);

  return (
    <section className="outreach-panel" aria-label="Morning Sprint Mode">
      {/* Sprint Top Bar */}
      <div className="outreach-panel-header" style={{ marginBottom: 14 }}>
        <div>
          <p className="outreach-eyebrow">Morning Sprint · 15 Emails in ~12 Min</p>
          <h2 className="outreach-section-title">
            Sprint Progress: {kpis.sentTodayCount} / {kpis.dailySendCap} Sent Today (CST)
          </h2>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <div className="outreach-tabs">
            <button
              type="button"
              onClick={() => setSource("queue")}
              className={`outreach-tab ${
                source === "queue" ? "outreach-tab-active" : ""
              }`}
            >
              Active Queue ({sprintProspects.length})
            </button>
            <button
              type="button"
              onClick={() => setSource("candidates")}
              className={`outreach-tab ${
                source === "candidates" ? "outreach-tab-active" : ""
              }`}
            >
              Tier A Candidates · 1-Step ({sprintCandidates.length})
            </button>
          </div>
          {skippedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSkippedIds(new Set())}
              className="outreach-btn outreach-btn-sm"
            >
              Reset Skipped ({skippedIds.size})
            </button>
          )}
        </div>
      </div>

      {/* Sprint Progress Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div
          style={{
            flex: 1,
            height: 8,
            background: "rgba(255,255,255,0.08)",
            borderRadius: 999,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${Math.min(
                100,
                Math.round(
                  (kpis.sentTodayCount / Math.max(1, kpis.dailySendCap)) * 100
                )
              )}%`,
              background: atDailyCap ? "#ef4444" : "#22c55e",
              transition: "width 220ms ease",
            }}
          />
        </div>
        <span style={{ fontSize: 12, color: "#a3a3ad", whiteSpace: "nowrap" }}>
          {remainingQueue} ready in this sprint
        </span>
      </div>

      {!currentProspect && !currentCandidate ? (
        <div
          style={{
            padding: "42px 20px",
            textAlign: "center",
            border: "1px dashed rgba(255,255,255,0.14)",
            borderRadius: 12,
            color: "#9e9ea9",
          }}
        >
          <p style={{ fontSize: 15, color: "#ffffff", fontWeight: 600 }}>
            {source === "queue"
              ? "No more active email touches ready in your Queue."
              : "No Tier A pending candidates with emails left."}
          </p>
          <p style={{ fontSize: 13, marginTop: 6 }}>
            {source === "queue" && sprintCandidates.length > 0
              ? `Switch to "Tier A Candidates · 1-Step (${sprintCandidates.length})" above to approve & send directly.`
              : "Add prospects in the Queue tab or enrich more leads in Lead Finder."}
          </p>
        </div>
      ) : (
        <div className="outreach-sprint-grid">
          {/* LEFT PANEL: Context & Quick Controls */}
          <div className="outreach-sprint-card">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
                marginBottom: 8,
              }}
            >
              <span className="outreach-badge outreach-badge-gold">
                {currentProspect
                  ? `Step ${activeStepNumber} · ${
                      activeStep ? formatChannelLabel(activeStep.channel) : "Email"
                    }`
                  : `Tier A Candidate · Score ${currentCandidate?.fit_score ?? 0}/100`}
              </span>
              {genericInbox ? (
                <span className="outreach-badge outreach-badge-gold">
                  Generic Inbox
                </span>
              ) : (
                <span className="outreach-badge outreach-badge-green">
                  Direct Email
                </span>
              )}
              {currentProspect && (currentProspect.reel_view_count || 0) > 0 && (
                <span className="outreach-badge outreach-badge-purple">
                  Watched {currentProspect.reel_view_count}x
                </span>
              )}
            </div>

            <h3 style={{ fontSize: 20, fontWeight: 700, color: "#ffffff" }}>
              {companyName}
            </h3>

            {websiteUrl && (
              <p style={{ fontSize: 12, marginTop: 4 }}>
                <a
                  href={websiteUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "#c9a84c", textDecoration: "underline" }}
                >
                  {websiteUrl.replace(/^https?:\/\/(www\.)?/i, "")} ↗
                </a>
              </p>
            )}

            <div
              style={{
                marginTop: 12,
                padding: "10px 12px",
                background: "#0f0f13",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 10,
                fontSize: 13,
              }}
            >
              <div style={{ color: "#ffffff", fontWeight: 600 }}>
                {contactName}
                {contactRole ? (
                  <span style={{ color: "#9e9ea9", fontWeight: 400 }}>
                    {" "}
                    · {contactRole}
                  </span>
                ) : null}
              </div>
              <div
                className="outreach-mono"
                style={{ color: "#d6b65c", fontSize: 12, marginTop: 3 }}
              >
                {emailAddr}
              </div>
            </div>

            {/* 1-Click Enrichment & AI Trigger Refresh */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 12,
              }}
            >
              <button
                type="button"
                disabled={enriching || isPending}
                onClick={handleEnrich}
                className="outreach-btn outreach-btn-sm"
                style={{
                  borderColor: "rgba(214, 182, 92, 0.45)",
                  color: "#e4c670",
                }}
              >
                {enriching
                  ? "Searching Hunter..."
                  : genericInbox
                  ? "Find Direct Email (Hunter)"
                  : "Enrich via Hunter"}
              </button>
              <button
                type="button"
                disabled={refreshing || isPending}
                onClick={handleRefreshTrigger}
                className="outreach-btn outreach-btn-sm"
              >
                {refreshing ? "Refreshing..." : "AI Research Refresh"}
              </button>
            </div>

            {triggerNote && (
              <p
                style={{
                  fontSize: 12,
                  color: "#c9a84c",
                  marginTop: 10,
                  lineHeight: 1.5,
                }}
              >
                <strong>Trigger:</strong> {triggerNote}
              </p>
            )}

            {/* Playbook Selector */}
            <div className="outreach-field" style={{ marginTop: 14 }}>
              <label className="outreach-label" htmlFor="sprint-playbook">
                Playbook
              </label>
              <select
                id="sprint-playbook"
                value={activePlaybookId}
                onChange={(e) => handlePlaybookChange(e.target.value)}
                className="outreach-select"
              >
                {playbooks.map((pb) => (
                  <option key={pb.id} value={pb.id}>
                    {pb.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Proof Client Quick-Swap Pills */}
            <div className="outreach-field" style={{ marginTop: 14 }}>
              <span className="outreach-label">Proof Client Quick-Swap</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {SPRINT_PROOF_PILLS.map((client) => {
                  const active = effectiveProofClient === client;
                  return (
                    <button
                      key={client}
                      type="button"
                      onClick={() => handleProofPill(client)}
                      className={`outreach-tab ${
                        active ? "outreach-tab-active" : ""
                      }`}
                      style={{ padding: "5px 10px", fontSize: 11 }}
                    >
                      {client}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tracked Reel Link Control */}
            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span className="outreach-label">Tracked Vertical Reel</span>
                <button
                  type="button"
                  disabled={attachingReel || isPending}
                  onClick={handleAttachReel}
                  className="outreach-btn outreach-btn-sm"
                >
                  {attachingReel
                    ? "Generating..."
                    : currentProspect?.tracked_reel_slug
                    ? "Tracked Reel Attached ✓"
                    : currentCandidate &&
                      candidateAttachReel[currentCandidate.id]
                    ? "Will Attach on Send ✓"
                    : "Generate Tracked Reel Link"}
                </button>
              </div>
              {currentProspect?.tracked_reel_slug && (
                <p
                  className="outreach-mono"
                  style={{ fontSize: 11, color: "#93c5fd", marginTop: 6 }}
                >
                  https://www.mediabarproductions.com/r/
                  {currentProspect.tracked_reel_slug}
                </p>
              )}
            </div>
          </div>

          {/* RIGHT PANEL: Fast Composer */}
          <div className="outreach-sprint-card">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  className={`outreach-badge ${
                    includeSignature
                      ? "outreach-badge-gold"
                      : "outreach-badge-blue"
                  }`}
                >
                  {includeSignature
                    ? "Branded Studio Signature"
                    : "Plain Text Only (Step 1 Best Practice)"}
                </span>
              </div>

              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  color: "#cfcfd8",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => {
                    if (!activeKey) return;
                    setSignatureToggles((prev) => ({
                      ...prev,
                      [activeKey]: e.target.checked,
                    }));
                  }}
                />
                Include Studio Signature
              </label>
            </div>

            <div className="outreach-field" style={{ marginBottom: 10 }}>
              <label className="outreach-label" htmlFor="sprint-subject">
                Subject
              </label>
              <input
                id="sprint-subject"
                value={subjectValue}
                onChange={(e) => {
                  if (!activeKey) return;
                  setSubjectDrafts((prev) => ({
                    ...prev,
                    [activeKey]: e.target.value,
                  }));
                }}
                className="outreach-input outreach-mono"
              />
            </div>

            <div className="outreach-field" style={{ marginBottom: 14 }}>
              <label className="outreach-label" htmlFor="sprint-body">
                Body
              </label>
              <textarea
                id="sprint-body"
                rows={13}
                value={bodyValue}
                onChange={(e) => {
                  if (!activeKey) return;
                  setBodyDrafts((prev) => ({
                    ...prev,
                    [activeKey]: e.target.value,
                  }));
                }}
                className="outreach-textarea"
                style={{ minHeight: 280, fontSize: 14, lineHeight: 1.65 }}
              />
            </div>

            {atDailyCap && (
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  color: "#fca5a5",
                  marginBottom: 12,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={bypassCap}
                  onChange={(e) => setBypassCap(e.target.checked)}
                />
                Override 15/day CST cap
              </label>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                paddingTop: 12,
                borderTop: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <button
                type="button"
                disabled={sending || isPending}
                onClick={handleSkip}
                className="outreach-btn"
              >
                Skip for Today (⌘⇧→)
              </button>

              <button
                type="button"
                disabled={
                  sending || isPending || (atDailyCap && !bypassCap)
                }
                onClick={handleSendAndNext}
                className="outreach-btn outreach-btn-primary"
                style={{ padding: "11px 22px", fontSize: 13 }}
              >
                {sending
                  ? "Sending..."
                  : currentCandidate
                  ? "Approve, Send & Next (⌘↵)"
                  : "Send & Next (⌘↵)"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
