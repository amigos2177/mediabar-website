"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { unlockAdminAction } from "@/app/admin/outreach/actions";

export function AdminPasscodeGate() {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await unlockAdminAction(passcode);
      if (!res.ok) {
        setError(res.error || "Invalid admin passcode.");
        return;
      }
      setPasscode("");
      router.refresh();
    });
  }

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
        <p className="outreach-eyebrow" style={{ marginBottom: 8 }}>
          Private Admin Console
        </p>
        <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 8 }}>
          MEDIA BAR <span style={{ color: "#CC0000" }}>OUTREACH</span>
        </h1>
        <p style={{ fontSize: 13, color: "#999999", marginBottom: 20 }}>
          Enter your Media Bar admin passcode to unlock the B2B Cold Outreach
          Command Center.
        </p>

        {error && (
          <div className="outreach-alert outreach-alert-error" style={{ textAlign: "left" }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <input
            type="password"
            required
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Enter admin passcode..."
            className="outreach-input"
            style={{ marginBottom: 12 }}
          />
          <button
            type="submit"
            disabled={isPending}
            className="outreach-btn outreach-btn-primary"
            style={{ width: "100%", padding: "12px 16px" }}
          >
            {isPending ? "Verifying..." : "Unlock Command Center"}
          </button>
        </form>
      </div>
    </div>
  );
}
