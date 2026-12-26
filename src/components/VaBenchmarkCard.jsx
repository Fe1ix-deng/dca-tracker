import { useI18n } from '../i18n/index.jsx'
import { formatMoney, formatSignedMoney } from '../utils/money'

function formatSignedPercent(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '—'
  }
  const numeric = Number(value)
  return `${numeric >= 0 ? '+' : ''}${numeric.toFixed(2)}%`
}

function formatExcessPoints(value, t) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '—'
  }
  const numeric = Number(value)
  const signed = `${numeric >= 0 ? '+' : ''}${numeric.toFixed(2)}`
  return t('{value} 个百分点', { value: signed })
}

function getOutcomeBadge(outcome) {
  if (outcome === 'outperform') {
    return { label: 'VA 跑赢', toneClass: 'va-benchmark-badge-positive', textTone: 'text-positive' }
  }
  if (outcome === 'underperform') {
    return { label: 'VA 暂落后', toneClass: 'va-benchmark-badge-negative', textTone: 'text-negative' }
  }
  return { label: '两者持平', toneClass: 'va-benchmark-badge-neutral', textTone: 'text-white' }
}

function getSourceNote(priceSourceKind) {
  if (priceSourceKind === 'live') return '含最新参考价估算'
  if (priceSourceKind === 'mixed') return '含混合来源参考价估算'
  return '基于历史记录价估算'
}

export default function VaBenchmarkCard({ benchmark, plan }) {
  const { t } = useI18n()

  if (!benchmark || !benchmark.applicable) {
    return null
  }

  if (benchmark.status !== 'ok') {
    return (
      <article className="chart-card va-benchmark-card min-w-0" aria-label={t('VA 与等额 DCA 对照')}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[1.05rem] font-semibold tracking-[-0.02em] text-white">
            {t('VA vs 等额 DCA 对照')}
          </h3>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {t('当前估值或历史成交价不完整，暂不生成 VA 与等额 DCA 对照。')}
        </p>
      </article>
    )
  }

  const outcome = getOutcomeBadge(benchmark.outcome)
  const sourceNote = t(getSourceNote(benchmark.priceSourceKind))
  const costSummary =
    benchmark.portfolioCostChangePct !== null && Number.isFinite(benchmark.portfolioCostChangePct)
      ? t('综合成本 {change}', { change: formatSignedPercent(benchmark.portfolioCostChangePct) })
      : null

  return (
    <article className="chart-card va-benchmark-card min-w-0" aria-label={t('VA 与等额 DCA 对照')}>
      <div className="va-benchmark-header">
        <h3 className="text-[1.05rem] font-semibold tracking-[-0.02em] text-white">
          {t('VA vs 等额 DCA 对照')}
        </h3>
        <div className="va-benchmark-meta">
          <span className={`va-benchmark-badge ${outcome.toneClass}`}>
            {t(outcome.label)}
          </span>
          <span className="text-xs text-muted-foreground">{sourceNote}</span>
        </div>
      </div>

      <div className="va-benchmark-grid mt-4">
        <div className="subtle-panel va-benchmark-tile p-3 sm:p-3.5">
          <p className="mini-kicker">{t('当前 VA 策略')}</p>
          <p className={`mt-2 data-value va-benchmark-value ${benchmark.va.returnPct >= 0 ? 'text-positive' : 'text-negative'}`}>
            {formatSignedPercent(benchmark.va.returnPct)}
          </p>
          <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground sm:text-xs">
            {t('市值 {amount}', { amount: formatMoney(benchmark.va.marketValue, plan) })}
          </p>
        </div>

        <div className="subtle-panel va-benchmark-tile p-3 sm:p-3.5">
          <p className="mini-kicker">{t('同期等额 DCA 模拟')}</p>
          <p className={`mt-2 data-value va-benchmark-value ${benchmark.dca.returnPct >= 0 ? 'text-positive' : 'text-negative'}`}>
            {formatSignedPercent(benchmark.dca.returnPct)}
          </p>
          <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground sm:text-xs">
            {t('模拟市值 {amount}', { amount: formatMoney(benchmark.dca.marketValue, plan) })}
          </p>
        </div>

        <div className="subtle-panel va-benchmark-tile va-benchmark-tile-excess p-3 sm:p-3.5">
          <div className="va-benchmark-excess-inner min-w-0">
            <p className="mini-kicker">{t('超额表现')}</p>
            <p className={`mt-2 data-value va-benchmark-value ${outcome.textTone}`}>
              {formatExcessPoints(benchmark.excessReturnPct, t)}
            </p>
            <p className="va-benchmark-excess-detail mt-1.5 text-[11px] leading-4 text-muted-foreground sm:text-xs">
              {formatSignedMoney(benchmark.excessAmount, plan)}
              {costSummary ? ` · ${costSummary}` : ''}
            </p>
          </div>
        </div>
      </div>

      <p className="va-benchmark-footer mt-3 text-[11px] leading-4 text-muted-foreground sm:text-xs">
        {t('假设将累计投入按期等额买入同标的测算（共 {periods} 期，每期 {installment}）。', {
          periods: benchmark.periodCount,
          installment: formatMoney(benchmark.installmentPerPeriod, plan),
        })}
        {benchmark.skippedPausedCount > 0
          ? ` ${t('已排除 {count} 个暂停期。', { count: benchmark.skippedPausedCount })}`
          : ''}
      </p>
    </article>
  )
}
