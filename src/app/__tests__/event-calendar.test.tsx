import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EventCalendar from '../event-calendar'

const day = (number: number) => screen.getByRole('button', { name: new RegExp(`January ${number}, 2027`) })

function mount(dates: string[] = []) {
  const onChange = vi.fn()
  render(<EventCalendar dates={dates} today="2027-01-01" onChange={onChange} />)
  return onChange
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(document, 'elementFromPoint')
})

describe('event date calendar gestures', () => {
  it('keeps a single click and keyboard-generated click available', () => {
    const onChange = mount()
    fireEvent.click(day(5), { detail: 0 })
    expect(onChange).toHaveBeenLastCalledWith(['2027-01-05'])
  })

  it('adds and reverses a mouse-painted range from the starting date state', () => {
    const onChange = mount()
    fireEvent.mouseDown(day(5), { button: 0 })
    fireEvent.mouseEnter(day(8), { buttons: 1 })
    expect(onChange).toHaveBeenLastCalledWith([
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
    ])
    fireEvent.mouseEnter(day(6), { buttons: 1 })
    expect(onChange).toHaveBeenLastCalledWith(['2027-01-05', '2027-01-06'])
    fireEvent.click(day(6), { detail: 1 })
    expect(onChange).toHaveBeenLastCalledWith(['2027-01-05', '2027-01-06'])
  })

  it('removes a painted range while preserving selections outside it', () => {
    const onChange = mount(['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-15'])
    fireEvent.mouseDown(day(5), { button: 0 })
    fireEvent.mouseEnter(day(7), { buttons: 1 })
    expect(onChange).toHaveBeenLastCalledWith(['2027-01-15'])
  })

  it('leaves an ordinary swipe available to scroll and paints only after a short hold', () => {
    vi.useFakeTimers()
    const onChange = mount()
    const touches = [{ clientX: 30, clientY: 40 }]
    fireEvent.touchStart(day(5), { touches })
    expect(fireEvent.touchMove(day(5), { touches })).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.touchCancel(day(5))
    act(() => vi.advanceTimersByTime(350))
    expect(onChange).not.toHaveBeenCalled()

    const target = day(5)
    const last = day(7)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => last })
    fireEvent.touchStart(target, { touches })
    act(() => vi.advanceTimersByTime(300))
    expect(onChange).toHaveBeenLastCalledWith(['2027-01-05'])
    expect(fireEvent.touchMove(target, { touches: [{ clientX: 80, clientY: 40 }] })).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith(['2027-01-05', '2027-01-06', '2027-01-07'])
    expect(fireEvent.touchEnd(target)).toBe(false)
  })
})
