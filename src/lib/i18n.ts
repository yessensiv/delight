// Язык интерфейса: русский, казахский или английский. Выбор хранится в браузере.
// Без сохранённого выбора интерфейс всегда русский.

import { useSyncExternalStore } from 'react'

export type Lang = 'ru' | 'kz' | 'en'
export const LANGS: Lang[] = ['ru', 'kz', 'en']
export const LANG_KEY = 'nebo-dnya.lang'
const LOCALE: Record<Lang, string> = { ru: 'ru', kz: 'kk', en: 'en' }

function read(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY)
    return v === 'kz' || v === 'en' ? v : 'ru'
  } catch {
    return 'ru'
  }
}

let current: Lang = read()
const listeners = new Set<() => void>()

export const getLang = (): Lang => current

export function setLang(lang: Lang) {
  if (lang === current) return
  current = lang
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    /* Выбор языка действует в текущей вкладке. */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = LOCALE[lang]
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Подписка компонента на смену языка */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, () => 'ru' as Lang)
}

/** Одна и та же фраза на трёх языках; возвращает вариант текущего языка */
export function tr(ru: string, kz: string, en: string, lang: Lang = current): string {
  return lang === 'kz' ? kz : lang === 'en' ? en : ru
}

const KZ_MONTHS = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан']
const KZ_WEEKDAYS = ['жексенбі', 'дүйсенбі', 'сейсенбі', 'сәрсенбі', 'бейсенбі', 'жұма', 'сенбі']

const PART_LABELS: Record<string, [string, string, string]> = {
  morning: ['Утро', 'Таң', 'Morning'],
  day: ['День', 'Күн', 'Day'],
  evening: ['Вечер', 'Кеш', 'Evening'],
  night: ['Ночь', 'Түн', 'Night'],
}

/** Название части суток на текущем языке */
export function partLabel(key: string, lang: Lang = current): string {
  const l = PART_LABELS[key]
  return l ? tr(l[0], l[1], l[2], lang) : key
}

/** Дата словами для казахского и английского (русский собирается в storage.ts, как раньше) */
export function intlDate(d: Date, lang: Lang, withWeekday = false, withYear = false): string {
  // Казахские названия заданы вручную: в браузерах для локали kk их часто нет
  if (lang === 'kz') {
    const base = `${d.getDate()} ${KZ_MONTHS[d.getMonth()]}${withYear ? ` ${d.getFullYear()} ж.` : ''}`
    return withWeekday ? `${base}, ${KZ_WEEKDAYS[d.getDay()]}` : base
  }
  const base = new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' as const } : {}) }).format(d)
  if (!withWeekday) return base
  return `${base}, ${new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long' }).format(d)}`
}

export const localeOf = (lang: Lang = current) => LOCALE[lang]
