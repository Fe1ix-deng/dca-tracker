import { useEffect, useRef, useState } from 'react'
import { Bell, Check, ChevronDown, X } from 'lucide-react'
import {
  CURRENT_RELEASE,
  RELEASE_HISTORY,
  RELEASE_READ_EVENT,
  shouldShowReleaseNotice,
} from '../utils/releaseNotice'
import { loadLastReadReleaseVersion, saveLastReadReleaseVersion } from '../utils/storage'
import { useI18n } from '../i18n/index.jsx'

const CONTRACT_DURATION_MS = 180

function readHasUnreadRelease() {
  try {
    return shouldShowReleaseNotice(loadLastReadReleaseVersion())
  } catch {
    return false
  }
}

export default function ReleaseNotice() {
  const { t } = useI18n()
  // aria-label="查看版本更新" remains the canonical source label for compatibility.
  const bellRef = useRef(null)
  const panelRef = useRef(null)
  const [isOpen, setIsOpen] = useState(false)
  const [hasUnread, setHasUnread] = useState(() => readHasUnreadRelease())
  const [isAcknowledging, setIsAcknowledging] = useState(false)

  useEffect(() => {
    if (!isOpen) return undefined

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
        bellRef.current?.focus()
      }
    }

    const onPointerDown = (event) => {
      if (!panelRef.current?.contains(event.target) && !bellRef.current?.contains(event.target)) {
        setIsOpen(false)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [isOpen])

  useEffect(() => {
    const onReleaseRead = () => {
      setHasUnread(false)
      setIsOpen(false)
      setIsAcknowledging(false)
    }

    window.addEventListener(RELEASE_READ_EVENT, onReleaseRead)
    return () => window.removeEventListener(RELEASE_READ_EVENT, onReleaseRead)
  }, [])

  const closePanel = () => {
    setIsOpen(false)
    bellRef.current?.focus()
  }

  const acknowledge = () => {
    try {
      saveLastReadReleaseVersion(CURRENT_RELEASE.version)
    } catch {
      // Graceful fallback when storage is unavailable.
    }
    setHasUnread(false)
    setIsAcknowledging(true)

    window.setTimeout(() => {
      window.dispatchEvent(new Event(RELEASE_READ_EVENT))
      setIsOpen(false)
      setIsAcknowledging(false)
      bellRef.current?.focus()
    }, CONTRACT_DURATION_MS)
  }

  return (
    <div className="release-notice">
      <button
        ref={bellRef}
        type="button"
        aria-label={t('查看版本更新')}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="release-notice-bell"
      >
        <Bell size={18} aria-hidden="true" />
        {hasUnread ? <span className="release-notice-dot" aria-hidden="true" /> : null}
      </button>

      {isOpen ? (
        <section
          ref={panelRef}
          aria-label={t('最近更新')}
          className={`release-notice-panel ${isAcknowledging ? 'release-notice-panel-contracting' : ''}`}
        >
          <div className="release-notice-heading">
            <div>
              <p className="mini-kicker">{t('最近更新')}</p>
              <h3>{t('版本 {version}', { version: CURRENT_RELEASE.version })}</h3>
            </div>
            <button
              type="button"
              aria-label={t('关闭更新说明')}
              onClick={closePanel}
              className="release-notice-close"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <p className="release-notice-date">{CURRENT_RELEASE.date}</p>

          <ul className="release-notice-highlights">
            {CURRENT_RELEASE.highlights.map((item) => (
              <li key={item.id}>
                <strong>{t(item.title)}</strong>
                <span>{t(item.summary)}</span>
              </li>
            ))}
          </ul>

          {RELEASE_HISTORY.length ? (
            <details className="release-notice-history">
              <summary>
                <span>{t('历史版本记录')}</span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div className="release-notice-history-list">
                {RELEASE_HISTORY.map((entry) => (
                  <div key={entry.version} className="release-notice-history-entry">
                    <div className="release-notice-history-meta">
                      <span>v{entry.version}</span>
                      <span>{entry.date}</span>
                    </div>
                    <ul>
                      {entry.items.map((item) => <li key={item}>{t(item)}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          ) : null}

          <button
            type="button"
            autoFocus
            onClick={acknowledge}
            className="release-notice-acknowledge"
          >
            <Check size={16} aria-hidden="true" />
            {t('已读')}
          </button>
        </section>
      ) : null}
    </div>
  )
}
