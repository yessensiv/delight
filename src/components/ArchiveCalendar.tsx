import type { CSSProperties } from 'react'
import { calendarMonth, shiftCalendarMonth } from '../lib/archiveCalendar'
import { intlDate, localeOf, tr, type Lang } from '../lib/i18n'
import { dayColor } from '../lib/skyArt'
import { dateKey, keyToDate, starsLabel, type Sky } from '../lib/storage'
import './ArchiveCalendar.css'

const weekdays: Record<Lang, readonly string[]> = {
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  kz: ['Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб', 'Жс'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}

interface Props {
  date: string
  selected: string | undefined
  sky: Sky
  lang: Lang
  onChange: (date: string) => void
}

export function ArchiveCalendar({ date, selected, sky, lang, onChange }: Props) {
  const { first, leadingDays, dates } = calendarMonth(date)
  const monthLabel = new Intl.DateTimeFormat(localeOf(lang), { month: 'long', year: 'numeric' }).format(first)
  const today = dateKey()

  return (
    <section className="archive-calendar" aria-label={tr('Календарь воспоминаний', 'Естелік күнтізбесі', 'Memory calendar', lang)}>
      <div className="archive-calendar-header">
        <button type="button" className="archive-calendar-arrow" onClick={() => onChange(shiftCalendarMonth(date, -1))}
          aria-label={tr('Предыдущий месяц', 'Алдыңғы ай', 'Previous month', lang)}>
          <span aria-hidden="true">‹</span>
        </button>
        <h3 aria-live="polite">{monthLabel}</h3>
        <button type="button" className="archive-calendar-arrow" onClick={() => onChange(shiftCalendarMonth(date, 1))}
          aria-label={tr('Следующий месяц', 'Келесі ай', 'Next month', lang)}>
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <div className="archive-calendar-weekdays" aria-hidden="true">
        {weekdays[lang].map(day => <span key={day}>{day}</span>)}
      </div>
      <div className="archive-calendar-days">
        {Array.from({ length: leadingDays }, (_, index) => <span key={index} aria-hidden="true" />)}
        {dates.map((key, index) => {
          const day = sky[key]
          const count = day?.entries.length ?? 0
          const isToday = key === today
          if (!count) return (
            <time key={key} dateTime={key} className="archive-calendar-day is-empty" aria-current={isToday ? 'date' : undefined}>{index + 1}</time>
          )

          const highlight = day.entries.find(entry => entry.id === day.brightestId) ?? day.entries[day.entries.length - 1]
          return (
            <button
              key={key}
              type="button"
              className="archive-calendar-day has-entries"
              aria-label={`${intlDate(keyToDate(key), lang, true)}, ${starsLabel(count, lang)}`}
              aria-pressed={key === selected}
              aria-current={isToday ? 'date' : undefined}
              style={{ '--calendar-day-color': dayColor(highlight.minutes) } as CSSProperties}
              onClick={() => onChange(key)}
            >
              <span>{index + 1}</span>
              <span className="archive-calendar-day-count" aria-hidden="true"><span>✦</span> {count}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}