import { useLayoutEffect, useRef, useState } from 'react'
import { downloadCard } from '../lib/exportCard'
import { tr } from '../lib/i18n'
import { humanDate, starsLabel, type Day } from '../lib/storage'
import { MiniSky } from './Archive'
import './DayExport.css'

type ExportFormat = 'png' | 'pdf'

interface Props {
  day: Day
  onClose: () => void
  onDownload: () => void
}

export function DayExport({ day, onClose, onDownload }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const busy = useRef(false)
  const [format, setFormat] = useState<ExportFormat | null>(null)
  const [failed, setFailed] = useState(false)

  useLayoutEffect(() => {
    const panel = dialog.current
    if (!panel) return
    panel.showModal()
    return () => panel.close()
  }, [])

  function close() {
    if (!busy.current) onClose()
  }

  async function download(kind: ExportFormat) {
    if (busy.current) return
    busy.current = true
    setFormat(kind)
    setFailed(false)
    try {
      if (kind === 'png') await downloadCard(day)
      else {
        const { downloadDayPdf } = await import('../lib/exportDayPdf')
        await downloadDayPdf(day)
      }
      onDownload()
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setFormat(null)
    }
  }

  return (
    <dialog
      className="day-export"
      ref={dialog}
      aria-labelledby="day-export-title"
      onCancel={event => {
        event.preventDefault()
        close()
      }}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) close()
      }}
    >
      <header className="day-export-heading">
        <h2 id="day-export-title">{tr('Скачать день', 'Күнді жүктеп алу', 'Download day')}</h2>
        <button type="button" className="icon-btn" aria-label={tr('Закрыть', 'Жабу', 'Close')} disabled={format !== null} onClick={close}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m3 3 10 10m0-10L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="day-export-preview">
        <MiniSky day={day} />
        <div className="day-export-caption">
          <time dateTime={day.date}>{humanDate(day.date, '')}</time>
          <span>{starsLabel(day.entries.length)}</span>
        </div>
      </div>

      <div className="day-export-formats">
        <button className="day-export-option" type="button" disabled={format !== null} onClick={() => void download('pdf')}>
          <span className="day-export-copy">
            <strong>{tr('Весь день', 'Бүкіл күн', 'Full day')} <span className="day-export-kind">PDF</span></strong>
            <small>{tr('Созвездие, полные записи и фото', 'Шоқжұлдыз, толық жазбалар мен фотолар', 'Constellation, full entries and photos')}</small>
          </span>
          <span className="day-export-arrow" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
              <path d="M10 2.5v10m-4-4 4 4 4-4M3.5 14v3.5h13V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
        <button className="day-export-option" type="button" disabled={format !== null} onClick={() => void download('png')}>
          <span className="day-export-copy">
            <strong>{tr('Открытка', 'Ашықхат', 'Postcard')} <span className="day-export-kind">PNG</span></strong>
            <small>{tr('Созвездие и до четырёх коротких подписей', 'Шоқжұлдыз және төртке дейінгі қысқа жазба', 'Constellation and up to four short captions')}</small>
          </span>
          <span className="day-export-arrow" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
              <path d="M10 2.5v10m-4-4 4 4 4-4M3.5 14v3.5h13V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
      </div>
      {format && <p className="day-export-status" role="status">{tr('Готовим файл…', 'Файл дайындалуда…', 'Preparing your file…')}</p>}
      {failed && <p className="day-export-status is-error" role="alert">{tr('Не удалось собрать файл. Попробуй ещё раз.', 'Файл дайындалмады. Қайта көр.', 'Could not create the file. Try again.')}</p>}
    </dialog>
  )
}
