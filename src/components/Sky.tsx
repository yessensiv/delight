import { motion, useMotionValue, useReducedMotion } from 'motion/react'
import { tr } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AXIS_OFFSET, constellationOrder, timeToUnit, type Bounds, type Point } from '../lib/layout'
import { formatMinutes } from '../lib/parseTime'
import { DAY_GRADIENT, dayColor, HOUR_TICKS, starPath, starRadius } from '../lib/skyArt'
import { entryLabel, entrySnippet, type Day, type Entry } from '../lib/storage'
import { Field } from './Field'
import './skyLabels.css'

/** Полёт искры от поля ввода до звезды, сек */
export const FLIGHT = 0.62
/** Переход света от звезды к звезде при соединении дня, сек */
export const TRAVEL = 0.6

const STAR_SPRING = { type: 'spring', duration: 0.5, bounce: 0 } as const
const TRAVEL_EASE = [0.45, 0, 0.2, 1] as const

interface Props {
  day: Day
  width: number
  height: number
  bounds: Bounds
  positions: Map<string, Point>
  selectedId: string | null
  readingId?: string | null
  onSelect: (id: string) => void
  ghost: Point | null
  /** Время будущей звезды: от него зависит её цвет */
  ghostMinutes: number | null
  /** Текущее время для отметки «сейчас» на оси; null для прошлых дней */
  nowMinutes: number | null
  /** Вчерашнее созвездие-призрак для пустого дня */
  echo: { day: Day; positions: Map<string, Point> } | null
  /** Только что зажжённая звезда: искра летит к ней от поля ввода */
  launch: { id: string; from: Point } | null
  /** Шаг прохода света по созвездию: -1 — прохода нет, n — финал */
  tourStep: number
  /** Финальный акцент: рисунок дня в центре внимания */
  finale: boolean
  /** Интро: вместо поля идёт космический перелёт */
  ring: boolean
  /** Пока идёт интро, сетка и звёзды скрыты */
  bare: boolean
  /** Звезду перетащили вдоль оси времени */
  onDragTime: (id: string, minutes: number) => void
}

/** Звезда записи: искра в цвете своего часа; у главной второй ряд лучей и орбита */
function Marker({ entry, bright }: { entry: Entry; bright: boolean }) {
  const r = starRadius(entry.text, bright)
  const color = dayColor(entry.minutes)
  const id = entry.id.replace(/[^\w-]/g, '')
  const len = r * (bright ? 3.8 : 2.8)
  const wide = Math.max(1, r * 0.085)
  // Луч: тонкое веретено, яркое в центре и тающее к концам, как у звёзд на снимке телескопа
  const ray = (l: number, w: number) => `M${-l} 0Q0 ${-w} ${l} 0Q0 ${w} ${-l} 0Z`
  const rayFill = `url(#ray-${id})`
  return (
    <>
      <defs>
        <radialGradient id={`halo-${id}`}>
          <stop offset="0" stopColor={color} stopOpacity="0.62" />
          <stop offset="0.28" stopColor={color} stopOpacity="0.2" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`ray-${id}`}>
          <stop offset="0" stopColor={color} stopOpacity="0" />
          <stop offset="0.38" stopColor={color} stopOpacity="0.85" />
          <stop offset="0.5" stopColor="#fff" />
          <stop offset="0.62" stopColor={color} stopOpacity="0.85" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle className="halo" r={r * (bright ? 3.4 : 2.6)} fill={`url(#halo-${id})`} />
      <g className="spark">
        <path d={ray(len, wide)} fill={rayFill} />
        <path d={ray(len * 0.92, wide)} fill={rayFill} transform="rotate(90)" />
        {bright && <path d={ray(len * 0.5, wide * 0.8)} fill={rayFill} transform="rotate(45)" opacity="0.75" />}
        {bright && <path d={ray(len * 0.5, wide * 0.8)} fill={rayFill} transform="rotate(135)" opacity="0.75" />}
      </g>
      <circle className="glint" r={r * 0.3} fill={color} />
      <circle className="core" r={bright ? 2.6 : 2} />
    </>
  )
}

type LabelBox = Point & { w: number; h: number }
type Preview = LabelBox & { leader?: boolean }

function intersects(a: LabelBox, b: LabelBox) {
  return a.x < b.x + b.w + 3 && b.x < a.x + a.w + 3 && a.y < b.y + b.h + 3 && b.y < a.y + a.h + 3
}

// Keep the existing timestamp inside the sky even for the last minutes of the night.
function timeOnLeft(x: number, radius: number, width: number) {
  return x + radius * 0.5 + 8 + 38 > width - 8
}

function nearestFreeLabel(p: Point, w: number, h: number, width: number, top: number, bottom: number, occupied: LabelBox[]): Preview | undefined {
  let best: Preview | undefined
  let shortest = Infinity
  for (let y = top; y + h <= bottom; y += h) {
    for (let x = 8; x + w <= width - 8; x += 22) {
      const distance = Math.hypot(x + w / 2 - p.x, y + h / 2 - p.y)
      if (distance >= shortest) continue
      const box = { x, y, w, h, leader: true }
      if (occupied.some(other => intersects(box, other))) continue
      best = box
      shortest = distance
    }
  }
  return best
}

function arrangeLabels(entries: Entry[], positions: Map<string, Point>, brightestId: string | null, width: number, { top, bottom }: Bounds, activeId: string | null) {
  const labels = new Map<string, Preview>()
  const sparse = entries.length <= (width < 600 ? 3 : 6)
  if (!sparse && !activeId) return labels

  const occupied: LabelBox[] = []
  for (const entry of entries) {
    const p = positions.get(entry.id)
    if (!p) continue
    const radius = starRadius(entry.text, entry.id === brightestId)
    const exclusion = Math.max(24, radius + 5)
    occupied.push({ x: p.x - exclusion, y: p.y - exclusion, w: exclusion * 2, h: exclusion * 2 })
    const offset = radius * 0.5 + 8
    const x = timeOnLeft(p.x, radius, width) ? p.x - offset - 38 : p.x + offset
    occupied.push({ x, y: p.y + offset - 6, w: 38, h: 16 })
  }

  // Give the pointer or keyboard target first choice of the available space.
  const active = entries.find(entry => entry.id === activeId)
  const candidates = active ? [active, ...entries.filter(entry => entry !== active)] : entries
  for (const entry of candidates) {
    if (!sparse && entry !== active) continue
    const p = positions.get(entry.id)
    if (!p) continue
    const gap = Math.max(24, starRadius(entry.text, entry.id === brightestId) + 5) + 5
    const maxWidth = width < 600 ? 122 : 200
    const fullWidth = Math.min(maxWidth, Math.max(40, Array.from(entry.text).length * 9 + 10))
    const h = 23
    let box: Preview | undefined
    for (const w of new Set([fullWidth, Math.min(fullWidth, 84)])) {
      const centeredX = Math.max(8, Math.min(width - w - 8, p.x - w / 2))
      const places = [
        { x: p.x + gap, y: p.y - h },
        { x: p.x - gap - w, y: p.y - h },
        { x: centeredX, y: p.y - gap - h },
        { x: centeredX, y: p.y + gap },
      ]
      if (entry === active) {
        // Dense clusters can occupy both sides. Look a little farther above and below.
        places.push({ x: centeredX, y: p.y - gap - h * 2 }, { x: centeredX, y: p.y + gap + h })
      }
      box = places.map(anchor => ({ ...anchor, w, h })).find(candidate =>
        candidate.x >= 8 && candidate.x + w <= width - 8 &&
        candidate.y >= top - 24 && candidate.y + h <= bottom + 16 &&
        !occupied.some(other => intersects(candidate, other)),
      )
      if (box) break
    }
    if (!box && entry === active) {
      box = nearestFreeLabel(p, Math.min(fullWidth, 110), h, width, top - 24, bottom + 16, occupied)
    }
    if (box) {
      labels.set(entry.id, box)
      occupied.push(box)
    }
  }
  return labels
}

export function Sky({ day, width, height, bounds: b, positions, selectedId, readingId = null, onSelect, ghost, ghostMinutes, nowMinutes, echo, launch, tourStep, finale, ring, bare, onDragTime }: Props) {
  const reduce = useReducedMotion()
  const ordered = useMemo(() => constellationOrder(day.entries), [day.entries])
  const horizonY = b.bottom + AXIS_OFFSET
  const gridTop = b.top - (width <= 640 ? 16 : 28)
  const nowX = nowMinutes === null ? null : Math.round(b.left + timeToUnit(nowMinutes) * (b.right - b.left)) + 0.5
  const touring = tourStep >= 0

  // Курсор двигает пиксельное поле и ведёт визир времени (только мышь)
  const px = useMotionValue(width / 2)
  const py = useMotionValue(height * 0.4)
  // Перетаскивание звезды: горизонталь меняет время записи
  const drag = useRef<{ id: string; x: number; moved: boolean } | null>(null)
  const skipClick = useRef(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const suppressLabels = bare || touring || !!readingId || !!selectedId || !!dragId || !!ghost
  const labels = useMemo(() => suppressLabels ? null :
    arrangeLabels(ordered, positions, day.brightestId, width, b, hoverId ?? focusId),
    [suppressLabels, ordered, positions, day.brightestId, width, b, hoverId, focusId])
  const hair = useRef<SVGGElement>(null)
  const hairText = useRef<SVGTextElement>(null)
  useEffect(() => {
    const on = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      px.set(e.clientX)
      py.set(e.clientY)
      const g = hair.current
      if (!g) return
      const inside = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= gridTop && e.clientY < horizonY
      g.style.opacity = inside ? '1' : '0'
      if (!inside) return
      const u = (e.clientX - b.left) / (b.right - b.left)
      const minutes = (Math.round((u * 1440) / 5) * 5 + 300) % 1440
      g.setAttribute('transform', `translate(${e.clientX} 0)`)
      if (hairText.current) hairText.current.textContent = formatMinutes(minutes)
    }
    window.addEventListener('pointermove', on)
    return () => window.removeEventListener('pointermove', on)
  }, [px, py, b.left, b.right, gridTop, horizonY])

  const segments = useMemo(() => {
    const out: Array<{ key: string; d: string; k: number }> = []
    for (let i = 1; i < ordered.length; i++) {
      const a = positions.get(ordered[i - 1].id)
      const z = positions.get(ordered[i].id)
      if (a && z) out.push({ key: `${ordered[i - 1].id}-${ordered[i].id}`, d: `M${a.x} ${a.y} L${z.x} ${z.y}`, k: i - 1 })
    }
    return out
  }, [ordered, positions])

  const echoSegments = useMemo(() => {
    if (!echo) return []
    const o = constellationOrder(echo.day.entries)
    return o.slice(1).map((e, i) => {
      const a = echo.positions.get(o[i].id)!
      const z = echo.positions.get(e.id)!
      return `M${a.x} ${a.y} L${z.x} ${z.y}`
    })
  }, [echo])

  const travelFrom = tourStep >= 1 && tourStep < ordered.length ? positions.get(ordered[tourStep - 1].id) : undefined
  const travelTo = tourStep >= 1 && tourStep < ordered.length ? positions.get(ordered[tourStep].id) : undefined
  const ghostColor = ghostMinutes === null ? null : dayColor(ghostMinutes)

  return (
    <>
      {!ring && <Field seed={day.date} width={width} height={height} px={px} py={py} glow={dayColor(nowMinutes ?? 1380)} />}
      {!bare && <svg
        className={`sky${touring ? ' is-tour' : ''}${finale ? ' is-finale' : ''}${readingId ? ' is-reading' : ''}`}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={tr('Небо дня', 'Күн аспаны', 'Sky of the day')}
      >
        {/* Сетка часов и ось времени с цветной шкалой суток */}
        <g className="ticks" aria-hidden>
          <defs>
            <linearGradient id="day-spectrum" x1="0" x2="1" y1="0" y2="0">
              {DAY_GRADIENT.map((s) => (
                <stop key={s.offset} offset={s.offset} stopColor={s.color} />
              ))}
            </linearGradient>
          </defs>
          <line className="axis" x1={0} x2={width} y1={horizonY + 0.5} y2={horizonY + 0.5} />
          {/* Шкала суток: тот же спектр, что красит звёзды */}
          <rect className="spectrum" x={b.left} y={horizonY - 1} width={b.right - b.left} height={3} fill="url(#day-spectrum)" />
          {HOUR_TICKS.map(({ h, unit, major }) => {
            const x = Math.round(b.left + unit * (b.right - b.left)) + 0.5
            return (
              <g key={h} transform={`translate(${x} 0)`}>
                <line className={major ? 'hour-line is-major' : 'hour-line'} y1={gridTop} y2={horizonY - 4} />
                <rect className="hour-tick" x={-0.5} y={horizonY - 6} width={1} height={11} />
                <text x={7} y={horizonY - 8}>
                  {String(h).padStart(2, '0')}
                  {width >= 600 && ':00'}
                </text>
              </g>
            )
          })}
        </g>

        {nowMinutes !== null && nowX !== null && (
          <g className="now" transform={`translate(${nowX} ${horizonY})`} aria-hidden>
            <line y1={-16} y2={0} />
            <path d="M-4 9L0 3L4 9Z" />
            <text x={width <= 640 ? Math.max(48, Math.min(width - 48, nowX)) - nowX : 0} y={22} textAnchor="middle">
              {tr('сейчас', 'қазір', 'now')} {formatMinutes(nowMinutes)}
            </text>
          </g>
        )}

        <g ref={hair} className="hair" style={{ opacity: 0 }} aria-hidden>
          <line y1={gridTop} y2={horizonY} />
          <rect x={-3} y={horizonY - 2.5} width={6} height={6} />
          <text ref={hairText} y={b.top - 36} textAnchor="middle" />
        </g>

        {echo && (
          <g className="echo" aria-hidden>
            {echoSegments.map((d, i) => (
              <path key={i} d={d} />
            ))}
            {echo.day.entries.map((e) => {
              const p = echo.positions.get(e.id)!
              return <path key={e.id} className="echo-mark" transform={`translate(${p.x} ${p.y})`} d={starPath(starRadius(e.text, false) * 0.8)} />
            })}
          </g>
        )}

        <g className="lines" aria-hidden>
          {day.connected &&
            segments
              .filter((s) => !touring || s.k < tourStep)
              .map((s) => (
                <motion.path
                  key={s.key}
                  initial={reduce ? false : { d: s.d, pathLength: 0, opacity: 0 }}
                  animate={{ d: s.d, pathLength: 1, opacity: 1 }}
                  transition={{
                    d: STAR_SPRING,
                    pathLength: { duration: touring ? TRAVEL : 0.7, ease: TRAVEL_EASE },
                    opacity: { duration: 0.15 },
                  }}
                />
              ))}
        </g>

        {ghost && ghostColor && (
          <motion.g className="ghost" aria-hidden initial={false} animate={{ x: ghost.x, y: ghost.y }} transition={STAR_SPRING}>
            <motion.line className="ghost-drop" y1={16} initial={false} animate={{ y2: Math.max(17, horizonY - ghost.y) }} transition={STAR_SPRING} />
            <defs>
              <radialGradient id="ghost-halo">
                <stop offset="0" stopColor={ghostColor} stopOpacity="0.7" />
                <stop offset="0.3" stopColor={ghostColor} stopOpacity="0.22" />
                <stop offset="1" stopColor={ghostColor} stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle className="ghost-halo" r={30} fill="url(#ghost-halo)" />
            <path className="ghost-ray" d="M-26 0Q0 -1.3 26 0Q0 1.3 -26 0Z" fill={ghostColor} />
            <path className="ghost-ray" d="M-24 0Q0 -1.3 24 0Q0 1.3 -24 0Z" fill={ghostColor} transform="rotate(90)" />
            <circle className="ghost-core" r={2.3} />
          </motion.g>
        )}

        {launch && !reduce && positions.get(launch.id) && (
          <g key={`comet-${launch.id}`} aria-hidden className="comet">
            {[0, 1, 2, 3, 4].map((k) => {
              const to = positions.get(launch.id)!
              return (
                <motion.circle
                  key={k}
                  r={3 - k * 0.5}
                  initial={{ cx: launch.from.x, cy: launch.from.y, opacity: 0 }}
                  animate={{ cx: to.x, cy: to.y, opacity: [0, 1 - k * 0.17, 1 - k * 0.17, 0] }}
                  transition={{
                    duration: FLIGHT,
                    delay: k * 0.035,
                    ease: TRAVEL_EASE,
                    opacity: { duration: FLIGHT + 0.08, delay: k * 0.035, times: [0, 0.1, 0.85, 1] },
                  }}
                />
              )
            })}
          </g>
        )}

        {ordered.map((e, i) => {
          const p = positions.get(e.id)
          if (!p) return null
          const bright = e.id === day.brightestId
          const selected = e.id === selectedId
          const launching = launch?.id === e.id && !reduce
          const visited = !touring || i <= tourStep
          const current = touring && i === tourStep
          const r = starRadius(e.text, bright)
          const label = launching ? undefined : labels?.get(e.id)
          const flipTime = timeOnLeft(p.x, r, width)
          const dimmed = readingId ? e.id !== readingId : !visited
          return (
            <motion.g
              key={e.id}
              initial={{ x: p.x, y: p.y }}
              animate={{ x: p.x, y: p.y, opacity: dimmed ? 0.3 : 1 }}
              transition={reduce ? { duration: 0 } : dragId === e.id ? { type: 'spring', duration: 0.16, bounce: 0 } : STAR_SPRING}
            >
              {dragId === e.id && <line className="ghost-drop" y1={16} y2={Math.max(17, horizonY - p.y)} />}
              {label?.leader && (
                <line className="sky-preview-leader" x1={0} y1={0} x2={Math.min(label.x + label.w, Math.max(label.x, p.x)) - p.x} y2={label.y + label.h / 2 - p.y} aria-hidden />
              )}
              <motion.g
                className={`star${selected ? ' is-selected' : ''}${dragId === e.id ? ' is-drag' : ''}`}
                onPointerEnter={ev => { if (ev.pointerType !== 'touch') setHoverId(e.id) }}
                onPointerLeave={() => setHoverId(null)}
                onFocus={() => {
                  setFocusId(e.id)
                  setHoverId(null)
                }}
                onBlur={() => setFocusId(null)}
                onPointerDown={(ev) => {
                  if (touring || readingId || ev.button !== 0) return
                  drag.current = { id: e.id, x: ev.clientX, moved: false }
                  ev.currentTarget.setPointerCapture(ev.pointerId)
                }}
                onPointerMove={(ev) => {
                  const d = drag.current
                  if (!d || d.id !== e.id) return
                  if (!d.moved && Math.abs(ev.clientX - d.x) < 7) return
                  if (!d.moved) {
                    d.moved = true
                    setDragId(e.id)
                  }
                  const u = Math.min(0.9999, Math.max(0, (ev.clientX - b.left) / (b.right - b.left)))
                  const minutes = (Math.min(1435, Math.round((u * 1440) / 5) * 5) + 300) % 1440
                  if (minutes !== e.minutes) onDragTime(e.id, minutes)
                }}
                onPointerUp={() => {
                  if (drag.current?.moved) skipClick.current = true
                  drag.current = null
                  setDragId(null)
                }}
                onPointerCancel={() => {
                  drag.current = null
                  setDragId(null)
                }}
                role="button"
                tabIndex={touring ? -1 : 0}
                aria-label={`${formatMinutes(e.minutes)}: ${entrySnippet(e)}${bright ? tr(' (главная звезда дня)', ' (күннің басты жұлдызы)', ' (main star of the day)') : ''}`}
                onClick={() => {
                  if (touring) return
                  if (skipClick.current) {
                    skipClick.current = false
                    return
                  }
                  onSelect(e.id)
                }}
                onKeyDown={(ev) => {
                  if (touring) return
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault()
                    onSelect(e.id)
                  }
                }}
                initial={reduce ? false : { scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 15, delay: launching ? FLIGHT - 0.04 : 0 }}
              >
                <circle className="hit" r={24} />
                <motion.g
                  initial={false}
                  animate={current && !reduce ? { scale: [1, 1.7, 1] } : { scale: 1 }}
                  transition={{ duration: 0.7, delay: i === 0 ? 0 : TRAVEL - 0.05, ease: 'easeOut' }}
                >
                  <Marker entry={e} bright={bright} />
                </motion.g>
                <circle className="ring" r={r + 6} />
              </motion.g>
              <text className={dragId === e.id ? 'star-time is-drag' : 'star-time'} x={(flipTime ? -1 : 1) * (r * 0.5 + 8)} y={r * 0.5 + 15} textAnchor={flipTime ? 'end' : 'start'} aria-hidden>
                {formatMinutes(e.minutes)}
              </text>
              {label && (
                <foreignObject className="sky-preview" x={label.x - p.x} y={label.y - p.y} width={label.w} height={label.h} aria-hidden>
                  <span>{entryLabel(e)}</span>
                </foreignObject>
              )}
            </motion.g>
          )
        })}

        {travelFrom && travelTo && !reduce && (
          <motion.circle
            key={`traveler-${tourStep}`}
            className="traveler"
            r={4.5}
            aria-hidden
            initial={{ cx: travelFrom.x, cy: travelFrom.y, opacity: 1 }}
            animate={{ cx: travelTo.x, cy: travelTo.y, opacity: [1, 1, 0] }}
            transition={{ duration: TRAVEL, ease: TRAVEL_EASE, opacity: { duration: TRAVEL + 0.3, times: [0, 0.75, 1] } }}
          />
        )}
      </svg>}
    </>
  )
}
