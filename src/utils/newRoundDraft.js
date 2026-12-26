import { createUuid } from './ids'

function buildNextRoundName(name, language = 'zh-CN') {
  const trimmed = String(name || '').trim()
  const isEnglish = language === 'en-US'

  if (!trimmed) {
    return isEnglish ? 'New Round Plan' : '新一轮定投计划'
  }

  const zhRoundMatch = trimmed.match(/^(.*?)[（(]第\s*(\d+)\s*轮[）)]$/)
  if (zhRoundMatch) {
    const base = zhRoundMatch[1].trim()
    const nextNum = Number(zhRoundMatch[2]) + 1
    return `${base}（第 ${nextNum} 轮）`
  }

  const enRoundMatch = trimmed.match(/^(.*?)\s*\(Round\s*(\d+)\)$/i)
  if (enRoundMatch) {
    const base = enRoundMatch[1].trim()
    const nextNum = Number(enRoundMatch[2]) + 1
    return `${base} (Round ${nextNum})`
  }

  return isEnglish ? `${trimmed} (Round 2)` : `${trimmed}（第 2 轮）`
}

/**
 * Creates a brand-new plan draft inheriting market, strategy, frequency, budget shape,
 * and target asset weights from a completed plan without mutating or overwriting the original.
 */
export function createNewRoundDraft(sourcePlan, { language = 'zh-CN' } = {}) {
  if (!sourcePlan || typeof sourcePlan !== 'object') {
    return null
  }

  const assets = (Array.isArray(sourcePlan.assets) ? sourcePlan.assets : []).map((asset) => ({
    ticker: asset.ticker,
    name: asset.name || asset.ticker,
    weight: Number(asset.weight) || 0,
    currentShares: '',
    initialShares: 0,
    initialSharesOriginal: 0,
    initialAverageCost: '',
    initialAverageCostOriginal: 0,
  }))

  return {
    id: createUuid(),
    name: buildNextRoundName(sourcePlan.name, language),
    strategy: sourcePlan.strategy === 'DCA' ? 'DCA' : 'VA',
    market: sourcePlan.market === 'CN' ? 'CN' : 'US',
    budgetMode: sourcePlan.budgetMode === 'open-ended' ? 'open-ended' : 'fixed',
    totalBudget: Number(sourcePlan.totalBudget) || 50000,
    reserveRatio: sourcePlan.budgetMode === 'open-ended' ? 0 : (Number(sourcePlan.reserveRatio) || 0),
    totalPeriods: Math.max(1, Number(sourcePlan.totalPeriods) || 12),
    periodicTarget: Number(sourcePlan.periodicTarget) || 1000,
    currentPeriod: 0,
    frequency: sourcePlan.frequency === 'biweekly' ? 'biweekly' : 'monthly',
    targetAnnualReturn: sourcePlan.strategy === 'VA' ? (Number(sourcePlan.targetAnnualReturn) || 0) : 0,
    assets,
    splitEvents: [],
    createdAt: '',
  }
}
