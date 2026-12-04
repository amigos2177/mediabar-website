import { buildMetadata } from '@/lib/seo'
import {
  BreadcrumbJsonLd,
  EducationalGuideJsonLd,
  FAQPageJsonLd,
} from '@/components/JsonLd'
import { faqSchemaItems } from '@/data/video-production-faq'

const title = 'San Antonio & Texas Video Production Planning FAQ | Media Bar'
const description =
  'Educational guidance about video strategy, budget factors, planning, filming, editing, delivery, and Texas production logistics from Media Bar.'
const path = '/resources/video-production-faq'

export const metadata = buildMetadata({
  title,
  description,
  path,
  ogImage: '/images/media-library/media-bar-bts-33.jpg',
})

export default function VideoProductionFaqLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <EducationalGuideJsonLd
        title={title}
        description={description}
        url={path}
        datePublished="2026-07-20"
        dateModified="2026-09-02"
        image="/images/media-library/media-bar-bts-33.jpg"
      />
      <FAQPageJsonLd faqs={faqSchemaItems()} />
      <BreadcrumbJsonLd items={[
        { name: 'Home', url: '/' },
        { name: 'Video Production FAQ', url: path },
      ]} />
      {children}
    </>
  )
}
