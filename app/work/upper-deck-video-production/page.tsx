import type { Metadata } from 'next'
import Link from 'next/link'
import Layout from '../../../components/Layout'
import { BreadcrumbJsonLd } from '../../../components/JsonLd'
import QuickContactBar from '../../../components/QuickContactBar'
import WorkFilmCards from '../../../components/WorkFilmCards'
import { workProjects } from '../../../data/work-projects'
import styles from './page.module.css'

const path = '/work/upper-deck-video-production'
const films = workProjects.find((project) => project.slug === 'fleer-brilliants-superman')!.selectedVideos!

export const metadata: Metadata = {
  title: 'Upper Deck Video Production Case Study | San Antonio | Media Bar',
  description: 'Ten years and more than 50 videos for Upper Deck: conference coverage, athlete autograph signings, and work on two national animated commercials aired on ESPN.',
  alternates: { canonical: path },
  openGraph: {
    title: 'Upper Deck: 10 Years of Video Production',
    description: 'A production relationship spanning conferences, athlete signings, and national animated commercials.',
    url: path,
    images: [{ url: films[0].thumbnail, alt: 'Michael Jordan 25th Anniversary film for Upper Deck' }],
  },
}

export default function UpperDeckCaseStudy() {
  return (
    <Layout>
      <BreadcrumbJsonLd items={[{ name: 'Home', url: '/' }, { name: 'Our Work', url: '/work' }, { name: 'Upper Deck', url: path }]} />
      <main className={styles.page}>
        <div className={styles.wrap}>
          <header className={styles.hero}>
            <Link className={styles.back} href="/work">← Our work</Link>
            <p className={styles.eyebrow}>Upper Deck / Case Study</p>
            <h1>10 years.{' '}<br /><span>More than 50 videos.</span></h1>
            <p className={styles.intro}>From conferences and athlete autograph signings to national animated commercials, Media Bar Productions has worked with Upper Deck across a decade of video production.</p>
            <div className={styles.actions}>
              <a className={styles.primary} href="#selected-work">Watch selected work</a>
              <Link className={styles.textLink} href="/project-planner">Start a project →</Link>
            </div>
          </header>

          <section className={styles.section} aria-labelledby="scope-title">
            <p className={styles.eyebrow}>The work</p>
            <h2 id="scope-title">One client. A wide range of productions.</h2>
            <div className={styles.scope}>
              <article><span className={styles.number}>01</span><h3>Conferences</h3><p>Video production for Upper Deck conferences, filming the people and moments that bring the company together.</p></article>
              <article><span className={styles.number}>02</span><h3>Athlete signings</h3><p>Filming autograph signings with athletes including Mike Tyson, Connor McDavid, and Tiger Woods.</p></article>
              <article><span className={styles.number}>03</span><h3>National commercials</h3><p>Work on two national animated commercials for Upper Deck featuring Michael Jordan, aired on ESPN.</p></article>
            </div>
          </section>

          <section className={styles.relationship} aria-labelledby="relationship-title">
            <div><p className={styles.eyebrow}>The partnership</p><h2 id="relationship-title">Quality. Deadlines.{' '}<br />Communication.</h2></div>
            <div>
              <p>Across 10 years and more than 50 videos, our work with Upper Deck has spanned live corporate conferences, high-profile athlete autograph signings (including Mike Tyson, Connor McDavid, and Tiger Woods), product launch videos, and national animated commercials featuring Michael Jordan that aired on ESPN.</p>
              <p>Long-term brand partnerships work when one production team can move cleanly across formats—from on-location <Link href="/video-production/events" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>conference coverage</Link> and <Link href="/video-production/commercials" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>commercial production</Link> to <Link href="/video-production/motion-graphics" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>motion graphics and animation</Link>—without losing brand consistency or missing release deadlines.</p>
            </div>
          </section>

          <section id="selected-work" className={styles.section} aria-labelledby="films-title">
            <p className={styles.eyebrow}>Selected motion graphics</p>
            <h2 id="films-title">See the work for Upper Deck.</h2>
            <p className={styles.sectionIntro}>A selection from our work across sports and entertainment properties.</p>
            <p className={styles.sectionIntro}>Media Bar Productions has worked with Upper Deck for more than 10 years. For the Fleer Brilliants Superman product video, Upper Deck supplied the concept and script, and Media Bar brought it to life through animation, editing, sound, and voiceover.</p>
            <p className={styles.sectionIntro}>Planning an animated project? Explore our{' '}
              <Link href="/video-production/motion-graphics" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>motion graphics and animation services</Link>.
            </p>
            <WorkFilmCards films={films} />
            <Link className={styles.textLink} href="/work/watch/fleer-brilliants-superman">Also watch: Fleer Brilliants Superman →</Link>
          </section>

          <section className={styles.cta} aria-labelledby="cta-title">
            <p className={styles.eyebrow}>Your next production</p>
            <h2 id="cta-title">Need a production partner?</h2>
            <p>Tell us what you need to make, when you need it, and where it will be seen. Start with one project or tell us about an ongoing need.</p>
            <Link className={styles.primary} href="/project-planner">Start a project</Link>
          </section>
        </div>
        <QuickContactBar />
      </main>
    </Layout>
  )
}
