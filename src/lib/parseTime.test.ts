import { describe, expect, it } from 'vitest'
import { formatMinutes, parseClock, parseTime } from './parseTime'

const NOW = new Date(2026, 11, 2, 16, 45)

describe('parseTime', () => {
  it.each([
    ['В 18:30 показали проект жюри', 18 * 60 + 30, 'exact'],
    ['созвон в 9.05', 9 * 60 + 5, 'exact'],
    ['В 7:30 вечера позвонил маме', 19 * 60 + 30, 'exact'],
    ['Вечером в 7:30 встретились с друзьями', 19 * 60 + 30, 'exact'],
    ['Вечером в 7 встретились с друзьями', 19 * 60, 'exact'],
    ['В 12:15 ночи вернулся домой', 15, 'exact'],
    ['Вечером 02.12 встретились с друзьями', 19 * 60, 'word'],
    ['Встреча 02.12 прошла в 09:15', 9 * 60 + 15, 'exact'],
    ['02.12.2026 утром поехал на хакатон', 8 * 60 + 30, 'word'],
    ['Созвон 02.12.26', 16 * 60 + 45, 'now'],
    ['Встретились в 18.05', 18 * 60 + 5, 'exact'],
    ['Кешкі сағат 7:30-да анама хабарластым', 19 * 60 + 30, 'exact'],
    ['Кешке сағат 7-де досыммен кездестім', 19 * 60, 'exact'],
    ['Таңғы 8-де ояндым', 8 * 60, 'exact'],
    ['в 7 утра вышел на пробежку', 7 * 60, 'exact'],
    ['в 3 дня встретились с Акжолом', 15 * 60, 'exact'],
    ['около 11 вечера дочитал книгу', 23 * 60, 'exact'],
    ['в 12 ночи', 0, 'exact'],
    ['в 14 ч пообедали', 14 * 60, 'exact'],
    ['Утром волновался перед хакатоном', 8 * 60 + 30, 'word'],
    ['Вечером позвонил маме', 19 * 60, 'word'],
    ['рано утром увидел снег', 6 * 60 + 30, 'word'],
    ['после обеда гуляли', 15 * 60, 'word'],
    ['Кешке анаммен сөйлестім', 19 * 60, 'word'],
  ])('«%s» → %i мин (%s)', (text, minutes, source) => {
    const r = parseTime(text, NOW)
    expect(r.minutes).toBe(minutes)
    expect(r.source).toBe(source)
  })

  it('без времени в тексте берёт текущее', () => {
    const r = parseTime('Нашёл старую фотографию', NOW)
    expect(r).toEqual({ minutes: 16 * 60 + 45, source: 'now', hint: null })
  })

  it('не путает день рождения с «днём»', () => {
    expect(parseTime('поздравил Асель с днём рождения', NOW).source).toBe('now')
  })

  it('не принимает несуществующее время за точное', () => {
    expect(parseTime('счёт 25:99 в матче', NOW).source).not.toBe('exact')
    expect(parseTime('в 9.99', NOW).source).not.toBe('exact')
  })

  it('оставляет уточнение времени в подсказке', () => {
    expect(parseTime('Позвонил маме в 7:30 вечера', NOW).hint).toBe('в 7:30 вечера')
  })
})

describe('formatMinutes / parseClock', () => {
  it('форматирует и разбирает обратно', () => {
    expect(formatMinutes(545)).toBe('09:05')
    expect(parseClock('09:05')).toBe(545)
    expect(parseClock('24:00')).toBeNull()
    expect(parseClock('abc')).toBeNull()
  })
})
