import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { formatClockEdit } from '../lib/clockInput'
import { tr } from '../lib/i18n'
import { formatMinutes, parseClock } from '../lib/parseTime'
import './TimePicker.css'

interface TimePickerProps {
  minutes: number
  onChange: (minutes: number) => void
}

export function TimePicker({ minutes, onChange }: TimePickerProps) {
  const id = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const previousValue = useRef('')
  const previousSelection = useRef<[number, number]>([0, 0])
  const [open, setOpen] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const display = formatMinutes(minutes)
  const label = tr('Время события', 'Оқиға уақыты', 'Time of the event')
  const saveLabel = tr('Сохранить время', 'Уақытты сақтау', 'Save time')

  function close(restoreFocus: boolean) {
    setOpen(false)
    setInvalid(false)
    if (restoreFocus) trigger.current?.focus({ preventScroll: true })
  }

  function save(submit: boolean) {
    const field = input.current
    if (!field) return

    const next = field.value.length === 5 ? parseClock(field.value) : null
    if (next === null && submit) {
      setInvalid(true)
      field.focus()
      field.select()
      return
    }

    if (next !== null && next !== minutes) onChange(next)
    close(submit)
  }

  const saveOnClickOutside = useEffectEvent(() => save(false))

  useLayoutEffect(() => {
    if (!open) return
    const anchor = trigger.current
    const panel = popup.current
    const field = input.current
    if (!anchor || !panel || !field) return
    const viewport = window.visualViewport

    function placePopup() {
      if (!anchor || !panel) return
      const rect = anchor.getBoundingClientRect()
      const gap = 8
      const minX = (viewport?.offsetLeft ?? 0) + gap
      const minY = (viewport?.offsetTop ?? 0) + gap
      const maxX = minX + (viewport?.width ?? window.innerWidth) - 2 * gap
      const maxY = minY + (viewport?.height ?? window.innerHeight) - 2 * gap
      const below = maxY - rect.bottom
      const above = rect.top - minY
      const preferredY = below < panel.offsetHeight + gap && above > below
        ? rect.top - panel.offsetHeight - gap
        : rect.bottom + gap
      const left = Math.max(minX, Math.min(rect.right - panel.offsetWidth, maxX - panel.offsetWidth))
      const top = Math.max(minY, Math.min(preferredY, maxY - panel.offsetHeight))
      panel.style.setProperty('--time-popup-left', `${left - rect.left}px`)
      panel.style.setProperty('--time-popup-top', `${top - rect.top}px`)
    }

    function handleOutside(event: PointerEvent) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) saveOnClickOutside()
    }

    function checkClockEdit(event: InputEvent) {
      if (!field) return
      const { value, selectionStart, selectionEnd } = field
      if (selectionStart === null || selectionEnd === null) return
      previousSelection.current = [selectionStart, selectionEnd]

      if (event.inputType !== 'insertText' || event.data?.length !== 1) return
      const candidate = value.slice(0, selectionStart) + event.data + value.slice(selectionEnd)
      if (!formatClockEdit(candidate, selectionStart + 1, event.inputType, event.data, value)) {
        event.preventDefault()
      }
    }

    placePopup()
    const observer = new ResizeObserver(placePopup)
    observer.observe(panel)
    previousValue.current = field.value
    previousSelection.current = [0, field.value.length]
    field.addEventListener('beforeinput', checkClockEdit)
    field.focus({ preventScroll: true })
    field.select()
    window.addEventListener('resize', placePopup)
    viewport?.addEventListener('resize', placePopup)
    viewport?.addEventListener('scroll', placePopup)
    window.addEventListener('pointerdown', handleOutside, true)
    return () => {
      observer.disconnect()
      field.removeEventListener('beforeinput', checkClockEdit)
      window.removeEventListener('resize', placePopup)
      viewport?.removeEventListener('resize', placePopup)
      viewport?.removeEventListener('scroll', placePopup)
      window.removeEventListener('pointerdown', handleOutside, true)
    }
  }, [open])

  return (
    <div
      className="time-field"
      ref={wrapper}
      onBlur={event => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) save(false)
      }}
      onKeyDown={event => {
        if (!open || event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        close(true)
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`${label}: ${display}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        onClick={() => open ? save(false) : setOpen(true)}
      >
        <span>{display}</span>
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4.5V8l2.3 1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <form
          id={id}
          className="time-popup"
          ref={popup}
          role="dialog"
          aria-label={label}
          onPointerDownCapture={event => event.stopPropagation()}
          onSubmit={event => {
            event.preventDefault()
            save(true)
          }}
        >
          <div className="time-popup__controls">
            <input
              ref={input}
              type="text"
              inputMode="numeric"
              enterKeyHint="done"
              autoComplete="off"
              spellCheck={false}
              placeholder=":"
              defaultValue={display}
              aria-label={label}
              aria-invalid={invalid}
              aria-describedby={`${id}-hint`}
              onChange={event => {
                const field = event.currentTarget
                const inputEvent = event.nativeEvent instanceof InputEvent ? event.nativeEvent : null
                const edit = formatClockEdit(
                  field.value,
                  field.selectionStart ?? field.value.length,
                  inputEvent?.inputType ?? '',
                  inputEvent?.data ?? null,
                  previousValue.current,
                )
                if (!edit) {
                  field.value = previousValue.current
                  field.setSelectionRange(...previousSelection.current)
                  return
                }

                if (field.value !== edit.value) field.value = edit.value
                if (field.selectionStart !== edit.caret) field.setSelectionRange(edit.caret, edit.caret)
                previousValue.current = edit.value
                previousSelection.current = [edit.caret, edit.caret]
                setInvalid(false)
              }}
            />
            <button type="submit" aria-label={saveLabel} title={saveLabel}>
              <svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true">
                <path d="m5 10 3.2 3.2L15 6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          <p id={`${id}-hint`} className="time-popup__hint" role={invalid ? 'alert' : undefined}>
            {invalid
              ? tr('Введи время от 00:00 до 23:59', 'Уақытты 00:00 мен 23:59 аралығында енгіз', 'Enter a time from 00:00 to 23:59')
              : tr('Например, 1830 → 18:30', 'Мысалы, 1830 → 18:30', 'For example, 1830 → 18:30')}
          </p>
        </form>
      )}
    </div>
  )
}