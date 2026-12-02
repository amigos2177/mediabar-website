const APIFY_BASE = "https://api.apify.com/v2";
const GOOGLE_MAPS_ACTOR = "compass~crawler-google-places";

function getApifyToken(): string {
  return (
    process.env.APIFY_API_TOKEN ||
    process.env.APIFY_API_KEY ||
    ""
  ).trim();
}

export function isApifyConfigured(): boolean {
  return getApifyToken().length > 0;
}

export interface StartApifyRunResult {
  runId: string;
  datasetId: string;
  status: string;
}

export async function startGoogleMapsLeadRun(params: {
  searchQuery: string;
  location: string;
  maxResults: number;
}): Promise<StartApifyRunResult> {
  const token = getApifyToken();
  if (!token) {
    throw new Error(
      "APIFY_API_TOKEN is not configured in environment variables."
    );
  }

  const maxCrawledPlacesPerSearch = Math.min(
    50,
    Math.max(5, Number(params.maxResults) || 20)
  );

  const res = await fetch(
    `${APIFY_BASE}/acts/${GOOGLE_MAPS_ACTOR}/runs`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        searchStringsArray: [params.searchQuery.trim()],
        locationQuery: params.location.trim(),
        maxCrawledPlacesPerSearch,
        language: "en",
        scrapeContacts: true,
        skipClosedPlaces: true,
        website: "withWebsite",
        maxReviews: 0,
      }),
      cache: "no-store",
    }
  );

  const json = (await res.json().catch(() => ({}))) as {
    data?: { id?: string; defaultDatasetId?: string; status?: string };
    error?: { message?: string };
  };

  if (!res.ok || !json.data?.id) {
    throw new Error(
      json.error?.message || `Apify failed to start run (${res.status}).`
    );
  }

  return {
    runId: json.data.id,
    datasetId: json.data.defaultDatasetId || "",
    status: json.data.status || "RUNNING",
  };
}

export async function getApifyRunStatus(runId: string): Promise<{
  status: string;
  datasetId: string;
}> {
  const token = getApifyToken();
  if (!token) {
    throw new Error("APIFY_API_TOKEN is not configured.");
  }

  const res = await fetch(`${APIFY_BASE}/actor-runs/${encodeURIComponent(runId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as {
    data?: { status?: string; defaultDatasetId?: string };
    error?: { message?: string };
  };

  if (!res.ok || !json.data) {
    throw new Error(
      json.error?.message || `Failed to fetch Apify run status (${res.status}).`
    );
  }

  return {
    status: json.data.status || "RUNNING",
    datasetId: json.data.defaultDatasetId || "",
  };
}

export interface RawScrapedBusiness {
  company: string;
  website: string;
  phone: string;
  city: string;
  category: string;
  rating: number | null;
  reviewsCount: number;
  emails: string[];
  linkedinUrls: string[];
}

export async function fetchApifyDatasetItems(
  datasetId: string,
  limit = 40
): Promise<RawScrapedBusiness[]> {
  const token = getApifyToken();
  if (!token) {
    throw new Error("APIFY_API_TOKEN is not configured.");
  }

  const res = await fetch(
    `${APIFY_BASE}/datasets/${encodeURIComponent(datasetId)}/items?clean=true&limit=${limit}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    throw new Error(`Failed to fetch Apify dataset items (${res.status}).`);
  }

  const items = (await res.json().catch(() => [])) as Array<
    Record<string, unknown>
  >;

  if (!Array.isArray(items)) return [];

  return items
    .map((item): RawScrapedBusiness | null => {
      const company = String(item.title || item.name || "").trim();
      if (!company) return null;

      const emailsRaw = Array.isArray(item.emails) ? item.emails : [];
      const linkedInsRaw = Array.isArray(item.linkedIns)
        ? item.linkedIns
        : Array.isArray(item.linkedinUrls)
        ? item.linkedinUrls
        : [];

      const categories = Array.isArray(item.categories) ? item.categories : [];
      const cityParts = [item.city, item.state]
        .filter((v) => typeof v === "string" && v.trim())
        .map((v) => String(v).trim());

      return {
        company,
        website: String(item.website || "").trim(),
        phone: String(item.phone || item.phoneUnformatted || "").trim(),
        city: cityParts.join(", ") || String(item.address || "").trim(),
        category: String(
          item.categoryName || categories[0] || ""
        ).trim(),
        rating:
          typeof item.totalScore === "number" ? item.totalScore : null,
        reviewsCount:
          typeof item.reviewsCount === "number" ? item.reviewsCount : 0,
        emails: emailsRaw
          .map((e) => String(e).trim().toLowerCase())
          .filter((e) => e.includes("@")),
        linkedinUrls: linkedInsRaw
          .map((u) => String(u).trim())
          .filter((u) => u.toLowerCase().includes("linkedin.com")),
      };
    })
    .filter((item): item is RawScrapedBusiness => item !== null);
}

export interface WebsiteSignals {
  pageTitle: string;
  metaDescription: string;
  hasHomepageVideo: boolean;
  foundEmail: string;
  foundLinkedIn: string;
}

const BAD_EMAIL_PATTERNS = [
  "noreply@",
  "no-reply@",
  "sentry.io",
  "wixpress.com",
  "example.com",
  "domain.com",
  ".png",
  ".jpg",
  ".webp",
];

function pickBestEmail(emails: string[]): string {
  const clean = emails
    .map((e) => e.trim().toLowerCase())
    .filter(
      (e) =>
        e.includes("@") &&
        e.length < 80 &&
        !BAD_EMAIL_PATTERNS.some((bad) => e.includes(bad))
    );
  if (clean.length === 0) return "";
  // Prefer personal-looking emails over generic info@ if available
  const personal = clean.find(
    (e) =>
      !/^(info|contact|hello|support|sales|admin|office|team|marketing)@/.test(
        e
      )
  );
  return personal || clean[0];
}

export async function inspectBusinessWebsite(
  business: RawScrapedBusiness
): Promise<WebsiteSignals> {
  const fallback: WebsiteSignals = {
    pageTitle: "",
    metaDescription: "",
    hasHomepageVideo: false,
    foundEmail: pickBestEmail(business.emails),
    foundLinkedIn: business.linkedinUrls[0] || "",
  };

  if (!business.website) return fallback;

  let url = business.website;
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; MediaBarResearchBot/1.0; +https://www.mediabarproductions.com)",
      },
      cache: "no-store",
    });
    clearTimeout(timer);

    if (!res.ok) return fallback;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return fallback;

    const html = (await res.text()).slice(0, 120_000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
    );

    const hasHomepageVideo =
      /<video[\s>]/i.test(html) ||
      /youtube\.com\/embed|player\.vimeo\.com|fast\.wistia\.|play\.vidyard\.com/i.test(
        html
      );

    const htmlEmails = Array.from(
      html.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)
    ).map((m) => m[0]);

    const linkedinMatch = html.match(
      /https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[a-zA-Z0-9_-]+/i
    );

    return {
      pageTitle: (titleMatch?.[1] || "").replace(/\s+/g, " ").trim().slice(0, 120),
      metaDescription: (descMatch?.[1] || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 220),
      hasHomepageVideo,
      foundEmail: pickBestEmail([...business.emails, ...htmlEmails]),
      foundLinkedIn: business.linkedinUrls[0] || linkedinMatch?.[0] || "",
    };
  } catch {
    return fallback;
  }
}
