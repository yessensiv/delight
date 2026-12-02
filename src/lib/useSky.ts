import { useEffect, useState, useSyncExternalStore } from 'react'
import { emptyDay, MAX_STARS, readStoredSky, saveSky, SKY_KEY, type Day, type Sky } from './storage'

export function createSkyStore() {
  const initial = readStoredSky()
  let snapshot = { sky: initial ?? {}, saveFailed: initial === null }
  const listeners = new Set<() => void>()

  function publish(sky: Sky, saveFailed: boolean) {
    snapshot = { sky, saveFailed }
    for (const listener of listeners) listener()
  }

  function refresh() {
    // После сбоя записи несохранённые звёзды остаются в этой вкладке.
    if (snapshot.saveFailed) return
    const stored = readStoredSky()
    publish(stored ?? snapshot.sky, stored === null)
  }

  async function updateDay(date: string, change: (day: Day) => Day): Promise<boolean> {
    let entered = false
    function commit() {
      entered = true
      const stored = snapshot.saveFailed ? null : readStoredSky()
      const sky = stored ?? snapshot.sky
      const day = change(sky[date] ?? emptyDay(date))
      if (day.entries.length > MAX_STARS) {
        publish(sky, stored === null)
        return false
      }

      const next = { ...sky }
      if (day.entries.length) {
        next[date] = {
          ...day,
          connected: day.connected && day.entries.length > 1,
          brightestId: day.entries.some(e => e.id === day.brightestId) ? day.brightestId : null,
        }
      } else {
        delete next[date]
      }
      publish(next, stored === null || !saveSky(next))
      return true
    }

    try {
      if (!snapshot.saveFailed && globalThis.navigator?.locks) {
        return await navigator.locks.request(SKY_KEY, commit)
      }
    } catch (error) {
      // Браузер может запретить саму блокировку. Правку применяем только один раз.
      if (entered) throw error
    }
    return commit()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh,
    updateDay,
  }
}

export function useSky() {
  const [store] = useState(createSkyStore)
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SKY_KEY || event.key === null) store.refresh()
    }
    window.addEventListener('storage', onStorage)
    store.refresh()
    return () => window.removeEventListener('storage', onStorage)
  }, [store])
  return { ...snapshot, updateDay: store.updateDay }
}
