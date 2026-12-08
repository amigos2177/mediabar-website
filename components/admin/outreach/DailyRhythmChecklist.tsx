"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { sortPlaybookSteps } from "@/lib/outreach/templates";
import type {
  OutreachKpis,
  OutreachLeadCandidate,
  OutreachPlaybook,
  OutreachProspect,
} from "@/lib/outreach/types";

const STORAGE_KEY = "mbp_outreach_daily_rhythm_v1";
const SPRINT_AUTO_TARGET = 10;
const PIPELINE_MIN_READY = 15;

interface StoredRhythmState {
  byDate: Record<string, Record<string, boolean>>;
  completedDates: string[];
  collapsed: boolean;
}

const DEFAULT_STORED_STATE: StoredRhythmState = {
  byDate: {},
  completedDates: [],
  collapsed: false,
};

let cachedRaw: string | null = null;
let cachedParsed: StoredRhythmState = DEFAULT_STORED_STATE;
const listeners = new Set<() => void>();

function readStore(): StoredRhythmState {
  if (typeof window === "undefined") return DEFAULT_STORED_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = DEFAULT_STORED_STATE;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as Partial<StoredRhythmState>;
    cachedParsed = {
      byDate: parsed.byDate && typeof parsed.byDate === "object" ? parsed.byDate : {},
      completedDates: Array.isArray(parsed.completedDates)
        ? parsed.completedDates.filter((d): d is string => typeof d === "string")
        : [],
      collapsed: Boolean(parsed.collapsed),
    };
    return cachedParsed;
  } catch {
    return DEFAULT_STORED_STATE;
  }
}

function writeStore(next: StoredRhythmState) {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
    cachedParsed = next;
    for (const fn of listeners) fn();
  } catch {
    // Ignore storage quota errors
  }
}

function subscribeStore(listener: () => void): () => void {
  listeners.add(listener);
  function onStorage(e: StorageEvent) {
    if (e.key === STORAGE_KEY) listener();
  }
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function getServerSnapshot(): StoredRhythmState {
  return DEFAULT_STORED_STATE;
}

function getChicagoDateKey(iso: string): string {
  const date = new Date(iso);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getChicagoFriendlyDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

function computeStreak(completedDates: string[], todayKey: string): number {
  const set = new Set(completedDates);
  if (set.size === 0) return 0;

  // Walk backwards from today (or yesterday if today isn't completed yet)
  const [y, m, d] = todayKey.split("-").map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

  const fmtKey = (dt: Date) => dt.toISOString().slice(0, 10);
  if (!set.has(fmtKey(cursor))) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  let streak = 0;
  while (streak < 365) {
    const key = fmtKey(cursor);
    if (set.has(key)) {
      streak++;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else {
      // Allow skipping Saturday/Sunday without breaking a weekday outreach streak
      const dow = cursor.getUTCDay();
      if (dow === 0 || dow === 6) {
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      } else {
        break;
      }
    }
  }
  return streak;
}

interface DailyRhythmChecklistProps {
  playbooks: OutreachPlaybook[];
  prospects: OutreachProspect[];
  pendingCandidates: OutreachLeadCandidate[];
  kpis: OutreachKpis;
  serverNowIso: string;
  onOpenSprint: () => void;
  onOpenQueue: () => void;
}

export function DailyRhythmChecklist({
  playbooks,
  prospects,
  pendingCandidates,
  kpis,
  serverNowIso,
  onOpenSprint,
  onOpenQueue,
}: DailyRhythmChecklistProps) {
  const stored = useSyncExternalStore(
    subscribeStore,
    readStore,
    getServerSnapshot
  );

  const todayKey = useMemo(() => getChicagoDateKey(serverNowIso), [serverNowIso]);
  const todayLabel = useMemo(
    () => getChicagoFriendlyDate(serverNowIso),
    [serverNowIso]
  );

  const playbookMap = useMemo(() => {
    const map = new Map<string, OutreachPlaybook>();
    for (const pb of playbooks) map.set(pb.id, pb);
    return map;
  }, [playbooks]);

  const liveMetrics = useMemo(() => {
    const nowMs = Date.parse(serverNowIso);
    const fortyEightHoursMs = 48 * 60 * 60 * 1000;

    const recentWatchers = prospects.filter(
      (p) =>
        (p.reel_view_count || 0) > 0 &&
        p.reel_last_viewed_at &&
        nowMs - Date.parse(p.reel_last_viewed_at) <= fortyEightHoursMs
    ).length;

    const linkedInDueToday = prospects.filter((p) => {
      if (p.status !== "active") return false;
      if (Date.parse(p.next_touch_at) > nowMs) return false;
      const pb = p.playbook_id ? playbookMap.get(p.playbook_id) : playbooks[0];
      if (!pb?.steps?.length) return false;
      const sorted = sortPlaybookSteps(pb.steps);
      const step = sorted.find((s) => s.step_number === p.current_step);
      return Boolean(step && step.channel.startsWith("linkedin"));
    }).length;

    const readyActive = prospects.filter(
      (p) => p.status === "active" && !p.unsubscribed_at && p.email?.includes("@")
    ).length;
    const readyTierA = pendingCandidates.filter(
      (c) => c.status === "pending" && c.tier === "A" && c.email?.includes("@")
    ).length;

    return {
      recentWatchers,
      linkedInDueToday,
      pipelineReady: readyActive + readyTierA,
    };
  }, [prospects, playbooks, playbookMap, pendingCandidates, serverNowIso]);

  const manualToday = useMemo(
    () => stored.byDate[todayKey] || {},
    [stored.byDate, todayKey]
  );

  const items = useMemo(() => {
    const sprintAutoDone = kpis.sentTodayCount >= SPRINT_AUTO_TARGET;
    const watchersAutoDone = liveMetrics.recentWatchers === 0;
    const linkedInAutoDone = liveMetrics.linkedInDueToday === 0;
    const pipelineAutoDone = liveMetrics.pipelineReady >= PIPELINE_MIN_READY;

    return [
      {
        id: "replies",
        title: "Check Gmail & mark any replies",
        detail:
          "Click Mark Replied on anyone who answered so Auto Follow-Up turns off.",
        checked: Boolean(manualToday.replies),
        autoChecked: false,
        actionLabel: "Open Queue",
        onAction: onOpenQueue,
      },
      {
        id: "watchers",
        title:
          liveMetrics.recentWatchers > 0
            ? `Follow up with ${liveMetrics.recentWatchers} Reel Watcher${
                liveMetrics.recentWatchers === 1 ? "" : "s"
              }`
            : "Follow up with Reel Watchers",
        detail:
          liveMetrics.recentWatchers > 0
            ? `${liveMetrics.recentWatchers} prospect(s) watched your custom reel in the last 48h.`
            : "No new reel watches in the last 48h.",
        checked: watchersAutoDone || Boolean(manualToday.watchers),
        autoChecked: watchersAutoDone,
        actionLabel: liveMetrics.recentWatchers > 0 ? "View in Queue" : null,
        onAction: liveMetrics.recentWatchers > 0 ? onOpenQueue : undefined,
      },
      {
        id: "sprint",
        title: `Complete Morning Sprint (${kpis.sentTodayCount} / ${kpis.dailySendCap} sent today)`,
        detail: sprintAutoDone
          ? "Daily outreach target hit!"
          : `Aim for ${SPRINT_AUTO_TARGET}-${kpis.dailySendCap} plain-text Step 1 emails today.`,
        checked: sprintAutoDone || Boolean(manualToday.sprint),
        autoChecked: sprintAutoDone,
        actionLabel: !sprintAutoDone ? "Go to Sprint" : null,
        onAction: !sprintAutoDone ? onOpenSprint : undefined,
      },
      {
        id: "linkedin",
        title:
          liveMetrics.linkedInDueToday > 0
            ? `Clear ${liveMetrics.linkedInDueToday} LinkedIn touch${
                liveMetrics.linkedInDueToday === 1 ? "" : "es"
              } due today`
            : "Clear LinkedIn steps due today",
        detail:
          liveMetrics.linkedInDueToday > 0
            ? "LinkedIn steps never auto-send — copy/paste and click Mark Sent Manually."
            : "All LinkedIn touches are clear for today.",
        checked: linkedInAutoDone || Boolean(manualToday.linkedin),
        autoChecked: linkedInAutoDone,
        actionLabel: liveMetrics.linkedInDueToday > 0 ? "Open Queue" : null,
        onAction: liveMetrics.linkedInDueToday > 0 ? onOpenQueue : undefined,
      },
      {
        id: "pipeline",
        title: "Keep pipeline stocked (15+ ready leads)",
        detail: pipelineAutoDone
          ? `${liveMetrics.pipelineReady} ready leads in Queue + Tier A Candidates.`
          : `Only ${liveMetrics.pipelineReady} ready leads left — run a scrape + Enrich Missing Contacts.`,
        checked: pipelineAutoDone || Boolean(manualToday.pipeline),
        autoChecked: pipelineAutoDone,
        href: !pipelineAutoDone ? "/admin/outreach/discover" : null,
        actionLabel: !pipelineAutoDone ? "Open Lead Finder →" : null,
      },
    ];
  }, [
    kpis.sentTodayCount,
    kpis.dailySendCap,
    liveMetrics,
    manualToday,
    onOpenQueue,
    onOpenSprint,
  ]);

  const doneCount = items.filter((i) => i.checked).length;
  const allDone = doneCount === items.length;

  // Persist today's date in completedDates once all 5 items are done
  useEffect(() => {
    if (!allDone) return;
    if (stored.completedDates.includes(todayKey)) return;
    writeStore({
      ...stored,
      completedDates: [...stored.completedDates, todayKey].slice(-120),
    });
  }, [allDone, stored, todayKey]);

  const streak = useMemo(
    () =>
      computeStreak(
        allDone && !stored.completedDates.includes(todayKey)
          ? [...stored.completedDates, todayKey]
          : stored.completedDates,
        todayKey
      ),
    [allDone, stored.completedDates, todayKey]
  );

  const handleToggleItem = useCallback(
    (id: string) => {
      const current = readStore();
      const prevForDay = current.byDate[todayKey] || {};
      const nextForDay = { ...prevForDay, [id]: !prevForDay[id] };
      // Prune dates older than 14 entries to keep localStorage tiny
      const prunedByDate: Record<string, Record<string, boolean>> = {
        ...current.byDate,
        [todayKey]: nextForDay,
      };
      const keys = Object.keys(prunedByDate).sort();
      if (keys.length > 14) {
        for (const oldKey of keys.slice(0, keys.length - 14)) {
          delete prunedByDate[oldKey];
        }
      }
      writeStore({
        ...current,
        byDate: prunedByDate,
      });
    },
    [todayKey]
  );

  const handleToggleCollapsed = useCallback(() => {
    const current = readStore();
    writeStore({
      ...current,
      collapsed: !current.collapsed,
    });
  }, []);

  return (
    <section className="outreach-rhythm-card" aria-label="Daily Outreach Checklist">
      <div className="outreach-rhythm-header">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="outreach-eyebrow" style={{ margin: 0 }}>
            Today&apos;s Rhythm · {todayLabel} (CST)
          </span>
          <span
            className={`outreach-badge ${
              allDone ? "outreach-badge-green" : "outreach-badge-gold"
            }`}
          >
            {doneCount} / {items.length} done
          </span>
          {streak > 0 && (
            <span className="outreach-badge outreach-badge-purple">
              {streak}-day streak
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleToggleCollapsed}
          className="outreach-btn outreach-btn-sm"
        >
          {stored.collapsed ? "Show Checklist" : "Hide"}
        </button>
      </div>

      {!stored.collapsed && (
        <div className="outreach-rhythm-list">
          {items.map((item) => (
            <div
              key={item.id}
              className={`outreach-rhythm-item ${
                item.checked ? "outreach-rhythm-item-done" : ""
              }`}
            >
              <label className="outreach-rhythm-check-wrap">
                <input
                  type="checkbox"
                  checked={item.checked}
                  disabled={item.autoChecked}
                  onChange={() => handleToggleItem(item.id)}
                  style={{ accentColor: "#22c55e", width: 15, height: 15, cursor: item.autoChecked ? "default" : "pointer" }}
                />
                <span>
                  <strong
                    style={{
                      fontSize: 13,
                      color: item.checked ? "#9e9ea9" : "#ffffff",
                      textDecoration: item.checked ? "line-through" : "none",
                    }}
                  >
                    {item.title}
                  </strong>
                  {item.autoChecked && (
                    <span
                      style={{
                        marginLeft: 8,
                        fontSize: 10,
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                        color: "#86efac",
                        fontWeight: 700,
                      }}
                    >
                      Auto
                    </span>
                  )}
                  <span
                    style={{
                      display: "block",
                      fontSize: 12,
                      color: "#8e8e9b",
                      marginTop: 2,
                    }}
                  >
                    {item.detail}
                  </span>
                </span>
              </label>

              {item.href && item.actionLabel ? (
                <Link href={item.href} className="outreach-btn outreach-btn-sm">
                  {item.actionLabel}
                </Link>
              ) : item.onAction && item.actionLabel ? (
                <button
                  type="button"
                  onClick={item.onAction}
                  className="outreach-btn outreach-btn-sm"
                >
                  {item.actionLabel}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
