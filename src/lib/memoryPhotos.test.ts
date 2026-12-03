import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { discardUnusedPhotos, readMemoryPhoto, saveMemoryPhoto } from './memoryPhotos'
import { emptyDay, loadSky, saveSky } from './storage'

function fakePhotoDatabase() {
  const photos = new Map<string, Blob>()
  const failNextWrite = { value: false }

  function transaction() {
    const tx = { oncomplete: () => {}, onabort: () => {}, error: null as Error | null }
    function request<T>(operation: () => T) {
      const req = {} as { result: T }
      queueMicrotask(() => {
        try {
          req.result = operation()
          tx.oncomplete()
        } catch (error) {
          tx.error = error as Error
          tx.onabort()
        }
      })
      return req
    }

    return {
      ...tx,
      set oncomplete(fn: () => void) { tx.oncomplete = fn },
      set onabort(fn: () => void) { tx.onabort = fn },
      get error() { return tx.error },
      objectStore: () => ({
        add: (blob: Blob, id: string) => request(() => {
          if (failNextWrite.value) throw new Error('Write aborted')
          photos.set(id, blob)
          return id
        }),
        get: (id: string) => request(() => photos.get(id)),
        delete: (id: string) => request(() => photos.delete(id)),
      }),
    }
  }

  vi.stubGlobal('indexedDB', {
    open() {
      const request = { result: { transaction, close() {} }, onsuccess: () => {} }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  })

  return failNextWrite
}

const imageFile = () => new File(['source'], 'memory.jpg', { type: 'image/jpeg' })

describe('memory photo storage', () => {
  let failWrite: { value: boolean }
  const drawImage = vi.fn()

  beforeEach(() => {
    failWrite = fakePhotoDatabase()
    let raw = ''
    vi.stubGlobal('localStorage', {
      getItem: () => raw,
      setItem: (_key: string, value: string) => { raw = value },
    })
    vi.stubGlobal('Image', class {
      naturalWidth = 2880
      naturalHeight = 960
      async decode() {}
    })
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({ fillRect() {}, drawImage }),
        toBlob: (done: (blob: Blob) => void) => done(new Blob(['optimized photo'], { type: 'image/jpeg' })),
      }),
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('saves a resized photo and restores its reference with the entry', async () => {
    const id = await saveMemoryPhoto(imageFile())
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1440, 480)

    const day = emptyDay('2026-12-03')
    day.entries.push({ id: 'star', text: '', minutes: 600, createdAt: 0, photoId: id })
    expect(saveSky({ [day.date]: day })).toBe(true)
    const restored = loadSky()[day.date].entries[0]
    expect(restored.photoId).toBe(id)
    expect(await (await readMemoryPhoto(id))?.text()).toBe('optimized photo')

    await discardUnusedPhotos([id])
    expect(await readMemoryPhoto(id)).toBeDefined()
    expect(saveSky({})).toBe(true)
    await discardUnusedPhotos([id])
    expect(await readMemoryPhoto(id)).toBeUndefined()
  })

  it('rejects a failed photo write before returning an entry reference', async () => {
    failWrite.value = true
    await expect(saveMemoryPhoto(imageFile())).rejects.toThrow('Write aborted')
  })

  it('rejects files that are not images', async () => {
    const file = new File(['text'], 'note.txt', { type: 'text/plain' })
    await expect(saveMemoryPhoto(file)).rejects.toThrow('Unsupported photo file')
  })
})