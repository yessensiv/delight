import { useEffect, useRef, useState } from 'react'
import { tr } from '../lib/i18n'
import { MAX_PHOTO_BYTES, readMemoryPhoto } from '../lib/memoryPhotos'
import './MemoryPhoto.css'

function usePhotoUrl(source: File | string | null) {
  const [loaded, setLoaded] = useState<{ source: File | string; url: string | null } | null>(null)

  useEffect(() => {
    if (!source) return
    let current = true
    let url: string | null = null

    Promise.resolve(typeof source === 'string' ? readMemoryPhoto(source) : source)
      .then(blob => {
        if (!current) return
        url = blob ? URL.createObjectURL(blob) : null
        setLoaded({ source, url })
      })
      .catch(() => {
        if (current) setLoaded({ source, url: null })
      })

    return () => {
      current = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [source])

  return loaded?.source === source ? loaded.url : undefined
}

function PhotoIcon() {
  return (
    <svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.8" y="4" width="14.4" height="12" rx="2.4" />
      <path d="m3.5 14 4-4 3 3 2-2 4.2 4.2M12.9 8h.01" />
    </svg>
  )
}

export function MemoryPhoto({ photoId }: { photoId: string }) {
  const url = usePhotoUrl(photoId)
  const viewer = useRef<HTMLDialogElement>(null)
  if (url === undefined) return null
  if (!url) return <p className="memory-photo-unavailable">{tr('Фото недоступно', 'Фото қолжетімсіз', 'Photo unavailable')}</p>
  const photoLabel = tr('Фото воспоминания', 'Естелік фотосы', 'Memory photo')
  const openLabel = tr('Увеличить фото', 'Фотоны үлкейту', 'Enlarge photo')

  return (
    <>
      <button
        className="memory-photo-preview"
        type="button"
        aria-label={openLabel}
        aria-haspopup="dialog"
        title={openLabel}
        onPointerDownCapture={event => event.stopPropagation()}
        onClick={() => viewer.current?.showModal()}
      >
        <img src={url} alt="" />
        <span className="memory-photo-zoom" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 2.75H2.75V6M10 2.75h3.25V6m0 4v3.25H10m-4 0H2.75V10" />
          </svg>
        </span>
      </button>
      <dialog
        ref={viewer}
        className="memory-photo-viewer"
        aria-label={photoLabel}
        onKeyDown={event => {
          if (event.key === 'Escape') event.stopPropagation()
        }}
        onPointerDownCapture={event => event.stopPropagation()}
        onClick={event => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
      >
        <button type="button" className="memory-photo-viewer-close" aria-label={tr('Закрыть фото', 'Фотоны жабу', 'Close photo')} onClick={() => viewer.current?.close()}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="m4 4 8 8m0-8-8 8" />
          </svg>
        </button>
        <img src={url} alt={photoLabel} />
      </dialog>
    </>
  )
}

interface PhotoPickerProps {
  value: File | string | null
  onChange: (photo: File | null) => void
  disabled?: boolean
  showLabel?: boolean
}

export function PhotoPicker({ value, onChange, disabled, showLabel }: PhotoPickerProps) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState(false)
  const url = usePhotoUrl(value)
  const label = value ? tr('Заменить фото', 'Фотоны ауыстыру', 'Replace photo') : tr('Прикрепить фото', 'Фото тіркеу', 'Attach photo')
  const remove = tr('Убрать фото', 'Фотоны алып тастау', 'Remove photo')

  return (
    <div className="memory-photo-picker">
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        disabled={disabled}
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!file) return
          if (!file.size || file.size > MAX_PHOTO_BYTES || (file.type && !file.type.startsWith('image/'))) {
            setError(true)
            return
          }
          setError(false)
          onChange(file)
        }}
      />
      <button type="button" className="memory-photo-pick" aria-label={label} title={label} onClick={() => input.current?.click()} disabled={disabled}>
        {url ? <img src={url} alt="" /> : <PhotoIcon />}
        {showLabel && <span>{label}</span>}
      </button>
      {value && (
        <button type="button" className="memory-photo-remove" aria-label={remove} title={remove} onClick={() => { setError(false); onChange(null) }} disabled={disabled}>
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <path d="m3 3 6 6m0-6L3 9" />
          </svg>
        </button>
      )}
      {error && <p className="memory-photo-error" role="alert">{tr('Выбери изображение до 20 МБ.', '20 МБ-қа дейінгі суретті таңда.', 'Choose an image up to 20 MB.')}</p>}
    </div>
  )
}