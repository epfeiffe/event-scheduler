import { createContext, useEffect, useRef, useState } from 'react'

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }

// The browser offers installation once per document, even when the first route is a shared link.
export const InstallContext = createContext<{ installed: boolean; show: () => Promise<boolean> } | null>(null)

export function InstallProvider({ children }: { children: React.ReactNode }) {
  const prompt = useRef<InstallPrompt | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    function capture(event: Event) {
      event.preventDefault()
      prompt.current = event as InstallPrompt
    }
    function done() {
      prompt.current = null
      setInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', done)
    }
  }, [])

  async function show() {
    const offer = prompt.current
    prompt.current = null
    if (offer) {
      try {
        const { outcome } = await offer.prompt()
        if (outcome === 'accepted') setInstalled(true)
        return true
      } catch {
        // The browser can revoke the offer. Keep the manual instructions available.
      }
    }
    return false
  }

  return <InstallContext.Provider value={{ installed, show }}>{children}</InstallContext.Provider>
}
