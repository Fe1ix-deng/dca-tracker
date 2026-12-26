import { parseCalendarDate, parseExecutionDate } from './executionDate'
import { canonicalTicker } from './planConstraints'

const MS_PER_DAY = 86_400_000
const DAYS_PER_YEAR = 365
const ZERO_EPSILON = 1e-9

export const XIRR_MIN_DAYS = 30
export const XIRR_MIN_FLOWS = 2
export const XIRR_MIN_RATE = -0.9999
export const XIRR_MAX_RATE = 10

const BRACKET_GRID = [
  -0.9999, -0.999, -0.995, -0.99, -0.95, -0.9, -0.8, -0.7, -0.6, -0.5,
  -0.4, -0.3, -0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75,
  1, 1.5, 2, 3, 5, 7.5, 10,
]

function dateToDayNumber(value) {
  const normalized = parseExecutionDate(value)
  if (!normalized) return null
  const [year, month, day] = normalized.split('-').map(Number)
  return Math.round(Date.UTC(year, month - 1, day) / MS_PER_DAY)
}

function evaluateNpv(flows, rate) {
  const base = 1 + rate
  if (!(base > 0)) return Number.NaN

  let sum = 0
  for (const flow of flows) {
    const discount = Math.pow(base, flow.years)
    if (!Number.isFinite(discount) || discount === 0) return Number.NaN
    sum += flow.amount / discount
  }
  return sum
}

function evaluateDerivative(flows, rate) {
  const base = 1 + rate
  if (!(base > 0)) return Number.NaN

  let sum = 0
  for (const flow of flows) {
    if (flow.years === 0) continue
    const discount = Math.pow(base, flow.years + 1)
    if (!Number.isFinite(discount) || discount === 0) return Number.NaN
    sum -= (flow.years * flow.amount) / discount
  }
  return sum
}

function estimateInitialGuess(flows) {
  let totalOut = 0
  let totalIn = 0
  let weightedOutYears = 0
  let weightedInYears = 0

  for (const flow of flows) {
    if (flow.amount < 0) {
      const magnitude = -flow.amount
      totalOut += magnitude
      weightedOutYears += magnitude * flow.years
    } else if (flow.amount > 0) {
      totalIn += flow.amount
      weightedInYears += flow.amount * flow.years
    }
  }

  if (!(totalOut > 0) || !(totalIn > 0)) return 0.1

  const avgDuration = Math.max(0.1, weightedInYears / totalIn - weightedOutYears / totalOut)
  const rough = Math.pow(totalIn / totalOut, 1 / avgDuration) - 1
  if (!Number.isFinite(rough)) return 0.1
  return Math.max(-0.9, Math.min(5, rough))
}

function solveWithNewton(flows, initialGuess, { minRate, maxRate, tolerance, scale, maxIterations }) {
  let rate = initialGuess

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const f = evaluateNpv(flows, rate)
    if (!Number.isFinite(f)) return null

    if (Math.abs(f) <= tolerance * scale) {
      return rate >= minRate && rate <= maxRate ? rate : null
    }

    const df = evaluateDerivative(flows, rate)
    if (!Number.isFinite(df) || Math.abs(df) < 1e-12) return null

    let nextRate = rate - f / df
    if (!Number.isFinite(nextRate)) return null

    if (nextRate <= -0.99999) {
      nextRate = (rate - 0.99999) / 2
    } else if (nextRate > maxRate * 4) {
      nextRate = (rate + maxRate * 4) / 2
    }

    if (Math.abs(nextRate - rate) <= 1e-10) {
      const residual = evaluateNpv(flows, nextRate)
      if (Number.isFinite(residual) && Math.abs(residual) <= tolerance * 100 * scale) {
        return nextRate >= minRate && nextRate <= maxRate ? nextRate : null
      }
      return null
    }

    rate = nextRate
  }

  return null
}

function solveWithBisection(flows, { minRate, maxRate, tolerance, scale }) {
  const points = [minRate, ...BRACKET_GRID.filter((value) => value > minRate && value < maxRate), maxRate]
  const brackets = []

  let prevRate = points[0]
  let prevValue = evaluateNpv(flows, prevRate)

  for (let index = 1; index < points.length; index += 1) {
    const nextRate = points[index]
    const nextValue = evaluateNpv(flows, nextRate)

    if (Number.isFinite(prevValue) && Math.abs(prevValue) <= tolerance * scale) {
      return prevRate
    }
    if (Number.isFinite(nextValue) && Math.abs(nextValue) <= tolerance * scale) {
      return nextRate
    }
    if (Number.isFinite(prevValue) && Number.isFinite(nextValue) && prevValue * nextValue < 0) {
      brackets.push([prevRate, nextRate, prevValue, nextValue])
    }

    prevRate = nextRate
    prevValue = nextValue
  }

  if (!brackets.length) return null

  brackets.sort((left, right) => {
    const leftDist = Math.abs((left[0] + left[1]) / 2)
    const rightDist = Math.abs((right[0] + right[1]) / 2)
    return leftDist - rightDist
  })

  let [low, high, fLow] = brackets[0]

  for (let iteration = 0; iteration < 120; iteration += 1) {
    const mid = (low + high) / 2
    const fMid = evaluateNpv(flows, mid)
    if (!Number.isFinite(fMid)) return null

    if (Math.abs(fMid) <= tolerance * scale || high - low <= 1e-11) {
      return Math.abs(fMid) <= 1e-4 * scale ? mid : null
    }

    if (fLow * fMid <= 0) {
      high = mid
    } else {
      low = mid
      fLow = fMid
    }
  }

  const finalRate = (low + high) / 2
  const finalResidual = evaluateNpv(flows, finalRate)
  return Number.isFinite(finalResidual) && Math.abs(finalResidual) <= 1e-4 * scale ? finalRate : null
}

export function calculateXirr(cashFlows, options = {}) {
  const minDays = Number.isFinite(options.minDays) ? options.minDays : XIRR_MIN_DAYS
  const minRate = Number.isFinite(options.minRate) ? options.minRate : XIRR_MIN_RATE
  const maxRate = Number.isFinite(options.maxRate) ? options.maxRate : XIRR_MAX_RATE
  const maxIterations = Number.isFinite(options.maxIterations) ? options.maxIterations : 100
  const tolerance = Number.isFinite(options.tolerance) ? options.tolerance : 1e-7

  if (!Array.isArray(cashFlows) || cashFlows.length < 2) {
    return { status: 'not_applicable', rate: null, annualizedPct: null, spanDays: 0 }
  }

  const parsed = []
  for (const item of cashFlows) {
    const day = dateToDayNumber(item?.date)
    const amount = Number(item?.amount)
    if (day === null || !Number.isFinite(amount)) {
      return { status: 'not_applicable', rate: null, annualizedPct: null, spanDays: 0 }
    }
    if (Math.abs(amount) < ZERO_EPSILON) continue
    parsed.push({ day, amount })
  }

  if (parsed.length < 2) {
    return { status: 'not_applicable', rate: null, annualizedPct: null, spanDays: 0 }
  }

  const hasPositive = parsed.some((flow) => flow.amount > 0)
  const hasNegative = parsed.some((flow) => flow.amount < 0)
  if (!hasPositive || !hasNegative) {
    return { status: 'not_applicable', rate: null, annualizedPct: null, spanDays: 0 }
  }

  let minDay = parsed[0].day
  let maxDay = parsed[0].day
  for (const flow of parsed) {
    if (flow.day < minDay) minDay = flow.day
    if (flow.day > maxDay) maxDay = flow.day
  }

  const spanDays = maxDay - minDay
  if (spanDays < minDays) {
    return { status: 'insufficient_period', rate: null, annualizedPct: null, spanDays }
  }

  const mergedByDay = new Map()
  for (const flow of parsed) {
    mergedByDay.set(flow.day, (mergedByDay.get(flow.day) || 0) + flow.amount)
  }

  const normalizedFlows = [...mergedByDay.entries()]
    .map(([day, amount]) => ({
      day,
      years: (day - minDay) / DAYS_PER_YEAR,
      amount,
    }))
    .filter((flow) => Math.abs(flow.amount) >= ZERO_EPSILON)
    .sort((left, right) => left.day - right.day)

  const mergedHasPositive = normalizedFlows.some((flow) => flow.amount > 0)
  const mergedHasNegative = normalizedFlows.some((flow) => flow.amount < 0)
  if (!mergedHasPositive || !mergedHasNegative) {
    return { status: 'out_of_range', rate: null, annualizedPct: null, spanDays }
  }

  const scale = Math.max(
    1,
    normalizedFlows.reduce((sum, flow) => sum + Math.abs(flow.amount), 0),
  )

  const smartGuess = estimateInitialGuess(normalizedFlows)
  const guesses = [smartGuess, 0.1, 0, -0.2, 0.5, -0.5, 1, 2]

  let solvedRate = null
  for (const guess of guesses) {
    const candidate = solveWithNewton(normalizedFlows, guess, {
      minRate,
      maxRate,
      tolerance,
      scale,
      maxIterations,
    })
    if (candidate !== null) {
      solvedRate = candidate
      break
    }
  }

  if (solvedRate === null) {
    solvedRate = solveWithBisection(normalizedFlows, {
      minRate,
      maxRate,
      tolerance,
      scale,
    })
  }

  if (solvedRate === null || !Number.isFinite(solvedRate) || solvedRate < minRate || solvedRate > maxRate) {
    const npvAtMin = evaluateNpv(normalizedFlows, minRate)
    const npvAtMax = evaluateNpv(normalizedFlows, maxRate)
    const isOutOfRange =
      (Number.isFinite(npvAtMax) && npvAtMax > 0) ||
      (Number.isFinite(npvAtMin) && npvAtMin < 0)
    return {
      status: isOutOfRange ? 'out_of_range' : 'unconverged',
      rate: null,
      annualizedPct: null,
      spanDays,
    }
  }

  return {
    status: 'ok',
    rate: solvedRate,
    annualizedPct: solvedRate * 100,
    spanDays,
  }
}

function getRecordActualAmount(record) {
  if (record?.totalActualAmount !== undefined && record?.totalActualAmount !== null && record?.totalActualAmount !== '') {
    return Number(record.totalActualAmount)
  }

  if (!Array.isArray(record?.assets)) return Number.NaN

  let total = 0
  for (const asset of record.assets) {
    const rawAmount = asset?.actualAmount
    if (rawAmount !== undefined && rawAmount !== null && rawAmount !== '') {
      const numeric = Number(rawAmount)
      if (!Number.isFinite(numeric)) return Number.NaN
      total += numeric
    } else {
      const shares = Number(asset?.actualShares)
      const price = Number(asset?.price)
      if (!Number.isFinite(shares) || !Number.isFinite(price)) return Number.NaN
      total += shares * price
    }
  }
  return total
}

function resolveTerminalValue({ plan, marketValue, holdings, snapshots }) {
  if (!holdings || !snapshots || !Array.isArray(plan?.assets)) {
    return { reliable: true, value: Number(marketValue) }
  }

  const hasInitialHoldings = plan.assets.some((asset) => {
    const holding = holdings[canonicalTicker(asset.ticker)]
    const initialShares = holding?.reliable
      ? Number(holding.initialShares) || 0
      : Number(asset.initialShares ?? asset.initialSharesOriginal) || 0
    return initialShares > ZERO_EPSILON
  })

  if (!hasInitialHoldings) {
    return { reliable: true, value: Number(marketValue) }
  }

  let inPlanValue = 0
  for (const asset of plan.assets) {
    const ticker = canonicalTicker(asset.ticker)
    const holding = holdings[ticker]
    const snapshot = snapshots[ticker]
    if (!holding?.reliable) {
      return { reliable: false, value: null }
    }
    const trackedShares = Math.max(0, (Number(holding.shares) || 0) - (Number(holding.initialShares) || 0))
    if (trackedShares <= ZERO_EPSILON) continue
    if (!snapshot?.reliable || !(Number(snapshot.price) > 0)) {
      return { reliable: false, value: null }
    }
    inPlanValue += trackedShares * Number(snapshot.price)
  }

  return { reliable: true, value: inPlanValue }
}

export function calculatePlanXirr({
  plan,
  records = [],
  marketValue = null,
  valuationComplete = true,
  asOfDate,
  holdings = null,
  snapshots = null,
  minDays = XIRR_MIN_DAYS,
  minFlows = XIRR_MIN_FLOWS,
}) {
  if (!plan || !parseCalendarDate(asOfDate)) {
    return {
      status: 'not_applicable',
      rate: null,
      annualizedPct: null,
      historyFlowCount: 0,
      spanDays: 0,
      terminalValue: null,
    }
  }

  if (!valuationComplete || marketValue === null || !Number.isFinite(Number(marketValue))) {
    return {
      status: 'incomplete_valuation',
      rate: null,
      annualizedPct: null,
      historyFlowCount: 0,
      spanDays: 0,
      terminalValue: null,
    }
  }

  if (Number(marketValue) <= ZERO_EPSILON) {
    return {
      status: 'not_applicable',
      rate: null,
      annualizedPct: null,
      historyFlowCount: 0,
      spanDays: 0,
      terminalValue: Number(marketValue),
    }
  }

  const asOfDay = dateToDayNumber(asOfDate)
  const planRecords = (Array.isArray(records) ? records : [])
    .filter((record) => record?.planId === plan.id)
    .slice()
    .sort((left, right) => (Number(left.periodIndex) || 0) - (Number(right.periodIndex) || 0))

  const historyFlows = []
  let earliestDay = null

  for (const record of planRecords) {
    const execDate = parseExecutionDate(record?.date)
    const execDay = dateToDayNumber(execDate)
    if (!execDate || execDay === null || execDay > asOfDay) {
      return {
        status: 'not_applicable',
        rate: null,
        annualizedPct: null,
        historyFlowCount: historyFlows.length,
        spanDays: 0,
        terminalValue: null,
      }
    }

    const actualAmount = getRecordActualAmount(record)
    if (!Number.isFinite(actualAmount)) {
      return {
        status: 'not_applicable',
        rate: null,
        annualizedPct: null,
        historyFlowCount: historyFlows.length,
        spanDays: 0,
        terminalValue: null,
      }
    }

    if (Math.abs(actualAmount) < ZERO_EPSILON) {
      continue
    }

    if (earliestDay === null || execDay < earliestDay) {
      earliestDay = execDay
    }

    historyFlows.push({
      date: execDate,
      amount: -actualAmount,
    })
  }

  const spanDays = earliestDay === null ? 0 : asOfDay - earliestDay
  if (historyFlows.length < minFlows || spanDays < minDays) {
    return {
      status: 'insufficient_period',
      rate: null,
      annualizedPct: null,
      historyFlowCount: historyFlows.length,
      spanDays,
      terminalValue: null,
    }
  }

  const terminal = resolveTerminalValue({ plan, marketValue, holdings, snapshots })
  if (!terminal.reliable) {
    return {
      status: 'incomplete_valuation',
      rate: null,
      annualizedPct: null,
      historyFlowCount: historyFlows.length,
      spanDays,
      terminalValue: null,
    }
  }

  const terminalValue = terminal.value
  if (!Number.isFinite(terminalValue) || terminalValue <= ZERO_EPSILON) {
    return {
      status: 'not_applicable',
      rate: null,
      annualizedPct: null,
      historyFlowCount: historyFlows.length,
      spanDays,
      terminalValue,
    }
  }

  const solved = calculateXirr(
    [...historyFlows, { date: asOfDate, amount: terminalValue }],
    { minDays },
  )

  return {
    ...solved,
    historyFlowCount: historyFlows.length,
    terminalValue,
  }
}
