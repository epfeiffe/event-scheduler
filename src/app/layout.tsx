import type { Metadata, Viewport } from 'next'
import { Analytics } from '@vercel/analytics/next'
import Providers from './providers'
import './globals.css'

export const metadata: Metadata = {
  title: 'Event Scheduler',
  description: 'Select your availability and share times with friends.',
  appleWebApp: { capable: true, title: 'Scheduler' },
  icons: { apple: '/apple-touch-icon.png' },
}

export const viewport: Viewport = {
  themeColor: '#f3f8ff',
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
        {process.env.VERCEL === '1' && <Analytics />}
      </body>
    </html>
  )
}
