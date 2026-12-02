// Снимки космоса и шары планет. Все картинки лежат в public/space и грузятся с того же адреса, что и приложение.
// Источники и лицензии перечислены в README.

import { setEarthTextures, type Tex } from './globe'

const TAU = Math.PI * 2

function image(name: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.decoding = 'async'
  img.src = `${import.meta.env.BASE_URL}space/${name}`
  return img.decode().then(() => img)
}

function texOf(img: HTMLImageElement): Tex {
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0)
  return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data }
}

export interface SpaceAssets {
  /** Спиральная галактика M51, снимок «Хаббла» */
  galaxy: HTMLImageElement
  /** Полоса Млечного Пути для фона */
  milkyway: HTMLImageElement
  sun: Tex
  moon: Tex
  mercury: Tex
  venus: Tex
  mars: Tex
  jupiter: Tex
  saturn: Tex
  ring: Tex
}

let pending: Promise<SpaceAssets> | null = null

/** Загружает снимки один раз и передаёт карты Земли в её рендер. */
export function loadSpace(): Promise<SpaceAssets> {
  if (!pending) {
    pending = (async () => {
      const names = ['galaxy.jpg', 'milkyway.jpg', 'earth-day.jpg', 'earth-night.jpg', 'earth-clouds.jpg', 'sun.jpg', 'moon.jpg', 'mercury.jpg', 'venus.jpg', 'mars.jpg', 'jupiter.jpg', 'saturn.jpg', 'saturn-ring.png']
      const [galaxy, milkyway, day, night, clouds, sun, moon, mercury, venus, mars, jupiter, saturn, ring] = await Promise.all(names.map(image))
      setEarthTextures(texOf(day), texOf(night), texOf(clouds))
      return {
        galaxy,
        milkyway,
        sun: texOf(sun),
        moon: texOf(moon),
        mercury: texOf(mercury),
        venus: texOf(venus),
        mars: texOf(mars),
        jupiter: texOf(jupiter),
        saturn: texOf(saturn),
        ring: texOf(ring),
      }
    })()
  }
  return pending
}

export interface Body {
  canvas: HTMLCanvasElement
  /** Радиус шара в пикселях картинки */
  r: number
  /**
   * Перерисовать шар. spin — поворот вокруг оси в долях оборота,
   * (lx, ly, lz) — направление на свет: вправо, вверх и на зрителя.
   */
  render(spin: number, lx: number, ly: number, lz: number): void
}

/**
 * Шар с настоящей поверхностью. У каждого пикселя диска своя нормаль, по ней берётся точка снимка и считается свет.
 * rock — камень с резкой тенью, gas — газовый гигант с потемнением к краю, sun — светится сам.
 */
export function createBody(tex: Tex, r: number, kind: 'rock' | 'gas' | 'sun'): Body {
  const size = Math.ceil(r) * 2 + 2
  const half = size / 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const data = img.data
  let n = 0
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (Math.hypot(x + 0.5 - half, half - y - 0.5) < r + 0.5) n++
  const OFF = new Int32Array(n)
  const NX = new Float32Array(n)
  const NY = new Float32Array(n)
  const NZ = new Float32Array(n)
  const COV = new Float32Array(n)
  const ROW = new Int32Array(n)
  const U = new Float32Array(n)
  let i = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - half
      const dy = half - y - 0.5
      const d = Math.hypot(dx, dy)
      if (d >= r + 0.5) continue
      const k = Math.min(d, r - 0.02) / (d || 1)
      const ux = (dx * k) / r
      const uy = (dy * k) / r
      const uz = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy))
      OFF[i] = (y * size + x) * 4
      NX[i] = ux
      NY[i] = uy
      NZ[i] = uz
      COV[i] = Math.min(1, Math.max(0, r + 0.5 - d))
      const v = 0.5 - Math.asin(uy) / Math.PI
      ROW[i] = Math.min(tex.h - 1, (v * tex.h) | 0) * tex.w
      U[i] = Math.atan2(ux, uz) / TAU + 0.5
      i++
    }
  }
  const src = tex.data
  const w = tex.w

  const render: Body['render'] = (spin, lx, ly, lz) => {
    const ll = Math.hypot(lx, ly, lz) || 1
    lx /= ll
    ly /= ll
    lz /= ll
    const s0 = ((spin % 1) + 1) % 1
    for (let p = 0; p < n; p++) {
      let u = U[p] + s0
      if (u >= 1) u -= 1
      let tx = (u * w) | 0
      if (tx >= w) tx = w - 1
      const t = (ROW[p] + tx) * 4
      const az = NZ[p]
      let R: number
      let G: number
      let B: number
      if (kind === 'sun') {
        // Потемнение к краю и раскалённый центр
        const k = (0.4 + 0.6 * Math.sqrt(az)) * 1.3
        const hot = az * az * 0.22
        R = src[t] * k + (255 - src[t]) * hot
        G = src[t + 1] * k + (255 - src[t + 1]) * hot
        B = src[t + 2] * k + (255 - src[t + 2]) * hot
      } else {
        const diff = NX[p] * lx + NY[p] * ly + az * lz
        let l = (diff + 0.04) / 1.04
        l = l < 0 ? 0 : Math.pow(l, 0.82)
        if (kind === 'gas') l *= 0.6 + 0.4 * Math.sqrt(az)
        l += 0.012
        R = src[t] * l
        G = src[t + 1] * l
        B = src[t + 2] * l
      }
      const o = OFF[p]
      data[o] = R
      data[o + 1] = G
      data[o + 2] = B
      data[o + 3] = 255 * COV[p]
    }
    ctx.putImageData(img, 0, 0)
  }

  return { canvas, r, render }
}

/** Кольца Сатурна: полоса снимка развёрнута в наклонный эллипс. flat — насколько кольца сплюснуты наклоном. */
export function createRing(tex: Tex, rIn: number, rOut: number, flat: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(rOut) * 2 + 2
  canvas.height = Math.ceil(rOut * flat) * 2 + 2
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(canvas.width, canvas.height)
  const row = (tex.h >> 1) * tex.w
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const dx = x + 0.5 - canvas.width / 2
      const dy = (y + 0.5 - canvas.height / 2) / flat
      const d = Math.hypot(dx, dy)
      if (d <= rIn || d >= rOut) continue
      const t = (row + Math.min(tex.w - 1, (((d - rIn) / (rOut - rIn)) * tex.w) | 0)) * 4
      const o = (y * canvas.width + x) * 4
      img.data[o] = tex.data[t]
      img.data[o + 1] = tex.data[t + 1]
      img.data[o + 2] = tex.data[t + 2]
      img.data[o + 3] = tex.data[t + 3] * 0.92
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}
