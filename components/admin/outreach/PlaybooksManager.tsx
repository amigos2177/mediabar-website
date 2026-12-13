"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createPlaybookAction,
  deletePlaybookAction,
  duplicatePlaybookAction,
  seedDefaultPlaybookAction,
  updatePlaybookAction,
} from "@/app/admin/outreach/actions";
import {
  CHANNEL_OPTIONS,
  DEFAULT_SA_COMMERCIAL_PLAYBOOK,
  PROOF_CLIENT_PRESETS,
  sortPlaybookSteps,
} from "@/lib/outreach/templates";
import type { OutreachPlaybook, PlaybookStep } from "@/lib/outreach/types";

interface PlaybooksManagerProps {
  configured: boolean;
  dbError: string | null;
  playbooks: OutreachPlaybook[];
}

function makeBlankStep(stepNumber: number, dayOffset: number): PlaybookStep {
  return {
    step_number: stepNumber,
    day_offset: dayOffset,
    channel: "email",
    label: `Step ${stepNumber}`,
    subject_template: "quick question re: {{trigger_note}}",
    body_template:
      "Hi {{contact_name}},\n\nFollowing up on {{company}}...\n\n— Ruben",
  };
}

export function PlaybooksManager({
  configured,
  dbError,
  playbooks,
}: PlaybooksManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const initialPb = playbooks[0] || null;
  const [selectedId, setSelectedId] = useState<string | "new">(
    initialPb ? initialPb.id : "new"
  );
  const [name, setName] = useState(
    initialPb ? initialPb.name : DEFAULT_SA_COMMERCIAL_PLAYBOOK.name
  );
  const [vertical, setVertical] = useState(
    initialPb ? initialPb.vertical : DEFAULT_SA_COMMERCIAL_PLAYBOOK.vertical
  );
  const [defaultProofClient, setDefaultProofClient] = useState(
    initialPb
      ? initialPb.default_proof_client
      : DEFAULT_SA_COMMERCIAL_PLAYBOOK.default_proof_client
  );
  const [steps, setSteps] = useState<PlaybookStep[]>(
    initialPb
      ? sortPlaybookSteps(initialPb.steps)
      : DEFAULT_SA_COMMERCIAL_PLAYBOOK.steps
  );

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }

  function loadPlaybookIntoEditor(pb: OutreachPlaybook) {
    setError(null);
    setSelectedId(pb.id);
    setName(pb.name);
    setVertical(pb.vertical);
    setDefaultProofClient(pb.default_proof_client);
    setSteps(sortPlaybookSteps(pb.steps));
  }

  function startNewPlaybook() {
    setError(null);
    setSelectedId("new");
    setName("");
    setVertical("San Antonio Healthcare / Med Spa");
    setDefaultProofClient("RBFCU");
    setSteps([makeBlankStep(1, 0), makeBlankStep(2, 3), makeBlankStep(3, 7)]);
  }

  function handleUpdateStep(index: number, patch: Partial<PlaybookStep>) {
    setSteps((prev) =>
      prev.map((step, idx) => (idx === index ? { ...step, ...patch } : step))
    );
  }

  function handleAddStep() {
    setSteps((prev) => {
      const lastOffset = prev.length > 0 ? prev[prev.length - 1].day_offset : 0;
      return [...prev, makeBlankStep(prev.length + 1, lastOffset + 3)];
    });
  }

  function handleRemoveStep(index: number) {
    setSteps((prev) => {
      if (prev.length <= 1) return prev;
      return prev
        .filter((_, idx) => idx !== index)
        .map((s, i) => ({ ...s, step_number: i + 1 }));
    });
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      if (selectedId === "new") {
        const res = await createPlaybookAction({
          name,
          vertical,
          default_proof_client: defaultProofClient,
          steps,
        });
        if (!res.ok) {
          setError(res.error || "Failed to create playbook.");
          return;
        }
        if (res.data?.id) setSelectedId(res.data.id);
        showToast(`Created playbook "${name.trim()}".`);
        router.refresh();
      } else {
        const res = await updatePlaybookAction(selectedId, {
          name,
          vertical,
          default_proof_client: defaultProofClient,
          steps,
        });
        if (!res.ok) {
          setError(res.error || "Failed to update playbook.");
          return;
        }
        showToast(`Saved changes to "${name.trim()}".`);
        router.refresh();
      }
    });
  }

  function handleDuplicate(pb: OutreachPlaybook) {
    setError(null);
    startTransition(async () => {
      const res = await duplicatePlaybookAction(pb.id);
      if (!res.ok) {
        setError(res.error || "Failed to duplicate playbook.");
        return;
      }
      showToast(`Duplicated "${pb.name}".`);
      router.refresh();
    });
  }

  function handleDelete(pb: OutreachPlaybook) {
    if (
      !window.confirm(
        `Delete playbook "${pb.name}"? Existing prospects will remain but lose their playbook link.`
      )
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await deletePlaybookAction(pb.id);
      if (!res.ok) {
        setError(res.error || "Failed to delete playbook.");
        return;
      }
      showToast(`Deleted "${pb.name}".`);
      if (selectedId === pb.id) {
        startNewPlaybook();
      }
      router.refresh();
    });
  }

  function handleSeedDefault() {
    setError(null);
    startTransition(async () => {
      const res = await seedDefaultPlaybookAction();
      if (!res.ok) {
        setError(res.error || "Failed to seed default playbook.");
        return;
      }
      showToast('Seeded "Commercial & Brand Video — San Antonio" playbook!');
      router.refresh();
    });
  }

  const hasDefaultPlaybook = playbooks.some(
    (pb) => pb.name === DEFAULT_SA_COMMERCIAL_PLAYBOOK.name
  );

  return (
    <div>
      {!configured && (
        <div className="outreach-alert outreach-alert-warn">
          <strong>Supabase environment variables not configured yet.</strong>{" "}
          Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code>SUPABASE_SERVICE_ROLE_KEY</code> to manage playbooks.
        </div>
      )}

      {configured && dbError && (
        <div className="outreach-alert outreach-alert-error">
          <strong>Supabase query error:</strong> {dbError}
        </div>
      )}

      <div className="outreach-playbooks-grid">
        {/* Left Sidebar: Saved Playbooks */}
        <aside className="outreach-panel" style={{ marginBottom: 0 }}>
          <div className="outreach-panel-header" style={{ marginBottom: 14 }}>
            <div>
              <p className="outreach-eyebrow">Reusable Cadences</p>
              <h2 className="outreach-section-title">
                Playbooks ({playbooks.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={startNewPlaybook}
              className="outreach-btn outreach-btn-primary outreach-btn-sm"
            >
              + New
            </button>
          </div>

          {!hasDefaultPlaybook && configured && !dbError && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleSeedDefault}
              className="outreach-btn outreach-btn-gold"
              style={{ width: "100%", marginBottom: 12 }}
            >
              {isPending
                ? "Seeding..."
                : "Seed Default SA Commercial Playbook"}
            </button>
          )}

          {playbooks.length === 0 ? (
            <p style={{ fontSize: 13, color: "#888888", padding: "12px 0" }}>
              No saved playbooks yet. Seed the default SA Commercial playbook or
              create a custom cadence on the right.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {playbooks.map((pb) => {
                const isActive = selectedId === pb.id;
                return (
                  <div
                    key={pb.id}
                    style={{
                      background: isActive ? "#181818" : "#0b0b0b",
                      border: `1px solid ${isActive ? "#c9a84c" : "#242424"}`,
                      padding: 12,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => loadPlaybookIntoEditor(pb)}
                      style={{
                        background: "none",
                        border: "none",
                        color: "inherit",
                        textAlign: "left",
                        width: "100%",
                        cursor: "pointer",
                      }}
                    >
                      <strong
                        style={{
                          fontSize: 14,
                          color: "#ffffff",
                          display: "block",
                        }}
                      >
                        {pb.name}
                      </strong>
                      <p
                        style={{
                          fontSize: 11,
                          color: "#c9a84c",
                          marginTop: 3,
                          textTransform: "uppercase",
                          letterSpacing: "0.06em",
                        }}
                      >
                        {pb.vertical} · {pb.steps.length} touches
                      </p>
                      <p
                        style={{
                          fontSize: 11,
                          color: "#888888",
                          marginTop: 2,
                        }}
                      >
                        Default proof: {pb.default_proof_client}
                      </p>
                    </button>

                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        marginTop: 10,
                        paddingTop: 8,
                        borderTop: "1px solid #222222",
                      }}
                    >
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDuplicate(pb)}
                        className="outreach-btn outreach-btn-sm"
                        style={{ flex: 1 }}
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDelete(pb)}
                        className="outreach-btn outreach-btn-danger outreach-btn-sm"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Main Area: Playbook Editor */}
        <section className="outreach-panel" style={{ marginBottom: 0 }}>
          <div className="outreach-panel-header">
            <div>
              <p className="outreach-eyebrow">
                {selectedId === "new" ? "Create New Playbook" : "Edit Playbook"}
              </p>
              <h2 className="outreach-section-title">
                {selectedId === "new"
                  ? "New Industry Cadence"
                  : name || "Untitled Playbook"}
              </h2>
            </div>
            <div style={{ fontSize: 11, color: "#999999" }}>
              Variables:{" "}
              <code className="outreach-mono" style={{ color: "#c9a84c" }}>
                {"{{contact_name}}"}
              </code>{" "}
              <code className="outreach-mono" style={{ color: "#c9a84c" }}>
                {"{{company}}"}
              </code>{" "}
              <code className="outreach-mono" style={{ color: "#c9a84c" }}>
                {"{{trigger_note}}"}
              </code>{" "}
              <code className="outreach-mono" style={{ color: "#c9a84c" }}>
                {"{{company_possessive}}"}
              </code>{" "}
              <code className="outreach-mono" style={{ color: "#c9a84c" }}>
                {"{{subject_topic}}"}
              </code>{" "}
              <code className="outreach-mono" style={{ color: "#c9a84c" }}>
                {"{{opening_line}}"}
              </code>{" "}
              <code className="outreach-mono" style={{ color: "#c9a84c" }}>
                {"{{proof_client}}"}
              </code>
            </div>
          </div>

          {error && (
            <div className="outreach-alert outreach-alert-error">{error}</div>
          )}

          <form onSubmit={handleSave}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
                marginBottom: 20,
              }}
            >
              <div className="outreach-field">
                <label className="outreach-label" htmlFor="pb-name">
                  Playbook Name *
                </label>
                <input
                  id="pb-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Commercial & Brand Video — San Antonio"
                  className="outreach-input"
                />
              </div>

              <div className="outreach-field">
                <label className="outreach-label" htmlFor="pb-vertical">
                  Target Vertical *
                </label>
                <input
                  id="pb-vertical"
                  required
                  value={vertical}
                  onChange={(e) => setVertical(e.target.value)}
                  placeholder="e.g. San Antonio Commercial Construction"
                  className="outreach-input"
                />
              </div>

              <div className="outreach-field">
                <label className="outreach-label" htmlFor="pb-proof">
                  Default Local Proof Client
                </label>
                <input
                  id="pb-proof"
                  list="proof-client-presets"
                  value={defaultProofClient}
                  onChange={(e) => setDefaultProofClient(e.target.value)}
                  placeholder="e.g. MK Marlow"
                  className="outreach-input"
                />
                <datalist id="proof-client-presets">
                  {PROOF_CLIENT_PRESETS.map((client) => (
                    <option key={client} value={client} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Steps List */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <p className="outreach-eyebrow">
                Cadence Steps ({steps.length})
              </p>
              <button
                type="button"
                onClick={handleAddStep}
                className="outreach-btn outreach-btn-sm"
              >
                + Add Touch Step
              </button>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                marginBottom: 20,
              }}
            >
              {steps.map((step, idx) => (
                <div
                  key={`${step.step_number}-${idx}`}
                  style={{
                    background: "#0b0b0b",
                    border: "1px solid #262626",
                    padding: 14,
                  }}
                >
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
                    <span className="outreach-badge outreach-badge-gold">
                      Step {idx + 1} · Day {step.day_offset}
                    </span>
                    <button
                      type="button"
                      disabled={steps.length <= 1}
                      onClick={() => handleRemoveStep(idx)}
                      className="outreach-btn outreach-btn-danger outreach-btn-sm"
                    >
                      Remove Step
                    </button>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "100px 180px 1fr",
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    <div className="outreach-field">
                      <label className="outreach-label">Day Offset</label>
                      <input
                        type="number"
                        min={0}
                        value={step.day_offset}
                        onChange={(e) =>
                          handleUpdateStep(idx, {
                            day_offset: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="outreach-input"
                      />
                    </div>

                    <div className="outreach-field">
                      <label className="outreach-label">Channel</label>
                      <select
                        value={step.channel}
                        onChange={(e) =>
                          handleUpdateStep(idx, { channel: e.target.value })
                        }
                        className="outreach-select"
                      >
                        {CHANNEL_OPTIONS.map((ch) => (
                          <option key={ch.value} value={ch.value}>
                            {ch.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="outreach-field">
                      <label className="outreach-label">Step Label</label>
                      <input
                        value={step.label}
                        onChange={(e) =>
                          handleUpdateStep(idx, { label: e.target.value })
                        }
                        placeholder="e.g. Email #1 — Problem -> Proof"
                        className="outreach-input"
                      />
                    </div>
                  </div>

                  <div className="outreach-field" style={{ marginBottom: 10 }}>
                    <label className="outreach-label">Subject Template</label>
                    <input
                      value={step.subject_template}
                      onChange={(e) =>
                        handleUpdateStep(idx, {
                          subject_template: e.target.value,
                        })
                      }
                      className="outreach-input outreach-mono"
                    />
                  </div>

                  <div className="outreach-field">
                    <label className="outreach-label">Body Template</label>
                    <textarea
                      rows={5}
                      value={step.body_template}
                      onChange={(e) =>
                        handleUpdateStep(idx, { body_template: e.target.value })
                      }
                      className="outreach-textarea"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                paddingTop: 14,
                borderTop: "1px solid #262626",
              }}
            >
              <button
                type="submit"
                disabled={isPending || !configured}
                className="outreach-btn outreach-btn-primary"
              >
                {isPending
                  ? "Saving..."
                  : selectedId === "new"
                  ? "Create Playbook"
                  : "Save Playbook Changes"}
              </button>
            </div>
          </form>
        </section>
      </div>

      {toast && (
        <div className="outreach-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
