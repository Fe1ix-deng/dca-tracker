import { getLocalDate } from './executionDate'
import { rebuildPlanState } from './rebuildPlanState'

export const DEMO_PLAN_ID = 'demo-va-us-core-v1'

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function parseDateParts(value) {
  const match = String(value || '').trim().slice(0, 10).match(DATE_PATTERN)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null
  }
  return { year, month, day }
}

function formatDateParts({ year, month, day }) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function shiftDateDays(dateStr, deltaDays) {
  const parts = parseDateParts(dateStr) || { year: 2026, month: 12, day: 1 }
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day))
  date.setUTCDate(date.getUTCDate() + deltaDays)
  return formatDateParts({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  })
}

/**
 * Generates a realistic 3-asset US VA demo portfolio spanning >120 days (5 monthly periods)
 * with realistic market dip & rebound prices so XIRR, position drift, VA vs DCA benchmark,
 * and report card preview all work immediately out of the box.
 */
export function createDemoDataset({ asOfDate = getLocalDate(), language = 'zh-CN' } = {}) {
  const anchorDate = parseDateParts(asOfDate) ? asOfDate : '2026-12-26'
  const isEnglish = language === 'en-US'

  // 5 monthly-spaced execution dates spanning 120+ days, all strictly <= anchorDate
  const periodOffsets = [-135, -105, -75, -45, -15]
  const periodDates = periodOffsets.map((offset) => shiftDateDays(anchorDate, offset))
  const createdAt = `${periodDates[0]}T09:30:00.000Z`

  // Market trajectory: realistic broad-ETF pullback in periods 2-3 (VA buys more),
  // recovery in period 4, mild new high in period 5 (VA trims buys) -> realistic ~15-22% XIRR
  // with clear VA outperformance over equal-amount DCA.
  const priceSchedule = [
    { VOO: 500, QQQ: 460, SCHD: 80 },
    { VOO: 484, QQQ: 440, SCHD: 78.2 },
    { VOO: 468, QQQ: 422, SCHD: 76.5 },
    { VOO: 490, QQQ: 448, SCHD: 79 },
    { VOO: 502, QQQ: 464, SCHD: 80.2 },
  ]

  // Realistic VA-guided execution shares across the 5 periods
  const shareSchedule = [
    { VOO: 1.35, QQQ: 0.9, SCHD: 3.35 },
    { VOO: 1.75, QQQ: 1.25, SCHD: 4 },
    { VOO: 2.3, QQQ: 1.8, SCHD: 4.9 },
    { VOO: 1.05, QQQ: 0.6, SCHD: 2.4 },
    { VOO: 0.55, QQQ: 0.2, SCHD: 1.35 },
  ]

  const notesZh = [
    '按计划启动首期建仓，保持核心指数配置。',
    '市场回调，VA 策略自动放大加仓力度。',
    '波动延续，按纪律在低位补充更多份额。',
    '净值企稳回升，本期小幅跟投即可达标。',
    '组合明显走强，VA 提示缩减买入控制追高。',
  ]
  const notesEn = [
    'Initial allocation executed per VA schedule.',
    'Market pullback; VA increased contribution size.',
    'Continued dip; accumulated more shares at lower cost.',
    'Portfolio rebounded; smaller top-up needed to hit target.',
    'Strong rally; VA trimmed buys to avoid chasing highs.',
  ]

  const basePlan = {
    id: DEMO_PLAN_ID,
    isDemo: true,
    name: isEnglish ? 'US Core ETF Demo (VA)' : '美股核心 ETF 示例组合（VA）',
    strategy: 'VA',
    market: 'US',
    budgetMode: 'fixed',
    totalBudget: 20000,
    reserveRatio: 0.2,
    totalPeriods: 12,
    periodicTarget: 0,
    currentPeriod: periodDates.length,
    frequency: 'monthly',
    targetAnnualReturn: 0.12,
    createdAt,
    splitEvents: [],
    assets: [
      {
        ticker: 'VOO',
        name: 'Vanguard S&P 500 ETF',
        weight: 0.5,
        currentShares: 0,
        initialShares: 0,
        initialSharesOriginal: 0,
        initialAverageCost: 0,
        initialAverageCostOriginal: 0,
      },
      {
        ticker: 'QQQ',
        name: 'Invesco QQQ Trust',
        weight: 0.3,
        currentShares: 0,
        initialShares: 0,
        initialSharesOriginal: 0,
        initialAverageCost: 0,
        initialAverageCostOriginal: 0,
      },
      {
        ticker: 'SCHD',
        name: 'Schwab US Dividend Equity',
        weight: 0.2,
        currentShares: 0,
        initialShares: 0,
        initialSharesOriginal: 0,
        initialAverageCost: 0,
        initialAverageCostOriginal: 0,
      },
    ],
  }

  const rawRecords = periodDates.map((date, periodIndex) => {
    const prices = priceSchedule[periodIndex]
    const shares = shareSchedule[periodIndex]
    const assets = basePlan.assets.map((asset) => {
      const price = prices[asset.ticker]
      const actualShares = shares[asset.ticker]
      const actualAmount = Number((actualShares * price).toFixed(2))
      return {
        ticker: asset.ticker,
        price,
        priceSource: 'manual',
        actualShares,
        actualAmount,
      }
    })
    const totalActualAmount = Number(
      assets.reduce((sum, item) => sum + item.actualAmount, 0).toFixed(2),
    )

    return {
      id: `demo-record-${periodIndex + 1}`,
      planId: DEMO_PLAN_ID,
      periodIndex,
      date,
      tag: 'normal',
      note: (isEnglish ? notesEn : notesZh)[periodIndex],
      assets,
      totalActualAmount,
    }
  })

  const { nextPlan, nextRecords } = rebuildPlanState(basePlan, rawRecords, rawRecords, { asOfDate: anchorDate })
  return {
    plan: { ...nextPlan, isDemo: true },
    plans: [{ ...nextPlan, isDemo: true }],
    activePlanId: DEMO_PLAN_ID,
    records: nextRecords,
  }
}

export function isDemoPlan(plan) {
  return Boolean(plan && plan.isDemo === true)
}

export function hasDemoPlans(plans) {
  return Array.isArray(plans) && plans.some((plan) => isDemoPlan(plan))
}

export function stripDemoData({ plans = [], records = [], activePlanId = null } = {}) {
  const safePlans = Array.isArray(plans) ? plans : []
  const safeRecords = Array.isArray(records) ? records : []
  const demoIds = new Set(safePlans.filter((plan) => isDemoPlan(plan)).map((plan) => plan.id))
  const nextPlans = safePlans.filter((plan) => !demoIds.has(plan.id))
  const nextRecords = safeRecords.filter((record) => !demoIds.has(record.planId))
  const nextActivePlanId = nextPlans.some((plan) => plan.id === activePlanId)
    ? activePlanId
    : nextPlans[0]?.id || null
  const nextPlan = nextPlans.find((plan) => plan.id === nextActivePlanId) || null

  return {
    plans: nextPlans,
    records: nextRecords,
    activePlanId: nextActivePlanId,
    plan: nextPlan,
  }
}
