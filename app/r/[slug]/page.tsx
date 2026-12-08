import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { getVerticalReelConfig } from "@/lib/outreach/tracked-reels";
import { TrackedReelPlayer } from "@/components/outreach/TrackedReelPlayer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Prepared Video Reel | Media Bar Productions — San Antonio",
  robots: { index: false, follow: false },
};

interface TrackedReelPageProps {
  params: Promise<{ slug: string }>;
}

export default async function TrackedReelPage({ params }: TrackedReelPageProps) {
  const { slug } = await params;
  const cleanSlug = (slug || "").trim();
  if (!cleanSlug || !isSupabaseConfigured()) {
    notFound();
  }

  const supabase = getSupabaseAdmin();
  const { data: prospect } = await supabase
    .from("outreach_prospects")
    .select("id, company, contact_name, tracked_reel_slug, tracked_reel_vertical")
    .eq("tracked_reel_slug", cleanSlug)
    .maybeSingle();

  if (!prospect) {
    notFound();
  }

  const reel = getVerticalReelConfig(prospect.tracked_reel_vertical);

  return (
    <main
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(900px 420px at 15% -5%, rgba(201,168,76,0.12), transparent 60%), radial-gradient(760px 380px at 90% 0%, rgba(204,0,0,0.1), transparent 62%), #0b0b0e",
        color: "#f4f4f6",
        padding: "36px 20px 80px",
      }}
    >
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        {/* Brand Header */}
        <header
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            paddingBottom: 20,
            marginBottom: 28,
            borderBottom: "1px solid rgba(255,255,255,0.09)",
          }}
        >
          <Image
            src="/images/mediabar-logo.png"
            alt="Media Bar Productions"
            width={1113}
            height={325}
            priority
            style={{ width: "auto", height: 34, display: "block" }}
          />
          <p
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.04em",
              color: "#d6b65c",
              margin: 0,
            }}
          >
            Prepared for {prospect.company} · Media Bar Productions — San Antonio
          </p>
        </header>

        {/* Hero Copy */}
        <div style={{ marginBottom: 22 }}>
          <p
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "#d6b65c",
              margin: "0 0 6px 0",
            }}
          >
            {reel.eyebrow}
          </p>
          <h1
            style={{
              fontSize: "clamp(26px, 4vw, 36px)",
              fontWeight: 700,
              lineHeight: 1.18,
              color: "#ffffff",
              margin: "0 0 10px 0",
              letterSpacing: "-0.02em",
            }}
          >
            {reel.headline}
          </h1>
          <p
            style={{
              fontSize: 15,
              lineHeight: 1.6,
              color: "#b8b8c4",
              maxWidth: 680,
              margin: 0,
            }}
          >
            {reel.subtitle}
          </p>
        </div>

        {/* Tracked Player + CTA */}
        <TrackedReelPlayer
          slug={cleanSlug}
          company={prospect.company}
          embedUrl={reel.embedUrl}
          thumbnailUrl={reel.thumbnailUrl}
          durationLabel={reel.durationLabel}
          headline={reel.headline}
        />

        {/* How a 1-Day Local Shoot Works */}
        <section
          style={{
            marginTop: 40,
            padding: "24px 26px",
            background: "rgba(20, 20, 25, 0.9)",
            border: "1px solid rgba(255,255,255,0.09)",
            borderRadius: 16,
          }}
        >
          <p
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "#d6b65c",
              margin: "0 0 8px 0",
            }}
          >
            How a 1-Day Local Shoot Works
          </p>
          <ul
            style={{
              margin: 0,
              paddingLeft: 18,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              fontSize: 14,
              lineHeight: 1.6,
              color: "#d4d4dc",
            }}
          >
            <li>
              <strong style={{ color: "#ffffff" }}>Quick 20-minute prep call:</strong>{" "}
              We align on the story, shot list, and schedule around your team&apos;s workday.
            </li>
            <li>
              <strong style={{ color: "#ffffff" }}>One relaxed shoot day on-site:</strong>{" "}
              Our San Antonio crew handles lighting, audio, and direction so leadership only spends a couple of hours on camera.
            </li>
            <li>
              <strong style={{ color: "#ffffff" }}>Multi-use final deliverables:</strong>{" "}
              You get a flagship company or project film plus shorter edits for your website, proposals, recruiting, and social.
            </li>
          </ul>
          <p
            style={{
              marginTop: 16,
              marginBottom: 0,
              paddingTop: 14,
              borderTop: "1px solid rgba(255,255,255,0.08)",
              fontSize: 12,
              color: "#9e9ea9",
            }}
          >
            {reel.proofLine} · 3x Lone Star Emmy Winner · 15x Telly Award Winner · Effie Finalist
          </p>
        </section>
      </div>
    </main>
  );
}
