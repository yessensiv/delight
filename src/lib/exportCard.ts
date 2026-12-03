// Открытка дня в PNG 1080×1350 (формат поста), рисуется на canvas той же сценой, что и экран:
// снимок Млечного Пути, созвездие из светящихся звёзд и край ночной Земли.
// Горизонт Земли на открытке работает шкалой суток: он окрашен цветами дня слева направо.

import { tr } from './i18n'
import { wrapExportText } from './jpegPdf'
import { placeName } from './place'
import { constellationOrder, layoutStars, skyBounds } from './layout'
import { formatMinutes } from './parseTime'
import { DAY_GRADIENT, dayColor, fieldParticles, HOUR_TICKS, nebula, starRadius } from './skyArt'
import { paintEarthLimb, paintMilkyWay, paintStar, soften } from './skyPaint'
import { loadSpace } from './space'
import { entryLabel, humanDate, starsLabel, type Day } from './storage'

const W = 1080
const H = 1350
const SKY_H = 960
const SHIFT = 26
/** Верхняя точка края Земли */
const LIMB_Y = 800
const LIMB = { cx: W / 2, cy: LIMB_Y + 2600, R: 2600 }
const BLACK = '#0a0a0a'
const FONT = '"Golos Text", sans-serif'

const limbY = (x: number) => LIMB.cy - Math.sqrt(LIMB.R * LIMB.R - (x - LIMB.cx) ** 2)

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const characters = Array.from(text)
  let low = 0
  let high = characters.length
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    const candidate = characters.slice(0, middle).join('').trimEnd() + '…'
    if (ctx.measureText(candidate).width <= maxWidth) low = middle
    else high = middle - 1
  }
  return characters.slice(0, low).join('').trimEnd() + '…'
}
function tracking(ctx: CanvasRenderingContext2D, px: number) {
  // letterSpacing есть не во всех браузерах; без него открытка просто чуть шире набрана
  ;(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`
}

export async function renderCardCanvas(day: Day, includeSummaries = true): Promise<HTMLCanvasElement> {
  await document.fonts.ready
  // Без снимка открытка всё равно соберётся: вместо Млечного Пути будет туманность
  const photo = await loadSpace().then(
    (a) => a.milkyway,
    () => null,
  )
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#050505'
  ctx.fillRect(0, 0, W, H)

  const b = skyBounds(W, SKY_H)
  const bandY = (b.top + b.bottom) / 2 + SHIFT
  const skyBottom = LIMB_Y + 90

  // Небо: Млечный Путь и звёзды поля
  if (photo) paintMilkyWay(ctx, photo, W, skyBottom, bandY)
  else {
    ctx.globalCompositeOperation = 'lighter'
    for (const c of nebula(day.date, W, LIMB_Y, bandY)) {
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r * 1.3)
      g.addColorStop(0, `rgba(196,200,214,${c.a})`)
      g.addColorStop(1, 'rgba(196,200,214,0)')
      ctx.fillStyle = g
      ctx.fillRect(c.x - c.r * 1.3, c.y - c.r * 1.3, c.r * 2.6, c.r * 2.6)
    }
    ctx.globalCompositeOperation = 'source-over'
  }
  const minutesAt = (x: number) => {
    const u = Math.min(0.9999, Math.max(0, (x - b.left) / (b.right - b.left)))
    return (Math.floor(u * 1440) + 300) % 1440
  }
  for (const p of fieldParticles(day.date, W, skyBottom, bandY, minutesAt)) {
    if (Math.hypot(p.x - LIMB.cx, p.y - LIMB.cy) < LIMB.R + 20) continue
    ctx.globalAlpha = p.a * 0.82
    ctx.fillStyle = soften(p.color)
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.s * 0.7, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // Верх чуть темнее, чтобы шапка читалась на любом участке снимка
  const shade = ctx.createLinearGradient(0, 0, 0, 240)
  shade.addColorStop(0, 'rgba(5,5,5,0.6)')
  shade.addColorStop(1, 'rgba(5,5,5,0)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, 240)

  // Земля: записи дня лежат на её ночной стороне
  paintEarthLimb(ctx, LIMB, W, H, 26, 'rgb(110,175,255)', 1.5)

  // Горизонт как шкала суток: цвет дня идёт по краю Земли слева направо
  const reach = Math.asin(W / 2 / LIMB.R) + 0.01
  const spectrum = ctx.createLinearGradient(b.left, 0, b.right, 0)
  for (const s of DAY_GRADIENT) spectrum.addColorStop(s.offset, s.color)
  ctx.strokeStyle = spectrum
  ctx.lineCap = 'butt'
  ctx.save()
  if ('filter' in ctx) ctx.filter = 'blur(12px)'
  ctx.globalAlpha = 0.85
  ctx.lineWidth = 14
  ctx.beginPath()
  ctx.arc(LIMB.cx, LIMB.cy, LIMB.R + 3, -Math.PI / 2 - reach, -Math.PI / 2 + reach)
  ctx.stroke()
  ctx.restore()
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(LIMB.cx, LIMB.cy, LIMB.R, -Math.PI / 2 - reach, -Math.PI / 2 + reach)
  ctx.stroke()
  ctx.font = `500 20px ${FONT}`
  ctx.textAlign = 'center'
  for (const t of HOUR_TICKS.filter((t) => t.major)) {
    const x = Math.round(b.left + t.unit * (b.right - b.left))
    const y = limbY(x)
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fillRect(x - 1, y - 16, 2, 9)
    ctx.fillStyle = 'rgba(255,255,255,0.78)'
    ctx.fillText(`${String(t.h).padStart(2, '0')}:00`, Math.max(b.left + 30, x), y - 26)
  }
  ctx.textAlign = 'left'

  // Созвездие (раскладка в той же системе, что и на экране)
  const raw = layoutStars(day.entries, W, SKY_H, 70)
  const pts = new Map([...raw].map(([id, p]) => [id, { x: p.x, y: p.y + SHIFT }]))
  const ordered = constellationOrder(day.entries)

  if (day.connected && ordered.length > 1) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.86)'
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.shadowColor = 'rgba(190,215,255,0.8)'
    ctx.shadowBlur = 12
    ctx.beginPath()
    ordered.forEach((e, i) => {
      const p = pts.get(e.id)!
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    })
    ctx.stroke()
    ctx.restore()
  }

  for (const e of ordered) {
    const p = pts.get(e.id)!
    const bright = e.id === day.brightestId
    const r = starRadius(e.text, bright) * 2
    paintStar(ctx, p.x, p.y, r, dayColor(e.minutes), bright, 2)
    ctx.save()
    ctx.font = `500 21px ${FONT}`
    ctx.shadowColor = 'rgba(0,0,0,0.95)'
    ctx.shadowBlur = 10
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillText(formatMinutes(e.minutes), p.x + r * 0.5 + 12, p.y + r * 0.5 + 28)
    ctx.restore()
  }

  // Шапка
  const pad = 64
  ctx.fillStyle = '#fff'
  ctx.font = `500 30px ${FONT}`
  tracking(ctx, -0.6)
  ctx.fillText(tr('Небо твоего дня', 'Күніңнің аспаны', 'Sky of your day'), pad, 92)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillText(humanDate(day.date, ''), pad, 132)
  if (day.place) {
    ctx.textAlign = 'right'
    ctx.fillText(placeName(day.place.name), W - pad, 92)
    ctx.textAlign = 'left'
  }

  // Имя дня и записи: прямо на ночной стороне Земли, без плашки
  const ix = 80
  const iw = W - ix * 2
  const name = day.name?.replace(/\s+/gu, ' ').trim() || tr('Созвездие без имени', 'Атаусыз шоқжұлдыз', 'Unnamed constellation')
  if (includeSummaries) {
    let size = 84
    ctx.fillStyle = '#fff'
    do {
      ctx.font = `500 ${size}px ${FONT}`
      tracking(ctx, -size * 0.04)
      size -= 4
    } while (ctx.measureText(name).width > iw && size > 40)
    ctx.fillText(fit(ctx, name, iw), ix - 3, LIMB_Y + 152)

    tracking(ctx, 0)
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.font = `500 26px ${FONT}`
    ctx.fillText(starsLabel(day.entries.length), ix, LIMB_Y + 200)
  } else {
    tracking(ctx, 0)
    let size = 82
    ctx.font = `${size}px Georgia, serif`
    const measure = (line: string) => ctx.measureText(line).width
    let lines = wrapExportText(name, iw, measure)
    while (lines.length > 3) {
      size -= 4
      ctx.font = `${size}px Georgia, serif`
      lines = wrapExportText(name, iw, measure)
    }
    ctx.fillStyle = '#f3f1fa'
    lines.forEach((line, i) => ctx.fillText(line, ix - 2, 985 + i * (size + 7)))
    ctx.fillStyle = '#c3cbe24d'
    ctx.fillRect(ix, 1213, iw, 1)
    ctx.fillStyle = '#b0b8ce'
    ctx.font = `500 24px ${FONT}`
    ctx.fillText(starsLabel(day.entries.length), ix, 1264)
    ctx.textAlign = 'right'
    ctx.fillText(tr('Дневник', 'Күнделік', 'Journal'), W - ix, 1264)
    ctx.textAlign = 'left'
  }

  if (includeSummaries) {
    const brightest = day.entries.find((e) => e.id === day.brightestId)
    const list = brightest ? [brightest, ...ordered.filter((e) => e !== brightest)] : ordered
    let y = LIMB_Y + 272
    for (const e of list.slice(0, 4)) {
      // пилюля со временем в цвете своего часа
      ctx.fillStyle = dayColor(e.minutes)
      ctx.beginPath()
      ctx.roundRect(ix, y - 34, 118, 48, 24)
      ctx.fill()
      ctx.fillStyle = BLACK
      ctx.font = `600 25px ${FONT}`
      ctx.textAlign = 'center'
      ctx.fillText(formatMinutes(e.minutes), ix + 59, y - 1)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#f4f4f2'
      ctx.font = `500 32px ${FONT}`
      tracking(ctx, -0.8)
      ctx.fillText(fit(ctx, entryLabel(e), iw - 140), ix + 140, y + 1)
      tracking(ctx, 0)
      y += 66
    }
    if (list.length > 4) {
      ctx.fillStyle = '#c8c6ce'
      ctx.font = `500 23px ${FONT}`
      ctx.fillText(`+ ${starsLabel(list.length - 4)} · ${tr('Весь день в PDF', 'Толық күн PDF форматында', 'Full day in PDF')}`, ix, H - 25)
    }
  }

  // Лёгкое зерно, чтобы у открытки был характер вещи
  const gw = Math.round(W / 3)
  const gh = Math.round(H / 3)
  const grain = document.createElement('canvas')
  grain.width = gw
  grain.height = gh
  const gctx = grain.getContext('2d')!
  const noise = gctx.createImageData(gw, gh)
  for (let i = 0; i < noise.data.length; i += 4) {
    const v = Math.random() + Math.random() - 1
    const light = v > 0
    noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = light ? 255 : 0
    noise.data[i + 3] = Math.abs(v) * (light ? 16 : 26)
  }
  gctx.putImageData(noise, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(grain, 0, 0, W, H)
  ctx.imageSmoothingEnabled = true

  return canvas
}

export function canvasBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the image')), type, 0.9)
  })
}

export function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export async function downloadCard(day: Day) {
  const canvas = await renderCardCanvas(day)
  downloadFile(await canvasBlob(canvas, 'image/png'), `nebo-${day.date}.png`)
}