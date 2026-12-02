import { describe, expect, it } from 'vitest'
import { project, subsolar } from './globe'

describe('project', () => {
  const view = { lat0: 30, lon0: 57 }

  it('ставит точку, на которую смотрит камера, в центр диска', () => {
    const p = project(30, 57, view)
    expect(p.x).toBeCloseTo(0, 6)
    expect(p.y).toBeCloseTo(0, 6)
    expect(p.z).toBeCloseTo(1, 6)
  })

  it('прячет обратную сторону Земли', () => {
    expect(project(-30, 57 - 180, view).z).toBeCloseTo(-1, 6)
    // Астана видна из точки над Ближним Востоком, Нью-Йорк — нет
    expect(project(51.17, 71.45, view).z).toBeGreaterThan(0)
    expect(project(40.71, -74.01, view).z).toBeLessThan(0)
  })

  it('кладёт север вверх, а восток вправо', () => {
    expect(project(60, 57, view).y).toBeGreaterThan(0)
    expect(project(30, 90, view).x).toBeGreaterThan(0)
  })
})

describe('subsolar', () => {
  it('в полдень по Гринвичу Солнце стоит над нулевым меридианом', () => {
    expect(subsolar(new Date('2026-12-02T12:00:00Z')).lon).toBeCloseTo(0, 6)
    expect(subsolar(new Date('2026-12-02T06:00:00Z')).lon).toBeCloseTo(90, 6)
  })

  it('зимой Солнце в южном полушарии, летом в северном', () => {
    const winter = subsolar(new Date('2026-12-02T12:00:00Z')).lat
    const summer = subsolar(new Date('2026-06-21T12:00:00Z')).lat
    expect(winter).toBeLessThan(-21)
    expect(winter).toBeGreaterThan(-23.5)
    expect(summer).toBeGreaterThan(23)
  })
})
