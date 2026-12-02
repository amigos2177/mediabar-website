"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { lockAdminAction } from "@/app/admin/outreach/actions";

export function OutreachNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const isPlaybooks = pathname.startsWith("/admin/outreach/playbooks");
  const isDiscover = pathname.startsWith("/admin/outreach/discover");
  const isCommandCenter = !isPlaybooks && !isDiscover;

  function handleLock() {
    startTransition(async () => {
      await lockAdminAction();
      router.refresh();
    });
  }

  return (
    <header className="outreach-header">
      <div>
        <p className="outreach-eyebrow">
          Media Bar Productions · San Antonio B2B Outbound Engine
        </p>
        <h1 className="outreach-title">
          COLD OUTREACH{" "}
          <span className="outreach-title-accent">COMMAND CENTER</span>
        </h1>
      </div>

      <nav className="outreach-nav-bar" aria-label="Outreach navigation">
        <Link
          href="/admin/outreach"
          className={`outreach-nav-link ${
            isCommandCenter ? "outreach-nav-link-active" : ""
          }`}
        >
          Command Center
        </Link>
        <Link
          href="/admin/outreach/discover"
          className={`outreach-nav-link ${
            isDiscover ? "outreach-nav-link-active" : ""
          }`}
        >
          Lead Finder (AI + Apify)
        </Link>
        <Link
          href="/admin/outreach/playbooks"
          className={`outreach-nav-link ${
            isPlaybooks ? "outreach-nav-link-active" : ""
          }`}
        >
          Playbooks
        </Link>
        <Link href="/admin" className="outreach-nav-link">
          Quick Email Console
        </Link>
        <button
          type="button"
          onClick={handleLock}
          disabled={isPending}
          className="outreach-btn"
        >
          {isPending ? "Locking..." : "Lock"}
        </button>
      </nav>
    </header>
  );
}
