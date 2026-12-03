// Город без GPS и без интернета: определяем по часовому поясу браузера.
// Браузер не спрашивает разрешений, а точности до города хватает для глобуса.

import { getLang, tr, type Lang } from './i18n'

export interface Place {
  name: string
  lat: number
  lon: number
}

const LOCALIZED_NAMES = new Map<string, readonly [string, string]>([
  ['Астана', ['Астана', 'Astana']],
  ['Алматы', ['Алматы', 'Almaty']],
  ['Бишкек', ['Бішкек', 'Bishkek']],
  ['Ташкент', ['Ташкент', 'Tashkent']],
  ['Самарканд', ['Самарқанд', 'Samarkand']],
  ['Душанбе', ['Душанбе', 'Dushanbe']],
  ['Ашхабад', ['Ашғабат', 'Ashgabat']],
  ['Новосибирск', ['Новосібір', 'Novosibirsk']],
  ['Омск', ['Омбы', 'Omsk']],
  ['Екатеринбург', ['Екатеринбург', 'Yekaterinburg']],
  ['Москва', ['Мәскеу', 'Moscow']],
  ['Стамбул', ['Ыстанбұл', 'Istanbul']],
  ['Дубай', ['Дубай', 'Dubai']],
  ['Сеул', ['Сеул', 'Seoul']],
  ['Токио', ['Токио', 'Tokyo']],
  ['Шанхай', ['Шанхай', 'Shanghai']],
  ['Лондон', ['Лондон', 'London']],
  ['Берлин', ['Берлин', 'Berlin']],
  ['Париж', ['Париж', 'Paris']],
  ['Нью-Йорк', ['Нью-Йорк', 'New York']],
  ['Лос-Анджелес', ['Лос-Анджелес', 'Los Angeles']],
  ['Твой город', ['Қалаң', 'Your city']],
])

export function placeName(name: string, lang: Lang = getLang()): string {
  const translated = LOCALIZED_NAMES.get(name)
  if (!translated) return name
  return tr(name, translated[0], translated[1], lang)
}

const ASTANA: Place = { name: 'Астана', lat: 51.17, lon: 71.45 }

/** Часовые пояса, для которых знаем город. Весь Казахстан показываем как Астану. */
const BY_ZONE: Record<string, Place> = {
  'Asia/Almaty': ASTANA,
  'Asia/Qostanay': ASTANA,
  // Windows отдаёт для Казахстана разные пояса (часто Кызылорду), поэтому все они ведут в столицу
  'Asia/Aqtobe': ASTANA,
  'Asia/Aqtau': ASTANA,
  'Asia/Atyrau': ASTANA,
  'Asia/Oral': ASTANA,
  'Asia/Qyzylorda': ASTANA,
  'Asia/Bishkek': { name: 'Бишкек', lat: 42.87, lon: 74.59 },
  'Asia/Tashkent': { name: 'Ташкент', lat: 41.3, lon: 69.24 },
  'Asia/Samarkand': { name: 'Самарканд', lat: 39.65, lon: 66.96 },
  'Asia/Dushanbe': { name: 'Душанбе', lat: 38.56, lon: 68.77 },
  'Asia/Ashgabat': { name: 'Ашхабад', lat: 37.95, lon: 58.38 },
  'Asia/Novosibirsk': { name: 'Новосибирск', lat: 55.01, lon: 82.93 },
  'Asia/Omsk': { name: 'Омск', lat: 54.99, lon: 73.37 },
  'Asia/Yekaterinburg': { name: 'Екатеринбург', lat: 56.84, lon: 60.6 },
  'Europe/Moscow': { name: 'Москва', lat: 55.76, lon: 37.62 },
  'Europe/Istanbul': { name: 'Стамбул', lat: 41.01, lon: 28.98 },
  'Asia/Dubai': { name: 'Дубай', lat: 25.2, lon: 55.27 },
  'Asia/Seoul': { name: 'Сеул', lat: 37.57, lon: 126.98 },
  'Asia/Tokyo': { name: 'Токио', lat: 35.68, lon: 139.69 },
  'Asia/Shanghai': { name: 'Шанхай', lat: 31.23, lon: 121.47 },
  'Europe/London': { name: 'Лондон', lat: 51.51, lon: -0.13 },
  'Europe/Berlin': { name: 'Берлин', lat: 52.52, lon: 13.4 },
  'Europe/Paris': { name: 'Париж', lat: 48.86, lon: 2.35 },
  'America/New_York': { name: 'Нью-Йорк', lat: 40.71, lon: -74.01 },
  'America/Los_Angeles': { name: 'Лос-Анджелес', lat: 34.05, lon: -118.24 },
}

/**
 * Город по часовому поясу. Для незнакомого пояса берём имя из названия пояса
 * («Europe/Prague» → «Prague») и долготу по смещению от UTC.
 */
export function guessPlace(zone = Intl.DateTimeFormat().resolvedOptions().timeZone, now = new Date()): Place {
  if (zone && BY_ZONE[zone]) return BY_ZONE[zone]
  const offsetHours = -now.getTimezoneOffset() / 60
  const city = zone?.split('/').pop()?.replace(/_/g, ' ')
  return { name: city || 'Твой город', lat: 45, lon: Math.max(-180, Math.min(180, offsetHours * 15)) }
}

export function isPlace(v: unknown): v is Place {
  const p = v as Place
  return (
    !!p &&
    typeof p.name === 'string' &&
    p.name.length > 0 &&
    p.name.length <= 60 &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lon) <= 180
  )
}
