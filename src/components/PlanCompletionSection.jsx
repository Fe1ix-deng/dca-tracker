import { useState } from 'react'
import { CheckCircle2, Flag, RotateCcw } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'
import { canEndPlanEarly, getPlanCompletionState } from '../utils/planCompletion'

export default function PlanCompletionSection({
  plan,
  records = [],
  disabled = false,
  onEndPlanEarly,
  onResumePlan,
}) {
  const { t } = useI18n()
  const stateKey = `${plan?.id || ''}:${Boolean(plan?.endedEarly)}`
  const [confirmState, setConfirmState] = useState({ key: '', open: false })
  const [errorState, setErrorState] = useState({ key: '', message: '' })

  if (!plan?.id) {
    return null
  }

  const confirming = confirmState.open && confirmState.key === stateKey
  const actionError = errorState.key === stateKey ? errorState.message : ''
  const completionState = getPlanCompletionState(plan, records)
  const eligibility = canEndPlanEarly(plan, records)

  const handleConfirmEnd = () => {
    setErrorState({ key: stateKey, message: '' })
    const result = onEndPlanEarly?.(plan.id)
    if (result?.ok === false) {
      setErrorState({ key: stateKey, message: result.error || t('结项失败，请重试。') })
      return
    }
    setConfirmState({ key: stateKey, open: false })
  }

  const handleResume = () => {
    setErrorState({ key: stateKey, message: '' })
    const result = onResumePlan?.(plan.id)
    if (result?.ok === false) {
      setErrorState({ key: stateKey, message: result.error || t('恢复定投失败，请重试。') })
    }
  }

  return (
    <section aria-label={t('计划结项')} className="subtle-panel p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="mini-kicker">{t('计划结项')}</p>
        {completionState.isEndedEarly ? (
          <span className="badge-positive">{t('已结项')}</span>
        ) : completionState.isNaturallyCompleted ? (
          <span className="badge-positive">{t('已完成')}</span>
        ) : null}
      </div>

      {completionState.isNaturallyCompleted ? (
        <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-positive" aria-hidden="true" />
          <span>{t('本轮计划已完成全部 {total} 期，历史与持仓已完整保留。', { total: completionState.totalPeriods })}</span>
        </p>
      ) : completionState.isEndedEarly ? (
        <div className="space-y-3">
          <p className="text-xs leading-5 text-muted-foreground">
            {completionState.endedAt
              ? t('已于 {date} 结项归档，历史记录与持仓完整保留。', { date: completionState.endedAt })
              : t('当前计划已结项归档，历史记录与持仓完整保留。')}
          </p>
          <button
            type="button"
            onClick={handleResume}
            disabled={disabled}
            className="control-button-positive w-full"
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>{t('恢复定投')}</span>
          </button>
        </div>
      ) : confirming ? (
        <div className="rounded-md border border-accent/25 bg-accent/10 p-3 space-y-3" role="region" aria-label={t('确认结项')}>
          <p className="text-xs leading-5 text-textSoft">
            {t('仅停止后续定投提醒与期数推进，不会清仓或删除任何持仓与历史记录，随时可恢复。')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmState({ key: stateKey, open: false })
                setErrorState({ key: stateKey, message: '' })
              }}
              disabled={disabled}
              className="control-button w-full"
            >
              {t('取消')}
            </button>
            <button
              type="button"
              onClick={handleConfirmEnd}
              disabled={disabled}
              className="control-button-primary w-full"
            >
              {t('确认结项')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setErrorState({ key: stateKey, message: '' })
              setConfirmState({ key: stateKey, open: true })
            }}
            disabled={disabled || !eligibility.allowed}
            className="control-button w-full"
          >
            <Flag size={15} aria-hidden="true" />
            <span>{completionState.isOpenEnded ? t('结束当前定投计划') : t('提前结束定投')}</span>
          </button>
          {!eligibility.allowed && eligibility.reason === 'no-records' ? (
            <p className="text-xs leading-5 text-muted-foreground">
              {t('至少记录 1 期后可提前结项')}
            </p>
          ) : null}
        </div>
      )}

      {actionError ? (
        <p role="alert" className="text-xs text-negative">{actionError}</p>
      ) : null}
    </section>
  )
}
