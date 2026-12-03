import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ArchiveCalendar } from '../components/ArchiveCalendar'
import { describe, expect, it } from 'vitest'
import { calendarMonth, shiftCalendarMonth } from './archiveCalendar'

describe('archive calendar', () => {
  it('renders an empty past date as a selectable day', () => {
    const markup = renderToStaticMarkup(createElement(ArchiveCalendar, {
      date: '2026-11-27',
      today: '2026-12-03',
      sky: {},
      lang: 'en',
      onChange: () => {},
    }))
    expect(markup).toMatch(/<button[^>]*aria-label="November 27, Friday"[^>]*aria-pressed="true"[^>]*><span>27<\/span><\/button>/)
  })

  it('aligns the first day of a month to a Monday-first week', () => {
    const december = calendarMonth('2026-12-03')
    expect(december.leadingDays).toBe(1)
    expect(december.dates[0]).toBe('2026-12-01')
    expect(december.dates.at(-1)).toBe('2026-12-31')
  })

  it('includes February 29 in leap years', () => {
    expect(calendarMonth('2024-02-27').dates.at(-1)).toBe('2024-02-29')
    expect(calendarMonth('2025-02-27').dates.at(-1)).toBe('2025-02-28')
  })

  it('moves across months of different lengths and across the year boundary', () => {
    expect(shiftCalendarMonth('2026-03-31', -1)).toBe('2026-02-01')
    expect(shiftCalendarMonth('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftCalendarMonth('2027-01-31', -1)).toBe('2026-12-01')
  })
})