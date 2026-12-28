import { useEffect, useRef, useState } from 'react'
import { Award, Check, Download, Eye, EyeOff, RotateCcw, Sparkles, X } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'
import {
  exportReportCardPng,
  getReportCardFilename,
  renderReportCardToCanvas,
  REPORT_CARD_HEIGHT,
  REPORT_CARD_WIDTH,
} from '../utils/reportCardCanvas'

const CARD_STYLE_OPTIONS = [
  { id: 'receipt', label: '回执票据' },
  { id: 'poster-light', label: '工业海报 · 浅' },
  { id: 'poster-dark', label: '工业海报 · 暗' },
]

export default function MilestoneShareModal({
  isOpen,
  mode = 'milestone',
  plan,
  reportData,
  asOfDate = '',
  onClose,
  onStartNewRound,
}) {
  const { t, language } = useI18n()
  const canvasRef = useRef(null)
  const closeButtonRef = useRef(null)
  const [privacyMode, setPrivacyMode] = useState(true)
  const [showPlanName, setShowPlanName] = useState(true)
  const [cardTheme, setCardTheme] = useState('receipt')
  const [downloaded, setDownloaded] = useState(false)
  const [exportError, setExportError] = useState('')

  useEffect(() => {
    if (!isOpen) return undefined

    setPrivacyMode(true)
    setShowPlanName(true)
    setDownloaded(false)
    setExportError('')

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose?.()
      }
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)
    closeButtonRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  useEffect(() => {
    if (!isOpen || !canvasRef.current || !reportData) return
    renderReportCardToCanvas(canvasRef.current, reportData, {
      privacyMode,
      cardTheme,
      showPlanName,
      language,
    })
  }, [isOpen, reportData, privacyMode, cardTheme, showPlanName, language])

  if (!isOpen || !reportData) {
    return null
  }

  const isCompletion = mode === 'completion' || reportData.isCompleted
  const isEndedEarly = Boolean(reportData.isEndedEarly)
  const filename = getReportCardFilename({ plan, asOfDate })

  const handleDownload = async () => {
    setExportError('')
    try {
      const result = await exportReportCardPng(canvasRef.current, filename)
      if (result?.ok) {
        setDownloaded(true)
      } else {
        setExportError(t('导出图片失败，请重试。'))
      }
    } catch {
      setExportError(t('导出图片失败，请重试。'))
    }
  }

  const handleContinueNewRound = () => {
    onClose?.()
    onStartNewRound?.(plan)
  }

  return (
    <div
      className="milestone-modal-backdrop"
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
        aria-labelledby="milestone-modal-title"
        className="milestone-modal-dialog card"
      >
        <header className="milestone-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={
                isCompletion ? 'milestone-modal-icon milestone-modal-icon-done' : 'milestone-modal-icon'
              }
              aria-hidden="true"
            >
              {isCompletion ? <Award size={18} /> : <Sparkles size={18} />}
            </span>
            <div className="min-w-0">
              <h2
                id="milestone-modal-title"
                className="truncate text-base font-semibold tracking-[-0.02em] text-white sm:text-lg"
              >
                {isEndedEarly
                  ? t('本轮定投计划已结项')
                  : isCompletion
                    ? t('恭喜完成本轮定投计划')
                    : t('生成定投战报卡片')}
              </h2>
              {isCompletion ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isEndedEarly
                    ? reportData.isOpenEnded
                      ? t('已完成 {completed} 期纪律执行，计划已归档结项。', {
                          completed: reportData.completedPeriods,
                        })
                      : t('已完成 {completed} / {total} 期纪律执行，计划已提前结项。', {
                          completed: reportData.completedPeriods,
                          total: reportData.totalPeriods,
                        })
                    : t('你已坚持完成全部 {total} 期纪律执行。', { total: reportData.totalPeriods })}
                </p>
              ) : null}
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="control-button h-9 min-h-9 w-9 shrink-0 p-0"
            aria-label={t('关闭')}
            title={t('关闭')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="milestone-modal-body">
          <div className="milestone-canvas-stage">
            <canvas
              ref={canvasRef}
              width={REPORT_CARD_WIDTH * 2}
              height={REPORT_CARD_HEIGHT * 2}
              className="milestone-canvas-preview"
              aria-label={t('定投战报卡片预览')}
            />
          </div>

          <div className="milestone-modal-controls">
            <div className="subtle-panel space-y-3 p-3.5">
              <div className="milestone-toggle-row">
                <div className="flex min-w-0 items-center gap-2">
                  {privacyMode ? (
                    <EyeOff size={15} className="shrink-0 text-accent" aria-hidden="true" />
                  ) : (
                    <Eye size={15} className="shrink-0 text-warning" aria-hidden="true" />
                  )}
                  <span className="text-sm font-medium text-white">{t('隐私脱敏')}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={privacyMode}
                  aria-label={t('隐私脱敏')}
                  onClick={() => {
                    setPrivacyMode((prev) => !prev)
                    setDownloaded(false)
                  }}
                  className={privacyMode ? 'milestone-switch milestone-switch-on' : 'milestone-switch'}
                >
                  <span className="milestone-switch-thumb" />
                </button>
              </div>

              <div className="milestone-toggle-row milestone-toggle-divider pt-3">
                <span className="text-sm font-medium text-white">{t('显示计划名称')}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showPlanName}
                  aria-label={t('显示计划名称')}
                  onClick={() => {
                    setShowPlanName((prev) => !prev)
                    setDownloaded(false)
                  }}
                  className={showPlanName ? 'milestone-switch milestone-switch-on' : 'milestone-switch'}
                >
                  <span className="milestone-switch-thumb" />
                </button>
              </div>
            </div>

            <div className="subtle-panel p-3.5">
              <p className="mini-kicker">{t('卡片风格')}</p>
              <div className="mt-2.5 grid grid-cols-1 gap-2" role="group" aria-label={t('卡片风格')}>
                {CARD_STYLE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={cardTheme === option.id}
                    onClick={() => {
                      setCardTheme(option.id)
                      setDownloaded(false)
                    }}
                    className={
                      cardTheme === option.id
                        ? 'filter-chip filter-chip-active justify-center'
                        : 'filter-chip justify-center'
                    }
                  >
                    <span>{t(option.label)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleDownload}
                className="control-button-primary w-full"
              >
                {downloaded ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Download size={16} aria-hidden="true" />
                )}
                {downloaded ? t('已下载高清 PNG') : t('下载高清 PNG')}
              </button>

              {isCompletion && onStartNewRound ? (
                <button
                  type="button"
                  onClick={handleContinueNewRound}
                  className="control-button w-full"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  {t('沿用当前标的，开启新一轮定投')}
                </button>
              ) : null}

              {exportError ? (
                <p role="alert" className="text-xs text-negative">
                  {exportError}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
