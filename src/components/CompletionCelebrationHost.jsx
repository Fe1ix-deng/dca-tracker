import { useMarketSnapshot } from '../hooks/useMarketSnapshot'
import { getContributionState } from '../utils/contributionSchedule'
import { getLocalDate } from '../utils/executionDate'
import { canonicalTicker } from '../utils/planConstraints'
import { calculatePortfolioCostBasis } from '../utils/portfolioCost'
import { buildReportCardData } from '../utils/reportCardCanvas'
import { calculateVaVsDcaBenchmark } from '../utils/vaBenchmark'
import { calculatePlanXirr } from '../utils/xirr'
import MilestoneShareModal from './MilestoneShareModal'

export default function CompletionCelebrationHost({
  plan,
  records,
  asOfDate,
  onClose,
  onStartNewRound,
}) {
  const effectiveDate = asOfDate || getLocalDate()
  const { snapshots, holdings, portfolio } = useMarketSnapshot({
    plan,
    records,
    asOfDate: effectiveDate,
  })

  if (!plan) return null

  const planRecords = (Array.isArray(records) ? records : [])
    .filter((record) => record.planId === plan.id)
    .slice()
    .sort((left, right) => left.periodIndex - right.periodIndex)

  const marketValue = portfolio.marketValue
  const valuationComplete = marketValue !== null
  const { costBasis, hasKnownCost } = calculatePortfolioCostBasis(
    plan.assets.map((asset) => {
      const holding = holdings[canonicalTicker(asset.ticker)]
      return holding?.reliable
        ? {
          ...asset,
          currentShares: holding.shares,
          initialShares: holding.initialShares,
          initialAverageCost: holding.initialAverageCost,
        }
        : asset
    }),
    planRecords,
  )

  const xirrResult = calculatePlanXirr({
    plan,
    records: planRecords,
    marketValue,
    valuationComplete,
    asOfDate: effectiveDate,
    holdings,
    snapshots,
  })

  const vaBenchmark = calculateVaVsDcaBenchmark({
    plan,
    records: planRecords,
    snapshots,
    asOfDate: effectiveDate,
  })

  const contributionState = getContributionState({
    plan,
    records,
    today: effectiveDate,
  })

  const reportData = buildReportCardData({
    plan,
    records: planRecords,
    marketValue,
    valuationComplete,
    costBasis,
    hasKnownCost,
    xirrResult,
    vaBenchmark,
    contributionState,
    asOfDate: effectiveDate,
  })

  return (
    <MilestoneShareModal
      isOpen
      mode="completion"
      plan={plan}
      reportData={reportData}
      asOfDate={effectiveDate}
      onClose={onClose}
      onStartNewRound={onStartNewRound}
    />
  )
}
