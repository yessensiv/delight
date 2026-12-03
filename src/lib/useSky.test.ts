import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDay, MAX_ENTRY_TEXT, MAX_STARS, SKY_KEY, type Day } from './storage'
import { createSkyStore } from './useSky'

const today = '2026-12-02'
const tomorrow = '2026-12-03'
const star = (id: string) => ({ id, text: id, minutes: 720, createdAt: 1 })
const append = (id: string) => (day: Day): Day => ({ ...day, entries: [...day.entries, star(id)] })

function installStorage() {
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => { data.set(key, value) }),
  }
  vi.stubGlobal('localStorage', storage)
  return storage
}

describe('дневник в нескольких вкладках', () => {
  beforeEach(() => {
    installStorage()
    vi.stubGlobal('navigator', {})
  })
  afterEach(() => vi.unstubAllGlobals())

  it('saves the first memory for a past date without changing today', async () => {
    const selectedDate = '2026-11-27'
    const tab = createSkyStore()
    await tab.updateDay(today, append('today'))
    expect(tab.getSnapshot().sky[selectedDate]).toBeUndefined()

    expect(await tab.updateDay(selectedDate, append('memory'))).toBe(true)
    const { sky } = createSkyStore().getSnapshot()
    expect(sky[selectedDate]).toEqual(append('memory')(emptyDay(selectedDate)))
    expect(sky[today].entries).toEqual([star('today')])
  })

  it('preserves a full entry with paragraph breaks and its photo after reloading', async () => {
    const tab = createSkyStore()
    const introduction = 'First paragraph.\n\n'
    const text = introduction + 'x'.repeat(MAX_ENTRY_TEXT - introduction.length)
    await tab.updateDay(today, day => ({
      ...day,
      entries: [{ ...star('long'), text, photoId: 'photo' }],
    }))

    expect(createSkyStore().getSnapshot().sky[today].entries[0]).toEqual({
      ...star('long'),
      text,
      photoId: 'photo',
    })
  })

  it('читает старый формат, не перезаписывая его при открытии и синхронизации', () => {
    const stored = { [today]: { ...append('a')(emptyDay(today)), name: 'Длинный день' } }
    localStorage.setItem(SKY_KEY, JSON.stringify(stored))
    const tab = createSkyStore()
    tab.refresh()
    expect(tab.getSnapshot()).toEqual({ sky: stored, saveFailed: false })
    expect(localStorage.setItem).toHaveBeenCalledTimes(1)
  })

  it('сохраняет параллельные правки в одном дне и соседних днях под одной блокировкой', async () => {
    let queue = Promise.resolve<unknown>(undefined)
    const request = vi.fn((_name: string, run: () => boolean) => (queue = queue.then(run)))
    vi.stubGlobal('navigator', { locks: { request } })
    const a = createSkyStore()
    const b = createSkyStore()
    await Promise.all([
      a.updateDay(today, append('a')),
      b.updateDay(today, append('b')),
      a.updateDay(tomorrow, append('c')),
    ])
    a.refresh()
    b.refresh()
    expect(b.getSnapshot()).toEqual(a.getSnapshot())
    expect(a.getSnapshot().sky[today].entries.map(e => e.id)).toEqual(['a', 'b'])
    expect(a.getSnapshot().sky[tomorrow].entries.map(e => e.id)).toEqual(['c'])
    expect(request.mock.calls.map(([key]) => key)).toEqual([SKY_KEY, SKY_KEY, SKY_KEY])
  })

  it('после удаления последней звезды правка другой ночи не возвращает удалённый день', async () => {
    const a = createSkyStore()
    await a.updateDay(today, append('a'))
    const stale = createSkyStore()
    await a.updateDay(today, d => ({ ...d, entries: [] }))
    await stale.updateDay(tomorrow, append('b'))
    a.refresh()
    expect(Object.keys(a.getSnapshot().sky)).toEqual([tomorrow])
    expect(Object.keys(JSON.parse(localStorage.getItem(SKY_KEY)!))).toEqual([tomorrow])
  })

  it('сохраняет неподдержанные хранилищем правки в памяти даже после события из другой вкладки', async () => {
    const storage = installStorage()
    const tab = createSkyStore()
    await tab.updateDay(today, append('first'))
    storage.setItem.mockImplementation(() => { throw new Error('QuotaExceededError') })
    await tab.updateDay(today, append('second'))
    tab.refresh()
    await tab.updateDay(today, append('third'))
    expect(tab.getSnapshot().saveFailed).toBe(true)
    expect(tab.getSnapshot().sky[today].entries.map(e => e.id)).toEqual(['first', 'second', 'third'])
  })

  it('работает, когда браузер запретил доступ к localStorage', async () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('SecurityError') } })
    const tab = createSkyStore()
    await tab.updateDay(today, append('личная запись'))
    expect(tab.getSnapshot().saveFailed).toBe(true)
    expect(tab.getSnapshot().sky[today].entries[0].text).toBe('личная запись')
  })

  it('сообщает о лимите, когда последнюю свободную звезду заняла другая вкладка', async () => {
    const a = createSkyStore()
    const b = createSkyStore()
    await a.updateDay(today, d => ({
      ...d, entries: Array.from({ length: MAX_STARS }, (_, i) => star(String(i))),
    }))
    expect(await b.updateDay(today, append('лишняя'))).toBe(false)
    expect(b.getSnapshot().sky[today].entries).toHaveLength(MAX_STARS)
  })
})
