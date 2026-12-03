import { useLayoutEffect, useRef, useState } from 'react'
import { tr } from '../lib/i18n'
import { formatMinutes } from '../lib/parseTime'
import './EntryText.css'

export function EntryText({ text, minutes }: { text: string; minutes: number }) {
  const preview = useRef<HTMLParagraphElement>(null)
  const viewer = useRef<HTMLDialogElement>(null)
  const [truncated, setTruncated] = useState(false)

  useLayoutEffect(() => {
    const paragraph = preview.current
    if (!paragraph) return
    let active = true
    function measure() {
      if (active && paragraph) setTruncated(paragraph.scrollHeight > paragraph.clientHeight + 1)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(paragraph)
    void document.fonts?.ready.then(measure)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [text])

  const title = tr('Полная запись', 'Толық жазба', 'Full entry')
  return (
    <div className="entry-text">
      <p ref={preview} className={`star-card-text entry-excerpt${truncated ? ' has-more' : ''}`}>{text}</p>
      {truncated && (
        <>
          <button
            type="button"
            className="entry-text-more"
            aria-haspopup="dialog"
            onPointerDownCapture={event => event.stopPropagation()}
            onClick={() => viewer.current?.showModal()}
          >
            {tr('Читать полностью', 'Толық оқу', 'Read full entry')}
            <span className="entry-text-more-arrow" aria-hidden="true">↗</span>
          </button>
          <dialog
            ref={viewer}
            className="entry-reader"
            aria-label={title}
            onPointerDownCapture={event => event.stopPropagation()}
            onKeyDown={event => {
              if (event.key === 'Escape') event.stopPropagation()
            }}
            onClick={event => {
              if (event.target === event.currentTarget) event.currentTarget.close()
            }}
          >
            <header className="entry-reader-heading">
              <div>
                <h2>{title}</h2>
                <time>{formatMinutes(minutes)}</time>
              </div>
              <button type="button" className="icon-btn" aria-label={tr('Закрыть', 'Жабу', 'Close')} onClick={() => viewer.current?.close()}>
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                  <path d="m4 4 8 8m0-8-8 8" />
                </svg>
              </button>
            </header>
            <div className="entry-reader-content" tabIndex={0}>
              <p>{text}</p>
            </div>
          </dialog>
        </>
      )}
    </div>
  )
}