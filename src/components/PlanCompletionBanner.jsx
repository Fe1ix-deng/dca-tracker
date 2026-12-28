import { Award, RotateCcw, Share2 } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'

export default function PlanCompletionBanner({
  isEndedEarly = false,
  isOpenEnded = false,
  completedPeriods = 0,
  totalPeriods,
  onOpenReportCard,
  onStartNewRound,
}) {
  const { t } = useI18n()

  const title = isEndedEarly
    ? t('本轮定投计划已结项')
    : t('本轮定投计划已圆满完成')

  const description = isEndedEarly
    ? (isOpenEnded
      ? t('已手动结项 · 共完成 {completed} 期，历史记录与持仓已完整保留。', { completed: completedPeriods })
      : t('已提前结项 · 共完成 {completed} / {total} 期，历史记录与持仓已完整保留。', { completed: completedPeriods, total: totalPeriods }))
    : t('已完成全部 {total} 期执行，历史记录已完整保留。', { total: totalPeriods })

  const reportButtonLabel = isEndedEarly ? t('查看战报卡片') : t('生成完成战报')

  return (
    <section
      aria-label={t('计划完成提示')}
      className="card completion-banner p-4 sm:p-5"
    >
      <div className="completion-banner-layout">
        <div className="flex min-w-0 items-start gap-3">
          <span className="milestone-modal-icon milestone-modal-icon-done shrink-0" aria-hidden="true">
            <Award size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white sm:text-base">
              {title}
            </p>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              {description}
            </p>
          </div>
        </div>

        <div className="completion-banner-actions">
          <button
            type="button"
            onClick={onOpenReportCard}
            className="control-button"
          >
            <Share2 size={15} aria-hidden="true" />
            <span>{reportButtonLabel}</span>
          </button>
          {onStartNewRound ? (
            <button
              type="button"
              onClick={onStartNewRound}
              className="control-button-primary"
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>{t('沿用当前标的，开启新一轮定投')}</span>
            </button>
          ) : null}
        </div>
      </div>
    </section>
  )
}
