import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { isApifyConfigured } from "./apify";
import { getConfiguredAiProvider } from "./ai-qualifier";
import type {
  OutreachKpis,
  OutreachLeadCandidate,
  OutreachLeadRun,
  OutreachLog,
  OutreachPlaybook,
  OutreachProspect,
  PlaybookStep,
} from "./types";
import { sortPlaybookSteps } from "./templates";
import { DAILY_SEND_CAP, getSentTodayCount } from "./resend-sender";

export interface OutreachDashboardData {
  configured: boolean;
  dbError: string | null;
  playbooks: OutreachPlaybook[];
  prospects: OutreachProspect[];
  kpis: OutreachKpis;
  serverNowIso: string;
}

export interface PlaybooksPageData {
  configured: boolean;
  dbError: string | null;
  playbooks: OutreachPlaybook[];
}

export interface LeadFinderPageData {
  configured: boolean;
  apifyConfigured: boolean;
  aiProvider: "gemini" | "openai" | null;
  dbError: string | null;
  playbooks: OutreachPlaybook[];
  runs: OutreachLeadRun[];
  candidates: OutreachLeadCandidate[];
}

function normalizePlaybook(row: Record<string, unknown>): OutreachPlaybook {
  const rawSteps = Array.isArray(row.steps)
    ? (row.steps as PlaybookStep[])
    : [];
  return {
    id: String(row.id),
    name: String(row.name || ""),
    vertical: String(row.vertical || ""),
    default_proof_client: String(row.default_proof_client || "MK Marlow"),
    steps: sortPlaybookSteps(rawSteps),
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

export async function loadPlaybooksData(): Promise<PlaybooksPageData> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      dbError: null,
      playbooks: [],
    };
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("outreach_playbooks")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      return {
        configured: true,
        dbError: error.message,
        playbooks: [],
      };
    }

    return {
      configured: true,
      dbError: null,
      playbooks: (data || []).map((row) =>
        normalizePlaybook(row as Record<string, unknown>)
      ),
    };
  } catch (err) {
    return {
      configured: true,
      dbError:
        err instanceof Error ? err.message : "Unable to query playbooks.",
      playbooks: [],
    };
  }
}

export async function loadOutreachDashboardData(): Promise<OutreachDashboardData> {
  const serverNowIso = new Date().toISOString();
  const emptyKpis: OutreachKpis = {
    activeCount: 0,
    dueTodayCount: 0,
    replyRatePct: 0,
    softNoCount: 0,
    bookedCount: 0,
    totalProspects: 0,
    sentTodayCount: 0,
    dailySendCap: DAILY_SEND_CAP,
  };

  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      dbError: null,
      playbooks: [],
      prospects: [],
      kpis: emptyKpis,
      serverNowIso,
    };
  }

  try {
    const supabase = getSupabaseAdmin();

    const [playbooksRes, prospectsRes, logsRes, sentTodayCount] = await Promise.all([
      supabase
        .from("outreach_playbooks")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("outreach_prospects")
        .select("*")
        .order("next_touch_at", { ascending: true }),
      supabase
        .from("outreach_logs")
        .select("*")
        .order("sent_at", { ascending: false })
        .limit(500),
      getSentTodayCount(supabase),
    ]);

    const firstError =
      playbooksRes.error || prospectsRes.error || logsRes.error;
    if (firstError) {
      return {
        configured: true,
        dbError: firstError.message,
        playbooks: [],
        prospects: [],
        kpis: emptyKpis,
        serverNowIso,
      };
    }

    const playbooks = (playbooksRes.data || []).map((row) =>
      normalizePlaybook(row as Record<string, unknown>)
    );

    const logsByProspect = new Map<string, OutreachLog[]>();
    for (const log of (logsRes.data || []) as OutreachLog[]) {
      const list = logsByProspect.get(log.prospect_id) || [];
      list.push(log);
      logsByProspect.set(log.prospect_id, list);
    }

    const prospects: OutreachProspect[] = (
      (prospectsRes.data || []) as OutreachProspect[]
    ).map((p) => ({
      ...p,
      logs: logsByProspect.get(p.id) || [],
    }));

    const nowMs = Date.parse(serverNowIso);
    const activeCount = prospects.filter((p) => p.status === "active").length;
    const dueTodayCount = prospects.filter(
      (p) => p.status === "active" && Date.parse(p.next_touch_at) <= nowMs
    ).length;
    const softNoCount = prospects.filter((p) => p.status === "soft_no").length;
    const bookedCount = prospects.filter((p) => p.status === "booked").length;
    const repliedTotal = prospects.filter(
      (p) =>
        p.status === "replied" ||
        p.status === "soft_no" ||
        p.status === "booked"
    ).length;
    const totalProspects = prospects.length;
    const replyRatePct =
      totalProspects > 0
        ? Math.round((repliedTotal / totalProspects) * 1000) / 10
        : 0;

    return {
      configured: true,
      dbError: null,
      playbooks,
      prospects,
      kpis: {
        activeCount,
        dueTodayCount,
        replyRatePct,
        softNoCount,
        bookedCount,
        totalProspects,
        sentTodayCount,
        dailySendCap: DAILY_SEND_CAP,
      },
      serverNowIso,
    };
  } catch (err) {
    return {
      configured: true,
      dbError:
        err instanceof Error
          ? err.message
          : "Unable to load outreach command center data.",
      playbooks: [],
      prospects: [],
      kpis: emptyKpis,
      serverNowIso,
    };
  }
}

export async function loadLeadFinderData(): Promise<LeadFinderPageData> {
  const apifyConfigured = isApifyConfigured();
  const aiProvider = getConfiguredAiProvider();

  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      apifyConfigured,
      aiProvider,
      dbError: null,
      playbooks: [],
      runs: [],
      candidates: [],
    };
  }

  try {
    const supabase = getSupabaseAdmin();
    const [playbooksRes, runsRes, candidatesRes] = await Promise.all([
      supabase
        .from("outreach_playbooks")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("outreach_lead_runs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("outreach_lead_candidates")
        .select("*")
        .order("fit_score", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(120),
    ]);

    const firstError =
      playbooksRes.error || runsRes.error || candidatesRes.error;
    if (firstError) {
      return {
        configured: true,
        apifyConfigured,
        aiProvider,
        dbError: firstError.message,
        playbooks: [],
        runs: [],
        candidates: [],
      };
    }

    return {
      configured: true,
      apifyConfigured,
      aiProvider,
      dbError: null,
      playbooks: (playbooksRes.data || []).map((row) =>
        normalizePlaybook(row as Record<string, unknown>)
      ),
      runs: (runsRes.data || []) as OutreachLeadRun[],
      candidates: (candidatesRes.data || []) as OutreachLeadCandidate[],
    };
  } catch (err) {
    return {
      configured: true,
      apifyConfigured,
      aiProvider,
      dbError:
        err instanceof Error ? err.message : "Unable to load Lead Finder data.",
      playbooks: [],
      runs: [],
      candidates: [],
    };
  }
}
