import type { Metadata } from "next";
import { hasValidAdminSession } from "@/lib/admin-auth";
import { AdminPasscodeGate } from "@/components/admin/outreach/AdminPasscodeGate";
import { OutreachNav } from "@/components/admin/outreach/OutreachNav";
import "./outreach.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "B2B Outreach Command Center | Media Bar Productions",
  robots: { index: false, follow: false },
};

export default async function OutreachAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const authenticated = await hasValidAdminSession();

  if (!authenticated) {
    return <AdminPasscodeGate />;
  }

  return (
    <div className="outreach-page-bg">
      <div className="outreach-shell">
        <OutreachNav />
        {children}
      </div>
    </div>
  );
}
