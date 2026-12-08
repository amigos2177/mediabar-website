import { loadLeadFinderData } from "@/lib/outreach/queries";
import { LeadFinderClient } from "@/components/admin/outreach/LeadFinderClient";

export const dynamic = "force-dynamic";

export default async function AdminOutreachDiscoverPage() {
  const data = await loadLeadFinderData();

  return (
    <LeadFinderClient
      configured={data.configured}
      apifyConfigured={data.apifyConfigured}
      hunterConfigured={data.hunterConfigured}
      aiProvider={data.aiProvider}
      dbError={data.dbError}
      playbooks={data.playbooks}
      runs={data.runs}
      candidates={data.candidates}
    />
  );
}
