import { useEffect, useRef } from 'react'
import { Award, CalendarPlus, Scale, Sparkles, TrendingUp, X } from 'lucide-react'
import { CURRENT_RELEASE } from '../utils/releaseNotice'
import { useI18n } from '../i18n/index.jsx'

const HIGHLIGHT_ICONS = {
  xirr: TrendingUp,
  'va-benchmark': Scale,
  'report-card': Award,
  'calendar-mobile': CalendarPlus,
}

export default function ReleaseAnnouncementModal({ isOpen, onClose }) {
  const { t } = useI18n()
  const confirmButtonRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose?.()
      }
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)
    confirmButtonRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) {
    return null
  }

  return (
    <div
      className="release-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.()
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-announcement-title"
        aria-describedby="release-announcement-subtitle"
        className="release-modal-dialog card"
      >
        <header className="release-modal-header">
          <div className="flex min-w-0 items-start gap-3">
            <span className="release-modal-icon shrink-0" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="release-modal-version-badge">
                  v{CURRENT_RELEASE.version}
                </span>
                <span className="release-modal-date">{CURRENT_RELEASE.date}</span>
              </div>
              <h2
                id="release-announcement-title"
                className="mt-2 text-base font-semibold tracking-[-0.02em] text-white sm:text-lg"
              >
                {t(CURRENT_RELEASE.title)}
              </h2>
              <p
                id="release-announcement-subtitle"
                className="mt-1 text-xs leading-5 text-muted-foreground"
              >
                {t('本次主要更新已就绪，你的本地计划与历史数据保持不变。')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('关闭更新公告')}
            title={t('关闭更新公告')}
            className="control-button h-9 min-h-9 w-9 shrink-0 p-0"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="release-modal-body">
          <ul className="release-modal-highlights">
            {CURRENT_RELEASE.highlights.map((item) => {
              const Icon = HIGHLIGHT_ICONS[item.id] || Sparkles
              return (
                <li key={item.id} className="release-modal-highlight-item subtle-panel">
                  <span className="release-modal-item-icon shrink-0" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">{t(item.title)}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground sm:text-[13px]">
                      {t(item.summary)}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <footer className="release-modal-footer">
          <p className="text-xs text-muted-foreground">
            {t('随时可点击右上角铃铛回顾更新记录。')}
          </p>
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={onClose}
            className="control-button-primary release-modal-confirm"
          >
            {t('知道了')}
          </button>
        </footer>
      </section>
    </div>
  )
}
