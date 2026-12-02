import { useReducedMotion, type MotionValue } from 'motion/react'
import { memo, useEffect, useRef, useState } from 'react'
import { skyBounds } from '../lib/layout'
import { fieldParticles, nebula, seeded } from '../lib/skyArt'
import { paintEarthLimb, paintMilkyWay, soften } from '../lib/skyPaint'
import { loadSpace } from '../lib/space'

/** Запас по краям, чтобы параллакс не открывал пустые поля */
const PAD = 30
const MOUSE_R = 130
const WAVE_SPEED = 620
const WAVE_BAND = 70
const WAVE_LIFE = 2.4
const TAU = Math.PI * 2

interface Wave {
  x: number
  y: number
  t: number
  s: number
}

const waves: Wave[] = []

/** Волна по полю: частицы расходятся от точки и на мгновение вспыхивают. */
export function pulseField(x: number, y: number, strength = 1, delayMs = 0) {
  waves.push({ x, y, t: performance.now() + delayMs, s: strength })
  if (waves.length > 16) waves.shift()
}

interface Props {
  seed: string
  width: number
  height: number
  /** Положение курсора в окне */
  px: MotionValue<number>
  py: MotionValue<number>
  /** Цвет текущего часа: им светится атмосфера Земли у нижнего края */
  glow?: string
}

/** Край Земли у нижней кромки экрана: круг, от которого видна только верхушка. */
export function earthLimb(width: number, height: number) {
  const rise = Math.min(height * 0.15, 150)
  const R = Math.max(width * 1.5, 900)
  return { cx: width / 2, cy: height + R - rise, R, rise }
}

/**
 * Небо дня — продолжение интро: тот же Млечный Путь, а внизу ночной край Земли с огнями городов.
 * Нижний холст хранит фон, верхний каждый кадр рисует звёзды поля:
 * они собираются на свои места при появлении, расступаются от курсора и вспыхивают на волнах.
 */
export const Field = memo(function Field({ seed, width, height, px, py, glow = 'rgb(110,175,255)' }: Props) {
  const back = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null)

  useEffect(() => {
    let off = false
    loadSpace().then(
      (a) => !off && setPhoto(a.milkyway),
      () => {},
    )
    return () => {
      off = true
    }
  }, [])

  // ── Фон: Млечный Путь и край Земли
  useEffect(() => {
    const c = back.current
    if (!c) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(width * dpr)
    c.height = Math.round(height * dpr)
    const bg = c.getContext('2d')
    if (!bg) return
    bg.setTransform(dpr, 0, 0, dpr, 0, 0)
    const b = skyBounds(width, height)
    const bandY = (b.top + b.bottom) / 2
    bg.clearRect(0, 0, width, height)

    // Полоса Млечного Пути проходит там же, где складывается созвездие
    if (photo) paintMilkyWay(bg, photo, width, height, bandY)
    else {
      bg.globalCompositeOperation = 'lighter'
      for (const n of nebula(seed, width, height, bandY)) {
        const g = bg.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r)
        g.addColorStop(0, `rgba(196,200,214,${n.a * 0.85})`)
        g.addColorStop(1, 'rgba(196,200,214,0)')
        bg.fillStyle = g
        bg.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2)
      }
      bg.globalCompositeOperation = 'source-over'
    }

    // Земля внизу: мы только что нырнули в свой город и смотрим на небо над ним
    const limb = earthLimb(width, height)
    paintEarthLimb(bg, limb, width, height, limb.rise, glow)
  }, [seed, width, height, photo, glow])

  // ── Звёзды поля
  useEffect(() => {
    const c = front.current
    if (!c) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(width * dpr)
    c.height = Math.round(height * dpr)
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const b = skyBounds(width, height)
    const bandY = (b.top + b.bottom) / 2
    const limb = earthLimb(width, height)

    // Звёзды, отсортированные по цвету, чтобы реже менять заливку. За Землёй звёзд не видно
    const span = b.right - b.left
    const minutesAt = (x: number) => {
      const u = Math.min(0.9999, Math.max(0, (x - PAD - b.left) / span))
      return (Math.floor(u * 1440) + 300) % 1440
    }
    const src = fieldParticles(seed, width + PAD * 2, height + PAD * 2, bandY + PAD, minutesAt)
      .map((p) => ({ ...p, x: p.x - PAD, y: p.y - PAD, color: soften(p.color) }))
      .filter((p) => Math.hypot(p.x - limb.cx, p.y - limb.cy) > limb.R + 22)
    src.sort((p, q) => (p.color < q.color ? -1 : p.color > q.color ? 1 : 0))

    const n = src.length
    const ox = new Float32Array(n)
    const oy = new Float32Array(n)
    const vx = new Float32Array(n)
    const vy = new Float32Array(n)
    const flash = new Float32Array(n)
    const phase = new Float32Array(n)
    const scatter = seeded('scatter' + seed)
    for (let i = 0; i < n; i++) {
      // Старт из хаоса: каждая звезда прилетает на своё место
      const a0 = scatter() * Math.PI * 2
      const dist = 60 + scatter() * 260
      ox[i] = reduce ? 0 : Math.cos(a0) * dist
      oy[i] = reduce ? 0 : Math.sin(a0) * dist
      phase[i] = scatter() < 0.2 ? 1 + scatter() * 6 : 0
    }

    let raf = 0
    let last = performance.now()
    const born = last
    let mx = px.get()
    let my = py.get()
    let sx = mx
    let sy = my
    let lastX = mx
    let lastY = my
    let mouseHeat = 0
    // Падающая звезда: редкий короткий след в верхней части неба
    const meteor = { at: born + 5000 + Math.random() * 5000, x: 0, y: 0, dx: 0, dy: 0 }

    const frame = (now: number) => {
      if (!reduce) raf = requestAnimationFrame(frame)
      const dt = reduce ? 0 : Math.min(0.034, (now - last) / 1000)
      last = now
      mx = px.get()
      my = py.get()
      // Курсор толкает звёзды, только пока движется
      const moved = Math.hypot(mx - lastX, my - lastY)
      mouseHeat = Math.min(1, mouseHeat * Math.exp(-dt * 2.2) + moved / 60)
      lastX = mx
      lastY = my
      sx += (mx - sx) * Math.min(1, dt * 4)
      sy += (my - sy) * Math.min(1, dt * 4)
      const parX = reduce ? 0 : ((sx - width / 2) / width) * -9
      const parY = reduce ? 0 : ((sy - height / 2) / height) * -6
      for (let w = waves.length - 1; w >= 0; w--) if (now - waves[w].t > WAVE_LIFE * 1000) waves.splice(w, 1)
      const fadeIn = reduce ? 1 : Math.min(1, (now - born) / 900)
      const damp = Math.exp(-dt * 6.5)
      const t = now / 1000

      ctx.clearRect(0, 0, width, height)
      let color = ''
      for (let i = 0; i < n; i++) {
        const p = src[i]
        const X = p.x + ox[i]
        const Y = p.y + oy[i]
        let ax = -30 * ox[i]
        let ay = -30 * oy[i]
        if (mouseHeat > 0.02) {
          const dx = X - mx
          const dy = Y - my
          const d2 = dx * dx + dy * dy
          if (d2 < MOUSE_R * MOUSE_R && d2 > 0.01) {
            const d = Math.sqrt(d2)
            const f = (1 - d / MOUSE_R) * 1500 * mouseHeat * (p.near ? 1 : 0.55)
            ax += (dx / d) * f
            ay += (dy / d) * f
          }
        }
        for (let w = 0; w < waves.length; w++) {
          const wave = waves[w]
          const age = (now - wave.t) / 1000
          if (age < 0) continue
          const dx = X - wave.x
          const dy = Y - wave.y
          const d = Math.sqrt(dx * dx + dy * dy) || 1
          const off = Math.abs(d - age * WAVE_SPEED)
          if (off < WAVE_BAND) {
            const k = (1 - off / WAVE_BAND) * wave.s * (1 - age / WAVE_LIFE)
            ax += (dx / d) * k * 2600
            ay += (dy / d) * k * 2600
            if (k > flash[i]) flash[i] = k
          }
        }
        vx[i] = (vx[i] + ax * dt) * damp
        vy[i] = (vy[i] + ay * dt) * damp
        ox[i] += vx[i] * dt
        oy[i] += vy[i] * dt
        flash[i] *= Math.exp(-dt * 3)

        let a = p.a
        if (phase[i]) a *= 0.72 + 0.28 * Math.sin(t * (0.6 + phase[i] * 0.25) + phase[i] * 9)
        a = Math.min(1, a * 0.82 + flash[i] * 0.8) * fadeIn
        const depth = p.near ? 2.6 : 1
        if (p.color !== color) {
          color = p.color
          ctx.fillStyle = color
        }
        ctx.globalAlpha = a
        const s = p.s + (flash[i] > 0.25 ? 1 : 0)
        const x = p.x + ox[i] + parX * depth
        const y = p.y + oy[i] + parY * depth
        if (s < 2.4) ctx.fillRect(Math.round(x), Math.round(y), s, s)
        else {
          ctx.beginPath()
          ctx.arc(x, y, s * 0.56, 0, 6.2832)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1

      if (!reduce && now > meteor.at) {
        const k = (now - meteor.at) / 750
        if (k >= 1 || meteor.dx === 0) {
          if (k >= 1) meteor.at = now + 9000 + Math.random() * 9000
          const dir = Math.random() < 0.5 ? 1 : -1
          meteor.x = width * (0.2 + Math.random() * 0.6)
          meteor.y = b.top * 0.4 + Math.random() * (bandY - b.top) * 0.6
          meteor.dx = dir * (190 + Math.random() * 130)
          meteor.dy = 70 + Math.random() * 60
        } else {
          const hx = meteor.x + meteor.dx * k
          const hy = meteor.y + meteor.dy * k
          const tail = Math.sin(Math.PI * k) * 0.38
          const g = ctx.createLinearGradient(hx, hy, hx - meteor.dx * tail, hy - meteor.dy * tail)
          g.addColorStop(0, `rgba(255,255,255,${0.95 * Math.sin(Math.PI * k)})`)
          g.addColorStop(1, 'rgba(190,215,255,0)')
          ctx.strokeStyle = g
          ctx.lineWidth = 1.4
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(hx, hy)
          ctx.lineTo(hx - meteor.dx * tail, hy - meteor.dy * tail)
          ctx.stroke()
        }
      }
    }
    if (reduce) frame(performance.now())
    else raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [seed, width, height, reduce, px, py])

  return (
    <>
      <canvas ref={back} className="field" style={{ width, height }} aria-hidden />
      <canvas ref={front} className="field" style={{ width, height }} aria-hidden />
    </>
  )
})
