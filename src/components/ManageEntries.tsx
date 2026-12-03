import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { tr } from '../lib/i18n'
import { formatMinutes } from '../lib/parseTime'
import { dayColor } from '../lib/skyArt'
import { entryLabel, type Entry } from '../lib/storage'
import './ManageEntries.css'

interface Props {
  entries: Entry[]
  dateLabel: string
  onClose: () => void
  onDelete: (ids: ReadonlySet<string>) => Promise<boolean>
}

export function ManageEntries({ entries, dateLabel, onClose, onDelete }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)
  const ids = entries.filter(entry => selected.has(entry.id)).map(entry => entry.id)
  const count = ids.length
  const allSelected = count > 0 && count === entries.length

  useLayoutEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function toggle(id: string, checked: boolean) {
    setSelected(current => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function removeSelected() {
    if (!count || deleting) return
    setDeleting(true)
    setFailed(false)
    try {
      if (await onDelete(new Set(ids))) {
        onClose()
        return
      }
    } catch {
      // Список и выбор остаются доступны для повторной попытки.
    }
    setDeleting(false)
    setFailed(true)
  }

  return (
    <dialog
      ref={dialogRef}
      className="manage-entries"
      aria-labelledby="manage-entries-heading"
      aria-describedby="manage-entries-date"
      data-confirming={confirming || undefined}
      onCancel={event => {
        event.preventDefault()
        if (!deleting) onClose()
      }}
    >
      <header className="manage-entries__header">
        <div className="manage-entries__heading">
          <p id="manage-entries-date">{dateLabel}</p>
          <h2 id="manage-entries-heading">{tr('Записи дня', 'Күн жазбалары', 'Day entries')}</h2>
        </div>
        <button type="button" className="icon-btn manage-entries__close" aria-label={tr('Закрыть', 'Жабу', 'Close')} onClick={onClose} disabled={deleting}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="manage-entries__toolbar">
        <button
          type="button"
          className="btn manage-entries__select"
          disabled={confirming || entries.length === 0}
          onClick={() => setSelected(allSelected ? new Set() : new Set(entries.map(entry => entry.id)))}
        >
          <span className="manage-entries__mark" data-state={allSelected ? 'checked' : count > 0 ? 'mixed' : undefined} aria-hidden="true" />
          {allSelected ? tr('Снять выбор', 'Таңдауды алып тастау', 'Deselect all') : tr('Выбрать все', 'Барлығын таңдау', 'Select all')}
        </button>
        <span className="manage-entries__count" aria-live="polite"><span>{tr('Выбрано', 'Таңдалды', 'Selected')}</span><strong>{count}</strong><span aria-hidden="true">/</span><span className="sr-only">{tr('из', '/', 'of')}</span>{entries.length}</span>
      </div>

      <ul className="manage-entries__list" aria-label={tr('Записи дня', 'Күн жазбалары', 'Entries for this day')}>
        {entries.map(entry => (
          <li key={entry.id}>
            <label className="manage-entries__row" style={{ '--entry-color': dayColor(entry.minutes) } as CSSProperties}>
              <input className="sr-only" type="checkbox" checked={selected.has(entry.id)} disabled={confirming} onChange={event => toggle(entry.id, event.target.checked)} />
              <span className="manage-entries__mark" aria-hidden="true" />
              <time dateTime={formatMinutes(entry.minutes)}>{formatMinutes(entry.minutes)}</time>
              <span className="manage-entries__text entry-excerpt">{entryLabel(entry)}</span>
            </label>
          </li>
        ))}
      </ul>

      <footer className="manage-entries__footer">
        {confirming && (
          <p className="manage-entries__prompt" role="status">
            {allSelected
              ? tr('Удалить все записи этого дня?', 'Осы күннің барлық жазбасы жойылсын ба?', 'Delete all entries for this day?')
              : tr('Удалить выбранные записи?', 'Таңдалған жазбалар жойылсын ба?', 'Delete the selected entries?')}
          </p>
        )}
        {failed && (
          <p className="manage-entries__error" role="alert">
            {tr('Не удалось удалить записи. Попробуй ещё раз.', 'Жазбаларды жою мүмкін болмады. Қайталап көр.', 'Could not delete the entries. Try again.')}
          </p>
        )}
        <div className="manage-entries__actions">
          {confirming && (
            <button type="button" className="btn btn-ghost" disabled={deleting} autoFocus onClick={() => {
              setConfirming(false)
              setFailed(false)
            }}>
              {tr('Отмена', 'Бас тарту', 'Cancel')}
            </button>
          )}
          <button
            type="button"
            className="btn manage-entries__delete"
            disabled={!count || deleting}
            onClick={confirming ? removeSelected : () => setConfirming(true)}
          >
            <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 6h12M8 6V4h4v2m-7 0 1 10h8l1-10M8.5 9v4m3-4v4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {confirming ? tr('Удалить', 'Жою', 'Delete') : allSelected
              ? tr('Удалить все', 'Барлығын жою', 'Delete all')
              : tr('Удалить выбранные', 'Таңдалғандарын жою', 'Delete selected')}
          </button>
        </div>
      </footer>
    </dialog>
  )
}
