import { useEffect, useRef } from 'react'
import { createEarth, subsolar } from '../lib/globe'
import type { Place } from '../lib/place'
import { loadSpace } from '../lib/space'

/** Маленькая живая Земля: повёрнута к твоему городу и освещена так же, как сейчас на самом деле. */
export function MiniEarth({ place, size = 22 }: { place: Place; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let off = false
    const paint = () => {
      const c = ref.current
      if (off || !c) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      c.width = Math.round(size * dpr)
      c.height = Math.round(size * dpr)
      const earth = createEarth(Math.round((size / 2) * dpr))
      earth.render({ lat0: place.lat * 0.5, lon0: place.lon - 28 }, subsolar(new Date()))
      const d = c.width * earth.spread
      c.getContext('2d')?.drawImage(earth.canvas, (c.width - d) / 2, (c.height - d) / 2, d, d)
    }
    // Со снимками Земля красивее; если их нет, рисуем расчётную
    loadSpace().then(paint, paint)
    const timer = setInterval(paint, 5 * 60 * 1000)
    return () => {
      off = true
      clearInterval(timer)
    }
  }, [place, size])

  return <canvas ref={ref} className="mini-earth" style={{ width: size, height: size }} aria-hidden />
}
