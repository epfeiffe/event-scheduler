import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import Home from '../standalone'
import Providers from '../providers'

function renderPage() {
  render(
    <Providers>
      <Home />
    </Providers>,
  )
  const table = screen.getByRole('table')
  return {
    table,
    slots: within(table).getAllByRole('button'),
    share: screen.getByRole('button', { name: 'Share times' }),
  }
}

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 11, 28, 10))
  // jsdom does not implement the native dialog methods.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Availability grid', () => {
  it('starts with empty half hours and lets people combine, split and remove ranges', () => {
    const { table, slots, share } = renderPage()
    expect(slots).toHaveLength(7 * 24)
    expect(table.querySelector('[aria-pressed=true]')).toBeNull()
    expect(share.hasAttribute('disabled')).toBe(true)
    fireEvent.click(slots[14])
    fireEvent.click(slots[0])
    fireEvent.click(slots[7])
    expect(screen.getByText('8 AM – 9:30 AM')).toBeTruthy()
    expect(share.hasAttribute('disabled')).toBe(false)

    fireEvent.click(slots[7])
    expect(slots[7].getAttribute('aria-pressed')).toBe('false')
    const expand = screen.getByRole('button', { name: '1 hr selected' })
    fireEvent.click(expand)
    expect(expand.getAttribute('aria-expanded')).toBe('true')
    const [first, second] = screen.getAllByRole('button', { name: /^Remove/ })
    expect(first.getAttribute('aria-label')).toBe('Remove Mon, Dec 28, 8 AM – 8:30 AM')
    fireEvent.click(first)
    expect(slots[14].getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(second)
    expect(share.hasAttribute('disabled')).toBe(true)
    expect(expand.getAttribute('aria-expanded')).toBe('false')
  })

  it('paints a rectangle, restores cells when reversing, and erases from a selected slot', () => {
    const { table, slots } = renderPage()
    const count = () => table.querySelectorAll('[aria-pressed=true]').length
    fireEvent.mouseDown(slots[0])
    fireEvent.mouseEnter(slots[15], { buttons: 1 })
    expect(count()).toBe(6)
    fireEvent.mouseEnter(slots[7], { buttons: 1 })
    expect(count()).toBe(2)
    fireEvent.mouseUp(slots[7])
    fireEvent.mouseEnter(slots[8], { buttons: 0 })
    expect(count()).toBe(2)
    fireEvent.mouseDown(slots[7])
    fireEvent.mouseEnter(slots[0], { buttons: 1 })
    expect(count()).toBe(0)
    fireEvent.mouseLeave(table)
    fireEvent.mouseEnter(slots[2], { buttons: 1 })
    expect(count()).toBe(0)
  })

  it('allows a swipe to scroll but selects a range after a hold and suppresses the extra click', () => {
    vi.useRealTimers()
    vi.useFakeTimers()
    const { slots, table } = renderPage()
    const touches = [{ clientX: 40, clientY: 85 }]
    const count = () => table.querySelectorAll('[aria-pressed=true]').length
    fireEvent.touchStart(slots[0], { touches })
    expect(fireEvent.touchMove(slots[0], { touches })).toBe(true)
    act(() => vi.advanceTimersByTime(350))
    expect(count()).toBe(0)

    // jsdom doesn't compute positions, so simulate hitting the second row.
    const elementFromPoint = vi.fn().mockReturnValue(slots[7])
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: elementFromPoint })
    try {
      fireEvent.touchStart(slots[0], { touches })
      act(() => vi.advanceTimersByTime(350))
      expect(count()).toBe(1)
      expect(fireEvent.touchMove(slots[0], { touches })).toBe(false)
      expect(elementFromPoint).toHaveBeenCalledWith(40, 85)
      expect(count()).toBe(2)
      expect(fireEvent.touchEnd(slots[0])).toBe(false)
      fireEvent.touchStart(slots[7], { touches })
      fireEvent.touchCancel(slots[7])
      act(() => vi.advanceTimersByTime(350))
      expect(count()).toBe(2)
    } finally {
      Reflect.deleteProperty(document, 'elementFromPoint')
    }
  })

  it('moves a single tab stop using the arrow keys and stops at the edge', () => {
    const { slots } = renderPage()
    expect(slots.filter((slot) => slot.tabIndex === 0)).toEqual([slots[0]])
    const move = (index: number, key: string, target: number) => {
      fireEvent.keyDown(slots[index], { key })
      expect(document.activeElement).toBe(slots[target])
    }
    move(0, 'ArrowRight', 1)
    move(1, 'ArrowDown', 8)
    move(8, 'ArrowLeft', 7)
    move(7, 'ArrowUp', 0)
    move(0, 'ArrowLeft', 0)
    move(0, 'Tab', 0)
  })

  it('keeps dates distinct across weeks and clears the entire selection', () => {
    const { slots } = renderPage()
    fireEvent.click(slots[0])
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    const nextMonday = screen.getByRole('button', { name: 'Mon, Jan 4, 8 AM to 8:30 AM' })
    expect(nextMonday.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(nextMonday)
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(
      screen.getByRole('button', { name: 'Mon, Dec 28, 8 AM to 8:30 AM' }).getAttribute('aria-pressed'),
    ).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByRole('columnheader', { current: 'date' }).textContent).toBe('Mon28')
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.queryByRole('listitem')).toBeNull()
  })
})

describe('Sharing', () => {
  it('shares an ordered message with the local time zone through the native share sheet', () => {
    const send = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { share: send })
    const { slots, share } = renderPage()
    fireEvent.click(slots[4])
    fireEvent.click(slots[0])
    fireEvent.click(share)
    expect(send).toHaveBeenCalledWith({
      text: [
        `I'm free at these times (${Intl.DateTimeFormat().resolvedOptions().timeZone}):`,
        'Dec 28, 2026: 8 AM – 8:30 AM',
        'Jan 1, 2027: 8 AM – 8:30 AM',
      ].join('\n'),
    })
  })

  it('respects cancellation and offers manual copy if sharing and clipboard access fail', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'))
      .mockRejectedValueOnce(new Error('Sharing unavailable'))
    vi.stubGlobal('navigator', { share: send })
    const { slots, share } = renderPage()
    fireEvent.click(slots[0])
    fireEvent.click(share)
    await Promise.resolve()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(share)
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Copy times' }))
    const message = within(dialog).getByRole('textbox') as HTMLTextAreaElement
    expect(message.selectionEnd - message.selectionStart).toBe(message.value.length)
    expect(within(dialog).getByRole('status').textContent).toContain('Copy the selected text')
  })

  it('copies the message when the browser has no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { slots, share } = renderPage()
    fireEvent.click(slots[0])
    fireEvent.click(share)
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Copy times' }))
    expect(await screen.findByText('Copied to clipboard')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Dec 28, 2026: 8 AM – 8:30 AM'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('explains how to select times and install the app', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }))
    expect(screen.getByRole('dialog').textContent).toContain('Add to Home Screen')
  })
})
