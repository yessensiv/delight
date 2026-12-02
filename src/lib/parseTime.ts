// Разбирает время события из свободного текста на русском (и немного на казахском).
// Возвращает минуты от полуночи и то, откуда время взялось, чтобы показать это пользователю.

export type TimeSource = 'exact' | 'word' | 'now'

export interface ParsedTime {
  minutes: number
  source: TimeSource
  /** Фрагмент текста, по которому определили время ("вечером", "в 18:30") */
  hint: string | null
}

const clampMinutes = (m: number) => ((Math.round(m) % 1440) + 1440) % 1440

// Порядок важен: более длинные и конкретные фразы проверяются первыми.
const WORDS: Array<[RegExp, number]> = [
  [/рано утром|на рассвете|таңертең ерте/, 6 * 60 + 30],
  [/поздно вечером|перед сном/, 22 * 60 + 30],
  [/поздно ночью|за полночь/, 1 * 60],
  [/после обеда|после обед/, 15 * 60],
  [/до обеда/, 11 * 60],
  [/в обед|на обеде|обедал|обедали|түсте/, 13 * 60],
  [/на закате/, 17 * 60],
  [/с утра|утром|утро|таңертең|завтрак/, 8 * 60 + 30],
  [/дн[её]м(?! рожд)|в полдень|күндіз/, 13 * 60],
  [/вечером|вечер|ужин|кешке|кешқұрым/, 19 * 60],
  [/ночью|ночь|түнде/, 23 * 60 + 30],
]

const PART_OF_DAY: Record<string, (h: number) => number> = {
  утра: (h) => (h === 12 ? 0 : h),
  дня: (h) => (h < 12 ? h + 12 : h),
  вечера: (h) => (h < 12 ? h + 12 : h),
  ночи: (h) => (h === 12 ? 0 : h >= 6 ? h + 12 : h),
}

// Уточнение рядом с часами: «вечером в 7:30», «кешкі сағат 7-де».
const BEFORE_HOUR: Record<string, string> = {
  утром: 'утра', таңертең: 'утра', таңғы: 'утра',
  днем: 'дня', түсте: 'дня', түскі: 'дня', күндіз: 'дня',
  вечером: 'вечера', кешке: 'вечера', кешкі: 'вечера',
  ночью: 'ночи', түнде: 'ночи', түнгі: 'ночи',
}

const timePrefix = /(?<!\p{L})(?:(утром|днем|вечером|ночью|таңертең|таңғы|түсте|түскі|күндіз|кешке|кешкі|түнде|түнгі)\s+)?(?:(в|к|около|сағат)\s+)?$/u
const timeSuffix = /^\s*(утра|дня|вечера|ночи)(?!\p{L})/u

function hourForPeriod(hour: number, period?: string): number {
  return period && hour > 0 && hour <= 12 ? PART_OF_DAY[period](hour) : hour
}

export function parseTime(text: string, now: Date = new Date()): ParsedTime {
  const t = text.toLowerCase().replace(/ё/g, 'е')

  // ДД.ММ.ГГГГ и ДД.ММ.ГГ однозначно обозначают дату.
  const withoutDates = t.replace(/(?<!\d)\d{1,2}\.\d{1,2}\.\d{2}(?:\d{2})?(?!\d)/g, m => '#'.repeat(m.length))
  for (const clock of withoutDates.matchAll(/(?<![\d.:])([01]?\d|2[0-3])([:.])([0-5]\d)(?!\d)/g)) {
    const start = clock.index!
    const end = start + clock[0].length
    const before = withoutDates.slice(0, start).match(timePrefix)
    const after = withoutDates.slice(end).match(timeSuffix)
    const minute = Number(clock[3])
    // «02.12» без часового предлога читаем как дату; «в 02.12» — как часы.
    if (clock[2] === '.' && clock[1].length === 2 && Number(clock[1]) > 0 && minute >= 1 && minute <= 12 && !before?.[2] && !after) continue
    const hour = hourForPeriod(Number(clock[1]), after?.[1] ?? BEFORE_HOUR[before?.[1] ?? ''])
    const hint = text.slice(start - (before?.[0].length ?? 0), end + (after?.[0].length ?? 0))
    return { minutes: hour * 60 + minute, source: 'exact', hint }
  }

  // "в 7 утра", "в 3 дня", "около 11 вечера"
  const part = withoutDates.match(/(?:^|\s)(?:в|к|около)?\s*(\d{1,2})\s*(?:ч\.?|час(?:а|ов)?)?\s*(утра|дня|вечера|ночи)(?!\p{L})/u)
  if (part) {
    const h = Number(part[1])
    if (h >= 0 && h <= 12) {
      const hours = PART_OF_DAY[part[2]](h)
      return { minutes: clampMinutes(hours * 60), source: 'exact', hint: part[0].trim() }
    }
  }

  // "в 9", "в 14 ч"
  const bare = withoutDates.match(/(?<!\p{L})(?:в|к|около|сағат)\s+(\d{1,2})(?![.:]\d)(?:\s*(?:час(?:а|ов)?|ч\.?))?(?:-(?:да|де|та|те))?(?=\s|$|[,.!?])/u)
  if (bare) {
    const h = Number(bare[1])
    if (h >= 0 && h <= 23) {
      const head = withoutDates.slice(0, bare.index).match(timePrefix)
      const hour = hourForPeriod(h, BEFORE_HOUR[head?.[1] ?? ''])
      return { minutes: hour * 60, source: 'exact', hint: (head?.[0] ?? '') + bare[0] }
    }
  }

  const kazakh = withoutDates.match(/(?<!\p{L})(таңертең|таңғы|түсте|түскі|күндіз|кешке|кешкі|түнде|түнгі)\s+(\d{1,2})-(?:да|де|та|те)(?!\p{L})/u)
  if (kazakh && Number(kazakh[2]) < 24) {
    return { minutes: hourForPeriod(Number(kazakh[2]), BEFORE_HOUR[kazakh[1]]) * 60, source: 'exact', hint: kazakh[0] }
  }

  for (const [re, minutes] of WORDS) {
    const m = t.match(re)
    if (m) return { minutes, source: 'word', hint: m[0] }
  }

  return { minutes: now.getHours() * 60 + now.getMinutes(), source: 'now', hint: null }
}

export function formatMinutes(minutes: number): string {
  const m = clampMinutes(minutes)
  const h = Math.floor(m / 60)
  const mm = m % 60
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function parseClock(value: string): number | null {
  const m = value.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const h = Number(m[1])
  const mm = Number(m[2])
  if (h > 23 || mm > 59) return null
  return h * 60 + mm
}
