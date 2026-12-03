import { describe, expect, it } from 'vitest'
import { guessPlace, isPlace, placeName } from './place'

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

describe('placeName', () => {
  it('localizes a city stored under its original name', () => {
    const { name } = guessPlace('Asia/Almaty')
    expect(placeName(name, 'ru')).toBe('Астана')
    expect(placeName(name, 'kz')).toBe('Астана')
    expect(placeName(name, 'en')).toBe('Astana')
    expect(placeName('Бишкек', 'kz')).toBe('Бішкек')
  })

  it('passes unlisted city names through', () => {
    expect(placeName('Prague', 'en')).toBe('Prague')
  })
})
