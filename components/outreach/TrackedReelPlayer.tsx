"use client";

import { useEffect, useRef, useState } from "react";

interface TrackedReelPlayerProps {
  slug: string;
  company: string;
  embedUrl: string;
  thumbnailUrl: string;
  durationLabel: string;
  headline: string;
}

function sendReelEvent(
  slug: string,
  eventType: "page_open" | "video_play" | "video_complete" | "cta_click"
) {
  const payload = JSON.stringify({ slug, event_type: eventType });
  if (typeof navigator !== "undefined" && navigator.sendBeacon) {
    const blob = new Blob([payload], { type: "application/json" });
    navigator.sendBeacon("/api/outreach/reel-event", blob);
    return;
  }
  fetch("/api/outreach/reel-event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    keepalive: true,
  }).catch(() => {});
}

export function TrackedReelPlayer({
  slug,
  company,
  embedUrl,
  thumbnailUrl,
  durationLabel,
  headline,
}: TrackedReelPlayerProps) {
  const [playing, setPlaying] = useState(false);
  const openedRef = useRef(false);
  const completedRef = useRef(false);

  useEffect(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    sendReelEvent(slug, "page_open");
  }, [slug]);

  useEffect(() => {
    if (!playing) return;
    function onMessage(event: MessageEvent) {
      if (typeof event.origin === "string" && !event.origin.includes("vimeo.com")) {
        return;
      }
      try {
        const data =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (
          data &&
          (data.event === "finish" || data.event === "ended") &&
          !completedRef.current
        ) {
          completedRef.current = true;
          sendReelEvent(slug, "video_complete");
        }
      } catch {
        // Ignore non-JSON postMessages
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [playing, slug]);

  function handlePlay() {
    setPlaying(true);
    sendReelEvent(slug, "video_play");
  }

  function handleCtaClick() {
    sendReelEvent(slug, "cta_click");
  }

  const iframeSrc = `${embedUrl}${
    embedUrl.includes("?") ? "&" : "?"
  }autoplay=1&title=0&byline=0&portrait=0&api=1`;

  const mailtoHref = `mailto:ruben@mediabarproductions.com?subject=${encodeURIComponent(
    `Video ideas for ${company}`
  )}`;

  return (
    <div>
      {/* Video Player */}
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "16 / 9",
          borderRadius: 14,
          overflow: "hidden",
          background: "#09090b",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 20px 60px rgba(0,0,0,0.55)",
        }}
      >
        {playing ? (
          <iframe
            src={iframeSrc}
            title={headline}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              border: 0,
            }}
          />
        ) : (
          <button
            type="button"
            onClick={handlePlay}
            aria-label={`Play ${headline}`}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              padding: 0,
              border: 0,
              background: "#09090b",
              cursor: "pointer",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbnailUrl}
              alt={headline}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                opacity: 0.78,
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(180deg, rgba(10,10,14,0.15) 0%, rgba(10,10,14,0.72) 100%)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 12,
              }}
            >
              <span
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #cc0000, #a80000)",
                  border: "2px solid rgba(255,255,255,0.28)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 12px 32px rgba(204, 0, 0, 0.45)",
                }}
              >
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="#ffffff"
                  aria-hidden="true"
                  style={{ marginLeft: 3 }}
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "#ffffff",
                  background: "rgba(15, 15, 20, 0.72)",
                  padding: "6px 14px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.16)",
                }}
              >
                Play Reel · {durationLabel}
              </span>
            </div>
          </button>
        )}
      </div>

      {/* CTA Row */}
      <div
        style={{
          marginTop: 28,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 12,
        }}
      >
        <a
          href={mailtoHref}
          onClick={handleCtaClick}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "13px 24px",
            borderRadius: 10,
            background: "linear-gradient(135deg, #cc0000, #a80000)",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: 14,
            textDecoration: "none",
            boxShadow: "0 8px 24px rgba(204,0,0,0.3)",
          }}
        >
          Reply to Ruben About a Quick Call
        </a>

        <a
          href="https://www.mediabarproductions.com/contact"
          onClick={handleCtaClick}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "13px 20px",
            borderRadius: 10,
            background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.14)",
            color: "#f4f4f6",
            fontWeight: 600,
            fontSize: 14,
            textDecoration: "none",
          }}
        >
          Or Request a Ballpark Scope →
        </a>
      </div>
    </div>
  );
}
