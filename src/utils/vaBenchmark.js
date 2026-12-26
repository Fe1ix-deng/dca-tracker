import { parseCalendarDate, parseExecutionDate } from './executionDate'
import { canonicalTicker } from './planConstraints'
import { adjustAssetForSplit, getSplitFactor, normalizeSplitEvents } from './stockSplits'
import { inspectValuationBasis, resolveHistoricalValuation } from './valuation'

const ZERO_EPSILON = 1e-9
const TIE_AMOUNT_EPSILON = 0.005
const TIE_PCT_EPSILON = 0.005

function getAssetAmount(asset) {
  if (asset?.actualAmount !== undefined && asset?.actualAmount !== null && asset?.actualAmount !== '') {
    return Number(asset.actualAmount)
  }
  const shares = Number(asset?.actualShares)
  const price = Number(asset?.price)
  if (!Number.isFinite(shares) || !Number.isFinite(price)) {
    return Number.NaN
  }
  return shares * price
}

function getRecordNetAmount(record) {
  if (Array.isArray(record?.assets) && record.assets.length > 0) {
    let sum = 0
    for (const asset of record.assets) {
      const amount = getAssetAmount(asset)
      if (!Number.isFinite(amount)) return Number.NaN
      sum += amount
    }
    return sum
  }

  if (record?.totalActualAmount !== undefined && record?.totalActualAmount !== null && record?.totalActualAmount !== '') {
    return Number(record.totalActualAmount)
  }

  return 0
}

function isLiveQuoteSource(source) {
  return source === 'auto' || source === 'manual'
}

export function calculateVaVsDcaBenchmark({
  plan,
  records = [],
  snapshots = null,
  asOfDate,
}) {
  if (!plan || plan.strategy !== 'VA') {
    return {
      applicable: false,
      status: 'not_va',
    }
  }

  if (!parseCalendarDate(asOfDate)) {
    return {
      applicable: true,
      status: 'unreliable_basis',
    }
  }

  const planAssets = Array.isArray(plan.assets) ? plan.assets : []
  const planRecords = (Array.isArray(records) ? records : [])
    .filter((record) => record?.planId === plan.id)
    .slice()
    .sort((left, right) => {
      const periodDiff = (Number(left.periodIndex) || 0) - (Number(right.periodIndex) || 0)
      if (periodDiff !== 0) return periodDiff
      return String(left.date || '').localeCompare(String(right.date || ''))
    })

  const executedPeriods = []
  let skippedPausedCount = 0

  for (const record of planRecords) {
    const execDate = parseExecutionDate(record?.date)
    if (!execDate || execDate > asOfDate) {
      return {
        applicable: true,
        status: 'unreliable_basis',
      }
    }

    const netAmount = getRecordNetAmount(record)
    if (!Number.isFinite(netAmount)) {
      return {
        applicable: true,
        status: 'unreliable_basis',
      }
    }

    if (record.tag === 'paused' && Math.abs(netAmount) < ZERO_EPSILON) {
      skippedPausedCount += 1
      continue
    }

    executedPeriods.push({
      record,
      date: execDate,
      netAmount,
    })
  }

  if (executedPeriods.length < 2) {
    return {
      applicable: false,
      status: 'insufficient_periods',
      periodCount: executedPeriods.length,
      skippedPausedCount,
    }
  }

  const weightedAssets = planAssets
    .map((asset) => ({
      ticker: canonicalTicker(asset?.ticker),
      weight: Number(asset?.weight) || 0,
    }))
    .filter((asset) => asset.ticker && asset.weight > ZERO_EPSILON)

  const totalWeight = weightedAssets.reduce((sum, asset) => sum + asset.weight, 0)
  if (!weightedAssets.length || !(totalWeight > ZERO_EPSILON)) {
    return {
      applicable: true,
      status: 'not_applicable',
      periodCount: executedPeriods.length,
      skippedPausedCount,
    }
  }

  const normalizedWeightedAssets = weightedAssets.map((asset) => ({
    ticker: asset.ticker,
    weight: asset.weight / totalWeight,
  }))

  const allTickers = new Set(normalizedWeightedAssets.map((asset) => asset.ticker))
  for (const period of executedPeriods) {
    for (const entry of period.record.assets || []) {
      const ticker = canonicalTicker(entry?.ticker)
      if (ticker) allTickers.add(ticker)
    }
  }

  for (const ticker of allTickers) {
    if (!inspectValuationBasis(plan, ticker, asOfDate).reliable) {
      return {
        applicable: true,
        status: 'unreliable_basis',
        periodCount: executedPeriods.length,
        skippedPausedCount,
      }
    }
  }

  const splitEvents = normalizeSplitEvents(plan.splitEvents)
  const vaSharesByTicker = new Map()
  const vaInvestedByTicker = new Map()
  let totalInvested = 0

  for (const period of executedPeriods) {
    totalInvested += period.netAmount

    for (const entry of period.record.assets || []) {
      const ticker = canonicalTicker(entry?.ticker)
      if (!ticker) continue

      const rawShares = Number(entry?.actualShares) || 0
      const rawAmount = getAssetAmount(entry)
      const factor = getSplitFactor(ticker, period.date, splitEvents, asOfDate)
      const adjusted = adjustAssetForSplit({ price: entry?.price, actualShares: rawShares }, factor)

      vaSharesByTicker.set(ticker, (vaSharesByTicker.get(ticker) || 0) + adjusted.adjustedShares)
      vaInvestedByTicker.set(ticker, (vaInvestedByTicker.get(ticker) || 0) + (Number.isFinite(rawAmount) ? rawAmount : 0))
    }
  }

  if (!(totalInvested > ZERO_EPSILON)) {
    return {
      applicable: true,
      status: 'not_applicable',
      periodCount: executedPeriods.length,
      skippedPausedCount,
      totalInvested,
    }
  }

  const installmentPerPeriod = totalInvested / executedPeriods.length
  const dcaSharesByTicker = new Map()
  const dcaInvestedByTicker = new Map()

  for (const period of executedPeriods) {
    const assetLookup = new Map(
      (period.record.assets || [])
        .map((entry) => [canonicalTicker(entry?.ticker), entry])
        .filter(([ticker]) => Boolean(ticker)),
    )

    for (const weighted of normalizedWeightedAssets) {
      const entry = assetLookup.get(weighted.ticker)
      const rawPrice = Number(entry?.price)
      if (!Number.isFinite(rawPrice) || !(rawPrice > 0)) {
        return {
          applicable: true,
          status: 'incomplete_history_prices',
          periodCount: executedPeriods.length,
          skippedPausedCount,
          totalInvested,
        }
      }

      const factor = getSplitFactor(weighted.ticker, period.date, splitEvents, asOfDate)
      if (!Number.isFinite(factor) || !(factor > 0)) {
        return {
          applicable: true,
          status: 'unreliable_basis',
          periodCount: executedPeriods.length,
          skippedPausedCount,
        }
      }

      const allocation = installmentPerPeriod * weighted.weight
      const adjustedShares = (allocation / rawPrice) * factor

      dcaSharesByTicker.set(weighted.ticker, (dcaSharesByTicker.get(weighted.ticker) || 0) + adjustedShares)
      dcaInvestedByTicker.set(weighted.ticker, (dcaInvestedByTicker.get(weighted.ticker) || 0) + allocation)
    }
  }

  const usedTickers = new Set([
    ...normalizedWeightedAssets.map((asset) => asset.ticker),
    ...[...vaSharesByTicker.entries()]
      .filter(([, shares]) => Math.abs(shares) > ZERO_EPSILON)
      .map(([ticker]) => ticker),
  ])

  let vaMarketValue = 0
  let dcaMarketValue = 0
  let hasLiveQuote = false
  let hasHistoricalQuote = false
  const assetBreakdown = []

  for (const ticker of usedTickers) {
    const providedSnapshot = snapshots ? snapshots[ticker] : null
    const snapshot = providedSnapshot || resolveHistoricalValuation({ plan, records, ticker, asOfDate })

    if (!snapshot?.reliable || !Number.isFinite(Number(snapshot.price)) || !(Number(snapshot.price) > 0)) {
      return {
        applicable: true,
        status: 'incomplete_valuation',
        periodCount: executedPeriods.length,
        skippedPausedCount,
        totalInvested,
      }
    }

    const currentPrice = Number(snapshot.price)
    if (isLiveQuoteSource(snapshot.source)) {
      hasLiveQuote = true
    } else {
      hasHistoricalQuote = true
    }

    const vaShares = vaSharesByTicker.get(ticker) || 0
    const dcaShares = dcaSharesByTicker.get(ticker) || 0
    const vaInvested = vaInvestedByTicker.get(ticker) || 0
    const dcaInvested = dcaInvestedByTicker.get(ticker) || 0
    const vaAssetValue = vaShares * currentPrice
    const dcaAssetValue = dcaShares * currentPrice
    const vaAvgCost = vaShares > ZERO_EPSILON ? vaInvested / vaShares : null
    const dcaAvgCost = dcaShares > ZERO_EPSILON ? dcaInvested / dcaShares : null
    const costDiffPct =
      vaAvgCost !== null && dcaAvgCost !== null && dcaAvgCost > ZERO_EPSILON
        ? ((vaAvgCost - dcaAvgCost) / dcaAvgCost) * 100
        : null

    vaMarketValue += vaAssetValue
    dcaMarketValue += dcaAssetValue

    assetBreakdown.push({
      ticker,
      weight: normalizedWeightedAssets.find((item) => item.ticker === ticker)?.weight || 0,
      currentPrice,
      priceSource: snapshot.source,
      vaShares: Number(vaShares.toFixed(8)),
      dcaShares: Number(dcaShares.toFixed(8)),
      vaAvgCost,
      dcaAvgCost,
      costDiffPct,
      vaMarketValue: vaAssetValue,
      dcaMarketValue: dcaAssetValue,
    })
  }

  const vaProfit = vaMarketValue - totalInvested
  const dcaProfit = dcaMarketValue - totalInvested
  const vaReturnPct = (vaProfit / totalInvested) * 100
  const dcaReturnPct = (dcaProfit / totalInvested) * 100
  const excessReturnPct = vaReturnPct - dcaReturnPct
  const excessAmount = vaMarketValue - dcaMarketValue
  const portfolioCostChangePct =
    vaMarketValue > ZERO_EPSILON && dcaMarketValue > ZERO_EPSILON
      ? (dcaMarketValue / vaMarketValue - 1) * 100
      : null

  const outcome =
    Math.abs(excessAmount) < TIE_AMOUNT_EPSILON && Math.abs(excessReturnPct) < TIE_PCT_EPSILON
      ? 'tie'
      : excessAmount > 0
        ? 'outperform'
        : 'underperform'

  const priceSourceKind =
    hasLiveQuote && hasHistoricalQuote ? 'mixed' : hasLiveQuote ? 'live' : 'historical'

  return {
    applicable: true,
    status: 'ok',
    periodCount: executedPeriods.length,
    skippedPausedCount,
    totalInvested,
    installmentPerPeriod,
    va: {
      marketValue: vaMarketValue,
      profit: vaProfit,
      returnPct: vaReturnPct,
    },
    dca: {
      marketValue: dcaMarketValue,
      profit: dcaProfit,
      returnPct: dcaReturnPct,
    },
    excessReturnPct,
    excessAmount,
    portfolioCostChangePct,
    outcome,
    usesLatestQuote: hasLiveQuote,
    priceSourceKind,
    assets: assetBreakdown,
  }
}
