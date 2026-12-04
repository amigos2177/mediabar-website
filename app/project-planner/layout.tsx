import { buildMetadata } from '@/lib/seo'
import { BreadcrumbJsonLd } from '@/components/JsonLd'

export const metadata = buildMetadata({
  title: 'Plan Your San Antonio Video Project | Media Bar Productions',
  description: 'Plan your video project in four guided steps. Share goals, deliverables, timeline, and shoot location with our San Antonio production team.',
  path: '/project-planner',
})

export default function ProjectPlannerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <BreadcrumbJsonLd items={[
        { name: 'Home', url: '/' },
        { name: 'Project Planner', url: '/project-planner' },
      ]} />
      {children}
    </>
  )
}
