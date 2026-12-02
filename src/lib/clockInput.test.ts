import { describe, expect, it } from 'vitest'
import { formatClockEdit } from './clockInput'

describe('editing a 24-hour time', () => {
  it.each(['3:', '24:', '29:88', '33:33', '18:6', '00:60', '18:99', '18:300', '18:3x', '12345', '12::34'])(
    'rejects %s even before saving',
    raw => {
      expect(formatClockEdit(raw, raw.length, 'insertFromPaste', raw, ':')).toBeNull()
    },
  )

  it.each([
    [':', ':'],
    ['2:', '2:'],
    ['12:5', '12:5'],
    ['00:00', '00:00'],
    ['23:59', '23:59'],
    ['2359', '23:59'],
    ['945', '09:45'],
    [' 9:45 ', '09:45'],
  ])('formats %s as %s', (raw, expected) => {
    expect(formatClockEdit(raw, raw.length, 'insertFromPaste', raw, ':')?.value).toBe(expected)
  })

  it('moves to minutes when the second hour digit or separator is typed', () => {
    expect(formatClockEdit('23:', 2, 'insertText', '3', '2:')).toEqual({ value: '23:', caret: 3 })
    expect(formatClockEdit('9:30', 1, 'insertText', '9', '18:30')).toBeNull()
    expect(formatClockEdit('23::', 4, 'insertText', ':', '23:')).toEqual({ value: '23:', caret: 3 })
  })

  it('keeps the separator when clearing the field or deleting across it', () => {
    expect(formatClockEdit('', 0, 'deleteContentBackward', null, '18:30')).toEqual({ value: ':', caret: 0 })
    expect(formatClockEdit('1830', 2, 'deleteContentBackward', null, '18:30')).toEqual({ value: '18:30', caret: 2 })
    expect(formatClockEdit('1830', 2, 'deleteContentForward', null, '18:30')).toEqual({ value: '18:30', caret: 3 })
  })

  it('allows deleting digits that must be replaced before saving', () => {
    expect(formatClockEdit('18:9', 3, 'deleteContentForward', null, '18:59')).toEqual({ value: '18:9', caret: 3 })
    expect(formatClockEdit('18:59', 4, 'insertText', '5', '18:9')).toEqual({ value: '18:59', caret: 4 })
  })
})