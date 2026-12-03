import { useEffect, useMemo, type CSSProperties, type RefObject } from 'react'
import { partLabel, tr, useLang } from '../lib/i18n'
import { constellationOrder } from '../lib/layout'
import { formatMinutes } from '../lib/parseTime'
import { dayColor, partOf } from '../lib/skyArt'
import { entryLabel, type Day } from '../lib/storage'
import './DayStory.css'

interface DayStoryProps {
  day: Day
  activeId: string
  panel: RefObject<HTMLElement | null>
  onSelect: (id: string) => void
  onClose: () => void
}

export function DayStory({ day, activeId, panel, onSelect, onClose }: DayStoryProps) {
  useLang()
  const entries = useMemo(() => constellationOrder(day.entries), [day.entries])
  const index = Math.max(0, entries.findIndex(entry => entry.id === activeId))
  const entry = entries[index]

  useEffect(() => {
    const opener = document.activeElement
    panel.current?.focus({ preventScroll: true })
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [panel])

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target
      if (target instanceof Element && target !== document.body && !panel.current?.contains(target) && !target.closest('.sky')) return
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (target instanceof HTMLInputElement) return
      const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
      if (!delta) return
      event.preventDefault()
      const neighbor = entries[index + delta]
      if (neighbor) onSelect(neighbor.id)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [entries, index, onSelect, onClose, panel])

  if (!entry) return null
  const time = formatMinutes(entry.minutes)
  const part = partLabel(partOf(entry.minutes).key)
  const total = entries.length
  const progress = total > 1 ? index / (total - 1) * 100 : 100

  return (
    <section
      aria-label={tr('История дня', 'Күн тарихы', 'Story of the day')}
      className="day-story"
      ref={panel}
      style={{ '--story-accent': dayColor(entry.minutes), '--story-progress': `${progress}%` } as CSSProperties}
      tabIndex={-1}
    >
      <div className="day-story__heading">
        <span className="day-story__part"><i aria-hidden="true" />{part}</span>
        <span className="day-story__count">{tr('Момент', 'Сәт', 'Moment')} {index + 1} {tr('из', '/', 'of')} {total}</span>
        <button aria-label={tr('Закрыть историю дня', 'Күн тарихын жабу', 'Close the story')} className="day-story__close" onClick={onClose} type="button">
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17" /></svg>
        </button>
      </div>

      <div aria-atomic="true" aria-live="polite" className="day-story__reading">
        <time dateTime={time}>{time}</time>
        <p key={entry.id}>{entryLabel(entry)}</p>
      </div>

      {total > 1 && (
        <nav aria-label={tr('Моменты дня', 'Күн сәттері', 'Moments of the day')} className="day-story__navigation">
          <button aria-label={tr('Предыдущий момент', 'Алдыңғы сәт', 'Previous moment')} disabled={index === 0} onClick={() => onSelect(entries[index - 1].id)} type="button">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m14 6-6 6 6 6" /></svg>
          </button>
          <input
            aria-label={tr('Выбрать момент', 'Сәтті таңдау', 'Choose a moment')}
            aria-valuetext={`${tr('Момент', 'Сәт', 'Moment')} ${index + 1} ${tr('из', '/', 'of')} ${total}, ${time}`}
            className="day-story__range"
            max={total}
            min={1}
            onChange={event => onSelect(entries[event.currentTarget.valueAsNumber - 1].id)}
            step={1}
            type="range"
            value={index + 1}
          />
          <button aria-label={tr('Следующий момент', 'Келесі сәт', 'Next moment')} disabled={index === total - 1} onClick={() => onSelect(entries[index + 1].id)} type="button">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m10 6 6 6-6 6" /></svg>
          </button>
        </nav>
      )}
    </section>
  )
}
