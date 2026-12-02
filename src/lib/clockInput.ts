interface ClockEdit {
  value: string
  caret: number
}

export function formatClockEdit(raw: string, cursor: number, inputType: string, data: string | null, previous: string): ClockEdit | null {
  const deleting = inputType.startsWith('delete')
  const bulk = !deleting && !inputType.startsWith('history') && (inputType.startsWith('insertFrom') || data?.length !== 1)
  const text = bulk ? raw.trim() : raw
  if (bulk) cursor = Math.max(0, cursor - (raw.length - raw.trimStart().length))
  const separator = text.indexOf(':')
  let hours: string
  let minutes: string
  let caret: number

  if (separator >= 0) {
    hours = text.slice(0, separator)
    const after = text.slice(separator + 1)
    // A typed colon at the existing separator moves the caret to the minutes.
    const extraColon = data === ':' && after.startsWith(':') ? 1 : 0
    minutes = after.slice(extraColon)
    caret = cursor > separator ? Math.max(separator + 1, cursor - extraColon) : cursor
    if (caret === 2 && hours.length === 2) caret = 3
  } else if (deleting && text) {
    hours = text.slice(0, cursor)
    minutes = text.slice(cursor)
    caret = cursor + Number(inputType === 'deleteContentForward')
  } else {
    const hourLength = text.length === 3 && bulk ? 1 : Math.min(text.length, 2)
    hours = text.slice(0, hourLength)
    minutes = text.slice(hourLength)
    caret = text.length >= 2 ? text.length + 1 : hourLength
  }

  if (!/^\d{0,2}$/.test(hours) || !/^\d{0,2}$/.test(minutes)) return null

  if (bulk && hours.length === 1 && minutes.length === 2) {
    hours = `0${hours}`
    caret += 1
  }

  if (!deleting) {
    const [oldHours, oldMinutes] = previous.split(':')
    if (hours !== oldHours && !/^(?:[01]\d?|2[0-3]?)?$/.test(hours)) return null
    if (minutes !== oldMinutes && !/^(?:[0-5]\d?)?$/.test(minutes)) return null
  }

  const value = `${hours}:${minutes}`
  return { value, caret: Math.min(value.length, caret) }
}