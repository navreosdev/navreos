import type { Metadata, Viewport } from 'next'
import { Doto, IBM_Plex_Mono } from 'next/font/google'

import { CrtController } from '@/components/animations/CrtController'
import { MotionController } from '@/components/animations/MotionController'
import { StoreHydrator } from '@/components/animations/StoreHydrator'
import { SITE } from '@/config/site'
import { LINKS, xHandle } from '@/config/token'

import './globals.css'

const X_HANDLE = xHandle(LINKS.x) ?? undefined

const plex = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-plex', display: 'swap' })
const doto = Doto({ subsets: ['latin'], weight: 'variable', axes: ['ROND'], variable: '--font-doto', display: 'swap' })

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: { title: SITE.title, description: SITE.secondary, type: 'website', siteName: SITE.name, images: [{ url: '/brand/social-card.png', width: 1200, height: 630, alt: `${SITE.name}: ${SITE.tagline}` }] },
  twitter: { card: 'summary_large_image', site: X_HANDLE, creator: X_HANDLE, title: SITE.title, description: SITE.secondary, images: ['/brand/social-card.png'] },
}

export const viewport: Viewport = { themeColor: '#050805', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plex.variable} ${doto.variable}`} suppressHydrationWarning>
      <body className="crt">
        <MotionController />
        <StoreHydrator />
        <CrtController />
        {children}
      </body>
    </html>
  )
}
