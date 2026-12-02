// Звук звёзд на Web Audio: каждая звезда — мягкий колокольчик.
// Высота ноты зависит от высоты звезды на небе, ноты взяты из пентатоники,
// поэтому любое созвездие звучит гармонично.

const PENTATONIC = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98]

let ctx: AudioContext | null = null
let master: GainNode | null = null

function ensure(): { ctx: AudioContext; master: GainNode } | null {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  if (!ctx) {
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0.5
    // Лёгкое эхо, чтобы звон «висел» в небе
    const delay = ctx.createDelay()
    delay.delayTime.value = 0.32
    const feedback = ctx.createGain()
    feedback.gain.value = 0.32
    const wet = ctx.createGain()
    wet.gain.value = 0.35
    master.connect(ctx.destination)
    master.connect(delay)
    delay.connect(feedback)
    feedback.connect(delay)
    delay.connect(wet)
    wet.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return { ctx, master: master! }
}

/** heightUnit: 0 — низ неба, 1 — верх. */
export function chime(heightUnit: number, opts: { delay?: number; bright?: boolean } = {}) {
  const a = ensure()
  if (!a) return
  const { ctx, master } = a
  const idx = Math.round(Math.min(1, Math.max(0, heightUnit)) * (PENTATONIC.length - 1))
  const f = PENTATONIC[idx]
  const t0 = ctx.currentTime + (opts.delay ?? 0)
  const dur = opts.bright ? 3.2 : 2.2
  const peak = opts.bright ? 0.22 : 0.15

  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, t0)
  env.gain.exponentialRampToValueAtTime(peak, t0 + 0.012)
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  env.connect(master)

  const partials: Array<[number, number, OscillatorType]> = [
    [1, 1, 'sine'],
    [2.0, 0.28, 'sine'],
    [3.01, 0.12, 'triangle'],
  ]
  if (opts.bright) partials.push([0.5, 0.35, 'sine'])
  for (const [mul, g, type] of partials) {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = f * mul
    const pg = ctx.createGain()
    pg.gain.value = g
    o.connect(pg)
    pg.connect(env)
    o.start(t0)
    o.stop(t0 + dur + 0.05)
  }
}

/** Проигрывает созвездие как мелодию. Возвращает длительность в секундах. */
export function playMelody(heights: number[], step = 0.42, brightIndex = -1): number {
  heights.forEach((h, i) => chime(h, { delay: i * step, bright: i === brightIndex }))
  return heights.length * step
}
