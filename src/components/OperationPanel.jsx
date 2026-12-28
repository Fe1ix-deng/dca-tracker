import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, CheckCircle2, Flag, LoaderCircle, RefreshCcw, RotateCcw, TriangleAlert } from 'lucide-react'
import { formatNumericInput, toNumberOrFallback } from '../utils/numericInput'
import { getPeriodicAmount, getSuggestedShares as getDcaSuggestedShares } from '../utils/dcaCalc'
import {
  calcAllTargets,
  getInitialTargetValue,
  getRequiredInvestment,
  getSuggestedShares as getVaSuggestedShares,
  getTrackedShares,
} from '../utils/vaCalc'
import { useMarketSnapshot } from '../hooks/useMarketSnapshot'
import { getLocalDate } from '../utils/executionDate'
import { canonicalTicker } from '../utils/planConstraints'
import PriceProvenance from './PriceProvenance'
import { getBudgetLimitedShares, getRemainingDeployableBudget } from '../utils/budget'
import { formatPrice, normalizePriceInput, roundPrice } from '../utils/marketPrecision'
import { formatMoney, roundToTwo } from '../utils/money'
import { useI18n } from '../i18n/index.jsx'
import { createUuid } from '../utils/ids'
import { getPlanCompletionState } from '../utils/planCompletion'

const decisionOptions = [
  { value: 'normal', label: '正常执行' },
  { value: 'underweight', label: '主动低配' },
  { value: 'paused', label: '本期暂停' },
]

// Ready / Pending are rendered through translated user-facing status labels.

export function normalizeOperationPrice(value, marketOrPlan) {
  return normalizePriceInput(value, marketOrPlan)
}

export function formatOperationPrice(value, marketOrPlan) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? formatPrice(numeric, marketOrPlan) : ''
}

function getDecisionButtonClass(active) {
  return active ? 'filter-chip filter-chip-active justify-center' : 'filter-chip justify-center'
}

export function getActualSharesForDecision({ tag, hasManualActualShares, actualSharesInput, suggestedShares }) {
  if (tag === 'paused') {
    return 0
  }

  return Math.max(0, hasManualActualShares ? roundToTwo(toNumberOrFallback(actualSharesInput, 0)) : Math.floor(toNumberOrFallback(suggestedShares, 0)))
}

export default function OperationPanel({ plan, records, onSaveRecord, onNavigate, asOfDate }) {
  const { t } = useI18n()
  const [operationDate, setOperationDate] = useState(() => asOfDate || getLocalDate() || '')
  const [tag, setTag] = useState('normal')
  const [note, setNote] = useState('')
  const [assetStates, setAssetStates] = useState([])
  const previousAsOfDate = useRef(asOfDate)
  const dateInputRef = useRef(null)
  const {snapshots,holdings,refresh,setManual}=useMarketSnapshot({plan,records,asOfDate:asOfDate || getLocalDate()})

  useEffect(() => {
    if (asOfDate && operationDate === previousAsOfDate.current) setOperationDate(asOfDate)
    previousAsOfDate.current = asOfDate
  }, [asOfDate, operationDate])

  const targetMatrix = useMemo(() => (plan ? calcAllTargets(plan) : []), [plan])
  const isOpenEnded = plan?.budgetMode === 'open-ended'

  useEffect(() => {
    if (!plan?.assets?.length) {
      setAssetStates([])
      return undefined
    }

    setAssetStates(
      plan.assets.map((asset) => ({
        ticker: asset.ticker,
        price: '',
        priceSource: 'manual',
        loading: false,
        actualShares: null,
        fetchError: '',
      })),
    )
  }, [plan])

  if (!plan) {
    return (
      <section className="section-shell">
        <div className="section-card text-center text-textSoft">
          {t('请先创建计划，再进入本期操作页。')}
        </div>
      </section>
    )
  }

  const completionState = getPlanCompletionState(plan, records)
  const rawCurrentPeriod = Math.max(Number(plan.currentPeriod) || 0, 0)
  const totalPeriods = completionState.totalPeriods
  const isEndedEarly = completionState.isEndedEarly
  const isPlanComplete = completionState.isCompleted || (!isOpenEnded && rawCurrentPeriod >= totalPeriods)
  const currentPeriod = isOpenEnded
    ? rawCurrentPeriod
    : Math.min(rawCurrentPeriod, totalPeriods - 1)
  const latestRecord = records.find((record) => record.planId === plan.id && record.periodIndex === rawCurrentPeriod - 1)
  const historicalInvested = records
    .filter((record) => record.planId === plan.id)
    .reduce((sum, record) => sum + (Number(record.totalActualAmount) || 0), 0)
  let suggestedBudgetReserved = 0

  const currentAssets = plan.assets.map((asset, index) => {
    const state = assetStates.find((item) => item.ticker === asset.ticker) || {
      ticker: asset.ticker,
      price: '',
      priceSource: 'manual',
      loading: false,
      actualShares: null,
      fetchError: '',
    }

    const snapshot=snapshots[canonicalTicker(asset.ticker)]||{}
    const holding=holdings[canonicalTicker(asset.ticker)]
    const price = snapshot.reliable ? roundPrice(snapshot.price,plan) : 0
    const reliable=snapshot.reliable&&holding?.reliable&&price>0
    const shares = holding?.reliable?holding.shares:0
    const totalCurrentValueBefore = roundToTwo(shares * price)
    const initialShares = holding?.initialShares||0
    const trackedShares = plan.strategy === 'VA'
      ? getTrackedShares(shares, initialShares)
      : shares
    const currentValueBefore = roundToTwo(trackedShares * price)
    const targetValue = plan.strategy === 'VA'
      ? currentPeriod === 0
        ? getInitialTargetValue(asset.weight, plan)
        : Number(targetMatrix?.[currentPeriod]?.[index] || 0)
      : getPeriodicAmount(plan, asset.weight)
    const requiredAmount = plan.strategy === 'VA'
      ? currentPeriod === 0
        ? roundToTwo(targetValue)
        : getRequiredInvestment(currentValueBefore, targetValue)
      : getPeriodicAmount(plan, asset.weight)
    const rawSuggestedShares = plan.strategy === 'VA'
      ? getVaSuggestedShares(requiredAmount, price)
      : getDcaSuggestedShares(requiredAmount, price)
    const suggestedShares = Math.floor(getBudgetLimitedShares(
      rawSuggestedShares,
      price,
      plan,
      historicalInvested + suggestedBudgetReserved,
    ))
    suggestedBudgetReserved = roundToTwo(suggestedBudgetReserved + suggestedShares * price)
    const hasManualActualShares = state.actualShares !== null && state.actualShares !== undefined
    const actualShares = getActualSharesForDecision({
      tag,
      hasManualActualShares,
      actualSharesInput: state.actualShares,
      suggestedShares,
    })
    const actualSharesValid = tag === 'paused' || !hasManualActualShares || (/^(?:[0-9]+(?:\.[0-9]{0,2})?|\.[0-9]{1,2})$/.test(state.actualShares) && Number.isFinite(Number(state.actualShares)) && Number(state.actualShares) <= Number.MAX_SAFE_INTEGER)
    const actualAmount = roundToTwo(actualShares * price)

    return {
      ...asset,
      ...state,
      snapshot,holding,reliable,price:snapshot.raw!==undefined?snapshot.raw:snapshot.price>0?formatOperationPrice(snapshot.price,plan):'',priceSource:snapshot.source,loading:snapshot.requestStatus==='loading',fetchError:snapshot.error,
      totalCurrentValueBefore,
      trackedShares,
      currentValueBefore,
      targetValue: roundToTwo(targetValue),
      requiredAmount: roundToTwo(requiredAmount),
      suggestedShares,
      suggestedSharesDisplay: reliable?formatNumericInput(suggestedShares):'--',
      actualSharesInput: state.actualShares,
      actualSharesDisplay: tag === 'paused' ? '0' : hasManualActualShares ? state.actualShares : formatNumericInput(suggestedShares),
      hasManualActualShares,
      actualSharesValid,
      actualShares,
      actualAmount,
    }
  })

  const totalActualAmount = roundToTwo(currentAssets.reduce((sum, asset) => sum + asset.actualAmount, 0))
  const remainingBudgetBefore = Math.max(0, getRemainingDeployableBudget(plan, historicalInvested))
  const cumulativeInvested = roundToTwo(historicalInvested + totalActualAmount)
  const remainingBudget = Math.max(0, getRemainingDeployableBudget(plan, cumulativeInvested))
  const pricesComplete = currentAssets.every(asset=>asset.reliable)
  const pricingReadyCount = currentAssets.filter((asset) => !asset.loading && asset.reliable && toNumberOrFallback(asset.price, 0) > 0).length
  const isWithinBudget = isOpenEnded || totalActualAmount <= remainingBudgetBefore
  const isReadyToConfirm = !isPlanComplete
    && currentAssets.length > 0
    && currentAssets.every((asset) => !asset.loading && asset.reliable && toNumberOrFallback(asset.price, 0) > 0)
    && isWithinBudget
    && currentAssets.every(asset => asset.actualSharesValid)

  const fetchErrorCounts = new Map()
  currentAssets.forEach((asset) => {
    if (asset.fetchError) {
      fetchErrorCounts.set(asset.fetchError, (fetchErrorCounts.get(asset.fetchError) || 0) + 1)
    }
  })
  const sharedFetchErrors = [...fetchErrorCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([message]) => message)
  const sharedFetchErrorSet = new Set(sharedFetchErrors)
  const isAnyAssetLoading = currentAssets.some((asset) => asset.loading)

  const updateAssetState = (ticker, patch) => {
    setAssetStates((current) =>
      current.map((asset) => (asset.ticker === ticker ? { ...asset, ...patch } : asset)),
    )
  }

  const handleAutoFetch = ticker => refresh([canonicalTicker(ticker)])

  const handleConfirm = () => {
    if (!isReadyToConfirm) {
      return
    }

    if (!isOpenEnded && totalActualAmount > remainingBudgetBefore) {
      return
    }

    const record = {
      id: createUuid(),
      planId: plan.id,
      periodIndex: currentPeriod,
      date: operationDate,
      assets: currentAssets.map((asset) => ({
        ticker: asset.ticker,
        price: roundPrice(asset.snapshot.price, plan),
        priceSource: asset.priceSource,
        targetValue: asset.targetValue,
        currentValueBefore: asset.currentValueBefore,
        requiredAmount: asset.requiredAmount,
        suggestedShares: asset.suggestedShares,
        actualShares: asset.actualShares,
        actualAmount: asset.actualAmount,
        totalCurrentValueBefore: asset.totalCurrentValueBefore,
      })),
      tag,
      note,
      totalActualAmount,
      cumulativeInvested,
      remainingBudget,
    }

    const nextPlan = {
      ...plan,
      currentPeriod: (Number(plan.currentPeriod) || 0) + 1,
      assets: plan.assets.map((asset) => {
        const currentAsset = currentAssets.find((item) => item.ticker === asset.ticker)
        return {
          ...asset,
          currentShares: Number(((currentAsset?.holding.shares || 0) + (currentAsset?.actualShares || 0)).toFixed(8)),
        }
      }),
    }

    const result = onSaveRecord?.(record, nextPlan)
    if (result && typeof result.then === 'function') {
      result.then((resolved) => {
        if (resolved?.ok === true) {
          onNavigate?.('history')
        }
      }, () => {})
    } else if (result?.ok === true) {
      onNavigate?.('history')
    }
  }

  return (
    <section className="section-shell">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="label">{t('本期操作')}</p>
            <h2 className="section-title">
              {isEndedEarly
                ? (isOpenEnded
                  ? t('已结项 · 共 {periods} 期', { periods: completionState.completedPeriods })
                  : t('已提前结项 · {periods} / {total} 期', { periods: completionState.completedPeriods, total: totalPeriods }))
                : isOpenEnded
                  ? t('第 {period} 期 · 长期执行中', { period: currentPeriod + 1 })
                  : isPlanComplete
                    ? t('已完成 {periods} / {total} 期', { periods: totalPeriods, total: totalPeriods })
                    : t('第 {period} 期 / 共 {total} 期', { period: currentPeriod + 1, total: totalPeriods })}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              dateInputRef.current?.showPicker?.()
              dateInputRef.current?.focus()
            }}
            aria-controls="operation-date-input"
            className="relative control-button"
          >
            <CalendarDays size={16} />
            <span className="text-muted-foreground">{t('执行日期')}</span>
            <span className="data-value">{operationDate}</span>
            <input
              ref={dateInputRef}
              id="operation-date-input"
              type="date"
              value={operationDate}
              onChange={(event) => setOperationDate(event.target.value)}
              className="pointer-events-none absolute opacity-0"
              tabIndex={-1}
              aria-label={t('执行日期')}
            />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          <div className="surface-stat">
            <p className="mini-kicker">{t('计划策略')}</p>
            <p className="mt-2.5 text-base font-medium text-white">{t(plan.strategy === 'VA' ? 'VA 定投' : 'DCA 定投')}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{plan.frequency === 'biweekly' ? t('双周执行') : t('月度执行')}</p>
          </div>
          <div className="surface-stat">
            <p className="mini-kicker">{t('上期记录')}</p>
            <p className="mt-2.5 data-value text-lg sm:text-xl">{latestRecord ? String(latestRecord.date).slice(0, 10) : '--'}</p>
          </div>
          <div className="surface-stat">
            <p className="mini-kicker">{t('标的数量')}</p>
            <p className="mt-2.5 data-value text-lg sm:text-xl">{plan.assets.length}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{t('已录入价格 {count}/{total}', { count: pricingReadyCount, total: plan.assets.length })}</p>
          </div>
          <div className="surface-stat">
            <p className="mini-kicker">{isOpenEnded ? t('本期目标') : t('预算模式')}</p>
            <p className="mt-2.5 data-value text-lg sm:text-xl">
              {isOpenEnded ? formatMoney(plan.periodicTarget, plan) : t('固定预算')}
            </p>
          </div>
        </div>
      </div>

      {isEndedEarly ? (
        <section aria-label={t('该计划已结项')} className="card p-6 text-center">
          <div className="mx-auto flex max-w-xl flex-col items-center">
            <span className="milestone-modal-icon milestone-modal-icon-done" aria-hidden="true">
              <Flag size={18} />
            </span>
            <h3 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-white">
              {t('该计划已结项')}
            </h3>
            <p className="body-copy mt-2">
              {t('后续定投提醒与期数推进已停止，所有历史记录与持仓数据均完整保留。如需继续投入，可前往设置页恢复定投。')}
            </p>
            <div className="mt-6 flex w-full flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate?.('dashboard')}
                className="control-button"
              >
                {t('查看总览')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('settings')}
                className="control-button-primary"
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>{t('去设置恢复定投')}</span>
              </button>
            </div>
          </div>
        </section>
      ) : (
      <>
      {sharedFetchErrors.length ? (
        <div
          role="alert"
          className="operation-shared-error flex flex-wrap items-center justify-between gap-3 rounded-lg border border-negative/30 bg-negative/10 px-4 py-3 text-sm text-negative"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              {sharedFetchErrors.map((message) => (
                <p key={message}>{t(message)}</p>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => refresh()}
            disabled={isAnyAssetLoading}
            className="operation-action-button shrink-0"
          >
            {isAnyAssetLoading ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCcw size={14} />}
            {isAnyAssetLoading ? t('获取中…') : t('重新获取全部报价')}
          </button>
        </div>
      ) : null}

      <div className="grid gap-4">
        {currentAssets.map((asset) => {
          const showInlineFetchError = Boolean(asset.fetchError && !sharedFetchErrorSet.has(asset.fetchError))
          return (
            <article
              key={asset.ticker}
              className="operation-asset-card w-full p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
                  <h3 className="data-value text-[1.28rem] font-semibold tracking-[-0.03em]">{asset.ticker}</h3>
                  <span className="operation-weight-chip">{Math.round((Number(asset.weight) || 0) * 100)}%</span>
                  {asset.name && asset.name.trim().toUpperCase() !== asset.ticker.trim().toUpperCase() ? <p className="truncate text-sm text-muted-foreground">{asset.name}</p> : null}
                </div>
              </div>

              <div className="operation-input-grid mt-3.5">
                <div className="subtle-panel flex h-full flex-col justify-between p-3.5">
                  <div>
                    <p className="mini-kicker">{t('价格')}</p>
                    <label className="mt-2.5 block">
                      <span className="sr-only">{asset.ticker} {t('操作价格')}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        step="0.01"
                        value={asset.price}
                        placeholder="0"
                        onChange={(event) => {
                          setManual(canonicalTicker(asset.ticker),event.target.value)
                        }}
                        className="operation-field operation-price-field financial-input"
                      />
                    </label>
                  </div>
                  <div className="mt-3 operation-footer-row operation-price-footer">
                    <div className="min-w-0 operation-provenance-inline">
                      <PriceProvenance snapshot={asset.snapshot} holding={asset.holding} compact />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAutoFetch(asset.ticker)}
                      disabled={asset.loading}
                      className="operation-action-button"
                    >
                      {asset.loading ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCcw size={14} />}
                      {asset.loading ? t('获取中…') : t('自动获取价格')}
                    </button>
                  </div>
                  {showInlineFetchError ? (
                    <p className="mt-2.5 rounded-md border border-negative/25 bg-negative/10 px-3 py-2 text-xs leading-5 text-negative">{t(asset.fetchError)}</p>
                  ) : null}
                </div>

                <div className="subtle-panel flex h-full flex-col justify-between p-3.5">
                  <div>
                    <p className="mini-kicker">{t('实际买入股数')}</p>
                    <label className="mt-2.5 block">
                      <span className="sr-only">{asset.ticker} {t('实际买入股数')}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        step="0.01"
                        aria-invalid={!asset.actualSharesValid}
                        aria-describedby={!asset.actualSharesValid ? 'shares-error-' + asset.ticker : undefined}
                        value={asset.actualSharesDisplay}
                        placeholder="0"
                        onChange={(event) => updateAssetState(asset.ticker, { actualShares: event.target.value })}
                        onFocus={(event) => {
                          if (!asset.hasManualActualShares) {
                            event.target.select()
                          }
                        }}
                        onBlur={() => {
                          if (asset.actualSharesInput === null || asset.actualSharesInput === undefined || asset.actualSharesInput === '' || !asset.actualSharesValid) {
                            return
                          }

                          updateAssetState(asset.ticker, {
                            actualShares: formatNumericInput(asset.actualSharesInput),
                          })
                        }}
                        className="operation-field operation-share-field financial-input"
                      />
                    </label>
                    {!asset.actualSharesValid ? <p id={'shares-error-' + asset.ticker} role="alert" className="mt-2 text-sm text-negative">{t('股数须为非负数，最多两位小数。')}</p> : null}
                  </div>
                  <div className="mt-3 subtle-row operation-footer-row">
                    <span className="operation-footer-label">{t('实际投入金额')}</span>
                    <span className="operation-footer-value">{asset.reliable && asset.actualSharesValid?formatMoney(asset.actualAmount, plan):'--'}</span>
                  </div>
                </div>
              </div>

              <div className="operation-metrics-grid mt-3.5">
                <div className="operation-metric-card p-3">
                  <p className="operation-metric-label">{plan.strategy === 'VA' ? t('计划内当前市值') : t('当前持仓价值')}</p>
                  <p className="operation-metric-value">{asset.reliable?formatMoney(asset.currentValueBefore, plan):'--'}</p>
                </div>

                <div className="operation-metric-card p-3">
                  <p className="operation-metric-label">{plan.strategy === 'VA' ? t('本期目标持仓市值') : t('本期固定投入')}</p>
                  <p className="operation-metric-value">{formatMoney(asset.targetValue, plan)}</p>
                </div>

                <div className="operation-metric-card p-3">
                  <p className="operation-metric-label">{plan.strategy === 'VA' ? t('距目标还需投入') : t('建议买入金额')}</p>
                  <p className="operation-metric-value">{asset.reliable?formatMoney(asset.requiredAmount, plan):'--'}</p>
                </div>

                <div className="operation-accent-card p-3">
                  <p className="operation-metric-label">{t('建议买入股数')}</p>
                  <p className="operation-metric-value">{asset.suggestedSharesDisplay}</p>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      <div className="card operation-commit-card p-5">
        <div className="operation-commit-header">
          {/* Ready / Pending status copy is translated below. */}
          <div className="min-w-0">
            <h3 className="section-title">{t('确认本期执行')}</h3>
          </div>
          <span className={isReadyToConfirm ? 'badge-positive' : 'badge-neutral'} aria-live="polite">
            {isReadyToConfirm ? t('可以保存') : t('请补充信息')}
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {decisionOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setTag(option.value)}
              className={getDecisionButtonClass(tag === option.value)}
            >
              {t(option.label)}
            </button>
          ))}
        </div>

        <div className={`operation-commit-summary mt-5 ${isOpenEnded ? 'operation-commit-summary-open' : ''}`}>
          <div className="surface-stat operation-commit-stat">
            <p className="mini-kicker">{t('本期实际投入')}</p>
            <p className="operation-commit-value">{pricesComplete?formatMoney(totalActualAmount, plan):'--'}</p>
          </div>
          <div className="surface-stat operation-commit-stat">
            <p className="mini-kicker">{t('累计投入')}</p>
            <p className="operation-commit-value">{pricesComplete?formatMoney(cumulativeInvested, plan):'--'}</p>
          </div>
          {!isOpenEnded ? (
            <div className="surface-stat operation-commit-stat operation-commit-stat-last">
              <p className="mini-kicker">{t('剩余可投')}</p>
              <p className="operation-commit-value">{pricesComplete?formatMoney(remainingBudget, plan):'--'}</p>
            </div>
          ) : null}
        </div>

        <label className="mt-5 block space-y-2">
          <span className="text-sm text-muted-foreground">{t('备注')}</span>
          <textarea
            rows="3"
            value={note}
            placeholder={t('记录你这期的判断…')}
            onChange={(event) => setNote(event.target.value)}
            className="surface-textarea operation-commit-note"
          />
        </label>

        <div className="operation-commit-footer mt-5 pt-4">
          {isPlanComplete ? (
            <p className="operation-commit-message operation-commit-message-warning">
              {t('固定期数计划已完成。如需继续执行，请先到设置页增加总期数或填写新计划。')}
            </p>
          ) : !isWithinBudget ? (
            <p className="operation-commit-message operation-commit-message-warning">
              {t('本期实际投入不能超过剩余预算 {amount}。', { amount: formatMoney(remainingBudgetBefore, plan) })}
            </p>
          ) : isReadyToConfirm ? (
            <p className="operation-commit-message operation-commit-message-ready">
              <CheckCircle2 size={15} />
              {t('所有价格已就绪，可以写入历史。')}
            </p>
          ) : null}

          <button
            type="button"
            onClick={handleConfirm}
            disabled={!isReadyToConfirm}
            className="control-button-primary operation-commit-action"
          >
            {t('确认记录本期操作')}
          </button>
        </div>
      </div>
      </>
      )}
    </section>
  )
}
