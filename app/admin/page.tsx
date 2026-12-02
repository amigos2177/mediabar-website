import type { Metadata } from "next";
import seedLeads from "@/data/mediabar-outreach-seed.json";
import { AdminOutreachClient } from "@/components/admin-outreach-client";
import type { MediaBarLead } from "@/lib/outreach-email";

export const metadata: Metadata = {
  title: "Admin Outreach Console | Media Bar Productions",
  robots: { index: false, follow: false },
};

export default function MediaBarAdminPage() {
  return <AdminOutreachClient seedLeads={seedLeads as MediaBarLead[]} />;
}
