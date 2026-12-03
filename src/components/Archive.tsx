import { motion } from 'motion/react'
import { getLang, intlDate, tr, useLang, type Lang } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { searchArchive } from '../lib/archiveSearch'
import { ArchiveCalendar } from './ArchiveCalendar'
import { createEarth, project, subsolar } from '../lib/globe'
import { constellationOrder, layoutStars, skyBounds } from '../lib/layout'
import { formatMinutes } from '../lib/parseTime'
import { placeName } from '../lib/place'
import { dayColor, starRadius } from '../lib/skyArt'
import { paintMilkyWay, paintStar } from '../lib/skyPaint'
import { loadSpace } from '../lib/space'
import { dateKey, entryLabel, humanDate, keyToDate, plural, starsLabel, type Day, type Sky } from '../lib/storage'
import './archiveSearch.css'

// Миниатюра раскладывается на условном экране и показывает только область неба
const MW = 1280
const MH = 800
const PAD = 70

const MB = skyBounds(MW, MH)
const VW = MB.right - MB.left + PAD * 2
const VH = MB.bottom - MB.top + PAD * 2
const CW = 600
const CH = Math.round((CW * VH) / VW)

/** Миниатюра ночи: тот же Млечный Путь и те же светящиеся звёзды, что на большом небе. */
export function MiniSky({ day }: { day: Day }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null)

  useEffect(() => {
    let off = false
    loadSpace().then(
      (a) => !off && setPhoto(a.milkyway),
      () => {},
    )
    return () => {
      off = true
    }
  }, [])

  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const k = CW / VW
    ctx.fillStyle = '#050505'
    ctx.fillRect(0, 0, CW, CH)
    if (photo) paintMilkyWay(ctx, photo, CW, CH, CH * 0.5, 0.78)
    const pts = layoutStars(day.entries, MW, MH)
    const o = constellationOrder(day.entries)
    const at = (id: string) => {
      const p = pts.get(id)!
      return { x: (p.x - MB.left + PAD) * k, y: (p.y - MB.top + PAD) * k }
    }
    if (day.connected && o.length > 1) {
      ctx.save()
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'
      ctx.lineWidth = 1.6
      ctx.lineJoin = 'round'
      ctx.shadowColor = 'rgba(190,215,255,0.8)'
      ctx.shadowBlur = 6
      ctx.beginPath()
      o.forEach((e, i) => {
        const p = at(e.id)
        if (i === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      })
      ctx.stroke()
      ctx.restore()
    }
    for (const e of o) {
      const p = at(e.id)
      const bright = e.id === day.brightestId
      paintStar(ctx, p.x, p.y, starRadius(e.text, bright) * 1.7 * k, dayColor(e.minutes), bright, 1.5)
    }
  }, [day, photo])

  return <canvas ref={ref} width={CW} height={CH} className="mini-sky" style={{ aspectRatio: `${VW} / ${VH}` }} aria-hidden />
}

/** Глобус архива: где записаны дни. Повёрнут к городу, где дней больше всего. */
function MiniGlobe({ days }: { days: Day[] }) {
  const lang = useLang()
  const ref = useRef<HTMLCanvasElement>(null)
  const places = useMemo(() => {
    const byName = new Map<string, { name: string; lat: number; lon: number; count: number }>()
    for (const d of days) {
      if (!d.place) continue
      const cur = byName.get(d.place.name)
      if (cur) cur.count++
      else byName.set(d.place.name, { ...d.place, count: 1 })
    }
    return [...byName.values()].sort((x, y) => y.count - x.count)
  }, [days])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const W = 360
    const H = 210
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = W * dpr
    c.height = H * dpr
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const R = 150
    const cx = W / 2
    const cy = H / 2 + R * 0.62
    const main = places[0] ?? { lat: 51.17, lon: 71.45 }
    const view = { lat0: main.lat - 12, lon0: main.lon }
    // Тот же шар, что в интро: освещён по настоящему положению Солнца
    const earth = createEarth(Math.round(R * Math.min(dpr, 1.5)))
    earth.render(view, subsolar(new Date()))
    const d = R * earth.spread
    ctx.drawImage(earth.canvas, cx - d, cy - d, d * 2, d * 2)
    ctx.shadowColor = 'rgba(0,0,0,0.8)'
    ctx.shadowBlur = 6
    ctx.font = '600 12px "Golos Text", sans-serif'
    ctx.textBaseline = 'middle'
    for (const pl of places) {
      const p = project(pl.lat, pl.lon, view)
      if (p.z <= 0) continue
      const x = cx + p.x * R
      const y = cy - p.y * R
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(x, y, 3.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'
      ctx.beginPath()
      ctx.arc(x, y, 8, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillText(`${placeName(pl.name, lang)} · ${dayCount(pl.count)}`, x + 13, y)
    }
  }, [places, lang])

  if (!places.length) return null
  return (
    <figure className="archive-globe">
      <canvas ref={ref} style={{ width: '100%', aspectRatio: '360 / 210' }} aria-hidden />
      <figcaption>
        {places.map((p) => `${placeName(p.name, lang)}: ${dayCount(p.count)}`).join(', ')}
      </figcaption>
    </figure>
  )
}

function ArchiveDayCard({ day, current, lang, onOpen, calendar = false }: {
  day: Day
  current: boolean
  lang: Lang
  onOpen: (element: Element) => void
  calendar?: boolean
}) {
  return (
    <button
      type="button"
      className={`archive-item${calendar ? ' archive-calendar-day-card' : current ? ' is-current' : ''}`}
      onClick={event => onOpen(event.currentTarget.querySelector('.mini-sky') ?? event.currentTarget)}
    >
      <MiniSky day={day} />
      <span className="archive-name">{day.name || tr('Без имени', 'Атаусыз', 'Unnamed', lang)}</span>
      <span className="archive-meta">
        {humanDate(day.date)}, {starsLabel(day.entries.length, lang)}
        {day.place && `, ${placeName(day.place.name, lang)}`}
      </span>
      {calendar && <span className="archive-calendar-open">{tr('Открыть небо', 'Аспанды ашу', 'Open sky', lang)} <span aria-hidden="true">↗</span></span>}
    </button>
  )
}

const dayCount = (n: number) => tr(`${n} ${plural(n, 'день', 'дня', 'дней')}`, `${n} күн`, `${n} ${n === 1 ? 'day' : 'days'}`)
const ruDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' })
const fullDate = { format: (d: Date) => (getLang() === 'ru' ? ruDate.format(d) : intlDate(d, getLang(), false, true)) }

interface Props {
  sky: Sky
  current: string
  onOpen: (date: string, rect: { left: number; top: number; width: number }, entryId?: string) => void
  onClose: () => void
}

export function Archive({ sky, current, onOpen, onClose }: Props) {
  const lang = useLang()
  const days = useMemo(() => Object.values(sky)
    .filter((d) => d.entries.length)
    .sort((a, z) => z.date.localeCompare(a.date)), [sky])
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [calendarDate, setCalendarDate] = useState(current)
  const today = dateKey()
  const selectedDay = sky[calendarDate]?.entries.length ? sky[calendarDate] : undefined
  const [query, setQuery] = useState('')
  const searching = Boolean(query.trim())
  const results = useMemo(() => searchArchive(days, query), [days, query])
  const count = results.reduce((n, result) => n + result.entries.length, 0)
  const panel = useRef<HTMLElement>(null)
  const searchField = useRef<HTMLInputElement>(null)

  function openAt(date: string, element: Element, entryId?: string) {
    const { left, top, width } = element.getBoundingClientRect()
    onOpen(date, { left, top, width }, entryId)
  }

  function clearSearch() {
    setQuery('')
    searchField.current?.focus()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const trigger = document.activeElement
    const dialog = panel.current
    dialog?.querySelector<HTMLElement>('button')?.focus()
    return () => {
      if (trigger instanceof HTMLElement && (dialog?.contains(document.activeElement) || document.activeElement === document.body)) trigger.focus()
    }
  }, [])

  return (
    <>
      <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.aside
        ref={panel}
        className="archive"
        role="dialog"
        aria-modal="true"
        aria-label={tr('Мои ночи', 'Түндерім', 'My nights')}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const stops = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')
          const first = stops[0]
          const last = stops[stops.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last?.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first?.focus()
          }
        }}
        initial={{ x: 'calc(100% + 16px)' }}
        animate={{ x: 0 }}
        exit={{ x: 'calc(100% + 16px)' }}
        transition={{ type: 'spring', duration: 0.45, bounce: 0 }}
      >
        <header className="archive-head">
          <h2>{tr('Мои ночи', 'Түндерім', 'My nights')}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={tr('Закрыть', 'Жабу', 'Close')}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {days.length > 0 && (
          <div className="archive-search-field">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" strokeLinecap="round" />
            </svg>
            <input ref={searchField} type="search" aria-label={tr('Поиск по архиву', 'Мұрағаттан іздеу', 'Search the archive')} placeholder={tr('Слово, дата, город или время', 'Сөз, күн, қала немесе уақыт', 'Word, date, city or time')} value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && <button type="button" aria-label={tr('Очистить поиск', 'Іздеуді тазалау', 'Clear search')} onClick={clearSearch}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="m3 3 8 8m0-8-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>}
          </div>
        )}
        {!searching && (
          <div className="archive-view-switch" role="group" aria-label={tr('Вид архива', 'Мұрағат көрінісі', 'Archive view')}>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>{tr('Список', 'Тізім', 'List')}</button>
            <button type="button" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>{tr('Календарь', 'Күнтізбе', 'Calendar')}</button>
          </div>
        )}
        <p className="archive-search-status" role="status">{searching && (count ? `${tr(`${count} ${plural(count, 'запись', 'записи', 'записей')}`, `${count} жазба`, `${count} ${count === 1 ? 'entry' : 'entries'}`)} · ${dayCount(results.length)}` : tr('Записей не найдено', 'Жазба табылмады', 'No entries found'))}</p>
        {searching ? (
          <div className="archive-search-results">
            {count === 0 && <p className="archive-empty">{tr('Попробуй другое слово или дату.', 'Басқа сөз немесе күнді байқап көр.', 'Try another word or date.')}</p>}
            {results.map(({ day, entries }) => (
              <section key={day.date} aria-labelledby={`match-${day.date}`}>
                <h3 id={`match-${day.date}`}>{day.name || tr('Без имени', 'Атаусыз', 'Unnamed')}</h3>
                <p className="archive-search-date"><time dateTime={day.date}>{fullDate.format(keyToDate(day.date))}</time>{day.place && ` · ${placeName(day.place.name, lang)}`}</p>
                <ul>
                  {entries.map((entry) => (
                    <li key={entry.id}>
                      <button type="button" onClick={(event) => openAt(day.date, event.currentTarget, entry.id)}>
                        <time className="archive-search-time" style={{ borderColor: dayColor(entry.minutes) }}>{formatMinutes(entry.minutes)}</time>
                        <span className="entry-excerpt">{entryLabel(entry)}</span>
                        <span className="archive-search-arrow" aria-hidden>↗</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : view === 'calendar' ? (
          <>
            <ArchiveCalendar date={calendarDate} today={today} sky={sky} lang={lang} onChange={setCalendarDate} />
            {selectedDay ? (
              <ArchiveDayCard
                day={selectedDay}
                current={selectedDay.date === current}
                lang={lang}
                onOpen={element => openAt(selectedDay.date, element)}
                calendar
              />
            ) : calendarDate <= today ? (
              <button type="button" className="archive-item" onClick={event => openAt(calendarDate, event.currentTarget)}>
                <time className="archive-name" dateTime={calendarDate}>{fullDate.format(keyToDate(calendarDate))}</time>
                <span className="archive-calendar-open">{tr('Добавить запись', 'Жазба қосу', 'Add a memory', lang)} <span aria-hidden="true">↗</span></span>
              </button>
            ) : (
              <p className="archive-empty">{tr('В этом месяце пока нет записей.', 'Бұл айда әзірге жазба жоқ.', 'No entries this month yet.')}</p>
            )}
          </>
        ) : days.length === 0 ? (
          <p className="archive-empty">{tr('Здесь будут твои прошлые дни. Зажги первую звезду, и небо сохранится само.', 'Мұнда өткен күндерің тұрады. Алғашқы жұлдызды жақ, аспан өзі сақталады.', 'Your past days will live here. Light the first star and the sky saves itself.')}</p>
        ) : (
          <>
            <MiniGlobe days={days} />
            <ul className="archive-list">
              {days.map(day => (
                <li key={day.date}>
                  <ArchiveDayCard day={day} current={day.date === current} lang={lang} onOpen={element => openAt(day.date, element)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </motion.aside>
    </>
  )
}
