import type { Metadata } from 'next'
import Layout from '@/components/Layout'
import Campaign2027Client from './Campaign2027Client'
import './campaign-2027.css'

export const metadata: Metadata = {
  title: 'Ready for 2027 | Media Bar Productions — San Antonio & South Texas',
  description:
    'Commercials, brand films, and executive stories from planning through post. Nearly 15 years in San Antonio, 3 Lone Star Emmys, 15 Telly Awards, and a full in-house studio.',
  alternates: {
    canonical: 'https://www.mediabarproductions.com/2027',
  },
  openGraph: {
    title: 'Ready to Hit the Ground Running in 2027 | Media Bar Productions',
    description:
      'San Antonio & South Texas commercial production partner for agencies and brands. From planning through post.',
    url: 'https://www.mediabarproductions.com/2027',
    type: 'website',
    images: [
      {
        url: 'https://www.mediabarproductions.com/images/commercials-reel-spurs-coyote.jpg',
        width: 1200,
        height: 675,
        alt: 'Media Bar Productions — 2027 Commercial & Brand Production Partner',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ready to Hit the Ground Running in 2027 | Media Bar Productions',
    description:
      'Commercials, brand films, and executive stories from planning through post in San Antonio & South Texas.',
    images: ['https://www.mediabarproductions.com/images/commercials-reel-spurs-coyote.jpg'],
  },
}

export default async function Campaign2027Page({
  searchParams,
}: {
  searchParams: Promise<{ for?: string }>
}) {
  const params = await searchParams
  const initialLens = params?.for === 'brand' ? 'brand' : 'agency'

  return (
    <Layout hideContactPrompt>
      <Campaign2027Client initialLens={initialLens} />
    </Layout>
  )
}
