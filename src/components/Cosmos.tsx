import { useReducedMotion } from 'motion/react'
import { partLabel, tr } from '../lib/i18n'
import { useEffect, useRef } from 'react'
import { createEarth, project, subsolar } from '../lib/globe'
import { formatMinutes } from '../lib/parseTime'
import { placeName, type Place } from '../lib/place'
import { dayColor, partOf, seeded } from '../lib/skyArt'
import { createBody, createRing, loadSpace, type Body, type SpaceAssets } from '../lib/space'

/** Секунда, на которой камера долетает до Земли и появляется текст интро */
export const ARRIVE = 5.7
const SETTLED = 6.3
const LEAVE = 1.2
/** Секунда, с которой Земля растёт из точки в шар */
const EARTH_AT = 4.5
const TAU = Math.PI * 2

interface Props {
  width: number
  height: number
  place: Place
  /** Камера ныряет в город и сцена гаснет */
  leaving: boolean
  onArrive: () => void
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const ease = (t: number) => {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Положение и размер Земли в конце перелёта: справа от текста на компьютере, сверху на телефоне. */
export function globeFrame(w: number, h: number) {
  if (w < 700) return { cx: w / 2, cy: h * 0.31, R: Math.min(w * 0.4, h * 0.21) }
  return { cx: w * 0.7, cy: h * 0.52, R: Math.min(w * 0.25, h * 0.37) }
}

/** Мягкое пятно света: из таких складываются ореолы звёзд и вспышка Солнца */
function puff(r: number, g: number, b: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const x = c.getContext('2d')!
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`)
  grad.addColorStop(0.35, `rgba(${r},${g},${b},0.42)`)
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
  x.fillStyle = grad
  x.fillRect(0, 0, 64, 64)
  return c
}

/** Запасная галактика на случай, если снимок не загрузился: рукава, ядро и пыль из пятен света. */
function buildGalaxy(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d')!
  const u = size / 2
  const rnd = seeded('galaxy-glow')
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5
  const blue = puff(166, 190, 255)
  const dust = puff(0, 0, 0)
  const stamp = (img: HTMLCanvasElement, x: number, y: number, s: number, a: number) => {
    g.globalAlpha = a
    g.drawImage(img, x - s / 2, y - s / 2, s, s)
  }
  g.translate(u, u)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 2000; i++) {
    const arm = rnd() < 0.5 ? 0 : Math.PI
    const r = 0.08 + Math.pow(rnd(), 0.7) * 0.72
    const wide = rnd() < 0.42
    const a = arm + r * 5 + gauss() * (wide ? 0.85 : 0.3) * (1.15 - r * 0.6)
    stamp(blue, Math.cos(a) * r * u, Math.sin(a) * r * u, u * (0.05 + rnd() * 0.1) * (wide ? 1.7 : 1), (0.05 + rnd() * 0.07) * (1 - r * 0.6) * (wide ? 0.45 : 1))
  }
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 520; i++) {
    const arm = rnd() < 0.5 ? 0 : Math.PI
    const r = 0.1 + rnd() * 0.6
    const a = arm + r * 5 - 0.3 + gauss() * 0.09
    stamp(dust, Math.cos(a) * r * u, Math.sin(a) * r * u, u * (0.03 + rnd() * 0.05), 0.14 + rnd() * 0.2)
  }
  g.globalCompositeOperation = 'lighter'
  g.globalAlpha = 1
  const bulge = g.createRadialGradient(0, 0, 0, 0, 0, u * 0.28)
  bulge.addColorStop(0, 'rgba(255,247,230,1)')
  bulge.addColorStop(0.2, 'rgba(255,233,198,0.8)')
  bulge.addColorStop(1, 'rgba(255,190,130,0)')
  g.fillStyle = bulge
  g.beginPath()
  g.arc(0, 0, u * 0.28, 0, TAU)
  g.fill()
  return c
}

/** Далёкие звёзды разной яркости и оттенка, несколько с ореолом. */
function buildBackdrop(w: number, h: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.round(w * dpr)
  c.height = Math.round(h * dpr)
  const g = c.getContext('2d')!
  g.scale(dpr, dpr)
  const rnd = seeded('backdrop')
  const tints = ['#ffffff', '#dfe7ff', '#cfdcff', '#fff1dc', '#ffd9b0']
  const count = Math.round((w * h) / 2600)
  for (let i = 0; i < count; i++) {
    const bright = Math.pow(rnd(), 3.2)
    g.globalAlpha = 0.14 + bright * 0.8
    g.fillStyle = tints[Math.floor(rnd() * tints.length)]
    const s = 0.6 + bright * 1.1
    g.beginPath()
    g.arc(rnd() * w, rnd() * h, s / 2 + 0.2, 0, TAU)
    g.fill()
  }
  const halo = puff(214, 226, 255)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 9; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const s = 10 + rnd() * 14
    g.globalAlpha = 0.3 + rnd() * 0.3
    g.drawImage(halo, x - s / 2, y - s / 2, s, s)
    g.globalAlpha = 0.9
    g.fillStyle = '#fff'
    g.beginPath()
    g.arc(x, y, 0.9, 0, TAU)
    g.fill()
  }
  return c
}

/** Снимок Млечного Пути под размер экрана: так небо выглядит из Солнечной системы. */
function buildMilky(img: HTMLImageElement, w: number, h: number, dpr: number): HTMLCanvasElement {
  const k = Math.min(dpr, 1.5)
  const c = document.createElement('canvas')
  c.width = Math.round(w * k)
  c.height = Math.round(h * k)
  const g = c.getContext('2d')!
  if ('filter' in g) g.filter = 'brightness(2.3) contrast(1.12) saturate(1.2)'
  const s = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight)
  const dw = img.naturalWidth * s
  const dh = img.naturalHeight * s
  g.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh)
  return c
}

// Планеты от Меркурия до Сатурна: радиус орбиты, запасной цвет, размер
const ORBITS = [0.15, 0.23, 0.33, 0.47, 0.66, 0.84]
const PLANET_COLOR = ['#9c948b', '#e2c690', '#3f7fd6', '#bf5a3c', '#d6b48e', '#dfc999']
const PLANET_SIZE = [2.4, 3.6, 3.8, 3, 9, 7.4]
// Марс и Юпитер стоят рядом с Землёй: на подлёте к ней камера проходит мимо них
const PLANET_START = [3.4, 1.22, 0, 0.81, 1.07, 1.24]
/** Поворот диска галактики на экране и наклон оси Сатурна */
const GAL_TURN = -0.3
const SATURN_LEAN = -0.4

/**
 * Интро-перелёт: галактика → Солнечная система → мимо Луны → Земля → твой город.
 * Галактика, планеты, Луна и Земля — настоящие снимки, натянутые на шары и освещённые Солнцем.
 * Земля освещена по настоящему положению Солнца: видно, где сейчас день, а где ночь и горят города.
 * Клик или Enter во время полёта сразу переносят к Земле.
 */
export function Cosmos({ width, height, place, leaving, onArrive }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const st = useRef({ leaving, leftAt: 0, skip: 0, arrived: false, onArrive, born: 0, started: false })
  if (!st.current.born) st.current.born = performance.now()
  if (leaving && !st.current.leaving) st.current.leftAt = performance.now()
  st.current.leaving = leaving
  st.current.onArrive = onArrive

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(width * dpr)
    c.height = Math.round(height * dpr)
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    let raf = 0
    let cancelled = false

    const start = (assets: SpaceAssets | null) => {
      if (cancelled) return
      const W = width
      const H = height
      const mx = W / 2
      const my = H / 2
      const frame = globeFrame(W, H)
      const small = W < 700
      const canBlur = 'filter' in ctx

      // ── Галактика: снимок и отдельные звёзды, сквозь которые летит камера
      const rnd = seeded('galaxy')
      const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5
      const Rg = Math.max(W, H * 0.7) * 0.5
      const galaxyImg: CanvasImageSource = assets ? assets.galaxy : buildGalaxy(small ? 640 : 1000)
      // Солнце — звезда на одном из рукавов, в координатах снимка от центра
      const SUN: [number, number] = assets ? [0.55, -0.35] : [Math.cos(2.6) * 0.52, Math.sin(2.6) * 0.52]
      const starTints = ['#eef2ff', '#d3e0ff', '#fff3e2', '#ffd6aa']
      const stars: Array<{ x: number; y: number; s: number; o: number; tint: number }> = []
      const addStar = (x: number, y: number) => {
        const pick = rnd()
        stars.push({
          x,
          y,
          s: rnd() < 0.05 ? 1.9 : rnd() < 0.4 ? 1.2 : 0.8,
          o: 0.3 + Math.pow(rnd(), 1.6) * 0.7,
          tint: pick < 0.5 ? 0 : pick < 0.82 ? 1 : pick < 0.94 ? 2 : 3,
        })
      }
      for (let i = 0; i < (small ? 1300 : 2600); i++) {
        const r = Math.pow(rnd(), 0.6) * 0.85
        const a = rnd() * TAU
        addStar(Math.cos(a) * r, Math.sin(a) * r)
      }
      // Рядом с Солнцем звёзд больше: на подлёте они заполняют весь экран
      for (let i = 0; i < (small ? 1100 : 2200); i++) addStar(SUN[0] + gauss() * 0.11, SUN[1] + gauss() * 0.11)
      stars.sort((p, q) => p.tint - q.tint)
      const warmPuff = puff(255, 226, 180)
      const backdrop = buildBackdrop(W, H, dpr)
      const milky = assets ? buildMilky(assets.milkyway, W, H, dpr) : null
      const cosT = Math.cos(GAL_TURN)
      const sinT = Math.sin(GAL_TURN)

      // ── Солнечная система
      const Rs = Math.min(W, H) * 0.62
      const belt = Array.from({ length: 280 }, () => ({ r: 0.54 + rnd() * 0.06, a: rnd() * TAU, o: 0.2 + rnd() * 0.5 }))
      const bodies: Array<Body | null> = assets
        ? [
            createBody(assets.mercury, 22, 'rock'),
            createBody(assets.venus, 28, 'gas'),
            null,
            createBody(assets.mars, 26, 'rock'),
            createBody(assets.jupiter, small ? 60 : 92, 'gas'),
            createBody(assets.saturn, small ? 56 : 80, 'gas'),
          ]
        : [null, null, null, null, null, null]
      const sunBody = assets ? createBody(assets.sun, small ? 80 : 120, 'sun') : null
      const moon = assets ? createBody(assets.moon, small ? 80 : 120, 'rock') : null
      const saturnR = bodies[5]?.r ?? 56
      const ring = assets ? createRing(assets.ring, saturnR * 1.22, saturnR * 2.28, 0.3) : null
      sunBody?.render(0, 0, 0, 1)

      // Камера Солнечной системы: отъезд от Солнца, наклон к плоскости орбит, полёт к Земле
      const sysCam = (t: number) => {
        const grow = Math.exp(Math.log(7) * (1 - ease(span(t, 2.35, 3.5))))
        const k = ease(span(t, 3.3, 5.15))
        const scale = grow * Math.exp(Math.log(34) * k)
        const tilt = lerp(0.46, 0.22, ease(span(t, 2.6, 5)))
        const ea = 0.95 + t * 0.07
        // Где Земля на экране и какого она размера, пока камера ещё в Солнечной системе
        const ex = Math.cos(ea) * ORBITS[2] * Rs
        const ey = Math.sin(ea) * ORBITS[2] * Rs * tilt
        const earth = { x: mx + ex * (1 - k) * scale, y: my + ey * (1 - k) * scale, r: PLANET_SIZE[2] * Math.max(1, scale) }
        return { k, scale, tilt, ea, ex: ex * k, ey: ey * k, earth }
      }

      // ── Земля: шар считается по пикселям, полный кадр складывается за несколько кадров анимации
      const earth = createEarth(Math.round(Math.min(300, frame.R * Math.min(dpr, 1.25))))
      const now = new Date()
      const sun = subsolar(now)
      const localNow = now.getHours() * 60 + now.getMinutes()
      // На подлёте Земля доворачивается к твоему городу и замедляется
      const viewAt = (t: number) => {
        const left = 1 - ease(span(t, EARTH_AT - 0.2, SETTLED))
        return { lat0: 30, lon0: place.lon - 14 - 95 * left * left + Math.sin(t * 0.11) * 5 }
      }
      earth.render(viewAt(SETTLED), sun, 0)

      // Подготовка заняла время: отсчёт перелёта начинаем после неё
      if (!st.current.started) {
        st.current.started = true
        st.current.born = performance.now()
      }
      const born = st.current.born
      let tick = 0
      let lastS = 1

      const drawBody = (b: Body, x: number, y: number, r: number) => {
        const k = r / b.r
        const w = b.canvas.width * k
        ctx.drawImage(b.canvas, x - w / 2, y - w / 2, w, w)
      }

      const drawEarth = (x: number, y: number, r: number) => {
        const d = r * earth.spread
        ctx.drawImage(earth.canvas, x - d, y - d, d * 2, d * 2)
      }

      const drawSun = (x: number, y: number, r: number, alpha: number, t: number) => {
        const reach = r * 9
        if (x + reach < 0 || x - reach > W || y + reach < 0 || y - reach > H) return
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = alpha
        // Корона
        let g = ctx.createRadialGradient(x, y, 0, x, y, reach)
        g.addColorStop(0, 'rgba(255,198,124,0.55)')
        g.addColorStop(0.1, 'rgba(255,160,84,0.25)')
        g.addColorStop(0.36, 'rgba(255,122,62,0.06)')
        g.addColorStop(1, 'rgba(255,100,50,0)')
        ctx.fillStyle = g
        ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2)
        // Лучи, как в объективе: длинный горизонтальный и короткий вертикальный
        for (const [kx, ky, len, a] of [
          [1, 0.02, 17, 0.5],
          [0.02, 1, 7, 0.32],
        ]) {
          ctx.save()
          ctx.translate(x, y)
          ctx.scale(kx, ky)
          const ray = ctx.createRadialGradient(0, 0, 0, 0, 0, r * len)
          ray.addColorStop(0, `rgba(255,238,206,${a})`)
          ray.addColorStop(1, 'rgba(255,200,140,0)')
          ctx.fillStyle = ray
          ctx.beginPath()
          ctx.arc(0, 0, r * len, 0, TAU)
          ctx.fill()
          ctx.restore()
        }
        if (sunBody && r > 7) {
          // Вблизи видна поверхность: гранулы и пятна, поверх них свечение
          if (tick % 3 === 0) sunBody.render(t * 0.012, 0, 0, 1)
          ctx.globalCompositeOperation = 'source-over'
          drawBody(sunBody, x, y, r)
          ctx.globalCompositeOperation = 'lighter'
          g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4)
          g.addColorStop(0, 'rgba(255,246,220,0.5)')
          g.addColorStop(0.4, 'rgba(255,206,130,0.42)')
          g.addColorStop(0.5, 'rgba(255,190,110,0.3)')
          g.addColorStop(1, 'rgba(255,150,70,0)')
        } else {
          g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4)
          g.addColorStop(0, 'rgba(255,255,252,1)')
          g.addColorStop(0.36, 'rgba(255,248,226,1)')
          g.addColorStop(0.47, 'rgba(255,214,140,0.72)')
          g.addColorStop(1, 'rgba(255,150,70,0)')
        }
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(x, y, r * 2.4, 0, TAU)
        ctx.fill()
        ctx.restore()
      }

      /** Запасная планета без снимка: шар с тенью от Солнца. */
      const drawFlat = (i: number, x: number, y: number, r: number, sx: number, sy: number) => {
        ctx.fillStyle = PLANET_COLOR[i]
        ctx.beginPath()
        ctx.arc(x, y, r, 0, TAU)
        ctx.fill()
        if (r < 1.5) return
        const dl = Math.hypot(sx - x, sy - y) || 1
        const lx = x + ((sx - x) / dl) * r * 0.7
        const ly = y + ((sy - y) / dl) * r * 0.7
        const shade = ctx.createRadialGradient(lx, ly, r * 0.1, lx, ly, r * 1.9)
        shade.addColorStop(0, 'rgba(255,255,255,0.24)')
        shade.addColorStop(0.3, 'rgba(0,0,0,0)')
        shade.addColorStop(0.62, 'rgba(0,0,0,0.74)')
        shade.addColorStop(1, 'rgba(0,0,0,0.97)')
        ctx.save()
        ctx.beginPath()
        ctx.arc(x, y, r, 0, TAU)
        ctx.clip()
        ctx.fillStyle = shade
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
        ctx.restore()
      }

      const draw = (nowMs: number) => {
        raf = requestAnimationFrame(draw)
        tick++
        const s = st.current
        const t = reduce ? SETTLED + (nowMs - born) / 1000 : (nowMs - born) / 1000 + s.skip
        if (!s.arrived && t >= ARRIVE) {
          s.arrived = true
          s.onArrive()
        }
        const leaveK = s.leaving ? clamp01((nowMs - s.leftAt) / 1000 / (reduce ? 0.2 : LEAVE)) : 0

        ctx.clearRect(0, 0, W, H)
        if (leaveK < 1) {
          ctx.globalAlpha = 1 - leaveK
          ctx.fillStyle = '#050505'
          ctx.fillRect(0, 0, W, H)
        }

        // ── Фон: редкие звёзды между галактиками, потом Млечный Путь, каким его видно из Солнечной системы
        const milkyK = milky ? span(t, 2.4, 3.2) : 0
        const farA = span(t, 0, 0.8) * (1 - milkyK * 0.45) * (1 - leaveK)
        if (farA > 0) {
          const z = 1 + Math.min(t, 7) * 0.012
          ctx.globalAlpha = farA
          ctx.drawImage(backdrop, mx - (W * z) / 2, my - (H * z) / 2, W * z, H * z)
        }
        if (milky && milkyK > 0 && leaveK < 1) {
          const z = 1.08
          const drift = (Math.min(t, 8) - 4) * -W * 0.006
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = milkyK * (1 - leaveK) * 0.95
          ctx.drawImage(milky, mx - (W * z) / 2 + drift, my - (H * z) / 2, W * z, H * z)
          ctx.globalCompositeOperation = 'source-over'
        }

        // ── Галактика: диск разворачивается, камера ныряет к Солнцу на одном из рукавов
        const gK = span(t, 0.3, 2.65)
        const gAlpha = 1 - span(t, 2.3, 2.75)
        if (gAlpha > 0) {
          const k = ease(gK)
          const S = Math.exp(Math.log(64) * k * k) * (0.84 + 0.16 * ease(span(t, 0, 1.6)))
          const speed = Math.max(0, S / lastS - 1)
          lastS = S
          const tilt = lerp(0.66, 0.42, ease(span(t, 0, 2.3)))
          const rot = -0.55 + t * 0.075
          const cosR = Math.cos(rot)
          const sinR = Math.sin(rot)
          const fadeIn = span(t, 0, 0.7)
          // Точка снимка на экране: поворот в плоскости диска, наклон диска, поворот диска на экране
          const at = (nx: number, ny: number) => {
            const px = (nx * cosR - ny * sinR) * Rg
            const py = (nx * sinR + ny * cosR) * Rg * tilt
            return [px * cosT - py * sinT, px * sinT + py * cosT] as const
          }
          const [sx, sy] = at(SUN[0], SUN[1])
          const ox = mx - sx * k * S
          const oy = my - sy * k * S

          const photoA = gAlpha * fadeIn * (1 - span(S, 5, 30))
          if (photoA > 0) {
            ctx.save()
            ctx.globalCompositeOperation = 'lighter'
            ctx.translate(ox, oy)
            ctx.rotate(GAL_TURN)
            ctx.scale(S, S * tilt)
            ctx.rotate(rot)
            ctx.globalAlpha = photoA
            ctx.drawImage(galaxyImg, -Rg, -Rg, Rg * 2, Rg * 2)
            ctx.restore()
          }

          // Звёзды проступают, когда снимок уже не держит резкость, и вытягиваются по скорости камеры
          const starK = span(S, 1.5, 4.5)
          if (starK > 0) {
            const trail = Math.min(0.2, speed * 7)
            let tint = -1
            for (const p of stars) {
              const [gx, gy] = at(p.x, p.y)
              const x = ox + gx * S
              const y = oy + gy * S
              if (x < -10 || x > W + 10 || y < -10 || y > H + 10) continue
              if (p.tint !== tint) {
                tint = p.tint
                ctx.fillStyle = starTints[tint]
                ctx.strokeStyle = starTints[tint]
              }
              ctx.globalAlpha = p.o * gAlpha * starK
              const size = p.s * Math.min(2.4, 1 + (S - 1) * 0.03)
              if (trail > 0.012) {
                ctx.lineWidth = size * 0.8
                ctx.beginPath()
                ctx.moveTo(x, y)
                ctx.lineTo(mx + (x - mx) * (1 - trail), my + (y - my) * (1 - trail))
                ctx.stroke()
              } else {
                ctx.fillRect(x, y, size, size)
              }
            }
          }
          // Солнце: к нему летим, на подлёте его свет заливает кадр
          const px = ox + sx * S
          const py = oy + sy * S
          const flare = 14 + Math.pow(k, 6) * Math.max(W, H) * 1.5
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = gAlpha * fadeIn * (0.5 + 0.5 * k)
          ctx.drawImage(warmPuff, px - flare / 2, py - flare / 2, flare, flare)
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = gAlpha * fadeIn
          ctx.fillStyle = '#fffaf0'
          ctx.beginPath()
          ctx.arc(px, py, 1.2 + k * 2.4, 0, TAU)
          ctx.fill()
        }

        // ── Солнечная система: камера стартует у поверхности Солнца, отъезжает, открывая орбиты,
        // опускается к их плоскости и летит к Земле мимо Марса и Юпитера
        const sAlpha = span(t, 2.3, 2.7) * (1 - span(t, 4.75, 5.25))
        if (sAlpha > 0) {
          const { k, scale, tilt, ea, ex, ey, earth: se } = sysCam(t)
          const depth = Math.sqrt(1 - tilt * tilt)
          const toScreen = (x: number, y: number) => [mx + (x - ex) * scale, my + (y * tilt - ey) * scale] as const
          const [sunX, sunY] = toScreen(0, 0)

          // Орбиты: тонкие сплошные линии, орбита Земли чуть заметнее
          ctx.lineWidth = 1
          ctx.strokeStyle = '#dfe6ff'
          ORBITS.forEach((o, i) => {
            ctx.globalAlpha = sAlpha * (i === 2 ? 0.3 : 0.13)
            ctx.beginPath()
            ctx.ellipse(sunX, sunY, o * Rs * scale, o * Rs * tilt * scale, 0, 0, TAU)
            ctx.stroke()
          })
          // Пояс астероидов между Марсом и Юпитером
          ctx.fillStyle = '#cfc6b8'
          for (const b of belt) {
            const a = b.a + t * 0.04
            const [x, y] = toScreen(Math.cos(a) * b.r * Rs, Math.sin(a) * b.r * Rs)
            if (x < 0 || x > W || y < 0 || y > H) continue
            ctx.globalAlpha = sAlpha * b.o * 0.6
            ctx.fillRect(x, y, 1, 1)
          }

          const pAlpha = sAlpha
          const planet = (i: number) => {
            const a = i === 2 ? ea : PLANET_START[i] + t * (0.26 / (1 + i))
            const cosA = Math.cos(a)
            const sinA = Math.sin(a)
            if (i === 2) {
              // Саму Землю рисуем ниже одним шаром: здесь только подпись, пока она маленькая
              const x = se.x
              const y = se.y
              const r = se.r
              const tag = span(t, 3.1, 3.4) * (1 - span(k, 0.2, 0.42))
              if (tag > 0) {
                ctx.globalAlpha = sAlpha * tag
                ctx.strokeStyle = 'rgba(255,255,255,0.6)'
                ctx.lineWidth = 1
                ctx.beginPath()
                ctx.moveTo(x + r + 3, y - r - 3)
                ctx.lineTo(x + r + 13, y - r - 13)
                ctx.stroke()
                ctx.font = '500 12px "Golos Text", sans-serif'
                ctx.fillStyle = '#fff'
                ctx.textAlign = 'left'
                ctx.textBaseline = 'middle'
                ctx.fillText(tr('Земля', 'Жер', 'Earth'), x + r + 17, y - r - 16)
              }
              return
            }
            const [x, y] = toScreen(cosA * ORBITS[i] * Rs, sinA * ORBITS[i] * Rs)
            const r = Math.min(i > 3 ? 130 : 44, PLANET_SIZE[i] * Math.max(1, scale * (i > 3 ? 1 : 0.6)))
            if (x + r * 3 < 0 || x - r * 3 > W || y + r * 3 < 0 || y - r * 3 > H) return
            ctx.globalAlpha = pAlpha
            const body = bodies[i]
            if (!body) return drawFlat(i, x, y, r, sunX, sunY)
            // Свет идёт от Солнца: планеты перед ним видны серпом, за ним — полным диском
            let lx = -cosA
            let ly = sinA * tilt
            const lz = 0.62 - sinA * depth * 0.22
            if (i === 5) {
              // Сатурн наклонён вместе с кольцами: переводим свет в его оси
              const cl = Math.cos(SATURN_LEAN)
              const sl = Math.sin(SATURN_LEAN)
              ;[lx, ly] = [lx * cl - ly * sl, lx * sl + ly * cl]
            }
            if ((tick + i) % 2 === 0) body.render(t * 0.02 * (i + 1), lx, ly, lz)
            if (i === 5 && ring) {
              const rk = r / body.r
              const rw = ring.width * rk
              const rh = ring.height * rk
              const half = (from: number) => {
                ctx.save()
                ctx.beginPath()
                ctx.rect(-rw / 2, from, rw, rh / 2)
                ctx.clip()
                ctx.drawImage(ring, -rw / 2, -rh / 2, rw, rh)
                ctx.restore()
              }
              ctx.save()
              ctx.translate(x, y)
              ctx.rotate(SATURN_LEAN)
              half(-rh / 2)
              drawBody(body, 0, 0, r)
              half(0)
              ctx.restore()
            } else {
              drawBody(body, x, y, r)
            }
          }
          // Сначала планеты за Солнцем, потом само Солнце, потом те, что ближе к камере
          const order = [0, 1, 2, 3, 4, 5]
          const near = (i: number) => Math.sin(i === 2 ? ea : PLANET_START[i] + t * (0.26 / (1 + i))) > 0
          for (const i of order) if (!near(i)) planet(i)
          drawSun(sunX, sunY, Math.min(small ? 110 : 190, Math.max(5.5, Rs * 0.03 * scale)), sAlpha, t)
          for (const i of order) if (near(i)) planet(i)
        }

        // ── Земля: вырастает из точки, доворачивается к твоему городу, мимо камеры проходит Луна
        if (t >= 2.3) {
          const e = ease(span(t, EARTH_AT, SETTLED))
          const se = sysCam(t).earth
          let R = Math.exp(lerp(Math.log(se.r), Math.log(frame.R), e))
          let cx = lerp(se.x, frame.cx, e)
          let cy = lerp(se.y, frame.cy, e)
          const view = viewAt(reduce ? SETTLED : t)
          // Уход: камера ныряет в город, город встаёт в центр экрана
          if (leaveK > 0) {
            const l = ease(leaveK)
            const a = project(place.lat, place.lon, view)
            R = frame.R * Math.exp(Math.log(reduce ? 1 : 9) * l)
            cx = lerp(frame.cx, mx - a.x * R, l)
            cy = lerp(frame.cy, my + a.y * R, l)
          }
          const alpha = span(t, 2.3, 2.7) * (1 - span(leaveK, 0.4, 0.95))
          // Издалека хватает готовой картинки; вблизи пересчитываем, и чаще, пока Земля вращается быстро
          if (!reduce && R > 12) earth.step(view, sun, t * 0.0009, e < 1 ? 2 : 4)

          ctx.globalAlpha = alpha
          drawEarth(cx, cy, R)

          // Луна ближе к камере: проносится мимо крупно и не в фокусе
          const mK = span(t, EARTH_AT + 0.15, 5.7)
          if (moon && mK > 0 && mK < 1 && leaveK === 0) {
            const m = mK * mK
            const far = 1 + m * 6
            const mr = R * 0.27 * (1 + m * 5)
            const lx = cx - 2.2 * R * far
            const ly = cy + 0.9 * R * far
            if (lx + mr > 0 && ly - mr < H) {
              const sv = project(sun.lat, sun.lon, view)
              if (tick % 2 === 0) moon.render(0.62 + t * 0.01, sv.x, sv.y, sv.z)
              ctx.globalAlpha = span(mK, 0, 0.12) * (1 - span(mK, 0.86, 1))
              if (canBlur && m > 0.15) ctx.filter = `blur(${(m * 5).toFixed(1)}px)`
              drawBody(moon, lx, ly, mr)
              if (canBlur) ctx.filter = 'none'
            }
          }

          // Твой город
          const a = project(place.lat, place.lon, view)
          if (a.z > 0) {
            const x = cx + a.x * R
            const y = cy - a.y * R
            const markA = alpha * span(t, SETTLED - 0.7, SETTLED - 0.2)
            const labelA = alpha * span(t, SETTLED - 0.5, SETTLED) * (1 - span(leaveK, 0, 0.3))
            const pulse = (t % 1.8) / 1.8
            ctx.globalAlpha = markA * (1 - pulse)
            ctx.strokeStyle = '#fff'
            ctx.lineWidth = 1.2
            ctx.beginPath()
            ctx.arc(x, y, 5 + pulse * 16, 0, TAU)
            ctx.stroke()
            ctx.globalAlpha = markA
            ctx.fillStyle = '#fff'
            ctx.beginPath()
            ctx.arc(x, y, 3.5, 0, TAU)
            ctx.fill()
            if (labelA > 0) {
              const lx = x + 30
              const ly = y - 40
              ctx.globalAlpha = labelA
              ctx.beginPath()
              ctx.moveTo(x + 5, y - 5)
              ctx.lineTo(lx - 4, ly + 9)
              ctx.stroke()
              ctx.shadowColor = 'rgba(0,0,0,0.75)'
              ctx.shadowBlur = 8
              ctx.textAlign = 'left'
              ctx.textBaseline = 'alphabetic'
              ctx.font = '600 14px "Golos Text", sans-serif'
              ctx.fillText(`${tr('Ты здесь', 'Сен осындасың', 'You are here')} · ${placeName(place.name)}`, lx, ly)
              ctx.font = '500 12px "Golos Text", sans-serif'
              ctx.fillStyle = dayColor(localNow)
              ctx.fillText(`${formatMinutes(localNow)}, ${partLabel(partOf(localNow).key).toLowerCase()}`, lx, ly + 17)
              ctx.shadowBlur = 0
              ctx.shadowColor = 'transparent'
            }
          }
        }
        ctx.globalAlpha = 1
      }
      raf = requestAnimationFrame(draw)
    }

    // Снимки грузятся с того же адреса; если их нет, перелёт идёт на запасной расчётной графике
    loadSpace().then(start, () => start(null))
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
    }
  }, [width, height, place, reduce])

  // Клик или Enter во время полёта — сразу к Земле
  useEffect(() => {
    const skip = () => {
      const s = st.current
      if (s.arrived || reduce) return
      s.skip = Math.max(s.skip, SETTLED - (performance.now() - s.born) / 1000)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') skip()
    }
    window.addEventListener('pointerdown', skip)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', skip)
      window.removeEventListener('keydown', onKey)
    }
  }, [reduce])

  return <canvas ref={canvas} className="cosmos" style={{ width, height }} aria-hidden />
}
