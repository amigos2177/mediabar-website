import { randomBytes } from "node:crypto";
import type { TrackedReelVertical } from "./types";

export const FALLBACK_REEL_URL = "https://www.mediabarproductions.com/work";
export const TRACKED_REEL_BASE_URL = "https://www.mediabarproductions.com/r";

export function buildTrackedReelUrl(slug?: string | null): string {
  const clean = (slug || "").trim();
  if (!clean) return FALLBACK_REEL_URL;
  return `${TRACKED_REEL_BASE_URL}/${encodeURIComponent(clean)}`;
}

export function generateTrackedReelSlug(company: string): string {
  const base = (company || "preview")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const hash = randomBytes(3).toString("hex").slice(0, 5);
  return `${base || "reel"}-${hash}`;
}

export function inferReelVertical(
  playbookName?: string | null,
  vertical?: string | null
): TrackedReelVertical {
  const hay = `${playbookName || ""} ${vertical || ""}`.toLowerCase();
  if (hay.includes("spotlight") || hay.includes("door opener")) {
    return "spotlight";
  }
  if (
    hay.includes("event") ||
    hay.includes("gala") ||
    hay.includes("conference") ||
    hay.includes("nonprofit")
  ) {
    return "events";
  }
  if (
    hay.includes("corporate") ||
    hay.includes("financial") ||
    hay.includes("healthcare") ||
    hay.includes("medical") ||
    hay.includes("story")
  ) {
    return "corporate";
  }
  return "commercial";
}

export interface VerticalReelConfig {
  vertical: TrackedReelVertical;
  eyebrow: string;
  headline: string;
  subtitle: string;
  vimeoId: string;
  embedUrl: string;
  thumbnailUrl: string;
  durationLabel: string;
  proofLine: string;
}

export const VERTICAL_REEL_CATALOG: Record<
  TrackedReelVertical,
  VerticalReelConfig
> = {
  commercial: {
    vertical: "commercial",
    eyebrow: "Commercial & Brand Video Reel",
    headline: "Local San Antonio Commercial & Brand Work",
    subtitle:
      "Built for San Antonio companies that want their online presence to match the quality of their work in the field.",
    vimeoId: "1180537228",
    embedUrl: "https://player.vimeo.com/video/1180537228",
    thumbnailUrl:
      "https://i.vimeocdn.com/video/2142669056-a1d485c3059e4da94fdb30c1319e76505c475c83d1c709c6316e84b1b52d94c8-d_1280?region=us",
    durationLabel: "2:38",
    proofLine: "Recent San Antonio clients include MK Marlow, ATMA Energy, and RBFCU.",
  },
  corporate: {
    vertical: "corporate",
    eyebrow: "Corporate, Financial & Healthcare Reel",
    headline: "Executive Story Films & Company Profiles",
    subtitle:
      "Broadcast-grade brand stories, leadership interviews, and recruiting films produced right here in San Antonio.",
    vimeoId: "1077104073",
    embedUrl: "https://player.vimeo.com/video/1077104073",
    thumbnailUrl:
      "https://i.vimeocdn.com/video/2007121987-d46882b6b21b356f6dfc32d487245d5802d9508db9e6d9c699a70c7156f7da6c-d_1280?region=us",
    durationLabel: "2:38",
    proofLine:
      "Trusted by RBFCU, Guadalupe Regional Medical Center, and regional healthcare & corporate teams.",
  },
  events: {
    vertical: "events",
    eyebrow: "Event, Gala & Conference Coverage",
    headline: "Live Event Recaps & Mission Story Films",
    subtitle:
      "Multi-camera event coverage, same-week recap edits, and guest interviews for San Antonio galas and conferences.",
    vimeoId: "946447253",
    embedUrl: "https://player.vimeo.com/video/946447253",
    thumbnailUrl:
      "https://i.vimeocdn.com/video/2092713706-9d1a0e7015828edf8e0a8d84c008d3e2ca70f844461c954092850ae214a9e460-d_1280?region=us",
    durationLabel: "1:29",
    proofLine:
      "Filmed for Alamo Heights School Foundation, AugustHeart, NAFA, and San Antonio nonprofits.",
  },
  spotlight: {
    vertical: "spotlight",
    eyebrow: "Texas Business Spotlight",
    headline: "Featured San Antonio Business Stories",
    subtitle:
      "A quick look at how we spotlight local founders, teams, and organizations across San Antonio.",
    vimeoId: "1193317757",
    embedUrl: "https://player.vimeo.com/video/1193317757",
    thumbnailUrl:
      "https://i.vimeocdn.com/video/2158758794-61bb60f13b58d16d0ab4bcf809e6dfc02afe3a93096ad3f3b30414440de210ba-d_1280?region=us",
    durationLabel: "2:15",
    proofLine:
      "3x Lone Star Emmy Winner · 15x Telly Award Winner · Based in San Antonio since 2010.",
  },
};

export function getVerticalReelConfig(
  vertical?: string | null
): VerticalReelConfig {
  const key = (vertical || "").trim().toLowerCase() as TrackedReelVertical;
  return VERTICAL_REEL_CATALOG[key] || VERTICAL_REEL_CATALOG.commercial;
}
