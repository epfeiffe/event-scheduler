import { update } from 'idb-keyval'
import type { publicEvent } from '@/lib/events'
import type { createInput, editInput } from '@/lib/schedule'
import type { z } from 'zod'

export type SharedEvent = ReturnType<typeof publicEvent>
export type EventDraft = z.infer<typeof createInput>
export type EventEdit = z.infer<typeof editInput>

export const eventPath = (id: string) => `/e/${encodeURIComponent(id)}`

async function deviceHeaders(): Promise<Record<string, string>> {
  try {
    // One transaction prevents simultaneous first visits in two tabs from creating different identities.
    let device = ''
    await update<string>('scheduler-device', (current) => {
      device = current ?? crypto.randomUUID()
      return device
    })
    return { 'X-Scheduler-Device': device }
  } catch {
    // Public reads and existing HTTP-only cookies still work with IndexedDB blocked.
    return {}
  }
}

export async function eventRequest(
  id: string,
  method: 'GET' | 'POST' | 'PATCH',
  data?: EventDraft | EventEdit,
): Promise<SharedEvent> {
  const headers = await deviceHeaders()
  const response = await fetch(id ? '/api/events/' + encodeURIComponent(id) : '/api/events', {
    method,
    headers: { ...headers, 'Content-Type': 'application/json' },
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    body: JSON.stringify(data),
  }).catch(() => {
    throw new Error('Could not reach Event Scheduler. Check your connection and try again.')
  })
  const result = await response.json().catch(() => null)
  if (response.status === 401) throw new Error('Allow site storage in this browser to save changes.')
  if (response.status === 503) throw new Error('Event storage is unavailable on this deployment.')
  if (!response.ok || !result) throw new Error(result?.error ?? 'Something went wrong. Please try again.')
  return result
}
