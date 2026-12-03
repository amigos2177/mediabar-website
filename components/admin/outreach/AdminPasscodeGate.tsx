"use client";

import Image from "next/image";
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
    <div className="outreach-gate-wrap">
      <div className="outreach-gate-card">
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
          <Image
            src="/images/mediabar-logo.png"
            alt="Media Bar Productions"
            width={1113}
            height={325}
            priority
            style={{ width: "auto", height: 44, display: "block" }}
          />
        </div>
        <p className="outreach-eyebrow" style={{ marginBottom: 6 }}>
          San Antonio Studio Workspace
        </p>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: "#ffffff", marginBottom: 8 }}>
          Welcome back, Ruben
        </h1>
        <p style={{ fontSize: 14, color: "#9e9ea9", marginBottom: 24, lineHeight: 1.55 }}>
          Enter your studio passcode to open your Outreach Command Center &amp; Lead Finder.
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
            placeholder="Studio passcode..."
            className="outreach-input"
            style={{ marginBottom: 14, textAlign: "center" }}
          />
          <button
            type="submit"
            disabled={isPending}
            className="outreach-btn outreach-btn-primary"
            style={{ width: "100%", padding: "12px 16px", fontSize: 13 }}
          >
            {isPending ? "Unlocking..." : "Open Studio Workspace"}
          </button>
        </form>
      </div>
    </div>
  );
}
