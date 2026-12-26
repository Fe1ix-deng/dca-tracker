import { describe, expect, it } from 'vitest'
import { calculatePlanXirr, calculateXirr } from './xirr'

describe('calculateXirr', () => {
  it('solves periodic investments with known exact annual rate', () => {
    const trueRate = 0.12
    const terminal =
      1000 * Math.pow(1 + trueRate, 365 / 365) +
      1000 * Math.pow(1 + trueRate, 183 / 365)

    const result = calculateXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2025-07-02', amount: -1000 },
      { date: '2026-01-01', amount: terminal },
    ])

    expect(result.status).toBe('ok')
    expect(result.rate).toBeCloseTo(trueRate, 5)
    expect(result.annualizedPct).toBeCloseTo(12, 3)
    expect(result.spanDays).toBe(365)
  })

  it('handles irregular execution dates accurately', () => {
    const trueRate = 0.185
    const terminal =
      1200 * Math.pow(1 + trueRate, 400 / 365) +
      800 * Math.pow(1 + trueRate, 317 / 365) +
      1500 * Math.pow(1 + trueRate, 112 / 365)

    const result = calculateXirr([
      { date: '2025-01-10', amount: -1200 },
      { date: '2025-04-03', amount: -800 },
      { date: '2025-10-25', amount: -1500 },
      { date: '2026-02-14', amount: terminal },
    ])

    expect(result.status).toBe('ok')
    expect(result.rate).toBeCloseTo(trueRate, 5)
  })

  it('computes negative annualized returns cleanly for losing portfolios', () => {
    const trueRate = -0.25
    const terminal =
      1000 * Math.pow(1 + trueRate, 365 / 365) +
      1000 * Math.pow(1 + trueRate, 183 / 365)

    const result = calculateXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2025-07-02', amount: -1000 },
      { date: '2026-01-01', amount: terminal },
    ])

    expect(result.status).toBe('ok')
    expect(result.rate).toBeCloseTo(-0.25, 5)
    expect(result.annualizedPct).toBeCloseTo(-25, 3)
  })

  it('supports intermediate sell/withdrawal positive cash flows', () => {
    const trueRate = 0.15
    const terminal =
      2000 * Math.pow(1 + trueRate, 365 / 365) -
      600 * Math.pow(1 + trueRate, 200 / 365) +
      500 * Math.pow(1 + trueRate, 90 / 365)

    const result = calculateXirr([
      { date: '2025-01-01', amount: -2000 },
      { date: '2025-06-15', amount: 600 },
      { date: '2025-10-03', amount: -500 },
      { date: '2026-01-01', amount: terminal },
    ])

    expect(result.status).toBe('ok')
    expect(result.rate).toBeCloseTo(trueRate, 5)
  })

  it('returns insufficient_period when total duration is under 30 days', () => {
    const result = calculateXirr([
      { date: '2026-01-01', amount: -1000 },
      { date: '2026-01-15', amount: -1000 },
      { date: '2026-01-30', amount: 2100 },
    ])

    expect(result.status).toBe('insufficient_period')
    expect(result.rate).toBeNull()
    expect(result.annualizedPct).toBeNull()
    expect(result.spanDays).toBe(29)

    const exactThirty = calculateXirr([
      { date: '2026-01-01', amount: -1000 },
      { date: '2026-01-16', amount: -1000 },
      { date: '2026-01-31', amount: 2020 },
    ])
    expect(exactThirty.status).toBe('ok')
    expect(exactThirty.spanDays).toBe(30)
    expect(exactThirty.rate).toBeGreaterThan(0)
  })

  it('degrades gracefully when rate exceeds reasonable astronomical bounds', () => {
    const result = calculateXirr([
      { date: '2026-01-01', amount: -100 },
      { date: '2026-01-16', amount: -100 },
      { date: '2026-01-31', amount: 50000 },
    ])

    expect(result.status).toBe('out_of_range')
    expect(result.rate).toBeNull()
    expect(result.annualizedPct).toBeNull()
  })

  it('never returns NaN or Infinity on degenerate or extreme cash flows', () => {
    const allNegative = calculateXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2026-01-01', amount: -1000 },
    ])
    expect(allNegative.status).toBe('not_applicable')
    expect(allNegative.rate).toBeNull()

    const invalidDate = calculateXirr([
      { date: 'not-a-date', amount: -1000 },
      { date: '2026-01-01', amount: 1200 },
    ])
    expect(invalidDate.status).toBe('not_applicable')
    expect(invalidDate.rate).toBeNull()

    const sameDayWipeout = calculateXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2026-01-01', amount: -1000 },
      { date: '2026-01-01', amount: 500 },
    ])
    expect(['out_of_range', 'unconverged']).toContain(sameDayWipeout.status)
    expect(sameDayWipeout.rate).toBeNull()
  })
})

describe('calculatePlanXirr', () => {
  const basePlan = {
    id: 'plan-1',
    strategy: 'VA',
    assets: [{ ticker: 'SPY', weight: 1, initialShares: 0, currentShares: 20 }],
  }

  it('returns insufficient_period when fewer than 2 non-zero execution records exist', () => {
    const result = calculatePlanXirr({
      plan: basePlan,
      records: [
        { planId: 'plan-1', periodIndex: 0, date: '2025-01-01', totalActualAmount: 1000 },
        { planId: 'plan-1', periodIndex: 1, date: '2025-02-01', totalActualAmount: 0, tag: 'paused' },
      ],
      marketValue: 1200,
      valuationComplete: true,
      asOfDate: '2025-06-01',
    })

    expect(result.status).toBe('insufficient_period')
    expect(result.historyFlowCount).toBe(1)
    expect(result.rate).toBeNull()
  })

  it('returns not_applicable when market value is zero or negative', () => {
    const result = calculatePlanXirr({
      plan: basePlan,
      records: [
        { planId: 'plan-1', periodIndex: 0, date: '2025-01-01', totalActualAmount: 1000 },
        { planId: 'plan-1', periodIndex: 1, date: '2025-03-01', totalActualAmount: 1000 },
      ],
      marketValue: 0,
      valuationComplete: true,
      asOfDate: '2025-06-01',
    })

    expect(result.status).toBe('not_applicable')
    expect(result.rate).toBeNull()
  })

  it('returns incomplete_valuation when valuation is incomplete', () => {
    const result = calculatePlanXirr({
      plan: basePlan,
      records: [
        { planId: 'plan-1', periodIndex: 0, date: '2025-01-01', totalActualAmount: 1000 },
        { planId: 'plan-1', periodIndex: 1, date: '2025-03-01', totalActualAmount: 1000 },
      ],
      marketValue: null,
      valuationComplete: false,
      asOfDate: '2025-06-01',
    })

    expect(result.status).toBe('incomplete_valuation')
    expect(result.rate).toBeNull()
  })

  it('treats negative record actualAmount as sell/withdrawal inflow', () => {
    const result = calculatePlanXirr({
      plan: basePlan,
      records: [
        { planId: 'plan-1', periodIndex: 0, date: '2025-01-01', totalActualAmount: 2000 },
        { planId: 'plan-1', periodIndex: 1, date: '2025-07-02', totalActualAmount: -500 },
      ],
      marketValue: 1800,
      valuationComplete: true,
      asOfDate: '2026-01-01',
    })

    expect(result.status).toBe('ok')
    expect(result.rate).toBeGreaterThan(0.15)
    expect(result.rate).toBeLessThan(0.2)
  })

  it('isolates in-plan valuation when pre-existing initial holdings are present', () => {
    const planWithInitial = {
      id: 'plan-init',
      strategy: 'DCA',
      assets: [{ ticker: 'SPY', weight: 1, initialShares: 100, currentShares: 120 }],
    }
    const result = calculatePlanXirr({
      plan: planWithInitial,
      records: [
        { planId: 'plan-init', periodIndex: 0, date: '2025-01-01', totalActualAmount: 1000 },
        { planId: 'plan-init', periodIndex: 1, date: '2025-07-02', totalActualAmount: 1000 },
      ],
      marketValue: 13200,
      valuationComplete: true,
      asOfDate: '2026-01-01',
      holdings: { SPY: { shares: 120, initialShares: 100, reliable: true } },
      snapshots: { SPY: { price: 110, reliable: true } },
    })

    // In-plan terminal value = (120 - 100) * 110 = 2200 on $2000 invested
    expect(result.status).toBe('ok')
    expect(result.terminalValue).toBeCloseTo(2200, 2)
    expect(result.annualizedPct).toBeGreaterThan(10)
    expect(result.annualizedPct).toBeLessThan(20)
  })
})
