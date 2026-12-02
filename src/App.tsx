import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react'
import { LangSwitch } from './components/LangSwitch'
import { partLabel, tr, useLang } from './lib/i18n'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Archive } from './components/Archive'
import { DayStory } from './components/DayStory'
import { pulseField } from './components/Field'
import { Cosmos } from './components/Cosmos'
import { Intro, INTRO_OUT } from './components/Intro'
import { guessPlace } from './lib/place'
import { MiniEarth } from './components/MiniEarth'
import { FLIGHT, Sky, TRAVEL } from './components/Sky'
import { StarCard } from './components/StarCard'
import { chime, playMelody } from './lib/audio'
import { downloadCard } from './lib/exportCard'
import { constellationOrder, layoutStars, skyBounds } from './lib/layout'
import { formatMinutes, parseTime } from './lib/parseTime'
import { DAY_GRADIENT_CSS, dayColor, partOf } from './lib/skyArt'
import { useSky } from './lib/useSky'
import './dayActions.css'
import {
  dateKey,
  emptyDay,
  humanDate,
  MAX_STARS,
  MAX_TEXT,
  newId,
  shiftKey,
  starsLabel,
  type Day,
  type Entry,
} from './lib/storage'

const GHOST_ID = '__ghost__'
const SWAP = { type: 'spring', duration: 0.3, bounce: 0 } as const
const MOVE = { type: 'spring', duration: 0.5, bounce: 0 } as const

function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useLayoutEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}

/** Цифры времени, которые мягко сменяются по одной, пока человек печатает */
function TimeDigits({ value }: { value: string }) {
  const reduce = useReducedMotion()
  return (
    <span className="digits" aria-label={value}>
      {value.split('').map((ch, i) => (
        <span key={i} className={ch === ':' ? 'digit-slot is-colon' : 'digit-slot'} aria-hidden>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={ch}
              initial={reduce ? { opacity: 0 } : { y: 5, opacity: 0, filter: 'blur(3px)' }}
              animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1, filter: 'blur(0px)' }}
              exit={reduce ? { opacity: 0 } : { y: -5, opacity: 0, filter: 'blur(3px)' }}
              transition={SWAP}
            >
              {ch}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  )
}

/** Имя дня появляется по буквам: каждая поднимается из размытия */
function Letters({ text }: { text: string }) {
  const reduce = useReducedMotion()
  if (reduce) return <>{text}</>
  let k = 0
  return (
    <span aria-label={text}>
      {text.split(' ').map((word, wi) => (
        <span key={wi} aria-hidden>
          <span className="word">
            {[...word].map((ch, i) => (
              <motion.span
                key={i}
                className="letter"
                initial={{ y: '0.5em', opacity: 0, filter: 'blur(10px)' }}
                animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
                transition={{ duration: 0.55, ease: [0.2, 0, 0, 1], delay: 0.08 + k++ * 0.032 }}
              >
                {ch}
              </motion.span>
            ))}
          </span>{' '}
        </span>
      ))}
    </span>
  )
}

/** Нейтральное зерно поверх неба: один тайл шума, который сдвигается шагами */
function Grain() {
  const url = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const ctx = c.getContext('2d')!
    const img = ctx.createImageData(96, 96)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() + Math.random() - 1
      const light = v > 0
      img.data[i] = img.data[i + 1] = img.data[i + 2] = light ? 255 : 0
      img.data[i + 3] = Math.abs(v) * (light ? 40 : 70)
    }
    ctx.putImageData(img, 0, 0)
    return c.toDataURL()
  }, [])
  return <div className="grain" style={{ backgroundImage: `url(${url})` }} aria-hidden />
}

export default function App() {
  useLang()
  const { w, h } = useViewport()
  const reduce = useReducedMotion()
  const today = dateKey()
  const { sky, updateDay: persistDay, saveFailed } = useSky()
  const [viewDate, setViewDate] = useState(today)
  const [text, setText] = useState('')
  const drafts = useRef(new Map<string, string>())
  const [error, setError] = useState<string | null>(null)
  const [composerRef, animateComposer] = useAnimate<HTMLFormElement>()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [readingId, setReadingId] = useState<string | null>(null)
  const readingTrigger = useRef<HTMLButtonElement>(null)
  const submitting = useRef(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [sound, setSound] = useState(() => {
    try { return localStorage.getItem('nebo-dnya.sound') !== 'off' }
    catch { return true }
  })
  const [tour, setTour] = useState<number | null>(null)
  const [reveal, setReveal] = useState(false)
  const [naming, setNaming] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [cardSaved, setCardSaved] = useState(false)
  const [launch, setLaunch] = useState<{ id: string; from: { x: number; y: number } } | null>(null)
  const [origin, setOrigin] = useState<{ left: number; top: number; width: number } | null>(null)
  // intro — перелёт к Земле и приветствие; opening — камера ныряет в город; ready — небо и интерфейс
  const [phase, setPhase] = useState<'intro' | 'opening' | 'ready'>('intro')
  const ready = phase === 'ready'
  const [arrived, setArrived] = useState(false)
  const place = useMemo(() => guessPlace(), [])
  const [nowMinutes, setNowMinutes] = useState(() => new Date().getHours() * 60 + new Date().getMinutes())
  const inputRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  const day: Day = sky[viewDate] ?? emptyDay(viewDate)
  const isToday = viewDate === today
  const count = day.entries.length
  const ordered = useMemo(() => constellationOrder(day.entries), [day.entries])
  const touring = tour !== null
  const reading = readingId !== null && count > 0
  const activeReadingId = reading ? (day.entries.find(entry => entry.id === readingId) ?? ordered[0]).id : null

  useEffect(() => {
    if (saveFailed) setToast(tr('Хранилище недоступно. Записи останутся только до закрытия вкладки.', 'Сақтау орны қолжетімсіз. Жазбалар бет жабылғанша ғана сақталады.', 'Storage is unavailable. Entries will last only until you close the tab.'))
  }, [saveFailed])

  useEffect(() => {
    try { localStorage.setItem('nebo-dnya.sound', sound ? 'on' : 'off') }
    catch { /* Настройка звука действует в текущей вкладке. */ }
  }, [sound])

  useEffect(() => {
    const t = setInterval(() => setNowMinutes(new Date().getHours() * 60 + new Date().getMinutes()), 15000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!launch) return
    const t = setTimeout(() => setLaunch(null), (FLIGHT + 0.5) * 1000)
    return () => clearTimeout(t)
  }, [launch])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3800)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (!cardSaved) return
    const t = setTimeout(() => setCardSaved(false), 2200)
    return () => clearTimeout(t)
  }, [cardSaved])

  useEffect(() => {
    if (!reveal) return
    const t = setTimeout(() => setReveal(false), 3200)
    return () => clearTimeout(t)
  }, [reveal])

  const updateDay = useCallback(
    (fn: (d: Day) => Day) => persistDay(viewDate, fn),
    [persistDay, viewDate],
  )

  // Предпросмотр: куда встанет звезда, пока человек печатает
  const trimmed = text.trim()
  const parsed = useMemo(() => (trimmed && !reading ? parseTime(trimmed) : null), [trimmed, reading])

  const layoutEntries = useMemo(() => {
    const base = day.entries.map((e) => ({ id: e.id, text: e.text, minutes: e.minutes }))
    if (parsed) base.push({ id: GHOST_ID, text: trimmed, minutes: parsed.minutes })
    return base
  }, [day.entries, parsed, trimmed])

  const positions = useMemo(() => layoutStars(layoutEntries, w, h), [layoutEntries, w, h])
  const ghost = parsed ? positions.get(GHOST_ID) ?? null : null
  const bounds = skyBounds(w, h)

  // Вчерашнее небо проступает, пока сегодняшнее пустое
  const yesterday = sky[shiftKey(today, -1)]
  const echo = useMemo(() => {
    if (!isToday || count || !yesterday?.entries.length) return null
    return { day: yesterday, positions: layoutStars(yesterday.entries, w, h) }
  }, [isToday, count, yesterday, w, h])

  const heightUnit = useCallback(
    (y: number) => {
      const b = skyBounds(w, h)
      return 1 - (y - b.top) / (b.bottom - b.top)
    },
    [w, h],
  )

  /** Вернуться в космос и посмотреть перелёт к своему городу заново */
  function replayFlight() {
    if (phase !== 'ready') return
    setSelectedId(null)
    setArrived(false)
    setPhase('intro')
  }

  function openSky() {
    if (phase !== 'intro') return
    setPhase('opening')
    if (sound) playMelody([0.25, 0.45, 0.6, 0.85], 0.15)
    pulseField(w / 2, h / 2, 1.1)
    setTimeout(() => setPhase('ready'), reduce ? 150 : INTRO_OUT * 1000)
  }

  useEffect(() => {
    if (ready && w >= 640) inputRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  function shakeComposer() {
    if (!reduce && composerRef.current) animateComposer(composerRef.current, { x: [0, -8, 7, -4, 3, 0] }, { duration: 0.36 })
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault()
    if (submitting.current) return
    if (!trimmed) {
      setError(tr('Напиши хотя бы пару слов о том, что было', 'Не болғаны туралы кемінде бір-екі сөз жаз', 'Write at least a couple of words about what happened'))
      shakeComposer()
      inputRef.current?.focus()
      return
    }
    if (count >= MAX_STARS) {
      setError(tr(`На одном небе помещается ${MAX_STARS} звезды. Погаси одну, чтобы зажечь новую.`, `Бір аспанға ${MAX_STARS} жұлдыз сыяды. Жаңасын жағу үшін біреуін сөндір.`, `One sky holds ${MAX_STARS} stars. Put one out to light a new one.`))
      shakeComposer()
      return
    }
    const entry: Entry = { id: newId(), text: trimmed.slice(0, MAX_TEXT), minutes: parsed!.minutes, createdAt: Date.now() }
    const p = ghost
    submitting.current = true
    try {
      const added = await updateDay((d) => ({ ...d, place: d.place ?? place, entries: [...d.entries, entry] }))
      if (!added) {
        setError(tr(`В этом небе уже ${MAX_STARS} звезды. Текст остался в поле ввода.`, `Бұл аспанда ${MAX_STARS} жұлдыз бар. Мәтін енгізу жолағында қалды.`, `This sky already has ${MAX_STARS} stars. Your text is still in the field.`))
        shakeComposer()
        return
      }
    } finally {
      submitting.current = false
    }
    setText(current => current === text ? '' : current)
    setError(null)
    const box = composerRef.current?.getBoundingClientRect()
    setLaunch({ id: entry.id, from: box ? { x: box.left + box.width / 2, y: box.top } : { x: w / 2, y: h - 90 } })
    if (sound && p) chime(heightUnit(p.y), { delay: reduce ? 0 : FLIGHT - 0.05 })
    // Звезда зажглась: по пиксельному полю от неё расходится волна
    if (p) pulseField(p.x, p.y, 1, FLIGHT * 1000)
  }

  // ───── Проход света по созвездию ─────
  const dwell = ordered.length <= 6 ? 1.15 : Math.max(0.5, 7 / ordered.length)

  function connect() {
    if (count < 2) return
    updateDay((d) => ({ ...d, connected: true }))
    setSelectedId(null)
    setText('')
    setNaming(false)
    setReveal(false)
    if (reduce) {
      if (day.name) setReveal(true)
      else setNaming(true)
      return
    }
    setTour(0)
  }

  function endTour() {
    setTour(null)
    if (day.name) setReveal(true)
    else {
      setNameDraft('')
      setNaming(true)
    }
  }

  useEffect(() => {
    if (tour === null) return
    const n = ordered.length
    if (tour < n) {
      const e = ordered[tour]
      const p = positions.get(e.id)
      if (sound && p) chime(heightUnit(p.y), { delay: tour === 0 ? 0 : TRAVEL - 0.03, bright: e.id === day.brightestId })
      if (p) pulseField(p.x, p.y, 0.6, tour === 0 ? 0 : TRAVEL * 1000)
      const t = setTimeout(() => setTour(tour + 1), (tour === 0 ? dwell + 0.15 : TRAVEL + dwell) * 1000)
      return () => clearTimeout(t)
    }
    // Финал: всё созвездие звучит быстрым перебором, рисунок дня остаётся в центре внимания
    if (sound) playMelody(ordered.map((e) => heightUnit(positions.get(e.id)?.y ?? 0)), 0.085, ordered.findIndex((e) => e.id === day.brightestId))
    pulseField(w / 2, (bounds.top + bounds.bottom) / 2, 1.5)
    if (day.name) setReveal(true)
    const t = setTimeout(endTour, day.name ? 700 : 1500)
    return () => clearTimeout(t)
    // Шаг прохода — единственный триггер; остальное читается из текущего рендера
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour])

  useEffect(() => {
    if (!touring) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && endTour()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touring])

  function saveName(e: React.FormEvent) {
    e.preventDefault()
    const n = nameDraft.trim().slice(0, 60)
    if (!n) {
      nameRef.current?.focus()
      return
    }
    updateDay((d) => ({ ...d, name: n }))
    setNaming(false)
    setReveal(true)
    pulseField(w / 2, (bounds.top + bounds.bottom) / 2, 1.3)
    if (sound) playMelody(ordered.map((en) => heightUnit(positions.get(en.id)?.y ?? 0)), 0.085)
  }

  useEffect(() => {
    if (naming) nameRef.current?.focus()
  }, [naming])

  function openDay(date: string, entryId?: string) {
    if (date !== viewDate) {
      if (text) drafts.current.set(viewDate, text)
      else drafts.current.delete(viewDate)
      setText(drafts.current.get(date) ?? '')
    }
    setViewDate(date)
    setSelectedId(entryId ?? null)
    setReadingId(null)
    setNaming(false)
    setTour(null)
    setReveal(false)
    setError(null)
    setLaunch(null)
  }

  function closeReading() {
    setReadingId(null)
    requestAnimationFrame(() => readingTrigger.current?.focus({ preventScroll: true }))
  }

  const selected = day.entries.find((e) => e.id === selectedId) ?? null
  const selectedPoint = selected ? positions.get(selected.id) : undefined
  const canConnect = count >= 2 && !day.connected
  const title = day.name ?? (count ? tr('Созвездие без имени', 'Атаусыз шоқжұлдыз', 'Unnamed constellation') : tr('Каждый день заслуживает созвездия', 'Әр күн шоқжұлдызға лайық', 'Every day deserves a constellation'))
  const showFinaleName = reveal && !!day.name
  const focus = touring || reveal || naming || reading

  // Подпись записи рядом со звездой, на которой остановился свет
  const capEntry = tour !== null && tour < ordered.length ? ordered[tour] : null
  const capPoint = capEntry ? positions.get(capEntry.id) : undefined
  const capWidth = Math.min(320, w - 32)
  const capStyle: React.CSSProperties | undefined = capPoint
    ? {
        width: capWidth,
        left: Math.min(Math.max(16, capPoint.x - capWidth / 2), w - 16 - capWidth),
        ...(capPoint.y - bounds.top > 120 ? { bottom: h - capPoint.y + 34 } : { top: capPoint.y + 48 }),
      }
    : undefined

  const ghostLabel = ghost ? { x: ghost.x > w - 170 ? ghost.x - 20 - 128 : ghost.x + 20, y: ghost.y - 15 } : null

  async function exportCard() {
    try {
      await downloadCard(day)
      setCardSaved(true)
    } catch {
      setToast(tr('Не получилось собрать открытку. Попробуй ещё раз.', 'Ашықхат жасалмады. Қайталап көр.', 'Could not make the postcard. Try again.'))
    }
  }

  return (
    <main className="app" data-focus={focus || undefined} data-tour={touring || undefined} style={{ '--now': dayColor(nowMinutes) } as React.CSSProperties}>
      <motion.div
        key={viewDate}
        className="sky-wrap"
        initial={origin && !reduce ? { x: origin.left, y: origin.top, scale: origin.width / w, opacity: 0.3 } : { opacity: 0 }}
        animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={{ type: 'spring', duration: 0.6, bounce: 0 }}
        onAnimationComplete={() => setOrigin(null)}
      >
        <Sky
          day={day}
          width={w}
          height={h}
          positions={positions}
          selectedId={selectedId}
          readingId={activeReadingId}
          onSelect={(id) => {
            if (reading) setReadingId(id)
            else if (!touring) setSelectedId(cur => cur === id ? null : id)
          }}
          ghost={ghost}
          ghostMinutes={parsed ? parsed.minutes : null}
          nowMinutes={isToday ? nowMinutes : null}
          echo={echo}
          launch={launch}
          tourStep={tour ?? -1}
          finale={(tour !== null && tour >= ordered.length) || reveal}
          ring={phase === 'intro'}
          bare={!ready}
          onDragTime={(id, m) => updateDay((d) => ({ ...d, entries: d.entries.map((e) => (e.id === id ? { ...e, minutes: m } : e)) }))}
        />
      </motion.div>
      {phase !== 'ready' && <Cosmos width={w} height={h} place={place} leaving={phase === 'opening'} onArrive={() => setArrived(true)} />}
      <Grain />

      <AnimatePresence>
        {phase === 'intro' && arrived && <Intro date={today} place={place.name} count={sky[today]?.entries.length ?? 0} onOpen={openSky} />}
      </AnimatePresence>

      {ready && (
        <>

      <AnimatePresence>
        {ghostLabel && parsed && (
          <motion.div
            className="ghost-label"
            style={{ '--c': dayColor(parsed.minutes) } as React.CSSProperties}
            initial={{ opacity: 0, x: ghostLabel.x, y: ghostLabel.y }}
            animate={{ opacity: 1, x: ghostLabel.x, y: ghostLabel.y }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ ...MOVE, opacity: { duration: 0.15 } }}
            aria-hidden
          >
            <TimeDigits value={formatMinutes(parsed.minutes)} />
            <span className="ghost-part">{partLabel(partOf(parsed.minutes).key).toLowerCase()}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="top">
        <div className="title-block">
          <p className="date">
            <span className="brand">{tr('Небо твоего дня', 'Күніңнің аспаны', 'Sky of your day')}</span>
            {humanDate(viewDate, today)}
            {count > 0 && <span className="count">{starsLabel(count)}</span>}
          </p>
          {!showFinaleName && (
            <div className="day-heading-line">
              <motion.h1 layoutId="day-name" className={day.name ? 'title' : 'title is-muted'} transition={{ type: 'spring', duration: 0.7, bounce: 0 }}>
                {title}
              </motion.h1>
              {day.connected && !focus && (
                <button className="day-heading-edit" type="button" aria-label={day.name ? tr('Переименовать', 'Атын өзгерту', 'Rename') : tr('Дать имя', 'Ат қою', 'Give a name')} title={day.name ? tr('Переименовать', 'Атын өзгерту', 'Rename') : tr('Дать имя', 'Ат қою', 'Give a name')} onClick={() => {
                  setSelectedId(null)
                  setNameDraft(day.name ?? '')
                  setNaming(true)
                }}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m15 5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z" />
                  </svg>
                </button>
              )}
            </div>
          )}
          {count === 0 && !trimmed && (
            <p className="lede">{tr('Запиши одной строкой, что запомнилось. Напишешь «утром» или «в 18:30», и звезда сама встанет на своё место.', 'Есте қалғанды бір жолмен жаз. «Таңертең» немесе «18:30-да» десең, жұлдыз өз орнына өзі тұрады.', 'Write what you remember in one line. Add “утром” or “в 18:30”, and the star finds its own place.')}</p>
          )}
          {echo && !trimmed && (
            <p className="echo-note">
              {tr('Слабым светом видно вчерашнее небо', 'Кешегі аспан әлсіз жарықпен көрінеді', 'Yesterday’s sky glows faintly')}{echo.day.name ? `, «${echo.day.name}»` : ''}. {tr('Помнишь, что там было?', 'Онда не болғаны есіңде ме?', 'Remember what was there?')}
            </p>
          )}
        </div>
        <nav className="tools" aria-label={tr('Действия', 'Әрекеттер', 'Actions')} inert={focus || archiveOpen}>
          {!isToday && (
            <button className="btn btn-ghost" onClick={() => openDay(today)}>
              {tr('К сегодняшнему небу', 'Бүгінгі аспанға', 'Back to today’s sky')}
            </button>
          )}
          <LangSwitch />
          <button className="btn btn-ghost btn-earth" onClick={replayFlight} title={tr('Посмотреть перелёт от галактики к твоему городу заново', 'Галактикадан қалаңа дейінгі ұшуды қайта көру', 'Watch the flight from the galaxy to your city again')}>
            <MiniEarth place={place} />
            <span>{place.name}</span>
          </button>
          <button
            className="icon-btn"
            onClick={() => setSound((s) => !s)}
            aria-pressed={sound}
            aria-label={sound ? tr('Выключить звук', 'Дыбысты өшіру', 'Turn sound off') : tr('Включить звук', 'Дыбысты қосу', 'Turn sound on')}
            title={sound ? tr('Звук включён', 'Дыбыс қосулы', 'Sound is on') : tr('Звук выключен', 'Дыбыс өшірулі', 'Sound is off')}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.svg
                key={sound ? 'on' : 'off'}
                width="18"
                height="18"
                viewBox="0 0 18 18"
                aria-hidden
                initial={{ scale: 0.25, opacity: 0, filter: 'blur(4px)' }}
                animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
                exit={{ scale: 0.25, opacity: 0, filter: 'blur(4px)' }}
                transition={SWAP}
              >
                <path d="M3 7v4h3l4 3V4L6 7H3z" fill="currentColor" />
                {sound ? (
                  <path d="M12.5 6.2a4 4 0 010 5.6M14.6 4.3a7 7 0 010 9.4" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" />
                ) : (
                  <path d="M12.5 7l4 4M16.5 7l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                )}
              </motion.svg>
            </AnimatePresence>
          </button>
          <button className="btn btn-ghost btn-swap" onClick={exportCard} disabled={!count}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={cardSaved ? 'saved' : 'idle'}
                className="swap-label"
                initial={{ y: 4, opacity: 0, filter: 'blur(3px)' }}
                animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
                exit={{ y: -4, opacity: 0, filter: 'blur(3px)' }}
                transition={SWAP}
              >
                {cardSaved ? (
                  <>
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                      <motion.path
                        d="M2.5 7.4l3 3 6-6.6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' }}
                      />
                    </svg>
                    {tr('Сохранена', 'Сақталды', 'Saved')}
                  </>
                ) : (
                  tr('Открытка', 'Ашықхат', 'Postcard')
                )}
              </motion.span>
            </AnimatePresence>
          </button>
          <button className="btn btn-ghost" onClick={() => setArchiveOpen(true)}>
            {tr('Мои ночи', 'Түндерім', 'My nights')}
          </button>
        </nav>
      </header>

      {/* Слова записи у звезды, на которой остановился свет */}
      <AnimatePresence>
        {capEntry && capStyle && (
          <motion.div
            key={capEntry.id}
            className="tour-caption"
            style={capStyle}
            initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.3, ease: 'easeOut', delay: tour === 0 ? 0.05 : TRAVEL - 0.05 } }}
            exit={{ opacity: 0, filter: 'blur(4px)', transition: { duration: 0.15, ease: 'easeOut' } }}
          >
            <div className="tour-card" style={{ '--c': dayColor(capEntry.minutes) } as React.CSSProperties}>
              <span className="tour-time">{formatMinutes(capEntry.minutes)}</span>
              {capEntry.text}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {showFinaleName && (
        <div className="finale">
          <motion.p layoutId="day-name" className="finale-name" transition={{ type: 'spring', duration: 0.7, bounce: 0 }}>
            <Letters text={day.name ?? ''} />
          </motion.p>
        </div>
      )}

      {touring && (
        <button className="btn btn-ghost skip" onClick={endTour}>
          {tr('Пропустить', 'Өткізіп жіберу', 'Skip')}
        </button>
      )}

      <AnimatePresence>
        {selected && selectedPoint && !focus && (
          <StarCard
            key={selected.id}
            entry={selected}
            point={selectedPoint}
            width={w}
            height={h}
            isBrightest={selected.id === day.brightestId}
            onClose={() => setSelectedId(null)}
            onMakeBrightest={() => {
              updateDay((d) => ({ ...d, brightestId: selected.id }))
              if (sound) chime(heightUnit(selectedPoint.y), { bright: true })
              pulseField(selectedPoint.x, selectedPoint.y, 0.8)
            }}
            onDelete={() => {
              updateDay((d) => ({
                ...d,
                entries: d.entries.filter((e) => e.id !== selected.id),
                brightestId: d.brightestId === selected.id ? null : d.brightestId,
              }))
              setSelectedId(null)
            }}
            onChangeTime={(m) => updateDay((d) => ({ ...d, entries: d.entries.map((e) => (e.id === selected.id ? { ...e, minutes: m } : e)) }))}
          />
        )}
      </AnimatePresence>

      {activeReadingId ? (
        <DayStory day={day} activeId={activeReadingId} onSelect={setReadingId} onClose={closeReading} />
      ) : (
      <section className="dock">
        {naming ? (
          <motion.form className="name-form" onSubmit={saveName} initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 0.3, ease: 'easeOut' }}>
            <label htmlFor="name" className="name-label">
              {tr('Как назовёшь это созвездие?', 'Бұл шоқжұлдызды қалай атайсың?', 'What will you call this constellation?')}
            </label>
            <div className="name-row">
              <input
                id="name"
                ref={nameRef}
                value={nameDraft}
                maxLength={60}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder={w < 480 ? tr('Первый выход', 'Алғашқы қадам', 'First step') : tr('Например, Первый выход', 'Мысалы, Алғашқы қадам', 'For example, First step')}
                autoComplete="off"
              />
              <button className="btn btn-star" type="submit" disabled={!nameDraft.trim()}>
                {tr('Назвать', 'Атау', 'Name it')}
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setNaming(false)}>
                {tr('Потом', 'Кейін', 'Later')}
              </button>
            </div>
          </motion.form>
        ) : (
          !touring &&
          !reveal && (
            <>
              {count > 0 && (
                <div className="after-row day-playback-actions">
                  {canConnect ? (
                    <button className="btn btn-connect" onClick={connect}>{tr('Соединить мой день', 'Күнімді қосу', 'Connect my day')}</button>
                  ) : day.connected && (
                    <button className="btn btn-ghost" onClick={connect}>{tr('Пройти по созвездию', 'Шоқжұлдызды аралау', 'Walk the constellation')}</button>
                  )}
                  <button ref={readingTrigger} className="btn btn-ghost" onClick={() => {
                    setSelectedId(null)
                    setReadingId(ordered[0].id)
                  }}>
                    {tr('Читать день', 'Күнді оқу', 'Read the day')}
                  </button>
                </div>
              )}

              <form ref={composerRef} className={`composer${error ? ' has-error' : ''}`} onSubmit={submit}>
                <label htmlFor="entry" className="sr-only">
                  {tr('Что тебе запомнилось сегодня', 'Бүгін есіңде не қалды', 'What do you remember from today')}
                </label>
                <input
                  id="entry"
                  ref={inputRef}
                  value={text}
                  maxLength={MAX_TEXT}
                  onChange={(e) => {
                    setText(e.target.value)
                    if (error) setError(null)
                  }}
                  placeholder={!isToday ? tr('Что запомнилось в этот день?', 'Бұл күні есіңде не қалды?', 'What do you remember from this day?') : count ? tr('Что ещё было сегодня?', 'Бүгін тағы не болды?', 'What else happened today?') : tr('Что тебе запомнилось сегодня?', 'Бүгін есіңде не қалды?', 'What do you remember from today?')}
                  autoComplete="off"
                  aria-describedby="entry-hint"
                  aria-invalid={!!error}
                />
                <button className="btn btn-star" type="submit">
                  {tr('Зажечь', 'Жағу', 'Light it')}
                </button>
              </form>
              <p id="entry-hint" className={`hint${error ? ' is-error' : ''}`} aria-live="polite">
                {error
                  ? error
                  : parsed
                    ? parsed.source === 'now'
                      ? tr('Времени в тексте нет, звезда встанет на сейчас. Можно дописать «утром» или «в 18:30»', 'Мәтінде уақыт жоқ, жұлдыз қазіргі уақытқа тұрады. «Таңертең» немесе «18:30-да» деп қосуға болады', 'No time in the text, so the star takes the current time. You can add “утром” or “в 18:30”')
                      : tr(`Время из слов «${parsed.hint}»`, `Уақыт «${parsed.hint}» сөзінен алынды`, `Time taken from “${parsed.hint}”`)
                    : saveFailed
                      ? tr('Хранилище недоступно. Записи останутся только до закрытия вкладки.', 'Сақтау орны қолжетімсіз. Жазбалар бет жабылғанша ғана сақталады.', 'Storage is unavailable. Entries will last only until you close the tab.')
                      : count
                        ? tr('Нажми на звезду, чтобы перечитать запись. Потяни её вбок, чтобы поменять время', 'Жазбаны қайта оқу үшін жұлдызды бас. Уақытын өзгерту үшін оны жанға тарт', 'Tap a star to reread the entry. Drag it sideways to change the time')
                        : tr('Слева утро, справа ночь', 'Сол жақта таң, оң жақта түн', 'Morning on the left, night on the right')}
                {text.length > MAX_TEXT - 30 && !error && <span className="counter">{MAX_TEXT - text.length}</span>}
              </p>
            </>
          )
        )}
      </section>
      )}

      <aside className="legend" aria-label={tr('Обозначения', 'Белгілер', 'Legend')}>
        <div>
          <p className="legend-head">{tr('Цвет звезды равен времени суток', 'Жұлдыз түсі тәулік уақытына тең', 'Star colour equals time of day')}</p>
          <div className="legend-bar" style={{ background: DAY_GRADIENT_CSS }} />
          <p className="legend-scale">
            <span>{tr('утро', 'таң', 'morning')}</span>
            <span>{tr('день', 'күн', 'day')}</span>
            <span>{tr('вечер', 'кеш', 'evening')}</span>
            <span>{tr('ночь', 'түн', 'night')}</span>
          </p>
        </div>
        <div>
          <p className="legend-head">{tr('Звёзд на небе', 'Аспандағы жұлдыздар', 'Stars in the sky')}</p>
          <p className="legend-val">
            {count} {tr('из', '/', 'of')} {MAX_STARS}
          </p>
          <p className="legend-head">{tr('Ось времени', 'Уақыт осі', 'Time axis')}</p>
          <p className="legend-val">{tr('слева 05:00, справа 04:59', 'сол жақта 05:00, оң жақта 04:59', '05:00 on the left, 04:59 on the right')}</p>
        </div>
      </aside>
        </>
      )}

      <AnimatePresence>
        {archiveOpen && (
          <Archive
            sky={sky}
            current={viewDate}
            onOpen={(d, rect, entryId) => {
              if (d !== viewDate) setOrigin(rect)
              openDay(d, entryId)
              setArchiveOpen(false)
            }}
            onClose={() => setArchiveOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div className="toast" role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}
