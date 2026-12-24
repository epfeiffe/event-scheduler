import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider as StyletronProvider } from 'styletron-react'
import { styletron } from '@/styletron'
import Home from '../page'

afterEach(cleanup)

function renderHome() {
  render(<StyletronProvider value={styletron}><Home /></StyletronProvider>)
}

describe('Availability grid', () => {
  it('starts with all five weekdays unselected and toggles individual slots', () => {
    renderHome()
    const cells = screen.getAllByRole('cell')
    expect(cells).toHaveLength(5 * 12)
    expect(cells.every(cell => !cell.classList.contains('selected'))).toBe(true)
    fireEvent.click(cells[0])
    expect(cells[0].classList.contains('selected')).toBe(true)
    expect(cells[1].classList.contains('selected')).toBe(false)
    fireEvent.click(cells[0])
    expect(cells[0].classList.contains('selected')).toBe(false)
  })

  it('selects or erases while dragging and ignores hover and repeated passes', () => {
    renderHome()
    const [first, second, third] = screen.getAllByRole('cell')
    fireEvent.mouseDown(first)
    fireEvent.mouseMove(second, { buttons: 1 })
    fireEvent.mouseMove(second, { buttons: 1 })
    fireEvent.mouseMove(third, { buttons: 0 })
    expect(second.classList.contains('selected')).toBe(true)
    expect(third.classList.contains('selected')).toBe(false)

    fireEvent.click(first)
    fireEvent.mouseDown(first)
    fireEvent.mouseMove(second, { buttons: 1 })
    fireEvent.mouseMove(second, { buttons: 1 })
    expect(second.classList.contains('selected')).toBe(false)
    expect(first.classList.contains('selected')).toBe(true)
  })

  it('logs only the current selection', () => {
    renderHome()
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const [monday, tuesday] = screen.getAllByRole('cell')
    fireEvent.click(monday)
    fireEvent.click(tuesday)
    fireEvent.click(monday)
    fireEvent.click(screen.getByRole('button', { name: 'Log Selected Slots' }))
    expect(log).toHaveBeenCalledWith('Selected slots:', 'Tue-8:00')
  })
})

describe('Event creation', () => {
  it('prevents duplicate submissions while waiting and displays the created ID', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ id: 42 }))
    vi.stubGlobal('fetch', request)
    vi.stubGlobal('alert', vi.fn())
    renderHome()
    const button = screen.getByRole('button', { name: 'Create Event' })
    fireEvent.click(button)
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.click(button)
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('/api/events', expect.objectContaining({ method: 'POST' }))
    await screen.findByText('Created Event ID: 42')
    expect(button.hasAttribute('disabled')).toBe(false)
  })

  it.each([
    ['server', () => Promise.resolve(new Response(null, { status: 500 })), 'Failed to create event'],
    ['network', () => Promise.reject(new Error('Offline')), 'Error creating event: Error: Offline'],
  ] as const)('shows a %s error and allows another attempt', async (_, request, message) => {
    vi.stubGlobal('fetch', request)
    const alert = vi.fn()
    vi.stubGlobal('alert', alert)
    renderHome()
    const button = screen.getByRole('button', { name: 'Create Event' })
    fireEvent.click(button)
    await waitFor(() => expect(alert).toHaveBeenCalledWith(message))
    expect(screen.queryByText(/Created Event ID/)).toBeNull()
    expect(button.hasAttribute('disabled')).toBe(false)
  })
})
