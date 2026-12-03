import { canvasBlob, downloadFile, renderCardCanvas } from './exportCard'
import { tr } from './i18n'
import { jpegPdf, wrapExportText } from './jpegPdf'
import { constellationOrder } from './layout'
import { readMemoryPhoto } from './memoryPhotos'
import { formatMinutes } from './parseTime'
import { dayColor } from './skyArt'
import { entryLabel, humanDate, type Day, type Entry } from './storage'

const WIDTH = 1080
const HEIGHT = 1350
const MARGIN = 102
const CONTENT_TOP = 228
const CONTENT_BOTTOM = 1224
const TEXT_WIDTH = WIDTH - MARGIN * 2
const BODY_SIZE = 35
const SHORT_SIZE = 57
const SANS = '"Golos Text", sans-serif'
const SERIF = 'Georgia, serif'
const INK = '#f4f4f4'
const MUTED = '#b4b4bc'
const RULE = '#333336'

export async function renderDayPdf(day: Day): Promise<Blob> {
  const cover = await renderCardCanvas(day, false)
  const pages = [{ image: await canvasBlob(cover, 'image/jpeg'), width: cover.width, height: cover.height }]
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not render the diary')
  const ctx = context
  let y = 0

  function startPage(entry: Entry, number: number, continued = false) {
    ctx.fillStyle = '#141417'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)

    ctx.fillStyle = dayColor(entry.minutes)
    ctx.fillRect(MARGIN, 93, 4, 22)
    ctx.fillStyle = INK
    ctx.font = `600 24px ${SANS}`
    const star = tr('Звезда ' + number, number + '-жұлдыз', 'Star ' + number)
    ctx.fillText(star, MARGIN + 16, 112)
    const timeX = MARGIN + 16 + ctx.measureText(star).width + 28
    ctx.fillStyle = MUTED
    ctx.font = `400 23px ${SANS}`
    ctx.fillText(formatMinutes(entry.minutes), timeX, 112)
    ctx.textAlign = 'right'
    ctx.fillText(humanDate(day.date, ''), WIDTH - MARGIN, 112)
    ctx.textAlign = 'left'
    if (continued) {
      ctx.fillText(tr('Продолжение', 'Жалғасы', 'Continued'), MARGIN, 191)
    }

    ctx.fillStyle = RULE
    ctx.fillRect(MARGIN, 149, TEXT_WIDTH, 1)
    ctx.fillRect(MARGIN, 1260, TEXT_WIDTH, 1)
    ctx.fillStyle = MUTED
    ctx.font = `500 19px ${SANS}`
    ctx.fillText(tr('Небо твоего дня', 'Күніңнің аспаны', 'Sky of your day'), MARGIN, 1302)
    ctx.textAlign = 'right'
    ctx.fillText(String(pages.length + 1), WIDTH - MARGIN, 1302)
    ctx.textAlign = 'left'
    y = CONTENT_TOP
  }

  async function savePage() {
    pages.push({ image: await canvasBlob(canvas, 'image/jpeg'), width: WIDTH, height: HEIGHT })
  }

  for (const [index, entry] of constellationOrder(day.entries).entries()) {
    const number = index + 1
    startPage(entry, number)

    async function continueEntry() {
      await savePage()
      startPage(entry, number, true)
    }

    const text = entryLabel(entry)
    const measure = (line: string) => ctx.measureText(line).width
    ctx.font = `400 ${SHORT_SIZE}px ${SERIF}`
    const shortLines = text.length <= 220 ? wrapExportText(text, TEXT_WIDTH, measure) : []
    const short = shortLines.length > 0 && shortLines.length <= 3
    const fontSize = short ? SHORT_SIZE : BODY_SIZE
    const lineHeight = short ? 70 : 48
    const font = `400 ${fontSize}px ${SERIF}`
    ctx.font = font
    const lines = short ? shortLines : wrapExportText(text, TEXT_WIDTH, measure)
    if (short && !entry.photoId) y = 408

    for (const line of lines) {
      if (y + lineHeight > CONTENT_BOTTOM) await continueEntry()
      ctx.fillStyle = INK
      ctx.font = font
      ctx.fillText(line, MARGIN, y + fontSize)
      y += lineHeight
    }

    if (entry.photoId) {
      const photo = await readMemoryPhoto(entry.photoId).catch(() => undefined)
      const bitmap = photo ? await createImageBitmap(photo).catch(() => null) : null
      if (bitmap) {
        try {
          const maxScale = Math.min(TEXT_WIDTH / bitmap.width, 640 / bitmap.height, 1)
          const availableHeight = () => CONTENT_BOTTOM - y - 22
          if (availableHeight() < Math.min(280, bitmap.height * maxScale)) await continueEntry()
          const scale = Math.min(maxScale, availableHeight() / bitmap.height)
          const width = Math.max(1, Math.round(bitmap.width * scale))
          const height = Math.max(1, Math.round(bitmap.height * scale))
          ctx.fillStyle = RULE
          ctx.fillRect(MARGIN - 1, y + 19, width + 2, height + 2)
          ctx.drawImage(bitmap, MARGIN, y + 20, width, height)
        } finally {
          bitmap.close()
        }
      } else {
        if (y + 48 > CONTENT_BOTTOM) await continueEntry()
        ctx.fillStyle = MUTED
        ctx.font = `400 22px ${SANS}`
        ctx.fillText(tr('Фото недоступно', 'Фото қолжетімсіз', 'Photo unavailable'), MARGIN, y + 27)
      }
    }
    await savePage()
  }

  return jpegPdf(pages)
}

export async function downloadDayPdf(day: Day) {
  downloadFile(await renderDayPdf(day), `nebo-${day.date}-full.pdf`)
}
