// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Button } from 'baseui/button'
import { ServerInsertedHTMLContext } from 'next/navigation'
import RootLayout from '../layout'
import manifest from '../manifest'

vi.mock('@vercel/analytics/next', () => ({ Analytics: () => <span data-analytics /> }))
afterEach(() => vi.unstubAllEnvs())

it('mounts Vercel Analytics only in a Vercel deployment', () => {
  const render = () => renderToStaticMarkup(<RootLayout>Scheduler</RootLayout>)
  vi.stubEnv('VERCEL', undefined)
  expect(render()).not.toContain('data-analytics')
  vi.stubEnv('VERCEL', '1')
  expect(render()).toContain('data-analytics')
})

it('renders the document and its Base Web content on the server', () => {
  const callbacks: Array<() => React.ReactNode> = []
  const html = renderToStaticMarkup(
    <ServerInsertedHTMLContext.Provider value={(callback) => callbacks.push(callback)}>
      <RootLayout>
        <Button>Share event</Button>
      </RootLayout>
    </ServerInsertedHTMLContext.Provider>,
  )
  expect(html).toContain('<html lang="en">')
  expect(html).toContain('<button')
  expect(html).toContain('Share event')
  expect(renderToStaticMarkup(<>{callbacks[0]()}</>)).toContain('data-hydrate')
  expect(callbacks[0]()).toBeNull()
})

it('opens the installed scheduler at the root in its own window', () => {
  expect(manifest()).toMatchObject({
    start_url: '/',
    display: 'standalone',
    icons: [{ sizes: '192x192' }, { sizes: '512x512' }],
  })
})
