import { loadPlaybooksData } from "@/lib/outreach/queries";
import { PlaybooksManager } from "@/components/admin/outreach/PlaybooksManager";

export const dynamic = "force-dynamic";

export default async function AdminOutreachPlaybooksPage() {
  const data = await loadPlaybooksData();

  return (
    <PlaybooksManager
      configured={data.configured}
      dbError={data.dbError}
      playbooks={data.playbooks}
    />
  );
}
