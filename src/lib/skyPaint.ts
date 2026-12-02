// Общая «кисть» неба для холста: Млечный Путь, край ночной Земли и звёзды со свечением и лучами.
// Ей рисуются фон главного экрана, открытка PNG и миниатюры в «Моих ночах», чтобы всё выглядело одной сценой.

import { seeded } from './skyArt'

const TAU = Math.PI * 2

export const channels = (rgb: string) => (rgb.match(/\d+/g) ?? ['200', '210', '255']).slice(0, 3).map(Number)

/** Снимок Млечного Пути на всю область; его полоса проходит по высоте bandY, где складывается созвездие. */
export function paintMilkyWay(ctx: CanvasRenderingContext2D, photo: HTMLImageElement, w: number, h: number, bandY: number, alpha = 0.92) {
  const s = Math.max(w / photo.naturalWidth, h / photo.naturalHeight) * 1.1
  const dw = photo.naturalWidth * s
  const dh = photo.naturalHeight * s
  const y = Math.min(0, Math.max(h - dh, bandY - dh * 0.47))
  ctx.save()
  if ('filter' in ctx) ctx.filter = 'brightness(2.4) contrast(1.1) saturate(1.15)'
  ctx.globalAlpha = alpha
  ctx.drawImage(photo, (w - dw) / 2, y, dw, dh)
  ctx.restore()
}

export interface Limb {
  cx: number
  cy: number
  R: number
}

/**
 * Край ночной Земли: атмосфера светится цветом glow, на тёмной стороне горят города.
 * w и bottom ограничивают видимую область, depth задаёт, как глубоко от края уходят огни, k масштабирует детали.
 */
export function paintEarthLimb(ctx: CanvasRenderingContext2D, limb: Limb, w: number, bottom: number, depth: number, glow: string, k = 1) {
  const { cx, cy, R } = limb
  const top = cy - R
  const [hr, hg, hb] = channels(glow)
  const air = `${Math.round((hr + 110) / 2)},${Math.round((hg + 175) / 2)},${Math.round((hb + 255) / 2)}`
  ctx.save()
  const atm = ctx.createRadialGradient(cx, cy, R - 2 * k, cx, cy, R + 54 * k)
  atm.addColorStop(0, `rgba(${air},0.7)`)
  atm.addColorStop(0.1, `rgba(${air},0.3)`)
  atm.addColorStop(0.42, `rgba(${air},0.08)`)
  atm.addColorStop(1, `rgba(${air},0)`)
  ctx.fillStyle = atm
  ctx.fillRect(0, top - 60 * k, w, bottom - top + 60 * k)
  const body = ctx.createRadialGradient(cx, cy, R - 70 * k, cx, cy, R)
  body.addColorStop(0, '#020308')
  body.addColorStop(0.7, '#03060d')
  body.addColorStop(1, '#0a1830')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(cx, cy, R, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = `rgba(${air},0.55)`
  ctx.lineWidth = k
  ctx.beginPath()
  ctx.arc(cx, cy, R - 0.5 * k, 0, TAU)
  ctx.stroke()
  // Огни городов: россыпи, сплюснутые к горизонту
  const rnd = seeded('earth-lights')
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5
  const reach = Math.asin(Math.min(1, w / 2 / R))
  ctx.globalCompositeOperation = 'lighter'
  for (let c = 0; c < 30; c++) {
    const a0 = (rnd() * 2 - 1) * reach
    const d0 = 8 * k + Math.pow(rnd(), 1.4) * depth * 0.9
    const count = 10 + Math.floor(rnd() * 46)
    const spread = 0.008 + rnd() * 0.022
    for (let i = 0; i < count; i++) {
      const a = a0 + gauss() * spread
      const d = Math.max(3 * k, d0 + gauss() * (3 * k + d0 * 0.16))
      const x = cx + Math.sin(a) * (R - d)
      const y = cy - Math.cos(a) * (R - d)
      if (y > bottom) continue
      ctx.globalAlpha = (0.25 + rnd() * 0.6) * Math.min(1, d / (14 * k))
      ctx.fillStyle = rnd() < 0.82 ? '#ffc37a' : '#fff2dc'
      const s = (rnd() < 0.12 ? 1.8 : 1) * k
      ctx.fillRect(x, y, s, s * 0.8)
    }
  }
  ctx.restore()
}

/** Звезда записи: ореол цвета своего часа, тонкие лучи как на снимке телескопа и белое ядро. */
export function paintStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, bright: boolean, k = 1) {
  const [cr, cg, cb] = channels(color)
  const c = (a: number) => `rgba(${cr},${cg},${cb},${a})`
  ctx.save()
  ctx.translate(x, y)
  const hr = r * (bright ? 3.4 : 2.6)
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, hr)
  halo.addColorStop(0, c(0.62))
  halo.addColorStop(0.28, c(0.2))
  halo.addColorStop(1, c(0))
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(0, 0, hr, 0, TAU)
  ctx.fill()

  const len = r * (bright ? 3.8 : 2.8)
  const wide = Math.max(k, r * 0.085)
  const ray = (l: number, w: number, angle: number, alpha: number) => {
    ctx.save()
    ctx.rotate(angle)
    ctx.globalAlpha = alpha
    const g = ctx.createLinearGradient(-l, 0, l, 0)
    g.addColorStop(0, c(0))
    g.addColorStop(0.38, c(0.85))
    g.addColorStop(0.5, '#fff')
    g.addColorStop(0.62, c(0.85))
    g.addColorStop(1, c(0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(-l, 0)
    ctx.quadraticCurveTo(0, -w, l, 0)
    ctx.quadraticCurveTo(0, w, -l, 0)
    ctx.fill()
    ctx.restore()
  }
  ray(len, wide, 0, 1)
  ray(len * 0.92, wide, Math.PI / 2, 1)
  if (bright) {
    ray(len * 0.5, wide * 0.8, Math.PI / 4, 0.75)
    ray(len * 0.5, wide * 0.8, (Math.PI * 3) / 4, 0.75)
  }

  ctx.fillStyle = c(0.9)
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.3, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(0, 0, (bright ? 2.6 : 2) * k, 0, TAU)
  ctx.fill()
  ctx.restore()
}

/** Звёзды поля ближе к настоящему цвету звёзд, но с оттенком своего часа */
const softened = new Map<string, string>()
export function soften(rgb: string): string {
  let out = softened.get(rgb)
  if (!out) {
    const [r, g, b] = channels(rgb)
    out = `rgb(${Math.round(r + (238 - r) * 0.6)},${Math.round(g + (241 - g) * 0.6)},${Math.round(b + (255 - b) * 0.6)})`
    softened.set(rgb, out)
  }
  return out
}
