'use client'

import { useRef, useState } from 'react'
import { useServerInsertedHTML } from 'next/navigation'
import { BaseProvider, createLightTheme } from 'baseui'
import { Provider as StyletronProvider } from 'styletron-react'
import { Client, Server } from 'styletron-engine-monolithic'

import { InstallProvider } from './install-provider'

const theme = createLightTheme({
  primaryFontFamily: 'var(--font)',
  primaryA: '#172d4b',
  primary: '#1367e8',
  primary50: '#f3f8ff',
  primary100: '#e5f0ff',
  primary200: '#d5e7ff',
  primary300: '#b4d4ff',
  primary600: '#0b4bbd',
  primary700: '#1059cb',
  accent: '#1367e8',
})

export default function Providers({ children }: { children: React.ReactNode }) {
  // Isolate server styles per render and reuse the emitted rules during hydration.
  const [engine] = useState(() =>
    typeof window === 'undefined'
      ? new Server()
      : new Client({ hydrate: document.querySelectorAll('style[data-hydrate]') }),
  )

  // Next may flush several times. Styletron expects a single hydration tag.
  const emitted = useRef(0)
  useServerInsertedHTML(() => {
    if (!(engine instanceof Server)) return null
    const [sheet] = engine.getStylesheets()
    const css = sheet.css.slice(emitted.current)
    if (!css) return null
    const attrs = emitted.current === 0 ? sheet.attrs : {}
    emitted.current = sheet.css.length
    return <style {...attrs} dangerouslySetInnerHTML={{ __html: css }} />
  })

  return (
    <StyletronProvider value={engine}>
      <BaseProvider theme={theme}>
        <InstallProvider>{children}</InstallProvider>
      </BaseProvider>
    </StyletronProvider>
  )
}
