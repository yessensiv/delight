// Раскладка звёзд на небе.
// Ось X — время суток (день начинается в 05:00 и заканчивается в 04:59).
// Ось Y — детерминированный хэш текста: одна и та же запись всегда встаёт на одно и то же место.
// Затем звёзды разводятся, чтобы даже события «в одну минуту» оставались отдельно кликабельными
// (минимальная дистанция ≥ 44px — размер пальца на телефоне).

export interface LayoutInput {
  id: string
  text: string
  minutes: number
}

export interface Point {
  x: number
  y: number
}

export interface Bounds {
  left: number
  right: number
  top: number
  bottom: number
}

export const DAY_START = 5 * 60 // 05:00 — левый край неба
export const MIN_DISTANCE = 44

/** FNV-1a 32 bit → [0, 1) */
export function hash01(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) / 4294967296
}

/** Положение времени на оси дня, 0..1 */
export function timeToUnit(minutes: number): number {
  const m = (((minutes - DAY_START) % 1440) + 1440) % 1440
  return m / 1439
}

export const AXIS_OFFSET = 34

export function skyBounds(width: number, height: number, controls?: { headerBottom: number; dockTop: number }): Bounds {
  const padX = Math.max(28, Math.min(72, width * 0.06))
  const top = Math.max(132, height * 0.18)
  const bottom = controls
    ? Math.max(1, controls.dockTop - AXIS_OFFSET - 32)
    : Math.min(height * 0.74, height - 244)
  return {
    left: Math.round(padX),
    right: Math.round(width - padX),
    top: Math.round(controls ? Math.min(Math.max(top, controls.headerBottom + 26), bottom - 1) : top),
    bottom: Math.round(bottom),
  }
}

export function basePoint(e: LayoutInput, b: Bounds): Point {
  const x = b.left + timeToUnit(e.minutes) * (b.right - b.left)
  // Слегка «волнистая» высота: хэш текста + небольшая зависимость от времени,
  // чтобы созвездие не выглядело как случайный шум.
  const h = hash01(e.text.trim().toLowerCase())
  const y = b.top + (0.12 + h * 0.76) * (b.bottom - b.top)
  return { x, y }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function layoutStars(
  entries: LayoutInput[],
  width: number,
  height: number,
  minDistance = MIN_DISTANCE,
  b = skyBounds(width, height),
): Map<string, Point> {
  // Стабильный порядок: по времени, затем по id — результат не зависит от порядка входа.
  const sorted = [...entries].sort((a, z) => a.minutes - z.minutes || (a.id < z.id ? -1 : a.id > z.id ? 1 : 0))
  const pts = sorted.map((e) => basePoint(e, b))
  const n = pts.length

  for (let iter = 0; iter < 200; iter++) {
    let worst = 0
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pts[j].x - pts[i].x
        let dy = pts[j].y - pts[i].y
        let d = Math.hypot(dx, dy)
        if (d >= minDistance) continue
        if (d < 0.001) {
          // Полное совпадение: разводим по детерминированному углу.
          const a = (hash01(sorted[i].id + sorted[j].id) - 0.5) * Math.PI * 0.6
          dx = Math.cos(a) * 0.5
          dy = Math.sin(a) + (j % 2 === 0 ? 0.8 : -0.8)
          d = Math.hypot(dx, dy)
        }
        const push = (minDistance - d) / 2 + 0.5
        worst = Math.max(worst, minDistance - d)
        // По вертикали двигаем охотнее, чем по горизонтали: X — это время.
        const ux = (dx / d) * 0.55
        const uy = dy / d
        const un = Math.hypot(ux, uy)
        pts[i].x -= (ux / un) * push
        pts[i].y -= (uy / un) * push
        pts[j].x += (ux / un) * push
        pts[j].y += (uy / un) * push
      }
    }
    for (const p of pts) {
      p.x = clamp(p.x, b.left, b.right)
      p.y = clamp(p.y, b.top, b.bottom)
    }
    if (worst <= 0.01) break
  }

  const out = new Map<string, Point>()
  sorted.forEach((e, i) => out.set(e.id, { x: Math.round(pts[i].x * 10) / 10, y: Math.round(pts[i].y * 10) / 10 }))
  return out
}

/** Порядок соединения звёзд по оси дня, с 05:00 до 04:59. */
export function constellationOrder<T extends LayoutInput>(entries: T[]): T[] {
  return [...entries].sort((a, z) => {
    const byTime = timeToUnit(a.minutes) - timeToUnit(z.minutes)
    return byTime || (a.id < z.id ? -1 : a.id > z.id ? 1 : 0)
  })
}
