import { useState } from 'react'
import { ArrowRight, CalendarPlus, RefreshCcw, Share2, Sparkles } from 'lucide-react'
import { getDeployableBudget, getRemainingDeployableBudget } from '../utils/budget'
import { useMarketSnapshot } from '../hooks/useMarketSnapshot'
import { getLocalDate } from '../utils/executionDate'
import { useLocalDate } from '../hooks/useLocalDate'
import { canonicalTicker } from '../utils/planConstraints'
import PriceProvenance from './PriceProvenance'
import { getQuoteDisplayState } from '../utils/marketSnapshot'
import { formatScheduleDate, getContributionState } from '../utils/contributionSchedule'
import { getPlanCompletionState } from '../utils/planCompletion'
import { downloadPlanCalendarIcs } from '../utils/calendarIcs'
import { calculatePortfolioCostBasis } from '../utils/portfolioCost'
import { calculatePlanXirr } from '../utils/xirr'
import { calculateVaVsDcaBenchmark } from '../utils/vaBenchmark'
import { buildReportCardData } from '../utils/reportCardCanvas'
import { formatPrice } from '../utils/marketPrecision'
import { formatMoney, formatSignedMoney } from '../utils/money'
import { useI18n } from '../i18n/index.jsx'
import FaqSummary from './FaqSummary'
import MilestoneShareModal from './MilestoneShareModal'
import PlanCompletionBanner from './PlanCompletionBanner'
import VaBenchmarkCard from './VaBenchmarkCard'


function formatShares(value) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return '0'

  return numeric.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  })
}

function formatPercent(value) {
  if (value === null || value === undefined || value === '') {
    return '--'
  }

  const numeric = Number(value)
  if (!Number.isFinite(numeric)) {
    return '--'
  }
  return `${numeric >= 0 ? '+' : ''}${numeric.toFixed(2)}%`
}

function getProfitLabel(value) {
  return (Number(value) || 0) >= 0 ? '盈利' : '亏损'
}

function getProgressToneClass(ratio) {
  if (ratio < 0.55) return 'bg-accent'
  if (ratio < 0.85) return 'bg-warning'
  return 'bg-negative'
}

function getGapToneClass(value) {
  if (value === null || value === undefined) return 'allocation-gap-neutral'
  if (value >= 0.75) return 'allocation-gap-accent'
  if (value <= -0.75) return 'allocation-gap-warning'
  return 'allocation-gap-neutral'
}

function MetricCard({ label, value, detail, tone = 'text-white', className = '' }) {
  return (
    <article className={`subtle-panel dashboard-metric-card p-3 sm:p-4 lg:p-5 ${className}`.trim()}>
      <div className="dashboard-metric-inner min-w-0">
        <p className="mini-kicker">{label}</p>
        <p className={`mt-2 sm:mt-3.5 data-value dashboard-tile-value ${tone}`}>{value}</p>
        {detail ? <p className="dashboard-metric-detail mt-1.5 text-[11px] leading-4 text-muted-foreground sm:mt-2 sm:text-xs">{detail}</p> : null}
      </div>
    </article>
  )
}

function getXirrDisplay(xirrResult, t) {
  if (xirrResult.status === 'ok') {
    return {
      value: formatPercent(xirrResult.annualizedPct),
      detail: t('按实际现金流日期年化。'),
      tone: xirrResult.rate >= 0 ? 'text-positive' : 'text-negative',
    }
  }
  if (xirrResult.status === 'insufficient_period') {
    return {
      value: '—',
      detail: t('满 30 天且至少 2 期后显示。'),
      tone: 'text-muted-foreground',
    }
  }
  if (xirrResult.status === 'incomplete_valuation') {
    return {
      value: '—',
      detail: t('估值不完整，暂不计算。'),
      tone: 'text-muted-foreground',
    }
  }
  if (xirrResult.status === 'out_of_range' || xirrResult.status === 'unconverged') {
    return {
      value: '—',
      detail: t('现金流波动过大，暂不展示。'),
      tone: 'text-muted-foreground',
    }
  }
  return {
    value: '—',
    detail: t('暂无可用现金流。'),
    tone: 'text-muted-foreground',
  }
}

export default function Dashboard({
  plan,
  records,
  onNavigate,
  onLoadDemo,
  onStartNewRound,
  asOfDate: providedAsOfDate,
}) {
  const { t, language } = useI18n()
  const localDate = useLocalDate()
  const asOfDate = providedAsOfDate || localDate || getLocalDate()
  const {snapshots,holdings,portfolio,refresh:refreshMarketQuotes,requestSummary} = useMarketSnapshot({plan,records,asOfDate})
  const currentPlanId = plan?.id || ''
  const [shareModalState, setShareModalState] = useState({ open: false, mode: 'milestone', planId: '' })
  const [icsFeedbackState, setIcsFeedbackState] = useState({ planId: '', message: '' })
  const isShareModalOpen = shareModalState.open && shareModalState.planId === currentPlanId
  const icsFeedback = icsFeedbackState.planId === currentPlanId ? icsFeedbackState.message : ''

  if (!plan) {
    return (
      <section className="section-shell">
        <div className="empty-state text-textSoft">
          <p className="label">{t('总览')}</p>
          <h2 className="empty-state-title">{t('还没有计划')}</h2>
          <p className="body-copy mx-auto mt-3 max-w-xl">{t('先去设置页创建你的第一份定投计划，总览页会在这里呈现资产表现和预算状态。')}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={() => onNavigate('settings')} className="control-button-primary">
              {t('创建第一份计划')}
            </button>
            {onLoadDemo ? (
              <button type="button" onClick={onLoadDemo} className="control-button">
                <Sparkles size={15} aria-hidden="true" />
                {t('加载示例组合体验')}
              </button>
            ) : null}
          </div>
        </div>
        <FaqSummary onNavigate={onNavigate} showCreate />
      </section>
    )
  }

  const isOpenEnded = plan.budgetMode === 'open-ended'
  const planRecords = records
    .filter((record) => record.planId === plan.id)
    .slice()
    .sort((left, right) => left.periodIndex - right.periodIndex)

  if (!planRecords.length) {
    return (
      <section className="section-shell">
        <div className="empty-state">
          <p className="label">{t('总览')}</p>
          <h2 className="empty-state-title">{t('还没有操作记录')}</h2>
          <p className="body-copy mx-auto mt-3 max-w-2xl">
            {t('创建好计划后，前往“本期操作”录入第一期价格与买入股数，总览页会在这里呈现趋势、仓位和预算检查。')}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('operation')}
            className="control-button-primary mt-6"
          >
            {t('去完成第一期定投')}
          </button>
        </div>
        <FaqSummary onNavigate={onNavigate} />
      </section>
    )
  }

  const latestRecord = planRecords[planRecords.length - 1]
  const contributionState = getContributionState({ plan, records, today: asOfDate })
  const strategyLabel = plan.strategy === 'VA' ? t('VA 定投') : t('DCA 定投')
  const frequencyLabel = plan.frequency === 'biweekly' ? t('双周') : t('每月')
  const latestPeriodAmount = Number(latestRecord.totalActualAmount) || 0
  const latestPriceMap = Object.fromEntries(Object.entries(snapshots).map(([ticker,snapshot])=>[ticker,snapshot.reliable?snapshot.price:null]))
  const quoteDisplayState = getQuoteDisplayState(requestSummary)
  const marketValue = portfolio.marketValue
  const valuationComplete = marketValue !== null
  const { costBasis, hasKnownCost } = calculatePortfolioCostBasis(plan.assets.map(asset=>{const holding=holdings[canonicalTicker(asset.ticker)];return holding?.reliable?{...asset,currentShares:holding.shares,initialShares:holding.initialShares,initialAverageCost:holding.initialAverageCost}:asset}), planRecords)
  const floatingProfit = hasKnownCost && valuationComplete ? marketValue - costBasis : null
  const floatingProfitPct = hasKnownCost && valuationComplete && costBasis > 0 ? (floatingProfit / costBasis) * 100 : null
  const xirrResult = calculatePlanXirr({
    plan,
    records: planRecords,
    marketValue,
    valuationComplete,
    asOfDate,
    holdings,
    snapshots,
  })
  const xirrDisplay = getXirrDisplay(xirrResult, t)
  const vaBenchmark = calculateVaVsDcaBenchmark({
    plan,
    records: planRecords,
    snapshots,
    asOfDate,
  })
  const totalInvested = Number(latestRecord.cumulativeInvested) || 0
  const totalBudget = Number(plan.totalBudget) || 0
  const deployableBudget = getDeployableBudget(plan)
  const remainingBudget = Math.max(0, getRemainingDeployableBudget(plan, totalInvested))
  const reserveFloor = Math.max(0, totalBudget - deployableBudget)
  const progressRatio = deployableBudget > 0 ? Math.min(totalInvested / deployableBudget, 1) : 0
  const completionState = getPlanCompletionState(plan, planRecords)
  const totalPeriods = completionState.totalPeriods
  const completedPeriods = completionState.completedPeriods
  const nextPeriodNumber = completedPeriods + 1
  const nextContributionDate = contributionState.nextDate
    ? formatScheduleDate(contributionState.nextDate, language)
    : t(completionState.isEndedEarly
      ? '计划已结项'
      : contributionState.status === 'completed'
        ? '计划已完成'
        : contributionState.status === 'limited'
          ? '已达到记录上限'
          : '日期未知，请检查最近记录')
  let consecutivePeriods = 0
  for (let index = planRecords.length - 1; index >= 0; index -= 1) {
    const record = planRecords[index]
    const newerRecord = planRecords[index + 1]

    if (record.tag === 'paused') break
    if (newerRecord && newerRecord.periodIndex - record.periodIndex !== 1) break

    consecutivePeriods += 1
  }

  const currentWeightData = plan.assets.map((asset) => {
    const price = latestPriceMap[canonicalTicker(asset.ticker)]
    const holding = holdings[canonicalTicker(asset.ticker)]
    const value = holding?.reliable && (holding.shares===0 || price>0) ? holding.shares * (price||0) : null
    const actualWeight = valuationComplete && marketValue > 0 ? Number(((value / marketValue) * 100).toFixed(2)) : null
    const targetWeight = Number(((Number(asset.weight) || 0) * 100).toFixed(2))

    return {
      name: asset.ticker,
      shares: holding?.reliable ? holding.shares : null,
      actualWeight,
      targetWeight,
      price,
      value,
      weightGap: actualWeight===null?null:Number((actualWeight - targetWeight).toFixed(2)),
    }
  })

  const largestWeightGap = currentWeightData.reduce(
    (largest, asset) => Math.max(largest, Math.abs(asset.weightGap)),
    0,
  )
  const allocationHealthText = !valuationComplete ? t('价格或持仓口径不完整，暂不判断仓位偏离。') : largestWeightGap > 5
    ? t('最大偏离 {gap}%，建议复核。', { gap: largestWeightGap.toFixed(2) })
    : t('没有超过 ±5% 的显著偏离。')

  const metrics = [
    {
      label: t('当前总市值'),
      value: valuationComplete ? formatMoney(marketValue, plan) : '--',
      detail: valuationComplete ? t('参考估值，非实时。') : t('估值不完整：{count} 个持仓资产缺少可靠价格或持仓口径。',{count:portfolio.missingCount}),
      tone: 'text-white',
    },
    {
      label: t('浮动盈亏'),
      value: hasKnownCost && valuationComplete ? formatSignedMoney(floatingProfit, plan) : '--',
      detail: !valuationComplete ? t('估值不完整，暂不显示盈亏。') : hasKnownCost ? `${t(getProfitLabel(floatingProfit))} ${formatPercent(floatingProfitPct)}。` : t('请补充已有持仓成本。'),
      tone: hasKnownCost ? floatingProfit >= 0 ? 'text-positive' : 'text-negative' : 'text-muted-foreground',
    },
    {
      label: t('年化收益率 (XIRR)'),
      value: xirrDisplay.value,
      detail: xirrDisplay.detail,
      tone: xirrDisplay.tone,
      className: 'dashboard-metric-card-xirr',
    },
    {
      label: t('执行进度'),
      value: isOpenEnded ? t('第 {period} 期', { period: completedPeriods }) : `${completedPeriods}/${totalPeriods} ${t('期')}`,
      tone: 'text-white',
      className: 'dashboard-metric-card-wide',
    },
    {
      label: isOpenEnded ? t('最近投入') : t('剩余可投'),
      value: isOpenEnded ? formatMoney(latestPeriodAmount, plan) : formatMoney(remainingBudget, plan),
      detail: isOpenEnded ? null : t('保留底仓 {amount}。', { amount: formatMoney(reserveFloor, plan) }),
      tone: 'text-white',
      className: 'dashboard-metric-card-wide',
    },
  ]

  const isPlanCompleted = completionState.isCompleted || contributionState.status === 'completed'
  const reportCardData = buildReportCardData({
    plan,
    records: planRecords,
    marketValue,
    valuationComplete,
    costBasis,
    hasKnownCost,
    xirrResult,
    vaBenchmark,
    contributionState,
    asOfDate,
  })

  const handleExportCalendar = () => {
    const result = downloadPlanCalendarIcs({
      plan,
      records: planRecords,
      today: asOfDate,
      nextDate: contributionState.nextDate,
      language,
    })
    if (result?.ok) {
      setIcsFeedbackState({ planId: currentPlanId, message: t('已导出日历 (.ics)') })
    }
  }

  return (
    <section className="section-shell">
      {isPlanCompleted ? (
        <PlanCompletionBanner
          isEndedEarly={completionState.isEndedEarly}
          isOpenEnded={completionState.isOpenEnded}
          completedPeriods={completedPeriods}
          totalPeriods={totalPeriods}
          onOpenReportCard={() => setShareModalState({ open: true, mode: 'completion', planId: currentPlanId })}
          onStartNewRound={onStartNewRound ? () => onStartNewRound(plan) : undefined}
        />
      ) : null}

      <header className="card dashboard-overview-card p-5">
        <div className="dashboard-overview-layout">
          <div className="dashboard-overview-main">
            <div className="dashboard-overview-heading">
              <div className="min-w-0">
                <p className="label">{t('总览')}</p>
                <h2 className="mt-3 text-[1.55rem] font-semibold tracking-[-0.035em] text-white">{plan.name || t('当前计划')}</h2>
                <p className="body-copy mt-2">{strategyLabel} · {frequencyLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalState({ open: true, mode: isPlanCompleted ? 'completion' : 'milestone', planId: currentPlanId })}
                className="control-button dashboard-report-trigger shrink-0"
              >
                <Share2 size={14} aria-hidden="true" />
                <span>{t('生成战报卡片')}</span>
              </button>
            </div>

            <div role="region" aria-label={t('组合估值')} className="dashboard-snapshot-grid mt-5">
              {metrics.map((metric) => (
                <MetricCard
                  key={metric.label}
                  label={metric.label}
                  value={metric.value}
                  detail={metric.detail}
                  tone={metric.tone}
                  className={metric.className}
                />
              ))}
            </div>
            {portfolio.mixed?<p className="mt-3 text-sm text-warning">{t('使用混合来源或不同时间的价格。')}</p>:null}
            {!valuationComplete?<p className="mt-2 text-sm text-muted-foreground">{t('参考估值，非实时。')}</p>:null}
          </div>

          <aside className="dashboard-action-summary subtle-panel p-4">
            <div>
              <div className="min-w-0">

                <h3 className="text-[1.05rem] font-semibold tracking-[-0.02em] text-white">{t('下一步操作')}</h3>
              </div>
            </div>

            <div className="dashboard-action-facts">
              <div className="subtle-row">
                <span>{t('下一期')}</span>
                <span className="data-subtle">
                  {completionState.isEndedEarly
                    ? t('已结项')
                    : isPlanCompleted
                      ? t('已完成')
                      : t('第 {period} 期', { period: nextPeriodNumber })}
                </span>
              </div>
              <div className="subtle-row">
                <span>{t('预计日期')}</span>
                <span className="data-subtle">{nextContributionDate}</span>
              </div>
              {contributionState.status === 'overdue' ? <p className="mt-3 text-sm text-warning">{t('下一期已逾期，请核对是否尚未记录。')}</p> : null}
            </div>

            {contributionState.status !== 'completed' && contributionState.status !== 'limited' ? (
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => onNavigate('operation')} className="control-button-primary dashboard-action-button w-full">
                  {t('进入本期操作')} <ArrowRight size={16} />
                </button>
                {contributionState.nextDate ? (
                  <button
                    type="button"
                    onClick={handleExportCalendar}
                    className="control-button dashboard-calendar-button w-full"
                  >
                    <CalendarPlus size={15} aria-hidden="true" />
                    <span>{icsFeedback || t('加入日历 (.ics)')}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </aside>
        </div>
      </header>

      <article className="chart-card dashboard-execution-status min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>

            <h3 className="text-[1.05rem] font-semibold tracking-[-0.02em] text-white">{t('计划状态')}</h3>
          </div>
        </div>
        <div className="dashboard-execution-body mt-5">
          <div>
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="data-value text-2xl">{isOpenEnded ? `${completedPeriods} ${t('期')}` : `${completedPeriods} / ${totalPeriods} ${t('期')}`}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t('已完成期数')}</p>
              </div>
              {!isOpenEnded ? (
                <div className="text-right">
                  <p className="data-value text-xl">{Math.round(progressRatio * 100)}%</p>
                  <p className="mt-1 text-xs text-muted-foreground">{t('预算推进')}</p>
                </div>
              ) : null}
            </div>
            {!isOpenEnded ? (
              <div className="mt-3 h-2 rounded-md bg-white/[0.05]">
                <div className={`h-2 rounded-md ${getProgressToneClass(progressRatio)}`} style={{ width: `${Math.min(progressRatio * 100, 100)}%` }} />
              </div>
            ) : null}
          </div>
          <div className="dashboard-execution-continuity subtle-panel p-3">
            <p className="data-value text-sm">
              {consecutivePeriods > 0
                ? t('已连续执行 {periods} 期', { periods: consecutivePeriods })
                : latestRecord.tag === 'paused'
                  ? t('最近一期已暂停')
                  : t('当前暂无连续执行')}
            </p>
          </div>
        </div>
      </article>

      <VaBenchmarkCard benchmark={vaBenchmark} plan={plan} />

      <article className="chart-card min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>

            <h3 className="text-[1.05rem] font-semibold tracking-[-0.02em] text-white">{t('仓位诊断')}</h3>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className={quoteDisplayState.tone === 'fresh' ? 'text-positive' : quoteDisplayState.tone === 'stale' ? 'text-warning' : 'text-muted-foreground'}>
              {t(quoteDisplayState.text,{success:requestSummary.succeeded,total:requestSummary.total})}
            </span>
            <button
              type="button"
              onClick={() => refreshMarketQuotes()}
              className="control-button h-8 min-h-8 w-8 shrink-0 p-0"
              aria-label={t('刷新市场报价')}
              title={t('刷新市场报价')}
              disabled={requestSummary.loading}
            >
              <RefreshCcw size={14} className={requestSummary.loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
        <div className="dashboard-allocation-table mt-5">
          <div className="dashboard-allocation-table-head">
            <span>{t('标的')}</span>
            <span>{t('持仓股数')}</span>
            <span>{t('当前 / 目标')}</span>
            <span>{t('偏离')}</span>
            <span className="text-right">{t('市值')}</span>
          </div>
          <div className="dashboard-allocation-table-body">
            {currentWeightData.map((asset) => (
              <div key={asset.name} className="dashboard-allocation-table-row">
                <div className="allocation-cell-asset min-w-0">
                  <span className="data-value text-sm font-semibold">{asset.name}</span>
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                    {t('价格')} {asset.price > 0 ? formatPrice(asset.price, plan) : '--'}
                  </span>
                  <PriceProvenance snapshot={snapshots[canonicalTicker(asset.name)]} holding={holdings[canonicalTicker(asset.name)]} compact />
                </div>
                <div className="allocation-cell-shares">
                  <span className="allocation-mobile-label">{t('持仓股数')}</span>
                  <span className="data-subtle">{asset.shares === null ? '--' : formatShares(asset.shares)} {t('股')}</span>
                </div>
                <div className="allocation-cell-weight">
                  <span className="allocation-mobile-label">{t('当前 / 目标')}</span>
                  <span className="data-subtle">{asset.actualWeight === null ? '--' : `${asset.actualWeight}%`} / {asset.targetWeight}%</span>
                </div>
                <div className="allocation-cell-gap">
                  <span className="allocation-mobile-label">{t('偏离')}</span>
                  <span className={`allocation-gap-badge ${getGapToneClass(asset.weightGap)}`}>
                    {asset.weightGap === null ? '--' : `${asset.weightGap >= 0 ? '+' : ''}${asset.weightGap}%`}
                  </span>
                </div>
                <div className="allocation-cell-value">
                  <span className="allocation-mobile-label">{t('市值')}</span>
                  <span className="data-subtle allocation-value-text">{asset.value === null ? '--' : formatMoney(asset.value, plan)}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="dashboard-allocation-table-footer">
            <span>{allocationHealthText}</span>
          </div>
        </div>
        </article>
      <FaqSummary onNavigate={onNavigate} />
      {isShareModalOpen ? (
        <MilestoneShareModal
          isOpen
          mode={shareModalState.mode}
          plan={plan}
          reportData={reportCardData}
          asOfDate={asOfDate}
          onClose={() => setShareModalState((current) => ({ ...current, open: false }))}
          onStartNewRound={onStartNewRound}
        />
      ) : null}
    </section>
  )
}
