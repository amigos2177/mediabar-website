"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  attachTrackedReelAction,
  createProspectAction,
  deleteProspectAction,
  enrichProspectWithHunterAction,
  markProspectRepliedAction,
  markTouchSentAction,
  pauseProspectAction,
  refreshProspectTriggerAction,
  researchProspectNoteAction,
  rewriteTouchWithAiAction,
  seedDefaultPlaybookAction,
  sendEmailAndMarkTouchAction,
  toggleAutoFollowUpAction,
  updateProspectPlaybookAction,
  updateProspectStatusAction,
} from "@/app/admin/outreach/actions";
import { isGenericEmail } from "@/lib/outreach/hunter";
import {
  formatChannelLabel,
  interpolateTemplate,
  PROOF_CLIENT_PRESETS,
  sortPlaybookSteps,
} from "@/lib/outreach/templates";
import type {
  DeliveryStatus,
  OutreachKpis,
  OutreachLeadCandidate,
  OutreachPlaybook,
  OutreachProspect,
  PlaybookStep,
} from "@/lib/outreach/types";
import { DailyRhythmChecklist } from "./DailyRhythmChecklist";
import { MorningSprintView } from "./MorningSprintView";
import { ReplyPivotDrawer } from "./ReplyPivotDrawer";

interface OutreachCommandCenterProps {
  configured: boolean;
  hunterConfigured: boolean;
  dbError: string | null;
  playbooks: OutreachPlaybook[];
  prospects: OutreachProspect[];
  pendingCandidates: OutreachLeadCandidate[];
  kpis: OutreachKpis;
  serverNowIso: string;
}

type WorkspaceMode = "sprint" | "queue";
type QueueTab = "due_today" | "upcoming" | "replied_booked" | "soft_no" | "all";

function formatRelativeTime(iso?: string | null, nowIso?: string): string {
  if (!iso) return "";
  const diffMs = (nowIso ? Date.parse(nowIso) : Date.now()) - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 0) return "just now";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getDeliveryBadgeMeta(status?: DeliveryStatus | null): {
  label: string;
  className: string;
} | null {
  if (!status) return null;
  switch (status) {
    case "queued":
      return { label: "Queued", className: "outreach-badge" };
    case "sent":
      return { label: "Sent", className: "outreach-badge" };
    case "delivered":
      return { label: "Delivered", className: "outreach-badge outreach-badge-blue" };
    case "opened":
      return { label: "Opened", className: "outreach-badge outreach-badge-gold" };
    case "clicked":
      return { label: "Clicked", className: "outreach-badge outreach-badge-green" };
    case "bounced":
      return { label: "Bounced", className: "outreach-badge outreach-badge-red" };
    case "complained":
      return { label: "Complained", className: "outreach-badge outreach-badge-red" };
    case "failed":
      return { label: "Failed", className: "outreach-badge outreach-badge-red" };
    default:
      return null;
  }
}

function getStepForProspect(
  prospect: OutreachProspect,
  playbook?: OutreachPlaybook
): { step: PlaybookStep | null; totalSteps: number } {
  if (!playbook || !playbook.steps.length) {
    return { step: null, totalSteps: 0 };
  }
  const sorted = sortPlaybookSteps(playbook.steps);
  const found =
    sorted.find((s) => s.step_number === prospect.current_step) ||
    sorted[sorted.length - 1] ||
    null;
  return { step: found, totalSteps: sorted.length };
}

export function OutreachCommandCenter({
  configured,
  hunterConfigured,
  dbError,
  playbooks,
  prospects,
  pendingCandidates,
  kpis,
  serverNowIso,
}: OutreachCommandCenterProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("sprint");
  const [busyProspectId, setBusyProspectId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick-add form state
  const [company, setCompany] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactRole, setContactRole] = useState("");
  const [email, setEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [triggerNote, setTriggerNote] = useState("");
  const [subjectTopic, setSubjectTopic] = useState("");
  const [openingLine, setOpeningLine] = useState("");
  const [proofClientPreset, setProofClientPreset] = useState<string>(
    playbooks[0]?.default_proof_client || "MK Marlow"
  );
  const [customProofClient, setCustomProofClient] = useState("");
  const [playbookId, setPlaybookId] = useState<string>(playbooks[0]?.id || "");

  // Queue state
  const [activeTab, setActiveTab] = useState<QueueTab>("due_today");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [subjectOverrides, setSubjectOverrides] = useState<
    Record<string, string>
  >({});
  const [bodyOverrides, setBodyOverrides] = useState<Record<string, string>>(
    {}
  );
  const [aiPrompts, setAiPrompts] = useState<Record<string, string>>({});
  const [aiWritingKey, setAiWritingKey] = useState<string | null>(null);
  const [researchingNote, setResearchingNote] = useState(false);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [overrideCapByProspect, setOverrideCapByProspect] = useState<
    Record<string, boolean>
  >({});
  const [signatureOverrides, setSignatureOverrides] = useState<
    Record<string, boolean>
  >({});

  // Reply / Soft-No Drawer state
  const [drawerProspect, setDrawerProspect] = useState<OutreachProspect | null>(
    null
  );

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }

  const playbookMap = useMemo(() => {
    const map = new Map<string, OutreachPlaybook>();
    for (const pb of playbooks) {
      map.set(pb.id, pb);
    }
    return map;
  }, [playbooks]);

  const nowMs = Date.parse(serverNowIso);

  const filteredProspects = useMemo(() => {
    return prospects.filter((p) => {
      const nextMs = Date.parse(p.next_touch_at);
      if (activeTab === "due_today") {
        if (!(p.status === "active" && nextMs <= nowMs)) return false;
      } else if (activeTab === "upcoming") {
        if (!(p.status === "active" && nextMs > nowMs)) return false;
      } else if (activeTab === "replied_booked") {
        if (!(p.status === "replied" || p.status === "booked")) return false;
      } else if (activeTab === "soft_no") {
        if (p.status !== "soft_no") return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${p.company} ${p.contact_name} ${p.email} ${p.trigger_note} ${p.proof_client}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [prospects, activeTab, search, nowMs]);

  const tabCounts = useMemo(() => {
    const due = prospects.filter(
      (p) => p.status === "active" && Date.parse(p.next_touch_at) <= nowMs
    ).length;
    const upcoming = prospects.filter(
      (p) => p.status === "active" && Date.parse(p.next_touch_at) > nowMs
    ).length;
    const repliedBooked = prospects.filter(
      (p) => p.status === "replied" || p.status === "booked"
    ).length;
    const softNo = prospects.filter((p) => p.status === "soft_no").length;
    return {
      due,
      upcoming,
      repliedBooked,
      softNo,
      all: prospects.length,
    };
  }, [prospects, nowMs]);

  function handleSeedDefaultPlaybook() {
    startTransition(async () => {
      const res = await seedDefaultPlaybookAction();
      if (!res.ok) {
        showToast(res.error || "Failed to seed playbook.");
        return;
      }
      showToast('Seeded "Commercial & Brand Video — San Antonio" playbook!');
      router.refresh();
    });
  }

  function handleResearchNoteWithAi() {
    if (!company.trim()) {
      setFormError("Enter a company name first so AI knows who to look up.");
      return;
    }
    setFormError(null);
    setResearchingNote(true);
    startTransition(async () => {
      const selectedPlaybook =
        playbooks.find((pb) => pb.id === playbookId) || playbooks[0];
      const res = await researchProspectNoteAction({
        company,
        email,
        contactRole,
        vertical: selectedPlaybook?.vertical,
      });
      setResearchingNote(false);
      if (!res.ok || !res.data) {
        setFormError(res.error || "Could not research company automatically.");
        return;
      }
      setTriggerNote(res.data.triggerNote);
      if (res.data.subjectTopic) setSubjectTopic(res.data.subjectTopic);
      if (res.data.openingLine) setOpeningLine(res.data.openingLine);
      if (
        (PROOF_CLIENT_PRESETS as readonly string[]).includes(
          res.data.proofClient
        )
      ) {
        setProofClientPreset(res.data.proofClient);
      }
      showToast("Found a personalization note with AI!");
    });
  }

  function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const effectiveProofClient =
      proofClientPreset === "__custom__"
        ? customProofClient.trim() || "MK Marlow"
        : proofClientPreset;
    const effectivePlaybookId = playbookId || playbooks[0]?.id || null;

    startTransition(async () => {
      const res = await createProspectAction({
        company,
        contact_name: contactName,
        contact_role: contactRole,
        email,
        linkedin_url: linkedinUrl,
        trigger_note: triggerNote,
        subject_topic: subjectTopic,
        opening_line: openingLine,
        proof_client: effectiveProofClient,
        playbook_id: effectivePlaybookId,
      });

      if (!res.ok) {
        setFormError(res.error || "Could not add prospect.");
        return;
      }

      setCompany("");
      setContactName("");
      setContactRole("");
      setEmail("");
      setLinkedinUrl("");
      setTriggerNote("");
      setSubjectTopic("");
      setOpeningLine("");
      setCustomProofClient("");
      setActiveTab("due_today");
      if (res.data?.id) {
        setExpandedId(res.data.id);
      }
      showToast(`Added ${company.trim()} to Due Today queue.`);
      router.refresh();
    });
  }

  async function handleCopyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard.`);
    } catch {
      showToast(`Could not copy ${label.toLowerCase()}.`);
    }
  }

  function handleMarkSent(
    prospect: OutreachProspect,
    step: PlaybookStep,
    renderedSubject: string,
    renderedBody: string
  ) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await markTouchSentAction({
        prospectId: prospect.id,
        stepNumber: step.step_number,
        channel: step.channel,
        renderedSubject,
        renderedBody,
      });
      setBusyProspectId(null);

      if (!res.ok) {
        showToast(res.error || "Failed to log touch.");
        return;
      }

      setExpandedId(null);
      if (res.data?.completedCadence) {
        showToast(
          `Logged Step ${step.step_number} for ${prospect.company} — cadence complete (status set to Closed).`
        );
      } else {
        showToast(
          `Logged Step ${step.step_number} for ${prospect.company} — advanced to Step ${res.data?.nextStep}.`
        );
      }
      router.refresh();
    });
  }

  function handleSendEmailNow(
    prospect: OutreachProspect,
    step: PlaybookStep,
    renderedSubject: string,
    renderedBody: string,
    includeSignature: boolean
  ) {
    const bypassDailyCap = Boolean(overrideCapByProspect[prospect.id]);
    if (
      !window.confirm(
        `Send this email right now via Resend?\n\nTo: ${prospect.email}\nSubject: ${renderedSubject}\nFormat: ${
          includeSignature ? "Branded Studio Signature" : "Plain Text Only"
        }${bypassDailyCap ? "\n\n(Daily cap override enabled)" : ""}`
      )
    ) {
      return;
    }
    setSendingEmailId(prospect.id);
    startTransition(async () => {
      const res = await sendEmailAndMarkTouchAction({
        prospectId: prospect.id,
        toEmail: prospect.email,
        stepNumber: step.step_number,
        channel: step.channel,
        renderedSubject,
        renderedBody,
        bypassDailyCap,
        includeSignature,
      });
      setSendingEmailId(null);

      if (!res.ok) {
        showToast(res.error || "Failed to send email.");
        return;
      }

      setOverrideCapByProspect((prev) => ({ ...prev, [prospect.id]: false }));
      setExpandedId(null);
      if (res.data?.completedCadence) {
        showToast(
          `Email sent to ${prospect.email} — cadence complete (status set to Closed).`
        );
      } else {
        showToast(
          `Email sent to ${prospect.email} — logged & advanced to Step ${res.data?.nextStep}!`
        );
      }
      router.refresh();
    });
  }

  function handleEnrichProspect(prospect: OutreachProspect) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await enrichProspectWithHunterAction(prospect.id);
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Hunter enrichment failed.");
        return;
      }
      if (!res.data?.found) {
        showToast(`No direct decision-maker email found in Hunter for ${prospect.company}.`);
        return;
      }
      const overrideKey = `${prospect.id}:${prospect.current_step}`;
      setSubjectOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      setBodyOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      showToast(
        `Found ${res.data.contactName} (${res.data.email}) via Hunter!`
      );
      router.refresh();
    });
  }

  function handleRefreshProspectTrigger(prospect: OutreachProspect) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await refreshProspectTriggerAction(prospect.id);
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to refresh trigger.");
        return;
      }
      const overrideKey = `${prospect.id}:${prospect.current_step}`;
      setSubjectOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      setBodyOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      showToast(`Refreshed natural trigger for ${prospect.company}.`);
      router.refresh();
    });
  }

  function handleAttachTrackedReel(prospect: OutreachProspect) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await attachTrackedReelAction({ prospectId: prospect.id });
      setBusyProspectId(null);
      if (!res.ok || !res.data) {
        showToast(res.error || "Failed to generate tracked reel link.");
        return;
      }
      const overrideKey = `${prospect.id}:${prospect.current_step}`;
      setSubjectOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      setBodyOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      showToast(`Tracked reel link ready: ${res.data.url}`);
      router.refresh();
    });
  }

  function handleToggleAutoFollowUp(prospect: OutreachProspect) {
    const nextVal = !prospect.auto_follow_up;
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await toggleAutoFollowUpAction({
        prospectId: prospect.id,
        autoFollowUp: nextVal,
      });
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to update auto follow-up.");
        return;
      }
      showToast(
        `${prospect.company}: Auto follow-up ${nextVal ? "enabled" : "disabled"}.`
      );
      router.refresh();
    });
  }

  function handleSwitchPlaybook(
    prospect: OutreachProspect,
    newPlaybookId: string
  ) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await updateProspectPlaybookAction({
        prospectId: prospect.id,
        playbookId: newPlaybookId || null,
      });
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to switch playbook.");
        return;
      }
      // Clear cached draft overrides for this prospect/step so new playbook merges cleanly
      const overrideKey = `${prospect.id}:${prospect.current_step}`;
      setSubjectOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      setBodyOverrides((prev) => {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      });
      const pbName = playbookMap.get(newPlaybookId)?.name || "selected playbook";
      showToast(`Switched ${prospect.company} to "${pbName}".`);
      router.refresh();
    });
  }

  function handleMarkReplied(prospect: OutreachProspect) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await markProspectRepliedAction(prospect.id);
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to mark replied.");
        return;
      }
      showToast(
        `${prospect.company} marked Replied (auto follow-up turned off).`
      );
      router.refresh();
    });
  }

  function handlePauseClose(prospect: OutreachProspect) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await pauseProspectAction(prospect.id);
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to pause/close prospect.");
        return;
      }
      showToast(
        `${prospect.company} paused & closed (auto follow-up turned off).`
      );
      router.refresh();
    });
  }

  function handleAiRewrite(
    prospect: OutreachProspect,
    step: PlaybookStep,
    overrideKey: string,
    currentSubject: string,
    currentBody: string,
    instructionOverride?: string
  ) {
    const instruction = (
      instructionOverride ??
      aiPrompts[overrideKey] ??
      ""
    ).trim();

    if (!instruction) {
      showToast("Type what you want AI to write (or click a quick tone chip).");
      return;
    }

    setAiWritingKey(overrideKey);
    startTransition(async () => {
      const res = await rewriteTouchWithAiAction({
        company: prospect.company,
        contactName: prospect.contact_name,
        contactRole: prospect.contact_role,
        triggerNote: prospect.trigger_note,
        proofClient: prospect.proof_client,
        notes: prospect.notes,
        channel: step.channel,
        currentSubject,
        currentBody,
        instruction,
      });
      setAiWritingKey(null);

      if (!res.ok || !res.data) {
        showToast(res.error || "AI rewrite failed.");
        return;
      }

      setSubjectOverrides((prev) => ({
        ...prev,
        [overrideKey]: res.data!.subject,
      }));
      setBodyOverrides((prev) => ({
        ...prev,
        [overrideKey]: res.data!.body,
      }));
      showToast(`Draft rewritten with ${res.data.provider === "gemini" ? "Gemini" : "OpenAI"}!`);
    });
  }

  function handleReactivate(prospect: OutreachProspect) {
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await updateProspectStatusAction({
        prospectId: prospect.id,
        status: "active",
        nextTouchAt: new Date().toISOString(),
      });
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to reactivate prospect.");
        return;
      }
      showToast(`${prospect.company} moved back to Due Today.`);
      router.refresh();
    });
  }

  function handleDeleteProspect(prospect: OutreachProspect) {
    if (!window.confirm(`Delete ${prospect.company} and all outreach logs?`)) {
      return;
    }
    setBusyProspectId(prospect.id);
    startTransition(async () => {
      const res = await deleteProspectAction(prospect.id);
      setBusyProspectId(null);
      if (!res.ok) {
        showToast(res.error || "Failed to delete prospect.");
        return;
      }
      showToast(`Deleted ${prospect.company}.`);
      router.refresh();
    });
  }

  return (
    <div>
      {/* Setup / DB Warning Banners */}
      {!configured && (
        <div className="outreach-alert outreach-alert-warn">
          <strong>Supabase environment variables not configured yet.</strong>{" "}
          Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code>SUPABASE_SERVICE_ROLE_KEY</code> to <code>.env.local</code> /
          Vercel Environment Variables, then run the migration in{" "}
          <code>
            supabase/migrations/20261202000000_create_outreach_command_center.sql
          </code>
          .
        </div>
      )}

      {configured && dbError && (
        <div className="outreach-alert outreach-alert-error">
          <strong>Supabase query error:</strong> {dbError}. Make sure you have
          applied{" "}
          <code>
            supabase/migrations/20261202000000_create_outreach_command_center.sql
          </code>
          .
        </div>
      )}

      {configured && !dbError && playbooks.length === 0 && (
        <div
          className="outreach-alert outreach-alert-warn"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <span>
            No outreach playbooks found yet. Seed the default 5-touch{" "}
            <strong>Commercial &amp; Brand Video — San Antonio</strong> playbook
            to start queueing prospects.
          </span>
          <button
            type="button"
            disabled={isPending}
            onClick={handleSeedDefaultPlaybook}
            className="outreach-btn outreach-btn-gold"
          >
            {isPending
              ? "Seeding..."
              : "Seed Default SA Commercial Playbook"}
          </button>
        </div>
      )}

      {/* Daily Outreach Rhythm Checklist (resets daily at midnight CST) */}
      {configured && !dbError && (
        <DailyRhythmChecklist
          playbooks={playbooks}
          prospects={prospects}
          pendingCandidates={pendingCandidates}
          kpis={kpis}
          serverNowIso={serverNowIso}
          onOpenSprint={() => setWorkspaceMode("sprint")}
          onOpenQueue={() => setWorkspaceMode("queue")}
        />
      )}

      {/* Top-Level Mode Switcher: Morning Sprint vs Queue */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div className="outreach-tabs">
          <button
            type="button"
            onClick={() => setWorkspaceMode("sprint")}
            className={`outreach-tab ${
              workspaceMode === "sprint" ? "outreach-tab-active" : ""
            }`}
          >
            Morning Sprint (Fast Mode)
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode("queue")}
            className={`outreach-tab ${
              workspaceMode === "queue" ? "outreach-tab-active" : ""
            }`}
          >
            Queue &amp; Pipeline ({kpis.totalProspects})
          </button>
        </div>

        {!hunterConfigured && (
          <span style={{ fontSize: 12, color: "#f3dc98" }}>
            Add <code>HUNTER_API_KEY</code> in Vercel to enable 1-click Hunter enrichment.
          </span>
        )}
      </div>

      {/* Daily Send Cap Meter */}
      <section className="outreach-cap-bar" aria-label="Daily Send Cap">
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span className="outreach-eyebrow" style={{ margin: 0 }}>
            Resend Daily Guardrail
          </span>
          <strong style={{ fontSize: 14, color: "#ffffff" }}>
            Sent Today: {kpis.sentTodayCount} / {kpis.dailySendCap} (CST)
          </strong>
          <span
            className={`outreach-badge ${
              kpis.sentTodayCount >= kpis.dailySendCap
                ? "outreach-badge-red"
                : kpis.sentTodayCount >= Math.floor(kpis.dailySendCap * 0.8)
                ? "outreach-badge-gold"
                : "outreach-badge-green"
            }`}
          >
            {kpis.sentTodayCount >= kpis.dailySendCap
              ? "Cap Reached"
              : `${kpis.dailySendCap - kpis.sentTodayCount} remaining`}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="outreach-cap-track" aria-hidden="true">
            <div
              className="outreach-cap-fill"
              style={{
                width: `${Math.min(
                  100,
                  Math.round(
                    (kpis.sentTodayCount / Math.max(1, kpis.dailySendCap)) * 100
                  )
                )}%`,
                background:
                  kpis.sentTodayCount >= kpis.dailySendCap
                    ? "#ef4444"
                    : kpis.sentTodayCount >= Math.floor(kpis.dailySendCap * 0.8)
                    ? "#d6b65c"
                    : "#22c55e",
              }}
            />
          </div>
          <span style={{ fontSize: 11, color: "#9e9ea9" }}>
            Step 1 plain-text · Step 3+ studio signature · Cron Mon–Fri 8:30 AM CST
          </span>
        </div>
      </section>

      {workspaceMode === "sprint" && (
        <MorningSprintView
          playbooks={playbooks}
          prospects={prospects}
          pendingCandidates={pendingCandidates}
          kpis={kpis}
          serverNowIso={serverNowIso}
          onToast={showToast}
        />
      )}

      {workspaceMode === "queue" && (
        <>
          {/* Reply Safety Guardrail Banner */}
          {prospects.some((p) => p.status === "active" && p.auto_follow_up) && (
            <div className="outreach-alert outreach-alert-warn">
              <strong>Auto Follow-Up Safety Reminder:</strong> One or more active
              prospects have automated follow-ups turned ON. As soon as someone
              replies in Gmail, click <strong>Mark Replied</strong> on their row
              so they never receive an automated follow-up.
            </div>
          )}

          {/* 1. Top KPI Bar */}
      <section className="outreach-kpi-grid" aria-label="Outreach KPIs">
        <div className="outreach-kpi-card">
          <p className="outreach-kpi-label">Active Prospects</p>
          <p className="outreach-kpi-value">{kpis.activeCount}</p>
          <p className="outreach-kpi-sub">{kpis.totalProspects} total tracked</p>
        </div>
        <div
          className={`outreach-kpi-card ${
            kpis.dueTodayCount > 0 ? "outreach-kpi-card-highlight" : ""
          }`}
        >
          <p className="outreach-kpi-label">Due Today</p>
          <p
            className="outreach-kpi-value"
            style={{
              color: kpis.dueTodayCount > 0 ? "#c9a84c" : "#f5f5f5",
            }}
          >
            {kpis.dueTodayCount}
          </p>
          <p className="outreach-kpi-sub">Ready for execution</p>
        </div>
        <div className="outreach-kpi-card">
          <p className="outreach-kpi-label">Reply Rate</p>
          <p className="outreach-kpi-value">{kpis.replyRatePct}%</p>
          <p className="outreach-kpi-sub">Replied + Soft-No + Booked</p>
        </div>
        <div className="outreach-kpi-card">
          <p className="outreach-kpi-label">Soft-No Nurture</p>
          <p className="outreach-kpi-value">{kpis.softNoCount}</p>
          <p className="outreach-kpi-sub">90-day follow-up bench</p>
        </div>
        <div className="outreach-kpi-card">
          <p className="outreach-kpi-label">Calls Booked</p>
          <p className="outreach-kpi-value" style={{ color: "#86efac" }}>
            {kpis.bookedCount}
          </p>
          <p className="outreach-kpi-sub">12-min screen shares</p>
        </div>
      </section>

      {/* 2. Quick-Add Prospect Form */}
      <section className="outreach-panel" aria-label="Quick-Add Prospect">
        <div className="outreach-panel-header">
          <div>
            <p className="outreach-eyebrow">Add a Prospect</p>
            <h2 className="outreach-section-title">Quick-Add Prospect</h2>
          </div>
          <Link
            href="/admin/outreach/playbooks"
            className="outreach-btn outreach-btn-sm"
          >
            Manage Playbooks ({playbooks.length})
          </Link>
        </div>

        {formError && (
          <div className="outreach-alert outreach-alert-error">{formError}</div>
        )}

        <form onSubmit={handleQuickAdd}>
          <div className="outreach-form-grid">
            <div className="outreach-field">
              <label className="outreach-label" htmlFor="qa-company">
                Company *
              </label>
              <input
                id="qa-company"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Alamo Commercial Builders"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="qa-contact">
                Contact Name *
              </label>
              <input
                id="qa-contact"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g. Jordan Reyes"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="qa-role">
                Contact Role
              </label>
              <input
                id="qa-role"
                value={contactRole}
                onChange={(e) => setContactRole(e.target.value)}
                placeholder="e.g. VP Marketing / Owner"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="qa-email">
                Email *
              </label>
              <input
                id="qa-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan@company.com"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="qa-linkedin">
                LinkedIn URL
              </label>
              <input
                id="qa-linkedin"
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/..."
                className="outreach-input"
              />
            </div>

            <div className="outreach-field outreach-field-span-2">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <label className="outreach-label" htmlFor="qa-trigger">
                  Personalization Note (Optional)
                </label>
                <button
                  type="button"
                  disabled={researchingNote || isPending || !company.trim()}
                  onClick={handleResearchNoteWithAi}
                  className="outreach-btn outreach-btn-gold outreach-btn-sm"
                  style={{ padding: "3px 9px", fontSize: 11 }}
                >
                  {researchingNote ? "Searching..." : "Find with AI"}
                </button>
              </div>
              <input
                id="qa-trigger"
                value={triggerNote}
                onChange={(e) => setTriggerNote(e.target.value)}
                placeholder="Optional: e.g. your new Boerne location, recent project, or upcoming gala"
                className="outreach-input"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="qa-subject-topic">
                Subject Topic (First Email)
              </label>
              <input
                id="qa-subject-topic"
                value={subjectTopic}
                onChange={(e) => setSubjectTopic(e.target.value)}
                placeholder="e.g. carport projects, spring gala"
                className="outreach-input"
              />
              <p style={{ fontSize: 11, color: "#8a8a8a", marginTop: 4 }}>
                Subject reads: {(company.trim() || "Company")}
                {/s$/i.test(company.trim()) ? "'" : "'s"}{" "}
                {subjectTopic.trim() || "projects"}
              </p>
            </div>

            <div className="outreach-field outreach-field-span-2">
              <label className="outreach-label" htmlFor="qa-opening-line">
                Opening Line (First Email)
              </label>
              <textarea
                id="qa-opening-line"
                value={openingLine}
                onChange={(e) => setOpeningLine(e.target.value)}
                rows={2}
                placeholder="e.g. Your carport installs look great in photos, but photos don't show a buyer how your crew works on site, and that's usually what wins the quote."
                className="outreach-textarea"
              />
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="qa-proof">
                Local Proof Client
              </label>
              <select
                id="qa-proof"
                value={proofClientPreset}
                onChange={(e) => setProofClientPreset(e.target.value)}
                className="outreach-select"
              >
                {PROOF_CLIENT_PRESETS.map((client) => (
                  <option key={client} value={client}>
                    {client}
                  </option>
                ))}
                <option value="__custom__">Custom Proof Client...</option>
              </select>
              {proofClientPreset === "__custom__" && (
                <input
                  value={customProofClient}
                  onChange={(e) => setCustomProofClient(e.target.value)}
                  placeholder="Enter local proof client"
                  className="outreach-input"
                  style={{ marginTop: 6 }}
                />
              )}
            </div>

            <div className="outreach-field outreach-field-span-2">
              <label className="outreach-label" htmlFor="qa-playbook">
                Playbook
              </label>
              <select
                id="qa-playbook"
                value={playbookId || playbooks[0]?.id || ""}
                onChange={(e) => setPlaybookId(e.target.value)}
                className="outreach-select"
              >
                {playbooks.length === 0 ? (
                  <option value="">No playbooks seeded yet</option>
                ) : (
                  playbooks.map((pb) => (
                    <option key={pb.id} value={pb.id}>
                      {pb.name} ({pb.steps.length} steps · {pb.vertical})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div
              className="outreach-field outreach-field-span-2"
              style={{ justifyContent: "flex-end" }}
            >
              <button
                type="submit"
                disabled={isPending || !configured}
                className="outreach-btn outreach-btn-primary"
                style={{ height: 38 }}
              >
                {isPending
                  ? "Adding..."
                  : "+ Add Prospect to Due Today Queue"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* 3. "Due Today" Execution Queue & Pipeline */}
      <section className="outreach-panel" aria-label="Execution Queue">
        <div className="outreach-panel-header">
          <div>
            <p className="outreach-eyebrow">Daily Execution Queue</p>
            <h2 className="outreach-section-title">
              {activeTab === "due_today"
                ? `Due Today (${tabCounts.due})`
                : activeTab === "upcoming"
                ? `Upcoming Active (${tabCounts.upcoming})`
                : activeTab === "replied_booked"
                ? `Replied & Booked (${tabCounts.repliedBooked})`
                : activeTab === "soft_no"
                ? `Soft-No 90-Day Nurture (${tabCounts.softNo})`
                : `All Prospects (${tabCounts.all})`}
            </h2>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, contact, trigger..."
              className="outreach-input"
              style={{ width: 240 }}
            />
          </div>
        </div>

        <div className="outreach-tabs" style={{ marginBottom: 16 }}>
          <button
            type="button"
            onClick={() => setActiveTab("due_today")}
            className={`outreach-tab ${
              activeTab === "due_today" ? "outreach-tab-active" : ""
            }`}
          >
            Due Today ({tabCounts.due})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("upcoming")}
            className={`outreach-tab ${
              activeTab === "upcoming" ? "outreach-tab-active" : ""
            }`}
          >
            Upcoming ({tabCounts.upcoming})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("replied_booked")}
            className={`outreach-tab ${
              activeTab === "replied_booked" ? "outreach-tab-active" : ""
            }`}
          >
            Replied / Booked ({tabCounts.repliedBooked})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("soft_no")}
            className={`outreach-tab ${
              activeTab === "soft_no" ? "outreach-tab-active" : ""
            }`}
          >
            Soft-No Nurture ({tabCounts.softNo})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("all")}
            className={`outreach-tab ${
              activeTab === "all" ? "outreach-tab-active" : ""
            }`}
          >
            All ({tabCounts.all})
          </button>
        </div>

        {filteredProspects.length === 0 ? (
          <div
            style={{
              padding: "36px 16px",
              textAlign: "center",
              color: "#888888",
              border: "1px dashed #262626",
              fontSize: 13,
            }}
          >
            {activeTab === "due_today"
              ? "Queue clear! No active prospects are due right now. Add a new prospect above or check Upcoming."
              : "No prospects match this filter."}
          </div>
        ) : (
          <div className="outreach-queue-list">
            {filteredProspects.map((prospect) => {
              const playbook = prospect.playbook_id
                ? playbookMap.get(prospect.playbook_id)
                : playbooks[0];
              const { step, totalSteps } = getStepForProspect(
                prospect,
                playbook
              );
              const isExpanded = expandedId === prospect.id;
              const isBusy = busyProspectId === prospect.id;

              const defaultSubject = step
                ? interpolateTemplate(step.subject_template, prospect)
                : "";
              const defaultBody = step
                ? interpolateTemplate(step.body_template, prospect)
                : "";
              const overrideKey = `${prospect.id}:${prospect.current_step}`;
              const renderedSubject =
                subjectOverrides[overrideKey] ?? defaultSubject;
              const renderedBody = bodyOverrides[overrideKey] ?? defaultBody;
              const latestLog = prospect.logs?.[0] ?? null;
              const deliveryBadge = getDeliveryBadgeMeta(
                latestLog?.delivery_status
              );
              const isUnsubscribed = Boolean(prospect.unsubscribed_at);
              const canAutoFollowUp =
                prospect.status === "active" && !isUnsubscribed;
              const atDailyCap = kpis.sentTodayCount >= kpis.dailySendCap;
              const genericInbox =
                Boolean(prospect.is_generic_email) ||
                isGenericEmail(prospect.email);
              const includeSignature =
                signatureOverrides[overrideKey] ??
                (step ? step.step_number >= 3 : false);

              return (
                <div
                  key={prospect.id}
                  className={`outreach-row ${
                    isExpanded ? "outreach-row-expanded" : ""
                  }`}
                >
                  <div
                    className="outreach-row-summary"
                    onClick={() =>
                      setExpandedId(isExpanded ? null : prospect.id)
                    }
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 15, color: "#ffffff" }}>
                          {prospect.company}
                        </strong>
                        <span style={{ fontSize: 13, color: "#cccccc" }}>
                          — {prospect.contact_name}
                          {prospect.contact_role
                            ? ` (${prospect.contact_role})`
                            : ""}
                        </span>

                        {step && prospect.status === "active" && (
                          <span className="outreach-badge outreach-badge-gold">
                            Step {step.step_number}/{totalSteps} ·{" "}
                            {formatChannelLabel(step.channel)}
                          </span>
                        )}

                        {prospect.status === "booked" && (
                          <span className="outreach-badge outreach-badge-green">
                            Booked
                          </span>
                        )}
                        {prospect.status === "replied" && (
                          <span className="outreach-badge outreach-badge-gold">
                            Replied
                          </span>
                        )}
                        {prospect.status === "soft_no" && (
                          <span className="outreach-badge outreach-badge-red">
                            Soft-No Nurture
                          </span>
                        )}
                        {prospect.status === "closed" && (
                          <span className="outreach-badge">Closed</span>
                        )}
                        {isUnsubscribed && (
                          <span className="outreach-badge outreach-badge-red">
                            Unsubscribed
                          </span>
                        )}
                        {deliveryBadge && (
                          <span className={deliveryBadge.className}>
                            {deliveryBadge.label}
                          </span>
                        )}
                        {genericInbox && (
                          <span className="outreach-badge outreach-badge-gold">
                            Generic Inbox
                          </span>
                        )}
                        {(prospect.reel_view_count || 0) > 0 && (
                          <span className="outreach-badge outreach-badge-purple">
                            Watched {prospect.reel_view_count}x
                            {prospect.reel_last_viewed_at
                              ? ` · ${formatRelativeTime(
                                  prospect.reel_last_viewed_at,
                                  serverNowIso
                                )}`
                              : ""}
                          </span>
                        )}
                        {prospect.reply_tag && (
                          <span className="outreach-badge">
                            Tag: {prospect.reply_tag.replace(/_/g, " ")}
                          </span>
                        )}
                      </div>

                      <p
                        style={{
                          fontSize: 12,
                          color: "#999999",
                          marginTop: 4,
                        }}
                      >
                        <span className="outreach-mono">{prospect.email}</span>
                        {" · "}Proof:{" "}
                        <strong style={{ color: "#d4d4d4" }}>
                          {prospect.proof_client}
                        </strong>
                        {" · "}Next touch:{" "}
                        <strong style={{ color: "#d4d4d4" }}>
                          {formatShortDate(prospect.next_touch_at)}
                        </strong>
                      </p>

                      {prospect.trigger_note && (
                        <p
                          style={{
                            fontSize: 12,
                            color: "#c9a84c",
                            marginTop: 3,
                          }}
                        >
                          Note: {prospect.trigger_note}
                        </p>
                      )}
                      {(prospect.subject_topic || prospect.opening_line) && (
                        <p
                          style={{
                            fontSize: 12,
                            color: "#a3a3a3",
                            marginTop: 3,
                          }}
                        >
                          {prospect.subject_topic
                            ? `Subject topic: ${prospect.subject_topic}`
                            : ""}
                          {prospect.subject_topic && prospect.opening_line
                            ? " · "
                            : ""}
                          {prospect.opening_line
                            ? `Opening: ${prospect.opening_line}`
                            : ""}
                        </p>
                      )}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 6,
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(prospect.auto_follow_up)}
                        disabled={isBusy || isPending || !canAutoFollowUp}
                        onClick={() => handleToggleAutoFollowUp(prospect)}
                        title={
                          canAutoFollowUp
                            ? "Toggle automated weekday follow-up emails"
                            : "Only available on active, subscribed prospects"
                        }
                        className={`outreach-toggle-label ${
                          !canAutoFollowUp ? "outreach-toggle-label-disabled" : ""
                        }`}
                      >
                        <span
                          className={`outreach-toggle-switch ${
                            prospect.auto_follow_up
                              ? "outreach-toggle-switch-on"
                              : ""
                          }`}
                        >
                          <span className="outreach-toggle-knob" />
                        </span>
                        <span>Auto Follow-Up</span>
                      </button>

                      {genericInbox && prospect.status === "active" && (
                        <button
                          type="button"
                          disabled={isBusy || isPending}
                          onClick={() => handleEnrichProspect(prospect)}
                          className="outreach-btn outreach-btn-sm"
                          style={{
                            borderColor: "rgba(214, 182, 92, 0.45)",
                            color: "#e4c670",
                          }}
                        >
                          Find Direct Email
                        </button>
                      )}

                      {prospect.status === "active" && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy || isPending}
                            onClick={() => handleMarkReplied(prospect)}
                            className="outreach-btn outreach-btn-sm"
                            style={{
                              borderColor: "rgba(74, 222, 128, 0.35)",
                              color: "#86efac",
                            }}
                          >
                            Mark Replied
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || isPending}
                            onClick={() => handlePauseClose(prospect)}
                            className="outreach-btn outreach-btn-sm"
                          >
                            Pause / Close
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : prospect.id)
                        }
                        className="outreach-btn outreach-btn-sm"
                      >
                        {isExpanded ? "Collapse" : "Open Script"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrawerProspect(prospect)}
                        className="outreach-btn outreach-btn-gold outreach-btn-sm"
                      >
                        Log Reply / Objection
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="outreach-row-body">
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                          marginBottom: 12,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 10,
                            fontSize: 12,
                            color: "#999999",
                          }}
                        >
                          <label
                            htmlFor={`pb-switch-${prospect.id}`}
                            style={{ color: "#999999", fontWeight: 600 }}
                          >
                            Playbook:
                          </label>
                          <select
                            id={`pb-switch-${prospect.id}`}
                            value={prospect.playbook_id || playbooks[0]?.id || ""}
                            disabled={isBusy || isPending || playbooks.length === 0}
                            onChange={(e) =>
                              handleSwitchPlaybook(prospect, e.target.value)
                            }
                            className="outreach-select"
                            style={{
                              width: "auto",
                              minWidth: 240,
                              padding: "5px 10px",
                              fontSize: 12,
                            }}
                          >
                            {playbooks.map((pb) => (
                              <option key={pb.id} value={pb.id}>
                                {pb.name} ({pb.steps.length} steps)
                              </option>
                            ))}
                          </select>
                          {step && (
                            <span>
                              {step.label} (Day {step.day_offset})
                            </span>
                          )}
                          {prospect.linkedin_url && (
                            <>
                              {" · "}
                              <a
                                href={prospect.linkedin_url}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  color: "#c9a84c",
                                  textDecoration: "underline",
                                }}
                              >
                                Open LinkedIn Profile ↗
                              </a>
                            </>
                          )}
                        </div>

                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          <button
                            type="button"
                            disabled={isBusy || isPending}
                            onClick={() => handleRefreshProspectTrigger(prospect)}
                            className="outreach-btn outreach-btn-sm"
                          >
                            Refresh Trigger
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || isPending}
                            onClick={() => handleAttachTrackedReel(prospect)}
                            className="outreach-btn outreach-btn-sm"
                          >
                            {prospect.tracked_reel_slug
                              ? "Tracked Reel ✓"
                              : "Attach Tracked Reel"}
                          </button>
                          {prospect.status !== "active" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReactivate(prospect)}
                              className="outreach-btn outreach-btn-sm"
                            >
                              Move Back to Due Today
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteProspect(prospect)}
                            className="outreach-btn outreach-btn-danger outreach-btn-sm"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {step ? (
                        <div className="outreach-preview-box">
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              marginBottom: 10,
                            }}
                          >
                            <span className="outreach-eyebrow">
                              Interpolated Touch #{step.step_number} —{" "}
                              {formatChannelLabel(step.channel)}
                            </span>

                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 6,
                              }}
                            >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyText(renderedSubject, "Subject")
                                  }
                                  className="outreach-btn outreach-btn-sm"
                                >
                                  Copy Subject
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyText(renderedBody, "Body")
                                  }
                                  className="outreach-btn outreach-btn-gold outreach-btn-sm"
                                >
                                  Copy Body
                                </button>
                                {prospect.status === "active" &&
                                  !isUnsubscribed &&
                                  step.channel.startsWith("email") && (
                                    <>
                                      <label
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: 5,
                                          fontSize: 11,
                                          color: "#cfcfd8",
                                          padding: "0 6px",
                                          cursor: "pointer",
                                        }}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={includeSignature}
                                          onChange={(e) =>
                                            setSignatureOverrides((prev) => ({
                                              ...prev,
                                              [overrideKey]: e.target.checked,
                                            }))
                                          }
                                        />
                                        Include Studio Signature
                                      </label>
                                      {atDailyCap && (
                                        <label
                                          style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 5,
                                            fontSize: 11,
                                            color: "#fca5a5",
                                            padding: "0 6px",
                                            cursor: "pointer",
                                          }}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={Boolean(
                                              overrideCapByProspect[prospect.id]
                                            )}
                                            onChange={(e) =>
                                              setOverrideCapByProspect(
                                                (prev) => ({
                                                  ...prev,
                                                  [prospect.id]:
                                                    e.target.checked,
                                                })
                                              )
                                            }
                                          />
                                          Override 15/day cap
                                        </label>
                                      )}
                                      <button
                                        type="button"
                                        disabled={
                                          sendingEmailId === prospect.id ||
                                          isBusy ||
                                          isPending ||
                                          (atDailyCap &&
                                            !overrideCapByProspect[prospect.id])
                                        }
                                        onClick={() =>
                                          handleSendEmailNow(
                                            prospect,
                                            step,
                                            renderedSubject,
                                            renderedBody,
                                            includeSignature
                                          )
                                        }
                                        className="outreach-btn outreach-btn-primary outreach-btn-sm"
                                      >
                                        {sendingEmailId === prospect.id
                                          ? "Sending..."
                                          : "Send via Resend"}
                                      </button>
                                    </>
                                  )}
                                {genericInbox && prospect.status === "active" && (
                        <button
                          type="button"
                          disabled={isBusy || isPending}
                          onClick={() => handleEnrichProspect(prospect)}
                          className="outreach-btn outreach-btn-sm"
                          style={{
                            borderColor: "rgba(214, 182, 92, 0.45)",
                            color: "#e4c670",
                          }}
                        >
                          Find Direct Email
                        </button>
                      )}

                      {prospect.status === "active" && (
                                  <button
                                    type="button"
                                    disabled={
                                      isBusy ||
                                      sendingEmailId === prospect.id ||
                                      isPending
                                    }
                                    onClick={() =>
                                      handleMarkSent(
                                        prospect,
                                        step,
                                        renderedSubject,
                                        renderedBody
                                      )
                                    }
                                    className="outreach-btn outreach-btn-sm"
                                  >
                                    {isBusy
                                      ? "Logging..."
                                      : step.step_number >= totalSteps
                                      ? "Mark Final Sent (Close)"
                                      : "Mark Sent Manually"}
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* AI Email Writer / Rewrite Assistant */}
                            <div
                              style={{
                                background: "#121212",
                                border: "1px solid #262626",
                                padding: "12px 14px",
                                marginBottom: 14,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 8,
                                  marginBottom: 8,
                                }}
                              >
                                <span
                                  className="outreach-label"
                                  style={{ color: "#c9a84c" }}
                                >
                                  AI Email Writer (Tell AI how to write or rewrite this)
                                </span>
                                <div
                                  style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    gap: 6,
                                  }}
                                >
                                  {[
                                    {
                                      label: "Warm & Less Salesy",
                                      prompt:
                                        "Rewrite this to sound genuinely warm, neighborly, and zero-salesy. No em dashes. Just a friendly San Antonio business owner saying hi and offering to share a quick video idea if they ever want one.",
                                    },
                                    {
                                      label: "Short & Casual (3 Lines)",
                                      prompt:
                                        "Make this ultra-short (3 sentences max), casual, conversational, and low-pressure. No em dashes and no marketing jargon at all.",
                                    },
                                    {
                                      label: "Soft Local Intro",
                                      prompt:
                                        "Write a soft local introduction from Ruben at Media Bar Productions in San Antonio. No em dashes. Keep it simple and mention we would love to be on their radar whenever they next need video.",
                                    },
                                    {
                                      label: "Free Video Idea",
                                      prompt:
                                        "Keep it friendly and helpful, no em dashes. Offer to send over a quick video concept tailored to their business, no strings attached and no meeting required.",
                                    },
                                  ].map((chip) => (
                                    <button
                                      key={chip.label}
                                      type="button"
                                      disabled={aiWritingKey === overrideKey}
                                      onClick={() => {
                                        setAiPrompts((prev) => ({
                                          ...prev,
                                          [overrideKey]: chip.prompt,
                                        }));
                                        handleAiRewrite(
                                          prospect,
                                          step,
                                          overrideKey,
                                          renderedSubject,
                                          renderedBody,
                                          chip.prompt
                                        );
                                      }}
                                      className="outreach-btn outreach-btn-sm"
                                      style={{ fontSize: 10, padding: "4px 8px" }}
                                    >
                                      {chip.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  gap: 8,
                                }}
                              >
                                <input
                                  value={aiPrompts[overrideKey] || ""}
                                  onChange={(e) =>
                                    setAiPrompts((prev) => ({
                                      ...prev,
                                      [overrideKey]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleAiRewrite(
                                        prospect,
                                        step,
                                        overrideKey,
                                        renderedSubject,
                                        renderedBody
                                      );
                                    }
                                  }}
                                  placeholder="e.g. Make it super chill and friendly, compliment their solar reviews, no pitch — just introduce myself as a San Antonio neighbor..."
                                  className="outreach-input"
                                  style={{ flex: 1, minWidth: 240 }}
                                />
                                <button
                                  type="button"
                                  disabled={aiWritingKey === overrideKey}
                                  onClick={() =>
                                    handleAiRewrite(
                                      prospect,
                                      step,
                                      overrideKey,
                                      renderedSubject,
                                      renderedBody
                                    )
                                  }
                                  className="outreach-btn outreach-btn-gold outreach-btn-sm"
                                >
                                  {aiWritingKey === overrideKey
                                    ? "Writing..."
                                    : "Write with AI"}
                                </button>
                              </div>
                            </div>

                          <div
                            className="outreach-field"
                            style={{ marginBottom: 10 }}
                          >
                            <label className="outreach-label">Subject</label>
                            <input
                              value={renderedSubject}
                              onChange={(e) =>
                                setSubjectOverrides((prev) => ({
                                  ...prev,
                                  [overrideKey]: e.target.value,
                                }))
                              }
                              className="outreach-input outreach-mono"
                            />
                          </div>

                          <div className="outreach-field">
                            <label className="outreach-label">Body</label>
                            <textarea
                              rows={Math.max(14, renderedBody.split("\n").length + 3)}
                              value={renderedBody}
                              onChange={(e) =>
                                setBodyOverrides((prev) => ({
                                  ...prev,
                                  [overrideKey]: e.target.value,
                                }))
                              }
                              className="outreach-textarea"
                              style={{
                                minHeight: 320,
                                padding: "14px 16px",
                                fontSize: 14,
                                lineHeight: 1.65,
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <p style={{ fontSize: 13, color: "#999999" }}>
                          No playbook steps found for this prospect. Seed or
                          assign a playbook in{" "}
                          <Link
                            href="/admin/outreach/playbooks"
                            style={{ color: "#c9a84c", textDecoration: "underline" }}
                          >
                            Playbooks
                          </Link>
                          .
                        </p>
                      )}

                      {prospect.notes && (
                        <div
                          style={{
                            marginTop: 12,
                            padding: "10px 12px",
                            background: "#161616",
                            borderLeft: "3px solid #c9a84c",
                            fontSize: 12,
                            color: "#d4d4d4",
                          }}
                        >
                          <strong style={{ color: "#c9a84c" }}>Notes:</strong>{" "}
                          {prospect.notes}
                        </div>
                      )}

                      {prospect.logs && prospect.logs.length > 0 && (
                        <div style={{ marginTop: 14 }}>
                          <p
                            className="outreach-label"
                            style={{ marginBottom: 6 }}
                          >
                            Sent Touch History ({prospect.logs.length})
                          </p>
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                            }}
                          >
                            {prospect.logs.map((log) => {
                              const logBadge = getDeliveryBadgeMeta(
                                log.delivery_status
                              );
                              return (
                                <div
                                  key={log.id}
                                  style={{
                                    padding: "8px 10px",
                                    background: "#0a0a0a",
                                    border: "1px solid #222222",
                                    fontSize: 12,
                                    display: "flex",
                                    flexWrap: "wrap",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    gap: 8,
                                  }}
                                >
                                  <span style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                                    <strong style={{ color: "#c9a84c" }}>
                                      Step {log.step_number}
                                    </strong>
                                    <span>({formatChannelLabel(log.channel)}) —</span>
                                    <span className="outreach-mono">
                                      {log.rendered_subject || "Direct message"}
                                    </span>
                                    {logBadge && (
                                      <span className={logBadge.className}>
                                        {logBadge.label}
                                      </span>
                                    )}
                                    {log.error_message && (
                                      <span style={{ color: "#fca5a5" }}>
                                        · {log.error_message}
                                      </span>
                                    )}
                                  </span>
                                  <span style={{ color: "#777777" }}>
                                    {formatShortDate(log.sent_at)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
        </>
      )}

      {/* Slide-Over Reply & Soft-No Pivot Drawer */}
      <ReplyPivotDrawer
        key={drawerProspect?.id || "closed"}
        prospect={drawerProspect}
        onClose={() => setDrawerProspect(null)}
        onToast={showToast}
      />

      {/* Toast Confirmation */}
      {toast && (
        <div className="outreach-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
