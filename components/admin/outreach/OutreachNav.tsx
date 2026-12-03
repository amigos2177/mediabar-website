"use client";

import Image from "next/image";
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
      <div className="outreach-brand-wrap">
        <Link href="/admin/outreach" aria-label="Media Bar Studio Home">
          <Image
            src="/images/mediabar-logo.png"
            alt="Media Bar Productions"
            width={1113}
            height={325}
            priority
            style={{ width: "auto", height: 38, display: "block" }}
          />
        </Link>
        <div className="outreach-brand-divider" aria-hidden="true" />
        <div>
          <p className="outreach-eyebrow">San Antonio Studio · Admin Workspace</p>
          <h1 className="outreach-title">
            Welcome back, Ruben
          </h1>
          <p className="outreach-subtitle">
            Find local leads, start warm conversations, and book corporate shoots.
          </p>
        </div>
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
          Lead Finder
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
          Quick Email
        </Link>
        <button
          type="button"
          onClick={handleLock}
          disabled={isPending}
          className="outreach-btn outreach-btn-sm"
        >
          {isPending ? "Locking..." : "Lock"}
        </button>
      </nav>
    </header>
  );
}
