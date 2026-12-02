"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  cleanCompanyGreeting,
  getVerticalAngle,
  type MediaBarLead,
} from "@/lib/outreach-email";

const STORAGE_KEY = "mbp_outreach_leads_v1";
const PASS_KEY = "mbp_admin_pass";

const VERTICALS = [
  "Medical / Orthopedic",
  "Personal Injury Law",
  "Med Spa",
  "Commercial Construction",
  "San Antonio B2B",
];

export function AdminOutreachClient({ seedLeads }: { seedLeads: MediaBarLead[] }) {
  const [passcode, setPasscode] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [gateErr, setGateErr] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const [leads, setLeads] = useState<MediaBarLead[]>(seedLeads);
  const [statusFilter, setStatusFilter] = useState<"READY" | "SENT" | "ALL">("READY");
  const [verticalFilter, setVerticalFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sendingBatch, setSendingBatch] = useState(false);

  // Preview modal
  const [previewLead, setPreviewLead] = useState<MediaBarLead | null>(null);
  const [previewNote, setPreviewNote] = useState("");

  // Add single form
  const [addCompany, setAddCompany] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addVertical, setAddVertical] = useState("San Antonio B2B");
  const [addNote, setAddNote] = useState("");

  // CSV bulk import
  const [csvText, setCsvText] = useState("");
  const [csvVertical, setCsvVertical] = useState("San Antonio B2B");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as MediaBarLead[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Merge any new seed leads not yet present
          const existing = new Set(parsed.map((l) => l.email.toLowerCase()));
          const merged = [...parsed];
          for (const s of seedLeads) {
            if (!existing.has(s.email.toLowerCase())) merged.push(s);
          }
          setLeads(merged);
        }
      }
      const savedPass = sessionStorage.getItem(PASS_KEY);
      if (savedPass) {
        verifyPasscode(savedPass);
      }
    } catch {
      // Ignore storage errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function saveLeads(next: MediaBarLead[]) {
    setLeads(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }

  async function apiPost(pass: string, payload: Record<string, unknown>) {
    const res = await fetch("/api/admin/outreach", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-passcode": pass,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  async function verifyPasscode(pass: string) {
    setChecking(true);
    setGateErr(null);
    try {
      await apiPost(pass, { action: "verify" });
      setPasscode(pass);
      sessionStorage.setItem(PASS_KEY, pass);
      setUnlocked(true);
    } catch (err) {
      setGateErr(err instanceof Error ? err.message : "Invalid passcode.");
      sessionStorage.removeItem(PASS_KEY);
    } finally {
      setChecking(false);
    }
  }

  async function handleSendOne(lead: MediaBarLead, customNote?: string) {
    setBusyId(lead.id);
    setNotice(null);
    setError(null);
    try {
      await apiPost(passcode, {
        action: "send",
        lead,
        personalNote: customNote,
      });
      const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
      saveLeads(
        leads.map((row) =>
          row.id === lead.id
            ? {
                ...row,
                status: "SENT",
                personalNote: customNote !== undefined ? customNote.trim() : row.personalNote,
                sendCount: (row.sendCount || 0) + 1,
                lastSentAt: today,
              }
            : row
        )
      );
      setNotice(`Sent personalized Media Bar email to ${lead.companyName} (${lead.email})!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send email.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendBatch10() {
    const batch = visibleLeads.filter((l) => l.status === "READY").slice(0, 10);
    if (batch.length === 0) return;
    if (
      !window.confirm(
        `Send personalized Media Bar emails to the next ${batch.length} Ready San Antonio businesses?\n\nFirst contact: ${batch[0].companyName} (${batch[0].email})`
      )
    ) {
      return;
    }
    setSendingBatch(true);
    setNotice(null);
    setError(null);
    try {
      const data = await apiPost(passcode, { action: "batch", leads: batch });
      const sentSet = new Set<string>(data.sentIds || []);
      const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
      saveLeads(
        leads.map((row) =>
          sentSet.has(row.id)
            ? { ...row, status: "SENT", sendCount: (row.sendCount || 0) + 1, lastSentAt: today }
            : row
        )
      );
      setNotice(
        `Batch complete: sent ${sentSet.size} personalized B2B emails${
          data.failedCount ? ` (${data.failedCount} failed)` : ""
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch send failed.");
    } finally {
      setSendingBatch(false);
    }
  }

  async function handleAddSingle(sendNow: boolean) {
    const email = addEmail.trim().toLowerCase();
    const companyName = addCompany.trim();
    if (!companyName || !email.includes("@")) {
      setError("Please enter a valid company name and email.");
      return;
    }
    const existing = leads.find((l) => l.email.toLowerCase() === email);
    const lead: MediaBarLead = existing || {
      id: `mbp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      companyName,
      email,
      vertical: addVertical,
      personalNote: addNote.trim(),
      status: "READY",
      sendCount: 0,
      lastSentAt: null,
    };

    const nextList = existing ? leads : [lead, ...leads];
    saveLeads(nextList);

    if (sendNow) {
      await handleSendOne(lead, addNote.trim());
    } else {
      setNotice(`Added ${companyName} to your Ready queue.`);
    }
    setAddCompany("");
    setAddEmail("");
    setAddNote("");
  }

  function handleImportCsv(e: React.FormEvent) {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const existing = new Set(leads.map((l) => l.email.toLowerCase()));
    const added: MediaBarLead[] = [];
    let skipped = 0;

    for (let i = 0; i < lines.length; i++) {
      if (i === 0 && /email/i.test(lines[i]) && !lines[i].includes("@")) continue;
      const cols = lines[i]
        .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)|\t/)
        .map((c) => c.replace(/^"|"$/g, "").trim());
      const email = cols.find((c) => c.includes("@") && !c.includes(" "));
      if (!email) {
        skipped++;
        continue;
      }
      const em = email.toLowerCase();
      if (existing.has(em)) {
        skipped++;
        continue;
      }
      existing.add(em);
      const nonEmail = cols.filter((c) => c !== email);
      added.push({
        id: `mbp_csv_${Date.now()}_${i}`,
        companyName: nonEmail[0] || em.split("@")[0],
        email: em,
        vertical: csvVertical,
        personalNote: "",
        status: "READY",
        sendCount: 0,
        lastSentAt: null,
      });
    }

    if (added.length === 0) {
      setError(`No new contacts imported (${skipped} duplicate or invalid rows skipped).`);
      return;
    }
    saveLeads([...added, ...leads]);
    setCsvText("");
    setError(null);
    setNotice(`Imported ${added.length} new Ready business lead(s) (${skipped} skipped).`);
  }

  const readyCount = leads.filter((l) => l.status === "READY").length;
  const sentCount = leads.filter((l) => l.status === "SENT").length;

  const visibleLeads = leads.filter((l) => {
    if (statusFilter !== "ALL" && l.status !== statusFilter) return false;
    if (verticalFilter !== "ALL" && l.vertical !== verticalFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (
        !l.companyName.toLowerCase().includes(q) &&
        !l.email.toLowerCase().includes(q) &&
        !l.vertical.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const batchReady = visibleLeads.filter((l) => l.status === "READY").slice(0, 10);

  if (!unlocked) {
    return (
      <div style={{ maxWidth: 420, margin: "96px auto", padding: "0 20px" }}>
        <div
          style={{
            background: "#111111",
            border: "1px solid #262626",
            padding: 28,
            textAlign: "center",
          }}
        >
          <p
            style={{
              fontSize: 11,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#C9A84C",
              fontWeight: 700,
              marginBottom: 8,
            }}
          >
            Private Admin Console
          </p>
          <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 8 }}>
            MEDIA BAR <span style={{ color: "#CC0000" }}>OUTREACH</span>
          </h1>
          <p style={{ fontSize: 13, color: "#999999", marginBottom: 20 }}>
            Enter your Media Bar admin passcode to unlock your B2B outreach console.
          </p>
          {gateErr && (
            <div
              style={{
                background: "rgba(204,0,0,0.15)",
                border: "1px solid rgba(204,0,0,0.4)",
                color: "#ff8585",
                padding: 10,
                fontSize: 13,
                marginBottom: 14,
              }}
            >
              {gateErr}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              verifyPasscode(passcode);
            }}
          >
            <input
              type="password"
              required
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter admin passcode..."
              style={{
                width: "100%",
                padding: "11px 12px",
                background: "#0A0A0A",
                border: "1px solid #2A2A2A",
                color: "#F5F5F5",
                marginBottom: 12,
                fontSize: 14,
              }}
            />
            <button
              type="submit"
              disabled={checking}
              style={{
                width: "100%",
                padding: "12px 16px",
                background: "#CC0000",
                color: "#FFFFFF",
                border: "none",
                fontWeight: 700,
                fontSize: 12,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              {checking ? "Verifying..." : "Unlock Console"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingBottom: 20,
          borderBottom: "1px solid #262626",
          marginBottom: 24,
        }}
      >
        <div>
          <p
            style={{
              fontSize: 11,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#C9A84C",
              fontWeight: 700,
            }}
          >
            Private B2B Outreach Command Center · mediabarproductions.com
          </p>
          <h1 style={{ fontSize: 30, fontWeight: 700, marginTop: 4 }}>
            MEDIA BAR <span style={{ color: "#CC0000" }}>PRODUCTIONS</span> OUTREACH
          </h1>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Link
            href="/admin/outreach"
            style={{
              padding: "8px 14px",
              background: "#CC0000",
              border: "1px solid #CC0000",
              color: "#FFFFFF",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            Command Center
          </Link>
          <Link
            href="/admin/outreach/playbooks"
            style={{
              padding: "8px 14px",
              background: "#181818",
              border: "1px solid #2A2A2A",
              color: "#C9A84C",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            Playbooks
          </Link>
          <button
            type="button"
            onClick={() => {
              sessionStorage.removeItem(PASS_KEY);
              setUnlocked(false);
              setPasscode("");
            }}
            style={{
              padding: "8px 14px",
              background: "#181818",
              border: "1px solid #2A2A2A",
              color: "#CCCCCC",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            Lock Console
          </button>
        </div>
      </div>

      {notice && (
        <div
          style={{
            background: "rgba(74,222,128,0.12)",
            border: "1px solid rgba(74,222,128,0.35)",
            color: "#86efac",
            padding: "12px 16px",
            marginBottom: 18,
            fontSize: 13,
          }}
        >
          {notice}
        </div>
      )}
      {error && (
        <div
          style={{
            background: "rgba(204,0,0,0.15)",
            border: "1px solid rgba(204,0,0,0.4)",
            color: "#ff8585",
            padding: "12px 16px",
            marginBottom: 18,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* Funnel Strip */}
      <div
        style={{
          background: "#111111",
          border: "1px solid #262626",
          padding: 16,
          marginBottom: 24,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          fontSize: 13,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <span style={{ color: "#C9A84C", fontWeight: 700, fontSize: 11, textTransform: "uppercase" }}>
            San Antonio B2B Funnel:
          </span>
          <span style={{ padding: "5px 10px", background: "#0A0A0A", border: "1px solid #262626" }}>
            Ready: <strong>{readyCount}</strong>
          </span>
          <span style={{ color: "#666" }}>→</span>
          <span style={{ padding: "5px 10px", background: "#0A0A0A", border: "1px solid #C9A84C55", color: "#C9A84C" }}>
            Emailed: <strong>{sentCount}</strong>
          </span>
          <span style={{ color: "#666" }}>·</span>
          <span style={{ padding: "5px 10px", background: "#0A0A0A", border: "1px solid #262626" }}>
            Total: <strong>{leads.length}</strong>
          </span>
        </div>
        <span style={{ fontSize: 12, color: "#888888" }}>
          Sender: <strong style={{ color: "#F5F5F5" }}>Media Bar Productions &lt;hello@mediabarproductions.com&gt;</strong>
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: 24,
          alignItems: "start",
        }}
      >
        {/* Left: Add Single + CSV Import */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ background: "#111111", border: "1px solid #262626", padding: 20 }}>
            <p style={{ fontSize: 11, color: "#C9A84C", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700 }}>
              1-on-1 B2B Outreach
            </p>
            <h2 style={{ fontSize: 20, fontWeight: 700, margin: "4px 0 14px" }}>Add or Email a Business</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                placeholder="Company Name (e.g. Alamo Orthopedics)"
                value={addCompany}
                onChange={(e) => setAddCompany(e.target.value)}
                style={{ padding: "9px 12px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 13 }}
              />
              <input
                type="email"
                placeholder="contact@company.com"
                value={addEmail}
                onChange={(e) => setAddEmail(e.target.value)}
                style={{ padding: "9px 12px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 13 }}
              />
              <select
                value={addVertical}
                onChange={(e) => setAddVertical(e.target.value)}
                style={{ padding: "9px 12px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 13 }}
              >
                {VERTICALS.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <textarea
                rows={2}
                placeholder="Optional 1-line personal note..."
                value={addNote}
                onChange={(e) => setAddNote(e.target.value)}
                style={{ padding: "9px 12px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 13 }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => handleAddSingle(false)}
                  style={{ padding: "10px", background: "#181818", border: "1px solid #2A2A2A", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  Add to Ready
                </button>
                <button
                  type="button"
                  onClick={() => handleAddSingle(true)}
                  style={{ padding: "10px", background: "#CC0000", border: "none", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  Send Now
                </button>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleImportCsv}
            style={{ background: "#111111", border: "1px solid #262626", padding: 20, display: "flex", flexDirection: "column", gap: 10 }}
          >
            <p style={{ fontSize: 11, color: "#C9A84C", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700 }}>
              Self-Serve CSV Import
            </p>
            <h2 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 4px" }}>Import B2B Leads</h2>
            <p style={{ fontSize: 12, color: "#888" }}>
              Drop a <code>.csv</code> file or paste lines (<code>Company Name, email@company.com</code>). Auto-deduplicates and queues as Ready.
            </p>
            <input
              type="file"
              accept=".csv,.txt"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setCsvText(await f.text());
              }}
              style={{ fontSize: 12, color: "#ccc" }}
            />
            <select
              value={csvVertical}
              onChange={(e) => setCsvVertical(e.target.value)}
              style={{ padding: "9px 12px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 13 }}
            >
              {VERTICALS.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"Alamo Ortho, info@alamoortho.com\nRiver City Law, hello@rivercitylaw.com"}
              style={{ padding: "9px 12px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 12, fontFamily: "monospace" }}
            />
            <button
              type="submit"
              style={{ padding: "10px", background: "#C9A84C", border: "none", color: "#0A0A0A", fontSize: 12, fontWeight: 800, textTransform: "uppercase", cursor: "pointer" }}
            >
              Import to Ready Queue
            </button>
          </form>
        </div>

        {/* Right: Queue */}
        <div style={{ background: "#111111", border: "1px solid #262626", padding: 20, gridColumn: "span 1" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
            <span style={{ fontSize: 12, color: "#C9A84C", textTransform: "uppercase", fontWeight: 700 }}>
              San Antonio B2B Queue ({visibleLeads.length})
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              {(["READY", "SENT", "ALL"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  style={{
                    padding: "6px 10px",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: statusFilter === st ? "#F5F5F5" : "#181818",
                    color: statusFilter === st ? "#0A0A0A" : "#CCCCCC",
                    border: "1px solid #2A2A2A",
                  }}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 14 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, flex: 1 }}>
              <select
                value={verticalFilter}
                onChange={(e) => setVerticalFilter(e.target.value)}
                style={{ padding: "7px 10px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 12 }}
              >
                <option value="ALL">All Verticals</option>
                {VERTICALS.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or email..."
                style={{ padding: "7px 10px", background: "#0A0A0A", border: "1px solid #262626", color: "#fff", fontSize: 12, minWidth: 180 }}
              />
            </div>
            {batchReady.length > 0 && (
              <button
                type="button"
                disabled={sendingBatch}
                onClick={handleSendBatch10}
                style={{
                  padding: "7px 12px",
                  background: "#CC0000",
                  border: "none",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  cursor: "pointer",
                }}
              >
                {sendingBatch ? "Sending Batch..." : `Send Next ${batchReady.length}`}
              </button>
            )}
          </div>

          <div style={{ maxHeight: 620, overflowY: "auto" }}>
            {visibleLeads.length === 0 ? (
              <p style={{ color: "#888", fontSize: 13, textAlign: "center", padding: "32px 0" }}>
                No leads in this filter.
              </p>
            ) : (
              visibleLeads.map((l) => {
                const isReady = l.status === "READY";
                const isBusy = busyId === l.id;
                return (
                  <div
                    key={l.id}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "13px 0",
                      borderBottom: "1px solid #222222",
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                        <strong style={{ fontSize: 14, color: "#fff" }}>{l.companyName}</strong>
                        <span
                          style={{
                            fontSize: 10,
                            padding: "2px 6px",
                            background: "rgba(201,168,76,0.14)",
                            color: "#C9A84C",
                            border: "1px solid rgba(201,168,76,0.35)",
                            textTransform: "uppercase",
                          }}
                        >
                          {l.vertical}
                        </span>
                      </div>
                      <p style={{ fontSize: 12, color: "#999", fontFamily: "monospace", marginTop: 2 }}>
                        {l.email}
                        {l.reviews ? ` · ${l.reviews} Google reviews` : ""}
                      </p>
                      <p style={{ fontSize: 11, color: "#777", marginTop: 2 }}>
                        {isReady ? "Not emailed yet" : `Sent ${l.sendCount}x · ${l.lastSentAt || "Sent"}`}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewLead(l);
                          setPreviewNote(l.personalNote || "");
                        }}
                        style={{ padding: "6px 10px", background: "#181818", border: "1px solid #2A2A2A", color: "#fff", fontSize: 11, cursor: "pointer" }}
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSendOne(l)}
                        style={{
                          padding: "6px 10px",
                          background: isReady ? "#CC0000" : "#181818",
                          border: isReady ? "none" : "1px solid #2A2A2A",
                          color: "#fff",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {isBusy ? "Sending..." : isReady ? "Send" : "Follow Up"}
                      </button>
                      <button
                        type="button"
                        onClick={() => saveLeads(leads.filter((x) => x.id !== l.id))}
                        style={{ padding: "6px 9px", background: "#181818", border: "1px solid #2A2A2A", color: "#888", fontSize: 11, cursor: "pointer" }}
                        title="Skip / Remove"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Live Preview Modal */}
      {previewLead && (() => {
        const greeting = cleanCompanyGreeting(previewLead.companyName);
        const angle = getVerticalAngle(previewLead.vertical);
        const isFollowUp = (previewLead.sendCount || 0) > 0;
        const subject = isFollowUp
          ? `Quick follow-up for ${greeting} (San Antonio video production)`
          : `Quick video idea for ${greeting}`;

        return (
          <div
            onClick={() => setPreviewLead(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.8)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              zIndex: 100,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 640,
                maxHeight: "92vh",
                overflowY: "auto",
                background: "#111111",
                border: "1px solid #2A2A2A",
              }}
            >
              <div style={{ padding: "16px 20px", borderBottom: "1px solid #262626", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <p style={{ fontSize: 11, color: "#C9A84C", textTransform: "uppercase", fontWeight: 700 }}>
                    Live Email Preview
                  </p>
                  <p style={{ fontSize: 12, color: "#888", fontFamily: "monospace" }}>
                    To: {previewLead.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewLead(null)}
                  style={{ padding: "6px 10px", background: "#181818", border: "1px solid #2A2A2A", color: "#fff", fontSize: 12, cursor: "pointer" }}
                >
                  Close
                </button>
              </div>

              <div style={{ padding: "14px 20px", background: "#0C0C0C", borderBottom: "1px solid #262626" }}>
                <p style={{ fontSize: 12, marginBottom: 10 }}>
                  <span style={{ color: "#888", marginRight: 6 }}>SUBJECT:</span>
                  <strong>{subject}</strong>
                </p>
                <label style={{ display: "block", fontSize: 11, color: "#C9A84C", textTransform: "uppercase", marginBottom: 4 }}>
                  Optional 1-Line Personal Note
                </label>
                <input
                  value={previewNote}
                  onChange={(e) => setPreviewNote(e.target.value)}
                  placeholder={`e.g. Saw your great Google reviews in San Antonio and wanted to reach out...`}
                  style={{ width: "100%", padding: "8px 10px", background: "#181818", border: "1px solid #2A2A2A", color: "#fff", fontSize: 13 }}
                />
              </div>

              <div style={{ padding: 24, background: "#0A0A0A" }}>
                <div style={{ maxWidth: 560, margin: "0 auto", background: "#111111", border: "1px solid #262626" }}>
                  <div style={{ padding: "20px 26px", borderBottom: "1px solid #262626", fontSize: 18, fontWeight: 800, letterSpacing: "0.06em" }}>
                    MEDIA BAR <span style={{ color: "#CC0000" }}>PRODUCTIONS</span>
                  </div>
                  <div style={{ padding: 26, fontSize: 14.5, lineHeight: 1.65, color: "#D4D4D4", display: "flex", flexDirection: "column", gap: 12 }}>
                    <p style={{ fontSize: 11, color: "#C9A84C", textTransform: "uppercase", letterSpacing: "0.14em", fontWeight: 700 }}>
                      San Antonio Commercial &amp; Brand Video
                    </p>
                    <h3 style={{ fontSize: 22, color: "#fff", fontWeight: 700 }}>
                      Quick hello from Media Bar Productions.
                    </h3>
                    <p>Hi {greeting} team,</p>
                    {previewNote.trim() && (
                      <p style={{ background: "#181818", borderLeft: "3px solid #C9A84C", padding: "10px 14px", color: "#fff" }}>
                        {previewNote.trim()}
                      </p>
                    )}
                    <p>We are a San Antonio commercial video production studio right here in town. {angle}</p>
                    <p>
                      We work with local organizations like RBFCU, Guadalupe Regional Medical Center, and regional healthcare and service brands to handle everything end-to-end (concept, shoot, lighting, editing, and social cutdowns).
                    </p>
                    <p>
                      If refreshing your website video, client testimonials, or 2027 marketing visuals is on your radar, I would love to share a couple of quick ideas tailored to {greeting}. Feel free to reply directly to this email.
                    </p>
                    <p>
                      Best,<br />
                      <strong style={{ color: "#fff" }}>The Media Bar Productions Team</strong><br />
                      <span style={{ fontSize: 12, color: "#888" }}>San Antonio, Texas · mediabarproductions.com</span>
                    </p>
                    <div style={{ marginTop: 8 }}>
                      <span style={{ display: "inline-block", background: "#CC0000", color: "#fff", padding: "11px 20px", fontSize: 12, fontWeight: 700, textTransform: "uppercase" }}>
                        Watch Our San Antonio Reel
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ padding: "14px 20px", borderTop: "1px solid #262626", display: "flex", justifyContent: "space-between" }}>
                <button
                  type="button"
                  onClick={() => setPreviewLead(null)}
                  style={{ padding: "9px 14px", background: "#181818", border: "1px solid #2A2A2A", color: "#fff", fontSize: 12, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = previewLead;
                    const note = previewNote;
                    setPreviewLead(null);
                    await handleSendOne(target, note);
                  }}
                  style={{ padding: "10px 18px", background: "#CC0000", border: "none", color: "#fff", fontSize: 12, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}
                >
                  Send to {greeting} Now
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
