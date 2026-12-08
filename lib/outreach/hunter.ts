import type { EmailSource } from "./types";

const GENERIC_EMAIL_PREFIXES = new Set([
  "info",
  "support",
  "intake",
  "sales",
  "admin",
  "contact",
  "office",
  "service",
  "services",
  "hello",
  "team",
  "help",
  "billing",
  "hr",
  "jobs",
  "careers",
  "frontdesk",
  "appointments",
  "inquiries",
  "inquiry",
  "marketing",
  "press",
  "media",
  "reception",
  "noreply",
  "no-reply",
  "general",
  "mail",
]);

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "aol.com",
  "live.com",
  "me.com",
  "protonmail.com",
  "proton.me",
  "sbcglobal.net",
  "att.net",
  "msn.com",
  "comcast.net",
]);

function getHunterApiKey(): string {
  return (process.env.HUNTER_API_KEY || "").trim();
}

export function isHunterConfigured(): boolean {
  return getHunterApiKey().length > 0;
}

export function isGenericEmail(email: string): boolean {
  const cleaned = (email || "").trim().toLowerCase();
  if (!cleaned || !cleaned.includes("@")) return false;
  const local = cleaned.split("@")[0]?.trim() || "";
  if (!local) return false;
  return GENERIC_EMAIL_PREFIXES.has(local);
}

/**
 * Extracts a clean root domain from a website URL or email address.
 * Strips protocols, www., paths, query strings, and ports.
 * Returns null for free webmail domains or invalid inputs.
 */
export function extractRootDomain(input: string): string | null {
  const raw = (input || "").trim().toLowerCase();
  if (!raw) return null;

  let host = "";
  if (raw.includes("@") && !raw.includes("://")) {
    host = raw.split("@")[1] || "";
  } else {
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      host = url.hostname;
    } catch {
      host = raw.replace(/^https?:\/\//i, "").split(/[/?#]/)[0] || "";
    }
  }

  host = host.replace(/^www\./i, "").replace(/:\d+$/, "").trim();
  if (!host || !host.includes(".") || host.includes(" ")) return null;
  if (FREE_EMAIL_DOMAINS.has(host)) return null;

  return host;
}

interface HunterEmailEntry {
  value?: string;
  type?: string;
  confidence?: number;
  first_name?: string | null;
  last_name?: string | null;
  position?: string | null;
  seniority?: string | null;
  department?: string | null;
  linkedin?: string | null;
}

interface HunterDomainSearchResponse {
  data?: {
    domain?: string;
    organization?: string;
    emails?: HunterEmailEntry[];
  };
  errors?: Array<{ id?: string; code?: number; details?: string }>;
}

function scoreDecisionMaker(entry: HunterEmailEntry): number {
  const pos = (entry.position || "").toLowerCase();
  const sen = (entry.seniority || "").toLowerCase();
  const dept = (entry.department || "").toLowerCase();
  let score = 0;

  if (
    /\b(owner|founder|co-founder|ceo|chief executive|president)\b/.test(pos)
  ) {
    score += 100;
  } else if (
    /\b(managing partner|partner|principal|managing director)\b/.test(pos)
  ) {
    score += 88;
  } else if (
    /\b(marketing director|director of marketing|cmo|chief marketing)\b/.test(
      pos
    )
  ) {
    score += 82;
  } else if (/\b(vp|vice president|director)\b/.test(pos)) {
    score += 72;
  } else if (
    /\b(general manager|head of|operations manager|business development)\b/.test(
      pos
    )
  ) {
    score += 60;
  } else if (sen === "executive") {
    score += 65;
  } else if (sen === "senior" || dept === "marketing" || dept === "executive") {
    score += 45;
  } else {
    score += 20;
  }

  if (entry.first_name && entry.last_name) {
    score += 12;
  } else if (entry.first_name) {
    score += 6;
  }

  if (entry.linkedin) {
    score += 4;
  }

  const confidence = typeof entry.confidence === "number" ? entry.confidence : 0;
  score += confidence * 0.2;

  return score;
}

export interface HunterEnrichedContact {
  contact_name: string;
  contact_role: string;
  email: string;
  linkedin_url: string;
  email_confidence: number;
  is_generic_email: false;
  email_source: EmailSource;
}

export async function findDecisionMakerWithHunter(
  domainOrUrlOrEmail: string
): Promise<HunterEnrichedContact | null> {
  const apiKey = getHunterApiKey();
  if (!apiKey) {
    throw new Error(
      "HUNTER_API_KEY is not configured in Vercel Environment Variables."
    );
  }

  const domain = extractRootDomain(domainOrUrlOrEmail);
  if (!domain) {
    return null;
  }

  const url = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(
    domain
  )}&api_key=${encodeURIComponent(apiKey)}&limit=10`;

  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  const json = (await res
    .json()
    .catch(() => ({}))) as HunterDomainSearchResponse;

  if (!res.ok) {
    const detail =
      json.errors?.[0]?.details ||
      `Hunter.io request failed (${res.status}).`;
    throw new Error(detail);
  }

  const rawEmails = Array.isArray(json.data?.emails) ? json.data.emails : [];
  const personalEmails = rawEmails.filter((e) => {
    const addr = (e.value || "").trim().toLowerCase();
    if (!addr || !addr.includes("@")) return false;
    if (e.type === "generic") return false;
    if (isGenericEmail(addr)) return false;
    return true;
  });

  if (personalEmails.length === 0) {
    return null;
  }

  personalEmails.sort((a, b) => scoreDecisionMaker(b) - scoreDecisionMaker(a));
  const best = personalEmails[0];
  const email = (best.value || "").trim().toLowerCase();
  const fullName = [best.first_name, best.last_name]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => v.trim())
    .join(" ");

  return {
    contact_name: fullName || inferNameFromPersonalEmail(email),
    contact_role: (best.position || "").trim(),
    email,
    linkedin_url: (best.linkedin || "").trim(),
    email_confidence:
      typeof best.confidence === "number" ? Math.round(best.confidence) : 75,
    is_generic_email: false,
    email_source: "hunter",
  };
}

function inferNameFromPersonalEmail(email: string): string {
  const local = email.split("@")[0] || "";
  const parts = local
    .split(/[._-]+/)
    .filter((p) => p.length > 1 && !/^\d+$/.test(p));
  if (parts.length === 0) return "Leadership Team";
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}
