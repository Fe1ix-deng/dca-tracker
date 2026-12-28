import { getBudgetLimitedShares, getRemainingDeployableBudget } from './budget'
import { getPeriodicAmount, getSuggestedShares as getDcaSuggestedShares } from './dcaCalc'
import { getCreatedLocalDate, getLocalDate, parseExecutionDate } from './executionDate'
import { roundPrice } from './marketPrecision'
import { roundToTwo } from './money'
import { canonicalTicker } from './planConstraints'
import { sanitizePlanCompletionFields } from './planCompletion'
import { adjustAssetForSplit, adjustHoldingForSplit, getSplitFactor, getSplitFactorBetween, normalizeSplitEvents } from './stockSplits'
import { calcAllTargets, getRequiredInvestment, getSuggestedShares as getVaSuggestedShares, getTrackedShares } from './vaCalc'
import { inspectValuationBasis, resolveHolding } from './valuation'

function normalizeRecordAssets(record) {
  const assets = Array.isArray(record?.assets) ? record.assets : []
  const nextAssets = assets.map((asset) => {
    const price = asset.price
    const actualShares = Number(asset.actualShares) || 0
    return {
      ...asset,
      price,
      actualShares,
      actualAmount: asset.actualAmount ?? roundToTwo(actualShares * price),
    }
  })

  return {
    ...record,
    assets: nextAssets,
    totalActualAmount: record.totalActualAmount ?? roundToTwo(nextAssets.reduce((sum, asset) => sum + (Number(asset.actualAmount) || 0), 0)),
  }
}

function getRecordedSharesMap(records, planId) {
  const sharesMap = new Map()
  const safeRecords = Array.isArray(records) ? records : []

  safeRecords
    .filter((record) => record.planId === planId)
    .forEach((record) => {
      const assets = Array.isArray(record.assets) ? record.assets : []

      assets.forEach((asset) => {
        const ticker = canonicalTicker(asset.ticker)
        if (!ticker) return
        sharesMap.set(ticker, Number(((sharesMap.get(ticker) || 0) + (Number(asset.actualShares) || 0)).toFixed(8)))
      })
    })

  return sharesMap
}

function getInitialSharesMap(plan, sourceRecords) {
  const recordedSharesMap = getRecordedSharesMap(sourceRecords, plan.id)

  return new Map(plan.assets.map((asset) => {
    const currentShares = Number(asset.currentShares) || 0
    const recordedShares = Number(recordedSharesMap.get(canonicalTicker(asset.ticker))) || 0
    const hasOriginalInitialShares = asset.initialSharesOriginal !== undefined && asset.initialSharesOriginal !== null && asset.initialSharesOriginal !== ''
    const hasInitialShares = asset.initialShares !== undefined && asset.initialShares !== null && asset.initialShares !== ''
    const fallbackInitialShares = hasOriginalInitialShares
      ? Number(asset.initialSharesOriginal) || 0
      : hasInitialShares
        ? Number(asset.initialShares) || 0
        : recordedShares > 0
          ? currentShares - recordedShares
          : currentShares
    const initialShares = Math.max(0, fallbackInitialShares)

    return [canonicalTicker(asset.ticker), Number(initialShares.toFixed(8))]
  }))
}

export function rebuildPlanState(plan, records, sourceRecords = records, { asOfDate = getLocalDate() } = {}) {
  if (!plan) {
    return {
      nextPlan: null,
      nextRecords: Array.isArray(records) ? records : [],
    }
  }

  if (plan.assets.some(asset => !inspectValuationBasis(plan, asset.ticker, asOfDate).reliable) || records.some(record => record.planId === plan.id && (!parseExecutionDate(record.date) || parseExecutionDate(record.date) > asOfDate))) return { nextPlan: plan, nextRecords: records }

  const targetMatrix = calcAllTargets(plan)
  const splitEvents = normalizeSplitEvents(plan.splitEvents)
  const planBasisDate = getCreatedLocalDate(plan.createdAt)
  const planRecords = (Array.isArray(records) ? records : [])
    .filter((record) => record.planId === plan.id)
    .slice()
    .sort((left, right) => left.periodIndex - right.periodIndex)

  const otherRecords = (Array.isArray(records) ? records : []).filter((record) => record.planId !== plan.id)
  const initialSharesMap = getInitialSharesMap(plan, sourceRecords)
  const initialAverageCostMap = new Map(plan.assets.map((asset) => {
    const factor = getSplitFactor(asset.ticker, planBasisDate, splitEvents, asOfDate)
    const originalCost = asset.initialAverageCostOriginal !== undefined
      ? roundPrice(asset.initialAverageCostOriginal, plan)
      : roundPrice(asset.initialAverageCost, plan)
    return [canonicalTicker(asset.ticker), adjustHoldingForSplit(initialSharesMap.get(canonicalTicker(asset.ticker)) || 0, originalCost, factor)]
  }))
  if (plan.assets.some(asset => !resolveHolding({ plan, records: sourceRecords, ticker: asset.ticker, asOfDate }).reliable)) return { nextPlan: plan, nextRecords: records }
  const assetSharesMap = new Map(plan.assets.map((asset) => [canonicalTicker(asset.ticker), initialSharesMap.get(canonicalTicker(asset.ticker)) || 0]))
  let holdingBasisDate = planBasisDate || parseExecutionDate(planRecords[0]?.date)
  let cumulativeInvested = 0

  const rebuiltPlanRecords = planRecords.map((record, index) => {
    const normalizedRecord = normalizeRecordAssets(record)
    const recordDate = parseExecutionDate(record.date)

    plan.assets.forEach((planAsset) => {
      const ticker = canonicalTicker(planAsset.ticker)
      const factorToRecord = getSplitFactorBetween(ticker, holdingBasisDate, recordDate, splitEvents)
      assetSharesMap.set(ticker, Number(((Number(assetSharesMap.get(ticker)) || 0) * factorToRecord).toFixed(8)))
    })
    holdingBasisDate = recordDate || holdingBasisDate

    let suggestedBudgetReserved = 0
    const nextAssets = normalizedRecord.assets.map((asset) => {
      const planAssetIndex = plan.assets.findIndex((item) => canonicalTicker(item.ticker) === canonicalTicker(asset.ticker))
      const planAsset = plan.assets[planAssetIndex]
      const previousShares = Number(assetSharesMap.get(canonicalTicker(asset.ticker))) || 0
      const price = roundPrice(asset.price, plan)
      const initialShares = Number(initialSharesMap.get(canonicalTicker(asset.ticker))) || 0
      const initialSharesAtRecord = Number((initialShares * getSplitFactorBetween(asset.ticker, planBasisDate, recordDate, splitEvents)).toFixed(8))
      const trackedShares = plan.strategy === 'VA'
        ? getTrackedShares(previousShares, initialSharesAtRecord)
        : previousShares
      const currentValueBefore = roundToTwo(trackedShares * price)
      const totalCurrentValueBefore = roundToTwo(previousShares * price)
      const targetValue = plan.strategy === 'VA'
        ? roundToTwo(Number(targetMatrix?.[index]?.[planAssetIndex] || 0))
        : roundToTwo(getPeriodicAmount(plan, planAsset?.weight))
      const requiredAmount = plan.strategy === 'VA'
        ? getRequiredInvestment(currentValueBefore, targetValue)
        : roundToTwo(getPeriodicAmount(plan, planAsset?.weight))
      const rawSuggestedShares = plan.strategy === 'VA'
        ? getVaSuggestedShares(requiredAmount, price)
        : getDcaSuggestedShares(requiredAmount, price)
      const suggestedShares = getBudgetLimitedShares(
        rawSuggestedShares,
        price,
        plan,
        cumulativeInvested + suggestedBudgetReserved,
      )
      suggestedBudgetReserved = roundToTwo(suggestedBudgetReserved + suggestedShares * price)
      const actualShares = Number(asset.actualShares) || 0
      const actualAmount = asset.actualAmount ?? roundToTwo(actualShares * price)
      const splitFactor = getSplitFactor(asset.ticker, recordDate, splitEvents, asOfDate)
      const adjustedAsset = adjustAssetForSplit({ ...asset, actualAmount }, splitFactor)
      const adjustedPrice = roundPrice(adjustedAsset.adjustedPrice, plan)
      const adjustedActualAmount = actualAmount
      const nextShares = Number((previousShares + actualShares).toFixed(8))

      assetSharesMap.set(canonicalTicker(asset.ticker), nextShares)

      return {
        ...asset,
        price: asset.price,
        totalCurrentValueBefore,
        trackedShares,
        currentValueBefore,
        targetValue,
        requiredAmount,
        suggestedShares,
        actualShares,
        actualAmount,
        adjustedShares: adjustedAsset.adjustedShares,
        adjustedPrice,
        adjustedActualAmount,
        splitFactor,
      }
    })

    const totalActualAmount = record.totalActualAmount ?? roundToTwo(nextAssets.reduce((sum, asset) => sum + (Number(asset.actualAmount) || 0), 0))
    cumulativeInvested = roundToTwo(cumulativeInvested + totalActualAmount)
    const remainingBudget = Math.max(0, getRemainingDeployableBudget(plan, cumulativeInvested))

    return {
      ...normalizedRecord,
      periodIndex: index,
      assets: nextAssets,
      totalActualAmount,
      cumulativeInvested,
      remainingBudget,
    }
  })

  const nextPlan = sanitizePlanCompletionFields({
    ...plan,
    currentPeriod: rebuiltPlanRecords.length,
    assets: plan.assets.map((asset) => ({
      ...asset,
      initialSharesOriginal: Number((initialSharesMap.get(canonicalTicker(asset.ticker)) || 0).toFixed(8)),
      initialShares: initialAverageCostMap.get(canonicalTicker(asset.ticker))?.shares || 0,
      initialAverageCostOriginal: roundPrice(asset.initialAverageCostOriginal ?? asset.initialAverageCost, plan),
      initialAverageCost: roundPrice(initialAverageCostMap.get(canonicalTicker(asset.ticker))?.averageCost || 0, plan),
      currentShares: resolveHolding({ plan: { ...plan, assets: plan.assets.map(a => ({ ...a, initialSharesOriginal: initialSharesMap.get(canonicalTicker(a.ticker)) })) }, records, ticker: asset.ticker, asOfDate }).shares ?? asset.currentShares,
    })),
  }, rebuiltPlanRecords.length)

  const nextRecords = [...otherRecords, ...rebuiltPlanRecords].sort((left, right) => {
    if (left.planId === right.planId) {
      return right.periodIndex - left.periodIndex
    }
    return right.date.localeCompare(left.date)
  })

  return {
    nextPlan,
    nextRecords,
  }
}

export function stateNeedsRebuild(plan, records, options) {
  const { nextPlan, nextRecords } = rebuildPlanState(plan, records, records, options)
  return JSON.stringify(nextPlan) !== JSON.stringify(plan) || JSON.stringify(nextRecords) !== JSON.stringify(records)
}

export function rebuildStateAfterRecordDeletion(plan, records, recordId) {
  const remainingRecords = (Array.isArray(records) ? records : []).filter((record) => record.id !== recordId)
  return rebuildPlanState(plan, remainingRecords, records)
}

export function rebuildStateAfterRecordEdit(plan, records, updatedRecord) {
  const nextRecords = (Array.isArray(records) ? records : []).map((record) =>
    record.id === updatedRecord.id ? { ...record, ...updatedRecord } : record,
  )
  return rebuildPlanState(plan, nextRecords, records)
}
