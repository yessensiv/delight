// Земля без 3D-библиотек: шар считается по пикселям и освещается по настоящему положению Солнца.
// Поверхность берётся со снимков (setEarthTextures). Если снимков нет, она считается сама:
// материки из открытого набора world-atlas (Natural Earth, 1:110m), цвет суши по широте и шуму, облака, огни городов.

import { feature } from 'topojson-client'
import land from 'world-atlas/land-110m.json'
import type { GeometryObject, Topology } from 'topojson-specification'
import { mulberry32 } from './skyArt'

const D = Math.PI / 180
const TAU = Math.PI * 2

export interface View {
  lat0: number
  lon0: number
}

export interface Projected {
  x: number
  y: number
  /** > 0 — точка на видимой стороне */
  z: number
}

/** Ортографическая проекция точки на единичную сферу, повёрнутую к (lat0, lon0). */
export function project(lat: number, lon: number, v: View): Projected {
  const p = lat * D
  const l = (lon - v.lon0) * D
  const p0 = v.lat0 * D
  const cp = Math.cos(p)
  return {
    x: cp * Math.sin(l),
    y: Math.cos(p0) * Math.sin(p) - Math.sin(p0) * cp * Math.cos(l),
    z: Math.sin(p0) * Math.sin(p) + Math.cos(p0) * cp * Math.cos(l),
  }
}

/** Подсолнечная точка: где солнце сейчас в зените. Склонение по упрощённой формуле. */
export function subsolar(now: Date): { lat: number; lon: number } {
  const start = Date.UTC(now.getUTCFullYear(), 0, 0)
  const dayOfYear = (now.getTime() - start) / 864e5
  const lat = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10))
  const utcH = now.getUTCHours() + now.getUTCMinutes() / 60
  return { lat, lon: -15 * (utcH - 12) }
}

// ── Шум: трёхмерный, чтобы у полюсов не было швов и растяжек

function makeNoise(seed: number) {
  const rnd = mulberry32(seed)
  const perm = new Uint8Array(512)
  const val = new Float32Array(256)
  const p = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]
  for (let i = 0; i < 256; i++) val[i] = rnd()
  const noise = (x: number, y: number, z: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const zi = Math.floor(z)
    const xf = x - xi
    const yf = y - yi
    const zf = z - zi
    const u = xf * xf * (3 - 2 * xf)
    const v = yf * yf * (3 - 2 * yf)
    const w = zf * zf * (3 - 2 * zf)
    const X = xi & 255
    const Y = yi & 255
    const Z = zi & 255
    const A = perm[X] + Y
    const B = perm[X + 1] + Y
    const AA = perm[A] + Z
    const AB = perm[A + 1] + Z
    const BA = perm[B] + Z
    const BB = perm[B + 1] + Z
    const a0 = val[perm[AA]]
    const a1 = val[perm[BA]]
    const b0 = val[perm[AB]]
    const b1 = val[perm[BB]]
    const c0 = val[perm[AA + 1]]
    const c1 = val[perm[BA + 1]]
    const d0 = val[perm[AB + 1]]
    const d1 = val[perm[BB + 1]]
    const k0 = a0 + (a1 - a0) * u
    const k1 = b0 + (b1 - b0) * u
    const k2 = c0 + (c1 - c0) * u
    const k3 = d0 + (d1 - d0) * u
    const m0 = k0 + (k1 - k0) * v
    const m1 = k2 + (k3 - k2) * v
    return m0 + (m1 - m0) * w
  }
  /** Сумма октав, результат примерно в 0…1 */
  const fbm = (x: number, y: number, z: number, octaves: number) => {
    let sum = 0
    let amp = 0.5
    let norm = 0
    for (let o = 0; o < octaves; o++) {
      // Каждую октаву поворачиваем: иначе в облаках и огнях видна квадратная решётка шума
      const rx = 0.8 * y + 0.6 * z
      const ry = -0.8 * x + 0.36 * y - 0.48 * z
      const rz = -0.6 * x - 0.48 * y + 0.64 * z
      sum += amp * noise(rx, ry, rz)
      norm += amp
      x = rx * 2.03 + 11.7
      y = ry * 2.03 + 5.3
      z = rz * 2.03 + 3.1
      amp *= 0.5
    }
    return sum / norm
  }
  return { noise, fbm }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Область на карте с мягкими краями шириной f градусов */
const region = (lon: number, lat: number, w: number, e: number, s: number, n: number, f: number) =>
  smooth(w - f, w + f, lon) * smooth(e + f, e - f, lon) * smooth(s - f, s + f, lat) * smooth(n + f, n - f, lat)

// ── Карты поверхности в равнопромежуточной проекции

const TW = 1440
const TH = 720
const CW = 768
const CH = 384

/** Картинка в памяти: ширина, высота и пиксели RGBA */
export interface Tex {
  w: number
  h: number
  data: Uint8ClampedArray
}

interface Maps {
  /** Размер карты поверхности и карты облаков */
  w: number
  h: number
  cw: number
  ch: number
  /** Дневной цвет поверхности, три байта на точку */
  rgb: Uint8ClampedArray
  /** 255 — открытая вода, по ней идёт солнечный блик */
  water: Uint8Array
  /** Огни городов */
  lights: Uint8Array
  /** Облака, своя сетка cw × ch */
  clouds: Uint8Array
}

/** Где на суше больше огней: [запад, восток, юг, север, плотность] */
const BRIGHT: Array<[number, number, number, number, number]> = [
  [-10, 40, 36, 60, 0.85],
  [40, 92, 47, 58, 0.45],
  [66, 92, 8, 33, 0.95],
  [102, 123, 21, 42, 0.95],
  [125, 143, 31, 44, 0.95],
  [95, 125, -9, 21, 0.5],
  [30, 62, 12, 41, 0.55],
  [-18, 50, -35, 14, 0.25],
  [-101, -69, 25, 48, 0.85],
  [-125, -101, 30, 50, 0.4],
  [-112, -85, 14, 25, 0.5],
  [-81, -35, -40, 11, 0.35],
  [138, 154, -39, -24, 0.5],
]

/** Крупные города: яркие точки поверх общего свечения */
const CITIES: Array<[number, number]> = [
  [51.17, 71.45], [43.24, 76.9], [49.8, 73.1], [42.32, 69.6], [41.3, 69.24], [42.87, 74.59],
  [55.76, 37.62], [59.94, 30.31], [56.84, 60.6], [55.01, 82.93], [54.99, 73.37], [51.51, -0.13],
  [48.86, 2.35], [40.42, -3.7], [41.9, 12.5], [52.52, 13.4], [41.01, 28.98], [30.04, 31.24],
  [35.69, 51.39], [25.2, 55.27], [24.86, 67.01], [28.61, 77.21], [19.08, 72.88], [22.57, 88.36],
  [23.81, 90.41], [13.76, 100.5], [1.35, 103.82], [-6.21, 106.85], [22.32, 114.17], [31.23, 121.47],
  [39.9, 116.4], [37.57, 126.98], [35.68, 139.69], [6.52, 3.38], [-26.2, 28.05], [-1.29, 36.82],
  [40.71, -74.01], [41.88, -87.63], [34.05, -118.24], [19.43, -99.13], [-23.55, -46.63],
  [-34.6, -58.38], [-12.05, -77.04], [4.71, -74.07], [-33.87, 151.21], [-37.81, 144.96],
]

function drawLand(): { mask: Uint8ClampedArray; shore: Uint8ClampedArray } {
  const c = document.createElement('canvas')
  c.width = TW
  c.height = TH
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  const topo = land as unknown as Topology<{ land: GeometryObject }>
  const geo = feature(topo, topo.objects.land) as unknown as GeoJSON.FeatureCollection<GeoJSON.MultiPolygon>
  ctx.fillStyle = '#000'
  for (const f of geo.features) {
    for (const poly of f.geometry.coordinates) {
      // Кольца, пересекающие линию перемены дат, разворачиваем и рисуем трижды со сдвигом
      for (const shift of [-360, 0, 360]) {
        ctx.beginPath()
        for (const ring of poly) {
          let prev = ring[0][0]
          let acc = 0
          ring.forEach(([lon, lat], i) => {
            if (i > 0) {
              const d = lon - prev
              if (d > 180) acc -= 360
              else if (d < -180) acc += 360
            }
            prev = lon
            const x = ((lon + acc + shift + 180) / 360) * TW
            const y = ((90 - lat) / 180) * TH
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          })
          ctx.closePath()
        }
        ctx.fill('evenodd')
      }
    }
  }
  const mask = ctx.getImageData(0, 0, TW, TH).data
  // Мелководье у берегов: та же картинка, размытая одним проходом
  const soft = document.createElement('canvas')
  soft.width = TW
  soft.height = TH
  const sctx = soft.getContext('2d', { willReadFrequently: true })!
  if ('filter' in sctx) sctx.filter = 'blur(5px)'
  sctx.drawImage(c, 0, 0)
  return { mask, shore: sctx.getImageData(0, 0, TW, TH).data }
}

let cached: Maps | null = null

function maps(): Maps {
  if (cached) return cached
  const { mask, shore } = drawLand()
  const { noise, fbm } = makeNoise(20261202)
  const rgb = new Uint8ClampedArray(TW * TH * 3)
  const water = new Uint8Array(TW * TH)
  const lights = new Uint8Array(TW * TH)

  for (let y = 0; y < TH; y++) {
    const lat = 90 - ((y + 0.5) / TH) * 180
    const cl = Math.cos(lat * D)
    const sz = Math.sin(lat * D)
    const abs = Math.abs(lat)
    for (let x = 0; x < TW; x++) {
      const i = y * TW + x
      const lon = ((x + 0.5) / TW) * 360 - 180
      const px = cl * Math.cos(lon * D)
      const py = cl * Math.sin(lon * D)
      const cover = mask[i * 4 + 3]
      let r: number
      let g: number
      let b: number
      if (cover > 127) {
        const n1 = fbm(px * 3.1 + 7, py * 3.1 + 3, sz * 3.1 + 5, 3)
        const n2 = fbm(px * 13 + 1, py * 13 + 9, sz * 13 + 2, 2)
        // Сухость: пояса пустынь у тропиков плюс Сахара, Аравия и Центральная Азия
        let arid = Math.exp(-((abs - 24) ** 2) / 160) * 0.75
        arid += 0.5 * region(lon, lat, -18, 76, 14, 37, 6)
        arid += 0.55 * region(lon, lat, 46, 112, 35, 48, 6)
        arid += 0.3 * region(lon, lat, 112, 146, -32, -19, 5)
        const dry = smooth(0.42, 0.85, arid + (n1 - 0.5) * 0.7)
        // Зелень: тёмный лес у экватора и в тайге, светлее в умеренном поясе
        const forest = abs < 14 ? 1 : smooth(44, 58, abs)
        r = 62 - 26 * forest
        g = 90 - 24 * forest
        b = 46 - 8 * forest
        r += (188 - r) * dry
        g += (160 - g) * dry
        b += (112 - b) * dry
        // Снег: постоянный у полюсов и в Гренландии, сезонный на севере (сейчас зима)
        const greenland = lon > -74 && lon < -11 && lat > 59.5
        let snow = lat < 0 ? smooth(-60, -66, lat) : smooth(64, 74, lat + (n1 - 0.5) * 16)
        if (greenland) snow = 1
        const winter = lat > 0 ? smooth(46, 60, lat + (n1 - 0.5) * 16) * 0.6 : 0
        const white = Math.max(snow, winter)
        r += (232 - r) * white
        g += (236 - g) * white
        b += (242 - b) * white
        const tone = 0.78 + n2 * 0.44
        r *= tone
        g *= tone
        b *= tone
        // Огни: общее свечение населённых мест
        let dens = 0.03
        for (const [w, e, s, n, d] of BRIGHT) {
          if (lon < w - 4 || lon > e + 4 || lat < s - 4 || lat > n + 4) continue
          const edge = clamp01(Math.min(lon - w, e - lon, lat - s, n - lat) / 7 + 0.5)
          if (d * edge > dens) dens = d * edge
        }
        if (abs > 62) dens *= 0.2
        // Мелкая россыпь, собранная в пятна: крупный шум задаёт агломерации, мелкий — отдельные огни
        const spark = fbm(px * 74 + 4, py * 74 + 8, sz * 74 + 6, 2)
        const clump = fbm(px * 17 + 9, py * 17 + 2, sz * 17 + 4, 2)
        const lit = clamp01((spark + (clump - 0.5) * 0.5 - (0.71 - dens * 0.19)) * 7)
        lights[i] = 255 * lit * (0.3 + dens * 0.7)
      } else {
        water[i] = 255
        // Океан: глубокий синий, чуть светлее в тропиках и бирюзовый у берегов
        const warm = Math.exp(-(abs * abs) / 1400)
        const shelf = clamp01(shore[i * 4 + 3] / 110)
        r = 6 + 6 * warm + 18 * shelf
        g = 24 + 20 * warm + 58 * shelf
        b = 58 + 34 * warm + 46 * shelf
        // Морской лёд
        const ice = lat > 0 ? smooth(72, 80, lat + (noise(px * 9, py * 9, sz * 9) - 0.5) * 12) : smooth(-63, -70, lat)
        if (ice > 0) {
          r += (226 - r) * ice
          g += (232 - g) * ice
          b += (240 - b) * ice
          if (ice > 0.5) water[i] = 0
        }
      }
      rgb[i * 3] = r
      rgb[i * 3 + 1] = g
      rgb[i * 3 + 2] = b
    }
  }

  // Крупные города
  for (const [lat, lon] of CITIES) {
    const cx = ((lon + 180) / 360) * TW
    const cy = ((90 - lat) / 180) * TH
    const stretch = 1 / Math.max(0.3, Math.cos(lat * D))
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -8; dx <= 8; dx++) {
        const x = (Math.round(cx + dx) + TW) % TW
        const y = Math.round(cy + dy)
        if (y < 0 || y >= TH) continue
        const d2 = (dx / stretch) ** 2 + dy * dy
        const v = 255 * Math.exp(-d2 / 3.2)
        const i = y * TW + x
        if (v > lights[i]) lights[i] = v
      }
    }
  }

  // Облака: завихрения из шума с подмешанным смещением, гуще у экватора и в умеренных широтах
  const clouds = new Uint8Array(CW * CH)
  for (let y = 0; y < CH; y++) {
    const lat = 90 - ((y + 0.5) / CH) * 180
    const cl = Math.cos(lat * D)
    const sz = Math.sin(lat * D)
    const belt = 0.5 + 0.5 * Math.cos(lat * D * 6)
    for (let x = 0; x < CW; x++) {
      const lon = ((x + 0.5) / CW) * TAU - Math.PI
      const px = cl * Math.cos(lon)
      const py = cl * Math.sin(lon)
      const wx = noise(px * 2.2 + 31, py * 2.2 + 17, sz * 2.2 + 3) - 0.5
      const wy = noise(px * 2.2 + 5, py * 2.2 + 41, sz * 2.2 + 23) - 0.5
      const c = fbm(px * 2.7 + wx * 1.5, py * 2.7 + wy * 1.5, sz * 3.6 + wx * 1.1, 5)
      const k = smooth(0.52, 0.72, c + (belt - 0.5) * 0.12)
      clouds[y * CW + x] = 255 * k * (0.35 + 0.65 * k)
    }
  }

  cached = { w: TW, h: TH, cw: CW, ch: CH, rgb, water, lights, clouds }
  return cached
}

/**
 * Настоящие снимки вместо расчётной поверхности: дневная карта, ночные огни и облака.
 * Вода определяется по цвету дневной карты: по ней идёт солнечный блик.
 */
export function setEarthTextures(day: Tex, night: Tex, sky: Tex) {
  const n = day.w * day.h
  const rgb = new Uint8ClampedArray(n * 3)
  const water = new Uint8Array(n)
  const lights = new Uint8Array(n)
  const same = night.w === day.w && night.h === day.h
  for (let i = 0; i < n; i++) {
    const r = day.data[i * 4]
    const g = day.data[i * 4 + 1]
    const b = day.data[i * 4 + 2]
    rgb[i * 3] = r
    rgb[i * 3 + 1] = g
    rgb[i * 3 + 2] = b
    if (b > r + 14 && b >= g) water[i] = 255
    if (same) {
      const lum = Math.max(night.data[i * 4], night.data[i * 4 + 1], night.data[i * 4 + 2])
      lights[i] = Math.min(255, Math.max(0, (lum - 22) * 1.5))
    }
  }
  const clouds = new Uint8Array(sky.w * sky.h)
  for (let i = 0; i < clouds.length; i++) clouds[i] = sky.data[i * 4]
  cached = { w: day.w, h: day.h, cw: sky.w, ch: sky.h, rgb, water, lights, clouds }
}

export interface Earth {
  /** Готовая картинка шара с атмосферой вокруг */
  canvas: HTMLCanvasElement
  /** Во сколько раз картинка шире самого шара: по краям оставлено место под атмосферу */
  spread: number
  /** Нарисовать шар целиком */
  render(view: View, sun: { lat: number; lon: number }, cloudShift?: number): void
  /** Нарисовать очередную часть шара: полный кадр складывается за parts вызовов и не мешает анимации */
  step(view: View, sun: { lat: number; lon: number }, cloudShift?: number, parts?: number): void
}

/**
 * Шар радиуса r пикселей. Каждый пиксель диска знает свою нормаль, широту и долготу,
 * берёт цвет поверхности и освещается настоящим Солнцем: день, сумерки, ночь с огнями городов.
 */
export function createEarth(r: number): Earth {
  const { rgb, water, lights, clouds, w: MW, h: MH, cw: MCW, ch: MCH } = maps()
  const pad = Math.ceil(r * 0.13)
  const size = (r + pad) * 2
  const half = size / 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const data = img.data

  // Считаем пиксели диска и пиксели свечения вокруг
  let n = 0
  let hn = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - half, half - (y + 0.5))
      if (d < r + 0.5) n++
      else if (d < r + pad) hn++
    }
  }
  const OFF = new Int32Array(n)
  const NX = new Float32Array(n)
  const NY = new Float32Array(n)
  const NZ = new Float32Array(n)
  const COV = new Float32Array(n)
  const HOFF = new Int32Array(hn)
  const HX = new Float32Array(hn)
  const HY = new Float32Array(hn)
  const HG = new Float32Array(hn)
  let a = 0
  let h = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - half
      const dy = half - (y + 0.5)
      const d = Math.hypot(dx, dy)
      if (d < r + 0.5) {
        const k = Math.min(d, r - 0.02) / (d || 1)
        const ux = (dx * k) / r
        const uy = (dy * k) / r
        OFF[a] = (y * size + x) * 4
        NX[a] = ux
        NY[a] = uy
        NZ[a] = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy))
        COV[a] = clamp01(r + 0.5 - d)
        a++
      } else if (d < r + pad) {
        HOFF[h] = (y * size + x) * 4
        HX[h] = dx / d
        HY[h] = dy / d
        HG[h] = Math.pow(1 - (d - r) / pad, 3.2)
        h++
      }
    }
  }

  // Широта и долгота пикселя зависят только от наклона взгляда: поворот по долготе — простой сдвиг
  const ROW = new Int32Array(n)
  const UL = new Float32Array(n)
  const CROW = new Int32Array(n)
  const CFY = new Float32Array(n)
  let tilt = NaN
  const aim = (lat0: number) => {
    if (lat0 === tilt) return
    tilt = lat0
    const sp = Math.sin(lat0 * D)
    const cp = Math.cos(lat0 * D)
    for (let i = 0; i < n; i++) {
      const X = -NY[i] * sp + NZ[i] * cp
      const Y = NX[i]
      const Z = NY[i] * cp + NZ[i] * sp
      const lat = Math.asin(Z > 1 ? 1 : Z < -1 ? -1 : Z)
      const v = 0.5 - lat / Math.PI
      let ty = (v * MH) | 0
      if (ty >= MH) ty = MH - 1
      ROW[i] = ty * MW
      UL[i] = Math.atan2(Y, X) / TAU + 0.5
      const cv = Math.min(MCH - 1.001, Math.max(0, v * MCH - 0.5))
      CROW[i] = (cv | 0) * MCW
      CFY[i] = cv - (cv | 0)
    }
  }

  // Параметры текущего прохода
  let sx = 0
  let sy = 0
  let sz = 1
  let gx = 0
  let gy = 0
  let gz = 1
  let u0 = 0
  let shift = 0
  let next = 0

  const begin = (view: View, sun: { lat: number; lon: number }, cloudShift: number) => {
    aim(view.lat0)
    const s = project(sun.lat, sun.lon, view)
    sx = s.x
    sy = s.y
    sz = s.z
    // Направление блика: посередине между Солнцем и зрителем
    const hl = Math.hypot(sx, sy, sz + 1) || 1
    gx = sx / hl
    gy = sy / hl
    gz = (sz + 1) / hl
    u0 = (((view.lon0 / 360) % 1) + 1) % 1
    shift = (((cloudShift % 1) + 1) % 1) * MCW
  }

  const shade = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const ax = NX[i]
      const ay = NY[i]
      const az = NZ[i]
      let u = UL[i] + u0
      if (u >= 1) u -= 1
      let tx = (u * MW) | 0
      if (tx >= MW) tx = MW - 1
      const ti = ROW[i] + tx
      const t3 = ti * 3

      // Облака с плавной выборкой: сетка у них грубее
      let cu = u * MCW + shift
      if (cu >= MCW) cu -= MCW
      const xa = cu | 0
      const fx = cu - xa
      const xb = xa + 1 >= MCW ? 0 : xa + 1
      const r0 = CROW[i]
      const r1 = r0 + MCW
      const c0 = clouds[r0 + xa] + (clouds[r0 + xb] - clouds[r0 + xa]) * fx
      const c1 = clouds[r1 + xa] + (clouds[r1 + xb] - clouds[r1 + xa]) * fx
      const cloud = (c0 + (c1 - c0) * CFY[i]) * 0.003921569

      const diff = ax * sx + ay * sy + az * sz
      let day = (diff + 0.1) * 2.7778
      day = day < 0 ? 0 : day > 1 ? 1 : day
      day = day * day * (3 - 2 * day)
      let R: number
      let G: number
      let B: number
      if (day > 0) {
        const sun2 = diff > 0 ? Math.sqrt(diff) : 0
        const lit = day * (0.22 + 0.86 * sun2)
        R = rgb[t3] * lit
        G = rgb[t3 + 1] * lit
        B = rgb[t3 + 2] * lit
        // Блик Солнца на воде
        if (water[ti]) {
          const nh = ax * gx + ay * gy + az * gz
          if (nh > 0.6) {
            const n2 = nh * nh
            const n8 = n2 * n2 * n2 * n2
            let spec = n8 * 0.16
            if (nh > 0.95) {
              const n32 = n8 * n8 * n8 * n8
              spec += n32 * n32 * n8 * 0.75
            }
            spec *= (1 - cloud) * day
            R += 255 * spec
            G += 238 * spec
            B += 205 * spec
          }
        }
        // Облака: белые днём
        const cl = 246 * (day * (0.42 + 0.62 * sun2) + 0.035)
        R += (cl - R) * cloud
        G += (cl - G) * cloud
        B += (cl * 1.02 - B) * cloud
        // Сумерки: тёплая полоса вдоль линии дня и ночи
        let dusk = day * (1 - day) * 4
        dusk *= dusk
        R *= 1 + 0.2 * dusk
        G *= 1 - 0.06 * dusk
        B *= 1 - 0.26 * dusk
      } else {
        const cl = 8.6 * cloud
        R = cl
        G = cl
        B = cl * 1.02
      }
      // Ночь: тёмная поверхность и огни городов
      if (day < 1) {
        const night = 1 - day
        R += (rgb[t3] * 0.03 + 2) * night
        G += (rgb[t3 + 1] * 0.03 + 4) * night
        B += (rgb[t3 + 2] * 0.04 + 9) * night
        const light = lights[ti]
        if (light) {
          const glow = light * 0.003921569 * night * night * (1 - cloud * 0.85)
          R += 255 * glow
          G += 188 * glow
          B += 108 * glow
        }
      }
      // Атмосфера: синяя дымка, плотнее к краю диска
      const rim = (1 - az) * (1 - az) * (1 - az)
      const air = rim * (0.1 + 0.9 * day) + 0.05 * day
      R += (96 - R) * air
      G += (156 - G) * air
      B += (255 - B) * air

      const o = OFF[i]
      data[o] = R
      data[o + 1] = G
      data[o + 2] = B
      const c = COV[i]
      if (c >= 1) data[o + 3] = 255
      else {
        const edgeLit = clamp01((ax * sx + ay * sy) * 0.9 + 0.38)
        data[o + 3] = 255 * (c + (1 - c) * (0.05 + 0.5 * edgeLit))
      }
    }
  }

  /** Свечение атмосферы вокруг шара: ярче со стороны Солнца */
  const halo = () => {
    for (let i = 0; i < hn; i++) {
      const edgeLit = clamp01((HX[i] * sx + HY[i] * sy) * 0.9 + 0.38)
      const o = HOFF[i]
      data[o] = 110 + 60 * edgeLit
      data[o + 1] = 170 + 40 * edgeLit
      data[o + 2] = 255
      data[o + 3] = 255 * HG[i] * (0.05 + 0.5 * edgeLit)
    }
  }

  const render: Earth['render'] = (view, sun, cloudShift = 0) => {
    begin(view, sun, cloudShift)
    shade(0, n)
    halo()
    ctx.putImageData(img, 0, 0)
    next = 0
  }

  const step: Earth['step'] = (view, sun, cloudShift = 0, parts = 4) => {
    if (next === 0) begin(view, sun, cloudShift)
    const to = Math.min(n, next + Math.ceil(n / parts))
    shade(next, to)
    next = to
    if (next >= n) {
      halo()
      ctx.putImageData(img, 0, 0)
      next = 0
    }
  }

  return { canvas, spread: (r + pad) / r, render, step }
}
