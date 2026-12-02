import { describe, expect, it } from 'vitest'
import { guessPlace, isPlace } from './place'

describe('guessPlace', () => {
  it('ведёт все пояса Казахстана в Астану', () => {
    for (const zone of ['Asia/Almaty', 'Asia/Qyzylorda', 'Asia/Qostanay', 'Asia/Aqtobe', 'Asia/Oral']) {
      expect(guessPlace(zone).name).toBe('Астана')
    }
  })

  it('для незнакомого пояса берёт имя из названия пояса', () => {
    const p = guessPlace('Europe/Prague', new Date('2026-12-02T12:00:00Z'))
    expect(p.name).toBe('Prague')
    expect(isPlace(p)).toBe(true)
  })

  it('отбрасывает повреждённые данные', () => {
    expect(isPlace({ name: 'X', lat: 200, lon: 0 })).toBe(false)
    expect(isPlace({ name: '', lat: 0, lon: 0 })).toBe(false)
    expect(isPlace(null)).toBe(false)
  })
})
