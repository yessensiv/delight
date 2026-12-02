import { LANGS, setLang, useLang } from '../lib/i18n'

/** Переключатель языка: RU · KZ · EN. На телефоне видна одна кнопка, нажатие перебирает языки. */
export function LangSwitch({ className = '' }: { className?: string }) {
  const lang = useLang()
  return (
    <div className={`lang ${className}`.trim()} role="group" aria-label="Язык · Тіл · Language">
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          className={l === lang ? 'is-on' : undefined}
          aria-pressed={l === lang}
          onClick={() => setLang(l === lang ? LANGS[(LANGS.indexOf(l) + 1) % LANGS.length] : l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
