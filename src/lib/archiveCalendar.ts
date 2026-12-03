import { dateKey, keyToDate } from './storage'

export function shiftCalendarMonth(date: string, months: number): string {
  const first = keyToDate(date)
  first.setMonth(first.getMonth() + months, 1)
  return dateKey(first)
}

export function calendarMonth(date: string) {
  const first = keyToDate(shiftCalendarMonth(date, 0))
  const last = keyToDate(shiftCalendarMonth(date, 1))
  last.setDate(0)
  const dates = Array.from({ length: last.getDate() }, (_, index) => {
    const day = new Date(first)
    day.setDate(index + 1)
    return dateKey(day)
  })
  return { first, leadingDays: (first.getDay() + 6) % 7, dates }
}