import { LANGS } from './i18n'
import { constellationOrder } from './layout'
import { formatMinutes } from './parseTime'
import { placeName } from './place'
import { entryLabel, humanDate, type Day, type Entry } from './storage'

export interface ArchiveMatch {
  day: Day
  entries: Entry[]
}

const normalize = (value: string) => value.normalize('NFC').toLocaleLowerCase('ru').replace(/ё/g, 'е')
const searchTerms = /\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)|\S+/g

function containsTerm(text: string, term: string): boolean {
  // A written date is a single phrase. “2 декабря” must not match “12 декабря”.
  if (/^\d+ /.test(term)) return new RegExp('(?:^|\\D)' + term).test(text)
  return text.includes(term)
}

export function searchArchive(days: Day[], query: string): ArchiveMatch[] {
  const trimmed = normalize(query).trim()
  if (!trimmed) return []
  const words = trimmed.replace(/\s+/g, ' ').match(searchTerms) ?? []
  const matches: ArchiveMatch[] = []

  for (const day of days) {
    const numericDate = day.date.split('-').reverse().join('.')
    const city = day.place?.name
    const cityNames = city ? LANGS.map(lang => placeName(city, lang)).join(' ') : ''
    const metadata = normalize([day.name, cityNames, day.date, numericDate, humanDate(day.date)].join(' '))
    const remaining = words.filter((word) => !containsTerm(metadata, word))
    const entries = day.entries.filter((entry) => {
      if (!remaining.length) return true
      const content = normalize(entryLabel(entry) + ' ' + formatMinutes(entry.minutes))
      return remaining.every((word) => containsTerm(content, word))
    })
    if (entries.length) matches.push({ day, entries: constellationOrder(entries) })
  }
  return matches
}
