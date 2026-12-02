"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { logReplyPivotAction } from "@/app/admin/outreach/actions";
import {
  addDaysIsoDate,
  interpolateTemplate,
  REPLY_PIVOT_TEMPLATES,
} from "@/lib/outreach/templates";
import type {
  OutreachProspect,
  ProspectStatus,
  ReplyTag,
} from "@/lib/outreach/types";

interface ReplyPivotDrawerProps {
  prospect: OutreachProspect | null;
  onClose: () => void;
  onToast: (message: string) => void;
}

export function ReplyPivotDrawer({
  prospect,
  onClose,
  onToast,
}: ReplyPivotDrawerProps) {
  const router = useRouter();
  const [selectedTag, setSelectedTag] = useState<ReplyTag>(
    prospect?.reply_tag || "interested"
  );
  const initialConfig =
    REPLY_PIVOT_TEMPLATES.find((t) => t.tag === (prospect?.reply_tag || "interested")) ||
    REPLY_PIVOT_TEMPLATES[0];

  const [status, setStatus] = useState<ProspectStatus>(
    initialConfig.defaultStatus
  );
  const [nurtureDate, setNurtureDate] = useState<string>(
    initialConfig.suggest90DayNurture ? addDaysIsoDate(90) : ""
  );
  const [notes, setNotes] = useState<string>(prospect?.notes || "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!prospect) return null;

  const activeConfig =
    REPLY_PIVOT_TEMPLATES.find((t) => t.tag === selectedTag) ||
    REPLY_PIVOT_TEMPLATES[0];

  const renderedSubject = interpolateTemplate(
    activeConfig.subjectTemplate,
    prospect
  );
  const renderedBody = interpolateTemplate(
    activeConfig.bodyTemplate,
    prospect
  );

  function handleSelectTag(tag: ReplyTag) {
    setSelectedTag(tag);
    const cfg = REPLY_PIVOT_TEMPLATES.find((t) => t.tag === tag);
    if (cfg) {
      setStatus(cfg.defaultStatus);
      setNurtureDate(cfg.suggest90DayNurture ? addDaysIsoDate(90) : "");
    }
  }

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied to clipboard.`);
    } catch {
      onToast(`Unable to copy ${label.toLowerCase()} automatically.`);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!prospect) return;
    setError(null);

    startTransition(async () => {
      const res = await logReplyPivotAction({
        prospectId: prospect.id,
        replyTag: selectedTag,
        status,
        notes,
        nurtureDate: nurtureDate || null,
      });

      if (!res.ok) {
        setError(res.error || "Failed to log reply.");
        return;
      }

      onToast(
        `Logged "${activeConfig.label}" for ${prospect.company}${
          nurtureDate ? ` (nurture set for ${nurtureDate})` : ""
        }.`
      );
      router.refresh();
      onClose();
    });
  }

  return (
    <div
      className="outreach-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Log Reply or Objection"
      onClick={onClose}
    >
      <div className="outreach-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="outreach-drawer-header">
          <div>
            <p className="outreach-eyebrow">Reply &amp; Soft-No Pivot</p>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>
              {prospect.company}
            </h2>
            <p style={{ fontSize: 12, color: "#999999", marginTop: 2 }}>
              {prospect.contact_name}
              {prospect.contact_role ? ` · ${prospect.contact_role}` : ""} ·{" "}
              <span className="outreach-mono">{prospect.email}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="outreach-btn outreach-btn-sm"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSave} className="outreach-drawer-content">
          {error && (
            <div className="outreach-alert outreach-alert-error" style={{ marginBottom: 0 }}>
              {error}
            </div>
          )}

          <div>
            <p className="outreach-label" style={{ marginBottom: 8 }}>
              1. Select Reply / Objection Tag
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {REPLY_PIVOT_TEMPLATES.map((item) => {
                const active = item.tag === selectedTag;
                return (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => handleSelectTag(item.tag)}
                    className={`outreach-tab ${
                      active ? "outreach-tab-active" : ""
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <p style={{ fontSize: 12, color: "#888888", marginTop: 6 }}>
              {activeConfig.shortDesc}
            </p>
          </div>

          <div className="outreach-preview-box" style={{ marginTop: 0 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                marginBottom: 10,
              }}
            >
              <span className="outreach-eyebrow">
                Auto-Filled Rebuttal Template
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => handleCopy(renderedSubject, "Rebuttal subject")}
                  className="outreach-btn outreach-btn-sm"
                >
                  Copy Subject
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(renderedBody, "Rebuttal body")}
                  className="outreach-btn outreach-btn-gold outreach-btn-sm"
                >
                  Copy Rebuttal
                </button>
              </div>
            </div>

            <p style={{ fontSize: 12, color: "#999999", marginBottom: 8 }}>
              <strong style={{ color: "#f5f5f5" }}>Subject:</strong>{" "}
              <span className="outreach-mono">{renderedSubject}</span>
            </p>

            <pre
              style={{
                whiteSpace: "pre-wrap",
                fontFamily: "inherit",
                fontSize: 13,
                lineHeight: 1.55,
                color: "#e2e2e2",
                background: "#111111",
                border: "1px solid #222222",
                padding: 12,
              }}
            >
              {renderedBody}
            </pre>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 12,
            }}
          >
            <div className="outreach-field">
              <label className="outreach-label" htmlFor="pivot-status">
                Prospect Status
              </label>
              <select
                id="pivot-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProspectStatus)}
                className="outreach-select"
              >
                <option value="booked">Booked (Call Scheduled)</option>
                <option value="replied">Replied (In Conversation)</option>
                <option value="soft_no">Soft-No (90-Day Nurture)</option>
                <option value="active">Active (Keep in Cadence)</option>
                <option value="closed">Closed</option>
              </select>
            </div>

            <div className="outreach-field">
              <label className="outreach-label" htmlFor="pivot-nurture">
                Nurture Reminder Date
              </label>
              <input
                id="pivot-nurture"
                type="date"
                value={nurtureDate}
                onChange={(e) => setNurtureDate(e.target.value)}
                className="outreach-input"
              />
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              onClick={() => setNurtureDate(addDaysIsoDate(90))}
              className="outreach-btn outreach-btn-sm"
            >
              Set +90 Days
            </button>
            <button
              type="button"
              onClick={() => setNurtureDate(addDaysIsoDate(60))}
              className="outreach-btn outreach-btn-sm"
            >
              +60 Days
            </button>
            <button
              type="button"
              onClick={() => setNurtureDate(addDaysIsoDate(30))}
              className="outreach-btn outreach-btn-sm"
            >
              +30 Days
            </button>
            {nurtureDate && (
              <button
                type="button"
                onClick={() => setNurtureDate("")}
                className="outreach-btn outreach-btn-sm"
              >
                Clear Date
              </button>
            )}
          </div>

          <div className="outreach-field">
            <label className="outreach-label" htmlFor="pivot-notes">
              Reply Notes / Context
            </label>
            <textarea
              id="pivot-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Paste key details from their reply, referred contact, or next-quarter budget timing..."
              className="outreach-textarea"
            />
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
              paddingTop: 8,
              borderTop: "1px solid #262626",
            }}
          >
            <button
              type="button"
              onClick={onClose}
              className="outreach-btn"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="outreach-btn outreach-btn-primary"
            >
              {isPending ? "Saving..." : "Save Reply & Update Prospect"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
