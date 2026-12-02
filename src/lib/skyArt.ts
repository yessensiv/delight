import { hash01, timeToUnit } from './layout'

// Визуальный язык неба: цвет равен времени суток.
// Один и тот же спектр дня красит поле частиц, звёзды записей, шкалу на оси и акцент интерфейса.
// Эти функции рисуют и экран (SVG, canvas), и открытку.

type RGB = [number, number, number]

/** Спектр суток: минуты от полуночи и цвет неба в этот час. День начинается в 05:00. */
const DAY_STOPS: Array<[number, RGB]> = [
  [300, [130, 115, 242]], // 05:00 предрассветный фиолетовый
  [420, [255, 158, 122]], // 07:00 рассвет
  [600, [255, 209, 102]], // 10:00 утреннее золото
  [690, [222, 240, 232]], // 11:30 светлеет к полудню
  [780, [127, 208, 255]], // 13:00 дневное небо
  [900, [255, 236, 176]], // 15:00 тёплый свет после обеда
  [990, [255, 179, 71]], // 16:30 золотой час
  [1140, [255, 93, 115]], // 19:00 закат
  [1290, [181, 101, 242]], // 21:30 сумерки
  [1440, [79, 109, 245]], // 00:00 ночь
  [1740, [130, 115, 242]], // 05:00 следующего утра
]

/** Цвет неба для времени суток, плавно между опорными часами. */
export function dayColor(minutes: number): string {
  const m = minutes < 300 ? minutes + 1440 : minutes
  for (let i = 1; i < DAY_STOPS.length; i++) {
    const [m1, c1] = DAY_STOPS[i]
    if (m > m1) continue
    const [m0, c0] = DAY_STOPS[i - 1]
    const t = (m - m0) / (m1 - m0)
    return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(',')})`
  }
  return `rgb(${DAY_STOPS[0][1].join(',')})`
}

/** Тот же спектр как набор остановок градиента вдоль оси дня (0 — 05:00, 1 — 04:59). */
export const DAY_GRADIENT = DAY_STOPS.map(([m, c]) => ({ offset: (m - 300) / 1440, color: `rgb(${c.join(',')})` }))

export const DAY_GRADIENT_CSS = `linear-gradient(90deg, ${DAY_GRADIENT.map((s) => `${s.color} ${(s.offset * 100).toFixed(1)}%`).join(', ')})`

export type PartKey = 'morning' | 'day' | 'evening' | 'night'

export interface Part {
  key: PartKey
  label: string
}

export const PARTS: Part[] = [
  { key: 'morning', label: 'Утро' },
  { key: 'day', label: 'День' },
  { key: 'evening', label: 'Вечер' },
  { key: 'night', label: 'Ночь' },
]

export function partOf(minutes: number): Part {
  if (minutes >= 22 * 60 || minutes < 5 * 60) return PARTS[3]
  if (minutes >= 17 * 60) return PARTS[2]
  if (minutes >= 12 * 60) return PARTS[1]
  return PARTS[0]
}

export const HOUR_TICKS = [6, 9, 12, 15, 18, 21, 0, 3].map((h) => ({ h, unit: timeToUnit(h * 60), major: h % 6 === 0 }))

export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const seeded = (key: string) => mulberry32(Math.floor(hash01(key) * 2 ** 32))

const n = (v: number) => Math.round(v * 10) / 10

/** Звезда-искра вокруг (0,0): четыре луча с вогнутыми сторонами. */
export function starPath(r: number): string {
  const c = n(r * 0.16)
  const R = n(r)
  return `M0 ${-R}Q${c} ${-c} ${R} 0Q${c} ${c} 0 ${R}Q${-c} ${c} ${-R} 0Q${-c} ${-c} 0 ${-R}Z`
}

/** Размах лучей: длиннее запись — чуть крупнее; главная — заметно крупнее. */
export function starRadius(text: string, bright: boolean): number {
  const base = 13 + Math.min(1, text.length / 90) * 5
  return bright ? base + 7 : base
}

export interface Particle {
  x: number
  y: number
  s: number
  a: number
  color: string
  near: boolean
}

/**
 * Поле частиц неба. Одинаковое для одной даты, разное для разных дней.
 * Частица чаще всего окрашена цветом того часа, над которым стоит,
 * поэтому поле слева направо проходит весь спектр суток.
 */
export function fieldParticles(seedKey: string, w: number, h: number, bandY: number, minutesAt: (x: number) => number): Particle[] {
  const rnd = seeded('field' + seedKey)
  const count = Math.round(Math.min(1900, Math.max(460, (w * h) / 820)))
  const out: Particle[] = []
  for (let i = 0; i < count; i++) {
    const x = rnd() * w
    const inBand = rnd() < 0.46
    const g = rnd() + rnd() + rnd() - 1.5
    const y = inBand ? bandY + g * h * 0.11 + (x / w - 0.5) * h * 0.06 : rnd() * h
    const pick = rnd()
    // Шаг в полчаса: соседние частицы чуть разного оттенка, а палитра остаётся конечной
    const minutes = Math.round((minutesAt(x) + (rnd() - 0.5) * 100) / 30) * 30
    const color = pick < 0.62 ? dayColor((minutes + 1440) % 1440) : pick < 0.72 ? dayColor(Math.floor(rnd() * 48) * 30) : '#dfe2ea'
    const big = rnd()
    const near = big > 0.7
    out.push({
      x,
      y,
      s: big > 0.97 ? 4.6 : big > 0.88 ? 3.6 : near ? 2.8 : rnd() < 0.5 ? 2 : 1.4,
      a: near ? 0.75 + rnd() * 0.25 : 0.3 + rnd() * 0.5,
      color,
      near,
    })
  }
  return out
}

export interface Cloud {
  x: number
  y: number
  r: number
  a: number
}

/** Серая туманность вдоль плотной полосы поля. */
export function nebula(seedKey: string, w: number, h: number, bandY: number): Cloud[] {
  const rnd = seeded('nebula' + seedKey)
  return Array.from({ length: 46 }, () => {
    const x = rnd() * w
    const g = rnd() + rnd() + rnd() - 1.5
    return {
      x,
      y: bandY + g * h * 0.16 + (x / w - 0.5) * h * 0.08,
      r: 70 + rnd() * Math.max(160, w * 0.16),
      a: 0.016 + rnd() * 0.03,
    }
  })
}
