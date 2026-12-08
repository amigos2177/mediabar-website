import { loadOutreachDashboardData } from "@/lib/outreach/queries";
import { OutreachCommandCenter } from "@/components/admin/outreach/OutreachCommandCenter";

export const dynamic = "force-dynamic";

export default async function AdminOutreachCommandCenterPage() {
  const data = await loadOutreachDashboardData();

  return (
    <OutreachCommandCenter
      configured={data.configured}
      hunterConfigured={data.hunterConfigured}
      dbError={data.dbError}
      playbooks={data.playbooks}
      prospects={data.prospects}
      pendingCandidates={data.pendingCandidates}
      kpis={data.kpis}
      serverNowIso={data.serverNowIso}
    />
  );
}
