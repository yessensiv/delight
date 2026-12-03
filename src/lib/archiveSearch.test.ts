import { describe, expect, it } from 'vitest'
import { searchArchive } from './archiveSearch'
import { emptyDay, type Day, type Entry } from './storage'

const entry = (id: string, text: string, minutes: number): Entry => ({ id, text, minutes, createdAt: 0 })
const evening = entry('train', 'Вечерний поезд', 19 * 60)
const morning = entry('cafe', 'Открыли уютную кофейню с ёлкой', 8 * 60 + 5)
const days: Day[] = [
  { ...emptyDay('2025-12-02'), name: 'Первый снег', place: { name: 'Алматы', lat: 43, lon: 77 }, entries: [evening, morning] },
  { ...emptyDay('2025-12-01'), entries: [entry('station', 'Успел на поезд', 6 * 60)] },
]

describe('searchArchive', () => {
  it('finds saved places by either the original or localized name', () => {
    expect(searchArchive(days, 'Almaty')[0]?.day).toBe(days[0])
    expect(searchArchive(days, 'Алматы')[0]?.day).toBe(days[0])
  })

  it('finds the original entry across saved days and ignores case and ё', () => {
    expect(searchArchive(days, '   елКОй   АЛМАТЫ  ')).toEqual([{ day: days[0], entries: [morning] }])
    expect(searchArchive(days, 'поезд').map(({ entries }) => entries[0].id)).toEqual(['train', 'station'])
  })

  it('matches dates, day titles and entry times in chronological order', () => {
    expect(searchArchive(days, '02.12.2025 снег')[0].entries).toEqual([morning, evening])
    expect(searchArchive(days, '2 декабря 08:05')[0].entries).toEqual([morning])
    expect(days[0].entries).toEqual([evening, morning])
  })

  it('treats a written day and month as a date and distinguishes 2 from 12', () => {
    const twelfth = { ...days[0], date: '2025-12-12' }
    expect(searchArchive([...days, twelfth], '2 декабря').map(({ day }) => day.date)).toEqual(['2025-12-02'])
  })

  it('does not combine words from different entries or return empty matches', () => {
    expect(searchArchive(days, 'поезд кофейню')).toEqual([])
    expect(searchArchive(days, '  ')).toEqual([])
    expect(searchArchive([emptyDay('2025-12-02')], 'декабря')).toEqual([])
  })
})
