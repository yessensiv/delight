import type { CSSProperties } from 'react'
import { calendarMonth, shiftCalendarMonth } from '../lib/archiveCalendar'
import { intlDate, localeOf, tr, type Lang } from '../lib/i18n'
import { dayColor } from '../lib/skyArt'
import { keyToDate, starsLabel, type Sky } from '../lib/storage'
import './ArchiveCalendar.css'

const weekdays: Record<Lang, readonly string[]> = {
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  kz: ['Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб', 'Жс'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}

interface Props {
  date: string
  today: string
  sky: Sky
  lang: Lang
  onChange: (date: string) => void
}

export function ArchiveCalendar({ date, today, sky, lang, onChange }: Props) {
  const { first, leadingDays, dates } = calendarMonth(date)
  const monthLabel = new Intl.DateTimeFormat(localeOf(lang), { month: 'long', year: 'numeric' }).format(first)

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
          if (!count && key > today) return (
            <time key={key} dateTime={key} className="archive-calendar-day is-future">{index + 1}</time>
          )

          const highlight = day?.entries.find(entry => entry.id === day.brightestId) ?? day?.entries.at(-1)
          const dateLabel = intlDate(keyToDate(key), lang, true)
          return (
            <button
              key={key}
              type="button"
              className={`archive-calendar-day${count ? ' has-entries' : ''}`}
              aria-label={count ? `${dateLabel}, ${starsLabel(count, lang)}` : dateLabel}
              aria-pressed={key === date}
              aria-current={isToday ? 'date' : undefined}
              style={highlight ? { '--calendar-day-color': dayColor(highlight.minutes) } as CSSProperties : undefined}
              onClick={() => onChange(key)}
            >
              <span>{index + 1}</span>
              {count > 0 && <span className="archive-calendar-day-count" aria-hidden="true"><span>✦</span> {count}</span>}
            </button>
          )
        })}
      </div>
    </section>
  )
}