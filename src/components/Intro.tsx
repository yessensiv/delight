import { animate, motion, usePresence, useReducedMotion } from 'motion/react'
import { tr, useLang } from '../lib/i18n'
import { LangSwitch } from './LangSwitch'
import { useEffect, useRef } from 'react'
import { humanDate, starsLabel } from '../lib/storage'

interface Props {
  date: string
  place: string
  count: number
  onOpen: () => void
}

/** Сколько длится уход интро: название летит в левый верхний угол и становится подписью */
export const INTRO_OUT = 1.25

const letter = {
  hidden: { y: '112%' },
  shown: (i: number) => ({ y: '0%', transition: { type: 'spring' as const, duration: 0.95, bounce: 0, delay: 0.25 + i * 0.032 } }),
}

const soft = {
  hidden: { opacity: 0, y: 12, filter: 'blur(4px)' },
  shown: (i: number) => ({ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.6, ease: [0.2, 0, 0, 1] as const, delay: 0.5 + i * 0.12 } }),
}

/**
 * Текст интро появляется, когда камера долетела до Земли.
 * Кнопка отправляет камеру в твой город и заодно разрешает браузеру звук.
 */
export function Intro({ date, place, count, onOpen }: Props) {
  useLang()
  const TITLE = tr('Небо твоего дня', 'Күніңнің аспаны', 'Sky of your day')
  const reduce = useReducedMotion()
  const [isPresent, safeToRemove] = usePresence()
  const root = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!isPresent) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onOpen()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isPresent, onOpen])

  // Уход: всё вторичное гаснет, а название уменьшается и занимает место подписи в шапке
  useEffect(() => {
    if (isPresent) return
    const el = title.current
    const box = root.current
    if (!el || !box || !safeToRemove) return
    box.style.pointerEvents = 'none'
    const fades = box.querySelectorAll('.intro-fade')
    if (fades.length) animate(fades, { opacity: 0 }, { duration: 0.2, ease: 'easeOut' })
    const r = el.getBoundingClientRect()
    const size = parseFloat(getComputedStyle(el).fontSize)
    const oneLine = r.height < size * 1.4
    if (reduce || !oneLine) {
      animate(el, { opacity: 0 }, { duration: 0.25, ease: 'easeOut' })
      const t = setTimeout(safeToRemove, 300)
      return () => clearTimeout(t)
    }
    const pad = Math.min(24, Math.max(14, window.innerWidth * 0.019)) + 4
    el.style.transformOrigin = '0 0'
    animate(el, { x: pad - r.left, y: pad + 1 - r.top, scale: 12.5 / size }, { duration: INTRO_OUT - 0.2, ease: [0.65, 0, 0.1, 1] })
    animate(el, { opacity: 0 }, { duration: 0.22, delay: INTRO_OUT - 0.2, ease: 'easeOut' })
    const t = setTimeout(safeToRemove, (INTRO_OUT + 0.05) * 1000)
    return () => clearTimeout(t)
  }, [isPresent, safeToRemove, reduce])

  let k = 0
  return (
    <motion.section ref={root} className="intro" aria-label={TITLE} initial="hidden" animate="shown">
      <LangSwitch className="lang-intro intro-fade" />
      <motion.p className="intro-date intro-fade" variants={soft} custom={0}>
        {humanDate(date)}
        <span>{place}</span>
        {count > 0 && <span>{starsLabel(count)} {tr('уже на небе', 'аспанда тұр', 'already in the sky')}</span>}
      </motion.p>

      <h1 ref={title} className="intro-title" aria-label={TITLE}>
        {TITLE.split(' ').map((word, wi) => (
          <span key={wi} className="intro-word" aria-hidden>
            {[...word].map((ch, i) => (
              <motion.span key={i} className="letter" variants={letter} custom={k++}>
                {ch}
              </motion.span>
            ))}
          </span>
        ))}
      </h1>

      <motion.p className="intro-lede intro-fade" variants={soft} custom={2}>
        {tr('Запиши день одной строкой. Каждая запись станет звездой, а день сложится в созвездие со своей мелодией.', 'Күніңді бір жолмен жаз. Әр жазба жұлдызға, ал күн өз әуені бар шоқжұлдызға айналады.', 'Write your day in one line. Each entry becomes a star, and the day becomes a constellation with its own melody.')}
      </motion.p>

      <motion.div className="intro-go intro-fade" variants={soft} custom={3}>
        <button className="btn btn-open" onClick={onOpen} autoFocus>
          {tr('Открыть небо', 'Аспанды ашу', 'Open the sky')}
        </button>
        <span className="intro-key">{tr('или нажми Enter', 'немесе Enter бас', 'or press Enter')}</span>
      </motion.div>

      <motion.p className="intro-note intro-fade" variants={soft} custom={5}>
        {tr('Земля освещена так же, как прямо сейчас на самом деле: видно, где день, а где уже ночь и горят города. Твой город определён по часовому поясу, без GPS.', 'Жер дәл қазіргідей жарықтандырылған: қай жерде күн, қай жерде түн түсіп, қалалар жанып тұрғаны көрінеді. Қалаң GPS-сіз, уақыт белдеуі бойынша анықталды.', 'The Earth is lit exactly as it is right now: you can see where it is day and where night has fallen and cities glow. Your city comes from your time zone, no GPS.')}
      </motion.p>
    </motion.section>
  )
}
