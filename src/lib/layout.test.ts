import { describe, expect, it } from 'vitest'
import { AXIS_OFFSET, constellationOrder, layoutStars, MIN_DISTANCE, skyBounds, timeToUnit, type LayoutInput } from './layout'

const minPairDistance = (pts: { x: number; y: number }[]) => {
  let min = Infinity
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) min = Math.min(min, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y))
  return min
}

const PHONE = { w: 360, h: 640 }
const DESKTOP = { w: 1440, h: 900 }

describe('layoutStars', () => {
  it('разводит три события, записанные в одну минуту, на телефоне', () => {
    const entries: LayoutInput[] = [
      { id: 'a', text: 'Волновался перед хакатоном', minutes: 9 * 60 },
      { id: 'b', text: 'Мы запустили первую версию', minutes: 9 * 60 },
      { id: 'c', text: 'Показали её жюри', minutes: 9 * 60 },
    ]
    const pts = [...layoutStars(entries, PHONE.w, PHONE.h).values()]
    expect(minPairDistance(pts)).toBeGreaterThanOrEqual(MIN_DISTANCE - 0.5)
  })

  it('разводит одинаковые тексты в одно время', () => {
    const entries: LayoutInput[] = Array.from({ length: 4 }, (_, i) => ({ id: `id${i}`, text: 'кофе', minutes: 600 }))
    const pts = [...layoutStars(entries, PHONE.w, PHONE.h).values()]
    expect(minPairDistance(pts)).toBeGreaterThanOrEqual(MIN_DISTANCE - 0.5)
  })

  it('выдерживает плотный день из 20 записей на телефоне', () => {
    const entries: LayoutInput[] = Array.from({ length: 20 }, (_, i) => ({
      id: `e${i}`,
      text: `событие номер ${i}`,
      minutes: 8 * 60 + i * 20,
    }))
    const pts = [...layoutStars(entries, PHONE.w, PHONE.h).values()]
    expect(minPairDistance(pts)).toBeGreaterThanOrEqual(MIN_DISTANCE - 0.5)
  })

  it('держит все звёзды в границах неба', () => {
    const b = skyBounds(PHONE.w, PHONE.h)
    const entries: LayoutInput[] = Array.from({ length: 12 }, (_, i) => ({ id: `e${i}`, text: 'x' + i, minutes: 23 * 60 + 50 }))
    for (const p of layoutStars(entries, PHONE.w, PHONE.h).values()) {
      expect(p.x).toBeGreaterThanOrEqual(b.left)
      expect(p.x).toBeLessThanOrEqual(b.right)
      expect(p.y).toBeGreaterThanOrEqual(b.top)
      expect(p.y).toBeLessThanOrEqual(b.bottom)
    }
  })

  it('одинаковые записи всегда дают одинаковое небо, независимо от порядка', () => {
    const entries: LayoutInput[] = [
      { id: '1', text: 'Позвонил маме', minutes: 20 * 60 },
      { id: '2', text: 'Утром волновался', minutes: 8 * 60 },
      { id: '3', text: 'Показали жюри', minutes: 18 * 60 },
    ]
    const a = layoutStars(entries, DESKTOP.w, DESKTOP.h)
    const b = layoutStars([...entries].reverse(), DESKTOP.w, DESKTOP.h)
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort())
  })

  it('утро левее вечера', () => {
    const pts = layoutStars(
      [
        { id: 'm', text: 'утро', minutes: 8 * 60 },
        { id: 'e', text: 'вечер', minutes: 20 * 60 },
      ],
      DESKTOP.w,
      DESKTOP.h,
    )
    expect(pts.get('m')!.x).toBeLessThan(pts.get('e')!.x)
  })
})

describe('skyBounds', () => {
  it('reserves space for the measured header and dock', () => {
    const bounds = skyBounds(320, 568, { headerBottom: 156, dockTop: 366 })
    expect(bounds.top).toBeGreaterThan(156)
    expect(bounds.bottom).toBeGreaterThan(bounds.top)
    expect(bounds.bottom + AXIS_OFFSET).toBeLessThanOrEqual(366 - 32)
  })
})

describe('timeToUnit', () => {
  it('день начинается в 05:00 и ночь после полуночи остаётся справа', () => {
    expect(timeToUnit(5 * 60)).toBe(0)
    expect(timeToUnit(1 * 60)).toBeGreaterThan(timeToUnit(23 * 60))
  })
})

describe('constellationOrder', () => {
  it('ведёт по звёздам от начала шкалы дня и заканчивает записями после полуночи', () => {
    const entries: LayoutInput[] = [
      { id: 'after-midnight', text: 'Полночь', minutes: 17 },
      { id: 'second-morning', text: 'Утро', minutes: 525 },
      { id: 'evening', text: 'Вечер', minutes: 1360 },
      { id: 'first-morning', text: 'Утро', minutes: 525 },
      { id: 'before-dawn', text: 'Перед рассветом', minutes: 299 },
      { id: 'day-start', text: 'Начало дня', minutes: 300 },
    ]

    expect(constellationOrder(entries).map(entry => entry.id)).toEqual([
      'day-start', 'first-morning', 'second-morning', 'evening', 'after-midnight', 'before-dawn',
    ])
    expect(entries[0].id).toBe('after-midnight')
  })
})
