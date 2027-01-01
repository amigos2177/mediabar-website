import type { Metadata } from 'next'
import Link from 'next/link'
import Layout from '@/components/Layout'
import { BreadcrumbJsonLd } from '@/components/JsonLd'
import QuickContactBar from '@/components/QuickContactBar'
import VimeoPlayer from '@/components/VimeoPlayer'
import styles from '../upper-deck-video-production/page.module.css'

const path = '/work/knorr-not-your-knorr-dinary-drive-thru'

export const metadata: Metadata = {
  title: 'H-E-B & Knorr Effie Finalist Case Study | Media Bar',
  description:
    'How Media Bar Productions handled pre-production, filming, and post-production for Arc Worldwide’s H-E-B and Knorr “Not Your Knorr-Dinary Drive-Thru” 2025 Effie Finalist campaign.',
  alternates: { canonical: path },
  openGraph: {
    title: 'H-E-B & Knorr: Not Your Knorr-Dinary Drive-Thru (2025 Effie Finalist)',
    description:
      'Contributing video production for the 2025 Effie Awards finalist brand activation for Knorr and H-E-B in Texas, commissioned by Arc Worldwide.',
    url: path,
    type: 'article',
    images: [
      {
        url: '/images/knorr-drive-thru.jpg',
        alt: 'H-E-B and Knorr Not Your Knorr-Dinary Drive-Thru campaign film produced by Media Bar Productions',
      },
    ],
  },
}

export default function KnorrCaseStudyPage() {
  return (
    <Layout>
      <BreadcrumbJsonLd
        items={[
          { name: 'Home', url: '/' },
          { name: 'Our Work', url: '/work' },
          { name: 'H-E-B & Knorr Case Study', url: path },
        ]}
      />
      <main className={styles.page}>
        <div className={styles.wrap}>
          <header className={styles.hero}>
            <Link className={styles.back} href="/work">← Our work</Link>
            <p className={styles.eyebrow}>H-E-B &amp; Knorr · 2025 Effie Awards Finalist</p>
            <h1>
              Not Your Knorr-Dinary{' '}
              <br />
              <span>Drive-Thru.</span>
            </h1>
            <p className={styles.intro}>
              Commissioned by Arc Worldwide for Knorr and H-E-B, Media Bar Productions handled
              pre-production, filming, and post-production for a live Texas retail activation
              recognized as a 2025 Effie Awards Finalist.
            </p>
            <div className={styles.actions}>
              <a className={styles.primary} href="#watch-film">Watch the campaign film</a>
              <Link className={styles.textLink} href="/project-planner">Plan an agency or brand shoot →</Link>
            </div>
          </header>

          <section id="watch-film" className={styles.section} aria-labelledby="film-title">
            <p className={styles.eyebrow}>Campaign film · 1:36</p>
            <h2 id="film-title">See the finished activation film.</h2>
            <div style={{ marginTop: '24px', position: 'relative', aspectRatio: '16 / 9' }}>
              <VimeoPlayer
                videoId="945888440"
                title="Knorr — Not Your Knorr-Dinary Drive-Thru by Media Bar Productions"
                thumbnailUrl="/images/knorr-drive-thru.jpg"
                eager
              />
            </div>
          </section>

          <section className={styles.section} aria-labelledby="scope-title">
            <p className={styles.eyebrow}>Production scope</p>
            <h2 id="scope-title">How Media Bar supported the campaign.</h2>
            <div className={styles.scope}>
              <article>
                <span className={styles.number}>01</span>
                <h3>Pre-production &amp; agency alignment</h3>
                <p>
                  Commissioned by Arc Worldwide, our San Antonio production team coordinated
                  scheduling, crew roles, coverage plans, and on-site logistics ahead of the live
                  retail activation so every reaction and brand moment was captured cleanly.
                </p>
              </article>
              <article>
                <span className={styles.number}>02</span>
                <h3>Live activation &amp; food filming</h3>
                <p>
                  Filming a live retail experience with real shoppers and freshly prepared food
                  demands fast camera movement, reliable field audio, and appetizing culinary
                  visuals without slowing down the guest experience.
                </p>
              </article>
              <article>
                <span className={styles.number}>03</span>
                <h3>Post-production &amp; campaign finish</h3>
                <p>
                  Media Bar completed editorial, pacing, color, audio finishing, and final delivery
                  in-house—shaping the live footage into a tight 1:36 campaign story built for
                  brand, agency, and awards review.
                </p>
              </article>
            </div>
          </section>

          <section className={styles.relationship} aria-labelledby="recognition-title">
            <div>
              <p className={styles.eyebrow}>Recognition &amp; agency partnerships</p>
              <h2 id="recognition-title">
                2025 Effie Awards{' '}
                <br />
                Finalist.
              </h2>
            </div>
            <div>
              <p>
                H-E-B&rsquo;s &ldquo;Not Your Knorr-Dinary Drive-Thru&rdquo; campaign for Knorr was
                named a 2025 Effie Awards Finalist, with Media Bar Productions credited as the
                contributing production company.
              </p>
              <p>
                National agencies and consumer brands bring our San Antonio crew in when a Texas
                shoot combines commercial craft, real-world event capture, and culinary visual
                storytelling. Explore our{' '}
                <Link href="/video-production/commercials" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
                  commercial video production
                </Link>
                ,{' '}
                <Link href="/video-production/food" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
                  food &amp; beverage video
                </Link>
                , and{' '}
                <Link href="/about/awards" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
                  full awards record
                </Link>
                .
              </p>
            </div>
          </section>

          <section className={styles.cta} aria-labelledby="cta-title">
            <p className={styles.eyebrow}>Agency &amp; brand production in Texas</p>
            <h2 id="cta-title">Planning a brand activation or campaign film?</h2>
            <p>
              Share your creative direction, timeline, and Texas location. Our San Antonio crew
              handles local production, filming, and post-production without coast-to-coast travel
              overhead.
            </p>
            <Link className={styles.primary} href="/project-planner">Start a project</Link>
          </section>
        </div>
        <QuickContactBar />
      </main>
    </Layout>
  )
}
