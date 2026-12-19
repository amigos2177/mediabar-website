'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import HomeHeroMedia from '@/components/HomeHeroMedia'
import VimeoPlayer from '@/components/VimeoPlayer'
import FilmDialog from '@/components/FilmDialog'
import { analyticsEvents } from '@/lib/analytics-events'
import {
  captureCampaignAttribution,
  readCampaignAttribution,
  type CampaignAttribution,
} from '@/lib/campaign-attribution'
import { trackAnalyticsEvent } from '@/lib/client-analytics'
import { isInternalInquiryTest } from '@/lib/inquiry-measurement'

type AudienceLens = 'agency' | 'brand'

type ProofPiece = {
  id: string
  client: string
  title: string
  role: string
  runtime: string
  category: string
  summary: string
  thumbnail: string
  caseStudyHref?: string
  caseStudyLabel?: string
  priority: Record<AudienceLens, number>
}

const PROOF_PIECES: ProofPiece[] = [
  {
    id: '1245953306',
    client: 'RBFCU × San Antonio Spurs',
    title: 'Keldon Johnson — Music',
    role: '3-Spot Broadcast Campaign • Full Production + Post',
    runtime: '0:30',
    category: 'Broadcast Commercial',
    summary:
      'High-profile athlete talent, tight shoot windows, and broadcast-ready delivery across three :30 spots.',
    thumbnail:
      'https://i.vimeocdn.com/video/2225225563-89d9c55909e025365eb90eeab2bd206ecee4173fc68b3880721481c32e055c6c-d_1280?region=us',
    caseStudyHref: '/work/rbfcu-keldon-johnson',
    caseStudyLabel: 'See all 3 spots',
    priority: { agency: 2, brand: 1 },
  },
  {
    id: '945888440',
    client: 'Knorr • Commissioned by Arc Worldwide',
    title: 'Not Your Knorr-Dinary Drive-Thru',
    role: 'Agency Production Partner • Pre-Prod, Filming & Post',
    runtime: '1:36',
    category: 'Agency Partner Proof',
    summary:
      'Trusted by national agency Arc Worldwide to execute a live-action brand activation in San Antonio on schedule and on brief.',
    thumbnail: '/images/knorr-drive-thru.jpg',
    caseStudyHref: '/work/watch/knorr-not-your-knorr-dinary-drive-thru',
    caseStudyLabel: 'View project notes',
    priority: { agency: 1, brand: 4 },
  },
  {
    id: '1180540292',
    client: 'Boot Ranch • Texas Hill Country',
    title: 'Boot Ranch Golf Commercial',
    role: 'Full Production & Post • Broadcast & Digital',
    runtime: '0:30',
    category: 'Luxury Lifestyle',
    summary:
      'Cinematic commercial storytelling built to elevate a premier Hill Country community for regional broadcast and digital.',
    thumbnail:
      'https://i.vimeocdn.com/video/2143095617-e39c8b693c3ea00a300dc8d1e420f37a1a96bfc5d88ac0ba85756d101781db2b-d_1280?region=us',
    caseStudyHref: '/work/watch/boot-ranch-golf-commercial',
    caseStudyLabel: 'Explore the film',
    priority: { agency: 4, brand: 2 },
  },
  {
    id: '1180540640',
    client: 'Upper Deck • 10+ Year Partner',
    title: 'Fleer Brilliants Superman',
    role: 'Animation, Editorial, Sound & Voiceover • 50+ Films',
    runtime: '0:30',
    category: 'Motion & Post',
    summary:
      'Over a decade and 50+ product films for Upper Deck—turning scripts and IP into high-impact motion graphics.',
    thumbnail:
      'https://i.vimeocdn.com/video/2143088826-56135f2076b3f77710a0be575e322fd68adb53699cd66c09a4131a92d53658c2-d_1280?region=us',
    caseStudyHref: '/work/upper-deck-video-production',
    caseStudyLabel: 'Explore Upper Deck work',
    priority: { agency: 3, brand: 5 },
  },
  {
    id: '1206167230',
    client: 'World Car • San Antonio',
    title: 'World Car | Hyundai San Antonio',
    role: 'Automotive Broadcast • Multi-Brand Dealership Spots',
    runtime: '0:30',
    category: 'Automotive',
    summary:
      'Fast-turnaround broadcast commercials for South Texas automotive retail—sharp lighting, clean messaging, ready for air.',
    thumbnail:
      'https://i.vimeocdn.com/video/2174941382-aa516d4a6ec3c02845973c1080be7c3b04a27dd9ab4d77c9cfaac039fbe1cf72-d_1280?region=us',
    caseStudyHref: '/work/watch/world-car-hyundai-san-antonio',
    caseStudyLabel: 'Watch spot',
    priority: { agency: 5, brand: 3 },
  },
  {
    id: '1180537228',
    client: 'ATMA Energy • San Antonio',
    title: 'Brand Story & Customer Testimonials',
    role: '5-Part Series • Interviews, Field Production & Post',
    runtime: '2:38',
    category: 'Brand & Testimonials',
    summary:
      'Human, unscripted customer testimonials and brand storytelling filmed across South Texas with cinema lighting and clean audio.',
    thumbnail:
      'https://i.vimeocdn.com/video/2142669056-a1d485c3059e4da94fdb30c1319e76505c475c83d1c709c6316e84b1b52d94c8-d_1280?region=us',
    caseStudyHref: '/work/watch/san-antonio-production-stories',
    caseStudyLabel: 'See the series',
    priority: { agency: 6, brand: 6 },
  },
]

const CLIENT_ROSTER = [
  'RBFCU',
  'San Antonio Spurs',
  'H-E-B',
  'Unilever',
  'Upper Deck',
  'Arc Worldwide',
  'Carrier',
  'Bass Pro Shops',
  'Kiolbassa',
  'Texas Tech',
]

const LENS_COPY: Record<
  AudienceLens,
  {
    label: string
    eyebrow: string
    headline: string
    accent: string
    body: string
    bullets: string[]
    ctaLabel: string
  }
> = {
  agency: {
    label: 'For Agencies',
    eyebrow: 'Your San Antonio & South Texas Production Bench',
    headline: 'Extra capacity without',
    accent: 'handing over the client.',
    body: 'Whether you need a turnkey local crew, overflow production support for a stacked Q1 calendar, or dedicated post and motion graphics, we slot into your workflow and protect your creative vision.',
    bullets: [
      'Seamless extension of your in-house team—never a competitor',
      'Full cinema camera packages, lighting, grip, and in-house San Antonio studio',
      'Broadcast, digital, and social cutdowns delivered to spec on tight timelines',
    ],
    ctaLabel: 'Send a 2027 brief or bid request',
  },
  brand: {
    label: 'For Brands',
    eyebrow: 'End-to-End Commercial & Brand Production',
    headline: 'One senior team from',
    accent: 'planning through final cut.',
    body: 'From regional broadcast commercials and product launches to executive interviews and customer stories, we handle creative logistics, production, and post under one roof in San Antonio.',
    bullets: [
      'Nearly 15 years producing for major Texas and national brands',
      'Clear budgets, predictable timelines, and zero agency bloat',
      'One shoot engineered to feed TV, web, LinkedIn, and vertical social',
    ],
    ctaLabel: 'Plan a 2027 shoot with us',
  },
}

const CAPABILITIES = [
  {
    num: '01',
    title: 'Pre-Production & Logistics',
    desc: 'Treatments, location scouting across South Texas, casting, permitting, and call sheets handled before cameras roll.',
  },
  {
    num: '02',
    title: 'Cinema Crew & In-House Studio',
    desc: 'RED/ARRI-class cinema packages, Steadicam, lighting, audio, and our own San Antonio production stage.',
  },
  {
    num: '03',
    title: 'Editorial, Color & Sound',
    desc: 'Offline/online edit, broadcast color grading, sound design, and multi-aspect versioning under one roof.',
  },
  {
    num: '04',
    title: 'Motion Graphics & 3D',
    desc: 'Custom title systems, 2D/3D product animation, and visual effects built to match live-action craft.',
  },
]

function splitName(fullName: string) {
  const [firstName = '', ...rest] = fullName.trim().split(/\s+/)
  return { firstName, lastName: rest.join(' ') }
}

export default function Campaign2027Client({
  initialLens,
}: {
  initialLens: AudienceLens
}) {
  const [lens, setLens] = useState<AudienceLens>(initialLens)
  const [reelOpen, setReelOpen] = useState(false)
  const reelDialogRef = useRef<HTMLDialogElement>(null)

  // Inline 2027 inquiry form state
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [company, setCompany] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [inquiryRef, setInquiryRef] = useState('')
  const inFlight = useRef(false)
  const campaignRef = useRef<CampaignAttribution | null>(null)

  useEffect(() => {
    campaignRef.current = captureCampaignAttribution() || readCampaignAttribution()
  }, [])

  const orderedProof = [...PROOF_PIECES].sort(
    (a, b) => a.priority[lens] - b.priority[lens],
  )
  const activeLens = LENS_COPY[lens]

  function openReel() {
    trackAnalyticsEvent(analyticsEvents.portfolioVideoPlayed, {
      videoId: '1203197473',
      title: 'Media Bar Productions Commercials Reel (2027 Campaign)',
    })
    setReelOpen(true)
    reelDialogRef.current?.showModal()
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setStatus('submitting')
    setErrorMessage('')

    try {
      const { firstName, lastName } = splitName(name)
      const lensTag = lens === 'agency' ? '[2027 Campaign — Agency]' : '[2027 Campaign — Brand]'
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          internalTest: isInternalInquiryTest(),
          firstName,
          lastName,
          email,
          company,
          message: `${lensTag}\n\n${message.trim()}`,
          website,
          source: 'contact-quick-question',
          utmSource: campaignRef.current?.utmSource || '2027-campaign',
          utmMedium: campaignRef.current?.utmMedium,
          utmCampaign: campaignRef.current?.utmCampaign || 'media-bar-2027',
          utmContent: campaignRef.current?.utmContent || lens,
          landingPage: campaignRef.current?.landingPage || '/2027',
          firstTouchSource: campaignRef.current?.firstTouchSource,
          referrer: campaignRef.current?.referrer,
          sourcePage: '/2027',
          sourceAction: 'campaign_2027_inquiry',
          sourcePlacement: `campaign_2027_${lens}`,
        }),
      })
      const data = await response.json()

      if (!response.ok) {
        setStatus('error')
        setErrorMessage(
          data?.error || 'Something went wrong. Please email contact@mediabarproductions.com directly.',
        )
        return
      }

      setStatus('success')
      setInquiryRef(data?.inquiryReference || '')
      setName('')
      setEmail('')
      setCompany('')
      setMessage('')
    } catch {
      setStatus('error')
      setErrorMessage('Network error. Please email contact@mediabarproductions.com or call 210-279-9442.')
    } finally {
      inFlight.current = false
    }
  }

  return (
    <main className="c27-page">
      {/* ============================================================
          01 / CINEMATIC HERO
      ============================================================ */}
      <section className="c27-hero" aria-labelledby="c27-hero-title">
        <div className="c27-hero-bg" aria-hidden="true">
          <HomeHeroMedia />
          <div className="c27-hero-scrim" />
        </div>

        <div className="c27-container c27-hero-inner">
          <div className="c27-hero-kicker">
            <span className="c27-pulse-dot" aria-hidden="true" />
            <span>San Antonio &amp; South Texas</span>
            <span className="c27-sep" aria-hidden="true">/</span>
            <span>2027 Production Partner</span>
          </div>

          <h1 id="c27-hero-title" className="c27-hero-title">
            Ready to hit the ground
            <br />
            <span className="c27-hero-title-accent">running in 2027.</span>
          </h1>

          <p className="c27-hero-sub">
            From broadcast commercials to executive stories and motion graphics,{' '}
            <strong>Media Bar Productions</strong> carries projects from planning
            through post—built for agencies that need trusted local firepower and
            brands ready to stand out.
          </p>

          <div className="c27-hero-actions">
            <button
              type="button"
              className="c27-btn-primary"
              onClick={openReel}
              aria-haspopup="dialog"
            >
              <span className="c27-play-tri" aria-hidden="true" />
              Watch Commercials Reel
            </button>
            <a href="#talk-2027" className="c27-btn-secondary">
              Plan a 2027 Project
            </a>
          </div>

          <dl className="c27-stats" aria-label="Media Bar Productions credentials">
            <div className="c27-stat">
              <dt>In Business</dt>
              <dd>~15 Years</dd>
            </div>
            <div className="c27-stat">
              <dt>Broadcast Craft</dt>
              <dd>3 Lone Star Emmys</dd>
            </div>
            <div className="c27-stat">
              <dt>Industry Recognition</dt>
              <dd>15 Telly Awards</dd>
            </div>
            <div className="c27-stat">
              <dt>Infrastructure</dt>
              <dd>In-House Studio &amp; Post</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* ============================================================
          02 / AUDIENCE LENS (AGENCIES VS. BRANDS)
      ============================================================ */}
      <section className="c27-section c27-lens-section" aria-labelledby="c27-lens-heading">
        <div className="c27-container">
          <div className="c27-lens-header">
            <div className="c27-lens-tabs" role="tablist" aria-label="Choose your perspective">
              <button
                type="button"
                role="tab"
                aria-selected={lens === 'agency'}
                className={`c27-lens-tab ${lens === 'agency' ? 'is-active' : ''}`}
                onClick={() => setLens('agency')}
              >
                For Agencies
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lens === 'brand'}
                className={`c27-lens-tab ${lens === 'brand' ? 'is-active' : ''}`}
                onClick={() => setLens('brand')}
              >
                For Brands
              </button>
            </div>
            <p className="c27-lens-hint">
              Select your perspective to tailor the reel below.
            </p>
          </div>

          <div className="c27-lens-card" role="tabpanel">
            <div className="c27-lens-copy">
              <p className="c27-eyebrow">{activeLens.eyebrow}</p>
              <h2 id="c27-lens-heading" className="c27-display-h2">
                {activeLens.headline}{' '}
                <em className="c27-serif-em">{activeLens.accent}</em>
              </h2>
              <p className="c27-body">{activeLens.body}</p>
              <a href="#talk-2027" className="c27-inline-cta">
                {activeLens.ctaLabel} <span aria-hidden="true">→</span>
              </a>
            </div>
            <ul className="c27-lens-list">
              {activeLens.bullets.map((item) => (
                <li key={item}>
                  <span className="c27-check" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ============================================================
          03 / FLAGSHIP PROOF — RBFCU RESTING BANK FACE
      ============================================================ */}
      <section className="c27-section c27-flagship-section" aria-labelledby="c27-flagship-heading">
        <div className="c27-container">
          <div className="c27-section-head">
            <div>
              <p className="c27-eyebrow">Flagship Proof • 2026 Broadcast Campaign</p>
              <h2 id="c27-flagship-heading" className="c27-display-h2">
                RBFCU — <em className="c27-serif-em">Resting Bank Face</em>
              </h2>
            </div>
            <Link href="/work/rbfcu-resting-bank-face" className="c27-ghost-link">
              View full 4-spot case study <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="c27-flagship-grid">
            <div className="c27-flagship-player">
              <VimeoPlayer
                videoId="1245952619"
                title="RBFCU — Resting Bank Face (:30 Broadcast Commercial)"
                thumbnailUrl="https://i.vimeocdn.com/video/2225224357-3d9b557b0bb184716cf347d8ad94589019d78409fb48f5fc5f0fa10867a2ed76-d_1280?region=us"
                lightbox
                eager
              />
            </div>

            <div className="c27-flagship-meta">
              <span className="c27-pill">4-Spot Regional TV &amp; Digital Series</span>
              <h3>Broadcast comedy, casting, cinema lighting &amp; post—built in San Antonio.</h3>
              <p>
                Media Bar Productions produced all four :30 broadcast commercials
                in the <em>Resting Bank Face</em> campaign (<em>Lead Spot</em>,{' '}
                <em>Doctor</em>, <em>Intervention</em>, and <em>Interrogation</em>)
                from pre-production through final broadcast delivery.
              </p>

              <div className="c27-flagship-specs">
                <div>
                  <span className="c27-spec-label">Deliverables</span>
                  <span className="c27-spec-val">4 × :30 Broadcast Spots</span>
                </div>
                <div>
                  <span className="c27-spec-label">Scope</span>
                  <span className="c27-spec-val">Planning → Shoot → Post</span>
                </div>
              </div>

              <div className="c27-bts-mini-strip" aria-label="RBFCU behind-the-scenes frames">
                <div className="c27-bts-mini">
                  <Image
                    src="/images/rbfcu-bts-steadicam.jpg"
                    alt="Media Bar Steadicam operator on RBFCU commercial set"
                    fill
                    sizes="(max-width: 768px) 33vw, 180px"
                  />
                </div>
                <div className="c27-bts-mini">
                  <Image
                    src="/images/rbfcu-bts-campfire.jpg"
                    alt="Night lighting setup on RBFCU commercial production"
                    fill
                    sizes="(max-width: 768px) 33vw, 180px"
                  />
                </div>
                <div className="c27-bts-mini">
                  <Image
                    src="/images/rbfcu-bts-farmmarket.jpg"
                    alt="Daylight exterior commercial shoot with Media Bar crew"
                    fill
                    sizes="(max-width: 768px) 33vw, 180px"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          04 / CURATED WORK SHOWCASE (TAILORED BY LENS)
      ============================================================ */}
      <section className="c27-section c27-work-section" aria-labelledby="c27-work-heading">
        <div className="c27-container">
          <div className="c27-section-head">
            <div>
              <p className="c27-eyebrow">
                Selected Work • Ordered {lens === 'agency' ? 'for Agency Producers' : 'for Brand Leaders'}
              </p>
              <h2 id="c27-work-heading" className="c27-display-h2">
                Proof across <em className="c27-serif-em">every brief.</em>
              </h2>
            </div>
            <Link href="/work" className="c27-ghost-link">
              Browse full portfolio <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="c27-work-grid">
            {orderedProof.map((piece) => (
              <article key={piece.id} className="c27-work-card">
                <div className="c27-work-thumb">
                  <VimeoPlayer
                    videoId={piece.id}
                    title={`${piece.client} — ${piece.title}`}
                    thumbnailUrl={piece.thumbnail}
                    lightbox
                  />
                  <span className="c27-work-badge">{piece.category}</span>
                  <span className="c27-work-runtime">{piece.runtime}</span>
                </div>
                <div className="c27-work-body">
                  <p className="c27-work-client">{piece.client}</p>
                  <h3 className="c27-work-title">{piece.title}</h3>
                  <p className="c27-work-role">{piece.role}</p>
                  <p className="c27-work-summary">{piece.summary}</p>
                  {piece.caseStudyHref ? (
                    <Link href={piece.caseStudyHref} className="c27-work-link">
                      {piece.caseStudyLabel || 'View details'} <span aria-hidden="true">→</span>
                    </Link>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          05 / CLIENT ROSTER STRIP
      ============================================================ */}
      <section className="c27-logos-section" aria-label="Selected clients and partners">
        <div className="c27-container">
          <p className="c27-logos-label">
            Trusted by agencies &amp; brands across Texas and nationwide
          </p>
          <ul className="c27-roster-list">
            {CLIENT_ROSTER.map((client) => (
              <li key={client} className="c27-roster-item">
                {client}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ============================================================
          06 / STUDIO & CAPABILITIES (PROOF OF SCALE)
      ============================================================ */}
      <section className="c27-section c27-studio-section" aria-labelledby="c27-studio-heading">
        <div className="c27-container">
          <div className="c27-section-head">
            <div>
              <p className="c27-eyebrow">Built for Real Production</p>
              <h2 id="c27-studio-heading" className="c27-display-h2">
                Full-scale crew. <em className="c27-serif-em">Own studio.</em>
              </h2>
            </div>
            <Link href="/studio" className="c27-ghost-link">
              Tour the San Antonio studio <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="c27-bts-gallery">
            <div className="c27-bts-frame c27-bts-frame-wide">
              <Image
                src="/images/studio-1.jpg"
                alt="Media Bar Productions San Antonio studio stage"
                fill
                sizes="(max-width: 900px) 100vw, 55vw"
              />
              <span className="c27-bts-caption">In-House San Antonio Studio Stage</span>
            </div>
            <div className="c27-bts-frame">
              <Image
                src="/images/bts-spurs-coyote.jpg"
                alt="On set with the San Antonio Spurs Coyote commercial crew"
                fill
                sizes="(max-width: 900px) 100vw, 45vw"
              />
              <span className="c27-bts-caption">On Set • Spurs Coyote Broadcast Shoot</span>
            </div>
          </div>

          <div className="c27-cap-grid">
            {CAPABILITIES.map((cap) => (
              <div key={cap.num} className="c27-cap-card">
                <span className="c27-cap-num">{cap.num}</span>
                <h3>{cap.title}</h3>
                <p>{cap.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          07 / 2027 CONVERSATION & STUDIO TOUR CTA
      ============================================================ */}
      <section
        id="talk-2027"
        className="c27-section c27-contact-section"
        aria-labelledby="c27-contact-heading"
      >
        <div className="c27-container c27-contact-grid">
          <div className="c27-contact-left">
            <p className="c27-eyebrow">Planning 2027?</p>
            <h2 id="c27-contact-heading" className="c27-display-h2">
              Let’s talk before <em className="c27-serif-em">the brief drops.</em>
            </h2>
            <p className="c27-body">
              You don’t need a locked script or RFP to start the conversation.
              Ask about 2027 availability, agency overflow rates, a quick bid
              range, or come walk our San Antonio studio.
            </p>

            <div className="c27-direct-links">
              <a
                href="mailto:contact@mediabarproductions.com?subject=2027%20Production%20Conversation"
                className="c27-direct-row"
                data-conversion-action="email_our_team"
              >
                <span className="c27-direct-label">Direct Email</span>
                <span className="c27-direct-val">contact@mediabarproductions.com</span>
              </a>
              <a href="tel:+12102799442" className="c27-direct-row">
                <span className="c27-direct-label">Studio Line</span>
                <span className="c27-direct-val">210-279-9442</span>
              </a>
            </div>
            <p className="c27-reply-note">
              A senior producer replies within one business day.
            </p>
          </div>

          <div className="c27-contact-card">
            {status === 'success' ? (
              <div className="c27-form-success" role="status">
                <p className="c27-eyebrow">Message Received</p>
                <h3>We’ve got your note.</h3>
                <p>
                  Ruben’s team will follow up within one business day. If you
                  have a tight deadline, call us directly at{' '}
                  <a href="tel:+12102799442">210-279-9442</a>.
                </p>
                {inquiryRef ? (
                  <p className="c27-ref">Reference: {inquiryRef}</p>
                ) : null}
                <button
                  type="button"
                  className="c27-btn-secondary"
                  onClick={() => setStatus('idle')}
                >
                  Send another note
                </button>
              </div>
            ) : (
              <form className="c27-form" onSubmit={handleSubmit} noValidate>
                <div className="c27-form-head">
                  <h3>Start a 2027 conversation</h3>
                  <div className="c27-mini-toggle" role="group" aria-label="I am with">
                    <button
                      type="button"
                      className={lens === 'agency' ? 'is-active' : ''}
                      onClick={() => setLens('agency')}
                    >
                      Agency
                    </button>
                    <button
                      type="button"
                      className={lens === 'brand' ? 'is-active' : ''}
                      onClick={() => setLens('brand')}
                    >
                      Brand
                    </button>
                  </div>
                </div>

                {/* Honeypot */}
                <div className="c27-hp" aria-hidden="true">
                  <label htmlFor="c27-website">Website</label>
                  <input
                    id="c27-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="c27-field-row">
                  <div className="c27-field">
                    <label htmlFor="c27-name">Your Name *</label>
                    <input
                      id="c27-name"
                      type="text"
                      required
                      placeholder="Alex Rivera"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="c27-field">
                    <label htmlFor="c27-company">Agency or Company</label>
                    <input
                      id="c27-company"
                      type="text"
                      placeholder="Company name"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                    />
                  </div>
                </div>

                <div className="c27-field">
                  <label htmlFor="c27-email">Work Email *</label>
                  <input
                    id="c27-email"
                    type="email"
                    required
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="c27-field">
                  <label htmlFor="c27-message">What’s on your radar for 2027? *</label>
                  <textarea
                    id="c27-message"
                    rows={4}
                    required
                    placeholder={
                      lens === 'agency'
                        ? 'Upcoming bid, local crew need, overflow post, or studio tour...'
                        : 'Commercial campaign, brand film, customer stories, or rough timing...'
                    }
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>

                {status === 'error' ? (
                  <p className="c27-form-error" role="alert">
                    {errorMessage}
                  </p>
                ) : null}

                <button
                  type="submit"
                  className="c27-btn-primary c27-btn-full"
                  disabled={status === 'submitting' || !name.trim() || !email.trim() || !message.trim()}
                >
                  {status === 'submitting' ? 'Sending...' : 'Send to Ruben’s Team'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Commercials Reel Lightbox Modal */}
      <FilmDialog
        dialog={reelDialogRef}
        title="Media Bar Productions — Commercials Reel"
        onClose={() => setReelOpen(false)}
      >
        {reelOpen ? (
          <iframe
            src="https://player.vimeo.com/video/1203197473?autoplay=1&title=0&byline=0&portrait=0&color=CC0000&badge=0"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            title="Media Bar Productions Commercials Reel"
          />
        ) : null}
      </FilmDialog>
    </main>
  )
}
