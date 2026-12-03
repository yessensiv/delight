// Хранение дней в localStorage. Без сервера и аккаунтов: всё остаётся на устройстве.

import { getLang, intlDate, tr, type Lang } from './i18n'
import { isPlace, type Place } from './place'

export interface Entry {
  id: string
  text: string
  minutes: number
  createdAt: number
  photoId?: string
}

export function entryLabel(entry: Pick<Entry, 'text' | 'photoId'>): string {
  return entry.text || (entry.photoId ? tr('Фото дня', 'Күн фотосы', 'Photo of the day') : '')
}

export function entrySnippet(entry: Pick<Entry, 'text' | 'photoId'>): string {
  const text = entryLabel(entry)
  if (text.length <= MAX_TEXT) return text
  const characters = Array.from(text)
  return characters.length <= MAX_TEXT ? text : characters.slice(0, MAX_TEXT).join('').trimEnd() + '…'
}

export interface Day {
  date: string // YYYY-MM-DD
  entries: Entry[]
  brightestId: string | null
  name: string | null
  connected: boolean
  /** Город, где записан день (по часовому поясу) */
  place?: Place
}

export type Sky = Record<string, Day>

export const SKY_KEY = 'nebo-dnya.v1'
export const MAX_TEXT = 140
export const MAX_ENTRY_TEXT = 5000
export const MAX_STARS = 24

export function dateKey(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function shiftKey(key: string, days: number): string {
  const d = keyToDate(key)
  d.setDate(d.getDate() + days)
  return dateKey(d)
}

export function emptyDay(date: string): Day {
  return { date, entries: [], brightestId: null, name: null, connected: false }
}

function isEntry(v: unknown): v is Entry {
  const e = v as Entry
  return (
    !!e &&
    typeof e.id === 'string' &&
    typeof e.text === 'string' &&
    typeof e.minutes === 'number' &&
    e.minutes >= 0 &&
    e.minutes < 1440
  )
}

function decodeSky(raw: string | null): Sky {
  try {
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, Partial<Day>>
    const out: Sky = {}
    for (const [date, d] of Object.entries(parsed ?? {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !d) continue
      const entries = Array.isArray(d.entries) ? d.entries.filter(isEntry).slice(0, MAX_STARS) : []
      if (!entries.length) continue
      out[date] = {
        date,
        entries,
        brightestId: entries.some((e) => e.id === d.brightestId) ? (d.brightestId as string) : null,
        name: typeof d.name === 'string' ? d.name.slice(0, 60) : null,
        connected: Boolean(d.connected) && entries.length > 1,
        ...(isPlace(d.place) ? { place: d.place } : {}),
      }
    }
    return out
  } catch {
    return {}
  }
}

/** null означает, что хранилище недоступно. Пустой дневник возвращается как {}. */
export function readStoredSky(): Sky | null {
  try {
    return decodeSky(localStorage.getItem(SKY_KEY))
  } catch {
    return null
  }
}

export function loadSky(): Sky {
  return readStoredSky() ?? {}
}

export function saveSky(sky: Sky): boolean {
  try {
    const compact: Sky = {}
    for (const [k, d] of Object.entries(sky)) if (d.entries.length) compact[k] = d
    localStorage.setItem(SKY_KEY, JSON.stringify(compact))
    return true
  } catch {
    return false
  }
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export const starsLabel = (n: number, lang: Lang = getLang()) =>
  lang === 'kz' ? `${n} жұлдыз` : lang === 'en' ? `${n} ${n === 1 ? 'star' : 'stars'}` : `${n} ${plural(n, 'звезда', 'звезды', 'звёзд')}`

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота']

export function humanDate(key: string, today = dateKey(), lang: Lang = getLang()): string {
  const d = keyToDate(key)
  if (lang !== 'ru') {
    if (today && key === today) return `${lang === 'kz' ? 'Бүгін' : 'Today'}, ${intlDate(d, lang)}`
    if (today && key === shiftKey(today, -1)) return `${lang === 'kz' ? 'Кеше' : 'Yesterday'}, ${intlDate(d, lang)}`
    return intlDate(d, lang, true)
  }
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  if (today && key === today) return `Сегодня, ${base}`
  if (today && key === shiftKey(today, -1)) return `Вчера, ${base}`
  return `${base}, ${WEEKDAYS[d.getDay()]}`
}
