// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Button } from 'baseui/button'
import RootLayout from '../layout'

it('renders the document and its Base Web content on the server', () => {
  const html = renderToStaticMarkup(
    <RootLayout>
      <Button>Share event</Button>
    </RootLayout>,
  )
  expect(html).toContain('<html lang="en">')
  expect(html).toContain('<button')
  expect(html).toContain('Share event')
})
