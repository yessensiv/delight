import { motion, useReducedMotion } from 'motion/react'
import { partLabel, tr, useLang } from '../lib/i18n'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Point } from '../lib/layout'
import { dayColor, partOf, starPath } from '../lib/skyArt'
import { entryLabel, MAX_ENTRY_TEXT, type Entry } from '../lib/storage'
import { EntryText } from './EntryText'
import { MemoryPhoto, PhotoPicker } from './MemoryPhoto'
import { TimePicker } from './TimePicker'

interface Props {
  entry: Entry
  point: Point
  width: number
  height: number
  isBrightest: boolean
  onClose: () => void
  onMakeBrightest: () => void
  onDelete: () => void
  onChangeTime: (minutes: number) => void
  onSave: (text: string, photo?: File | null) => Promise<boolean>
}

interface Draft {
  text: string
  photo: File | string | null
  photoChanged: boolean
}

const CARD_W = 320

export function StarCard({ entry, point, width, height, isBrightest, onClose, onMakeBrightest, onDelete, onChangeTime, onSave }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const restoreEditFocus = useRef(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [cardHeight, setCardHeight] = useState(300)
  const [saving, setSaving] = useState(false)
  const [editFailed, setEditFailed] = useState(false)
  useLang()
  const editLabel = tr('Редактировать запись', 'Жазбаны өңдеу', 'Edit entry')
  const part = partOf(entry.minutes)
  const reduce = useReducedMotion()

  useLayoutEffect(() => {
    if (draft === null && restoreEditFocus.current) {
      restoreEditFocus.current = false
      editButton.current?.focus({ preventScroll: true })
    }
  }, [draft])

  useLayoutEffect(() => {
    const card = ref.current
    if (!card) return
    const measure = () => setCardHeight(card.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(card)
    return () => observer.disconnect()
  }, [])

  function finishEditing() {
    restoreEditFocus.current = true
    setDraft(null)
    setEditFailed(false)
  }

  async function saveEntry() {
    if (!draft || saving) return
    const text = draft.text.trim().slice(0, MAX_ENTRY_TEXT)
    if (!text && !draft.photo) return
    if (text === entry.text && !draft.photoChanged) {
      finishEditing()
      return
    }

    setSaving(true)
    try {
      const photo = draft.photoChanged && typeof draft.photo !== 'string' ? draft.photo : undefined
      if (await onSave(text, photo)) finishEditing()
      else setEditFailed(true)
    } catch {
      setEditFailed(true)
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element
      if (ref.current && !ref.current.contains(t) && !t.closest('.star')) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [onClose])

  // На телефоне запись поднимается снизу лотком: звезда остаётся видна над ним.
  const tray = width < 560
  const onRight = point.x + 24 + CARD_W <= width - 16
  const style: React.CSSProperties = tray
    ? {}
    : {
        left: Math.max(12, Math.min(width - CARD_W - 12, onRight ? point.x + 26 : point.x - 26 - CARD_W)),
        width: CARD_W,
        top: Math.max(8, Math.min(Math.max(16, point.y - 44), height - Math.max(300, cardHeight + 8))),
        // Карточка раскрывается от звезды, которая её вызвала
        transformOrigin: `${onRight ? 'left' : 'right'} 44px`,
      }

  const hidden = reduce ? { opacity: 0 } : tray ? { opacity: 0, y: 56 } : { opacity: 0, scale: 0.96 }
  const shown = reduce ? { opacity: 1 } : tray ? { opacity: 1, y: 0 } : { opacity: 1, scale: 1 }

  return (
    <motion.div
      ref={ref}
      className={tray ? 'star-card is-tray' : 'star-card'}
      style={{ ...style, '--c': dayColor(entry.minutes) } as React.CSSProperties}
      role="dialog"
      aria-label={tr(tr('Запись дня', 'Күн жазбасы', 'Entry of the day'), 'Күн жазбасы', 'Entry of the day')}
      initial={hidden}
      animate={shown}
      exit={{ ...(tray && !reduce ? { opacity: 0, y: 24 } : { opacity: 0 }), transition: { duration: 0.15, ease: 'easeOut' } }}
      transition={tray ? { type: 'spring', duration: 0.45, bounce: 0 } : { duration: 0.2, ease: 'easeOut' }}
      drag={tray && !reduce && draft === null ? 'y' : false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.04, bottom: 0.7 }}
      onDragEnd={(_, info) => {
        if (info.offset.y > 90 || info.velocity.y > 600) onClose()
      }}
    >
      {tray && <span className="grabber" aria-hidden />}
      <div className="star-card-top">
        <span className="chip">
          <svg width="13" height="13" viewBox="-7 -7 14 14" aria-hidden>
            <path d={starPath(6.5)} />
          </svg>
          {isBrightest ? tr('Главная звезда дня', 'Күннің басты жұлдызы', 'Main star of the day') : tr('Запись дня', 'Күн жазбасы', 'Entry of the day')}
        </span>
        <button className="icon-btn close" onClick={onClose} aria-label={tr('Закрыть', 'Жабу', 'Close')}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {draft !== null ? (
        <form
          className="star-card-editor"
          onPointerDownCapture={event => event.stopPropagation()}
          onKeyDown={event => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            event.preventDefault()
            if (!saving) finishEditing()
          }}
          onSubmit={event => {
            event.preventDefault()
            void saveEntry()
          }}
        >
          <textarea
            autoFocus
            aria-label={tr('Текст записи', 'Жазба мәтіні', 'Entry text')}
            value={draft.text}
            onChange={event => {
              const text = event.target.value
              setDraft(current => current && { ...current, text })
              setEditFailed(false)
            }}
            maxLength={MAX_ENTRY_TEXT}
            rows={7}
            readOnly={saving}
          />
          <div className="star-card-editor-tools">
            <PhotoPicker
              value={draft.photo}
              onChange={photo => {
                setDraft(current => current && { ...current, photo, photoChanged: true })
                setEditFailed(false)
              }}
              disabled={saving}
              showLabel
            />
            <span className="star-card-editor-count">{draft.text.length} / {MAX_ENTRY_TEXT}</span>
          </div>
          {editFailed && (
            <p className="star-card-editor-error" role="alert">
              {tr('Не удалось сохранить запись. Попробуй ещё раз.', 'Жазба сақталмады. Қайта көр.', 'Could not save the entry. Try again.')}
            </p>
          )}
          <div className="star-card-actions">
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={finishEditing}>
              {tr('Отмена', 'Бас тарту', 'Cancel')}
            </button>
            <button type="submit" className="btn btn-dark" disabled={saving || (!draft.text.trim() && !draft.photo)}>
              {tr('Сохранить', 'Сақтау', 'Save')}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="star-card-message">
            <EntryText text={entryLabel(entry)} minutes={entry.minutes} />
            <button
              ref={editButton}
              type="button"
              className="icon-btn star-card-edit"
              aria-label={editLabel}
              title={editLabel}
              onClick={() => setDraft({ text: entry.text, photo: entry.photoId ?? null, photoChanged: false })}
            >
              <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m11.9 5.1 3 3M4 16l3.6-.8 8.1-8.1a2.1 2.1 0 0 0-3-3L4.8 12.4 4 16Z" />
              </svg>
            </button>
          </div>
          {entry.photoId && <MemoryPhoto photoId={entry.photoId} />}
          <dl className="rows">
            <div className="row">
              <dt>{tr('Время', 'Уақыт', 'Time')}</dt>
              <dd>
                <TimePicker minutes={entry.minutes} onChange={onChangeTime} />
              </dd>
            </div>
            <div className="row">
              <dt>{tr('Часть дня', 'Тәулік бөлігі', 'Part of day')}</dt>
              <dd className="pill">
                {partLabel(part.key)}
              </dd>
            </div>
          </dl>
          <div className="star-card-actions">
            {!isBrightest && (
              <button className="btn btn-dark" onClick={onMakeBrightest}>
                {tr('Сделать главной', 'Басты ету', 'Make it the main one')}
              </button>
            )}
            <button className="btn btn-ghost danger" onClick={onDelete}>
              {tr('Погасить звезду', 'Жұлдызды сөндіру', 'Put the star out')}
            </button>
          </div>
        </>
      )}
    </motion.div>
  )
}
