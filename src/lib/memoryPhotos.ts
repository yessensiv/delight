import { newId, readStoredSky } from './storage'

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024
const MAX_PHOTO_EDGE = 1440
const PHOTOS = 'photos'

function openPhotos(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('nebo-dnya.photos', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(PHOTOS)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function photoRequest<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openPhotos()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(PHOTOS, mode)
      const request = run(transaction.objectStore(PHOTOS))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error ?? request.error)
    })
  } finally {
    db.close()
  }
}

async function resizePhoto(file: File): Promise<Blob> {
  if (!file.size || file.size > MAX_PHOTO_BYTES || (file.type && !file.type.startsWith('image/'))) {
    throw new Error('Unsupported photo file')
  }

  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not render the photo')
    context.fillStyle = '#15151a'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the photo')), 'image/jpeg', 0.86)
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function saveMemoryPhoto(file: File): Promise<string> {
  const blob = await resizePhoto(file)
  const id = newId()
  await photoRequest('readwrite', store => store.add(blob, id))
  return id
}

export async function readMemoryPhoto(id: string): Promise<Blob | undefined> {
  const result = await photoRequest('readonly', store => store.get(id))
  return result instanceof Blob ? result : undefined
}

export async function discardUnusedPhotos(ids: string[]): Promise<void> {
  if (!ids.length) return
  // A failed text write can leave the previous entry and its photo in localStorage.
  const sky = readStoredSky()
  if (!sky) return
  const unused = new Set(ids)
  for (const day of Object.values(sky)) {
    for (const entry of day.entries) if (entry.photoId) unused.delete(entry.photoId)
  }
  await Promise.allSettled([...unused].map(id => photoRequest('readwrite', store => store.delete(id))))
}