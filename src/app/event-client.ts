import { update } from 'idb-keyval'
import type { MyEvent } from '@/pages/api/my-events'
import type { publicEvent } from '@/lib/events'
import type { createInput, editInput, responseInput } from '@/lib/schedule'
import type { z } from 'zod'

export type SharedEvent = ReturnType<typeof publicEvent>
export type EventDraft = z.infer<typeof createInput>
export type EventEdit = z.infer<typeof editInput>
type Answer = z.infer<typeof responseInput>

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

export function eventRequest(id: string, method: 'PUT', data: Answer): Promise<{ id: string }>
export function eventRequest(
  id: string,
  method: 'GET' | 'POST' | 'PATCH',
  data?: EventDraft | EventEdit,
): Promise<SharedEvent>
export async function eventRequest(
  id: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT',
  data?: EventDraft | EventEdit | Answer,
) {
  const path = id ? '/api/events/' + encodeURIComponent(id) : '/api/events'
  return request(method === 'PUT' ? path + '/response' : path, method, data)
}

export function myEvents(): Promise<MyEvent[]> {
  return request('/api/my-events', 'GET')
}

async function request(path: string, method: string, data?: EventDraft | EventEdit | Answer) {
  const headers = await deviceHeaders()
  const response = await fetch(path, {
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
  if (response.status === 401) throw new Error('Allow site storage in this browser to use your events.')
  if (response.status === 503) throw new Error('Event storage is unavailable on this deployment.')
  if (!response.ok || !result) throw new Error(result?.error ?? 'Something went wrong. Please try again.')
  return result
}
