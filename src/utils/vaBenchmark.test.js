import { describe, expect, it } from 'vitest'
import { calculateVaVsDcaBenchmark } from './vaBenchmark'

const baseVaPlan = {
  id: 'va-1',
  strategy: 'VA',
  market: 'US',
  createdAt: '2025-01-01T00:00:00.000Z',
  assets: [{ ticker: 'SPY', weight: 1, initialShares: 0, currentShares: 0 }],
  splitEvents: [],
}

describe('calculateVaVsDcaBenchmark', () => {
  it('is not applicable for pure DCA plans', () => {
    const result = calculateVaVsDcaBenchmark({
      plan: { ...baseVaPlan, strategy: 'DCA' },
      records: [
        {
          planId: 'va-1',
          periodIndex: 0,
          date: '2025-01-01',
          tag: 'normal',
          assets: [{ ticker: 'SPY', price: 100, actualShares: 10, actualAmount: 1000 }],
        },
        {
          planId: 'va-1',
          periodIndex: 1,
          date: '2025-02-01',
          tag: 'normal',
          assets: [{ ticker: 'SPY', price: 110, actualShares: 10, actualAmount: 1100 }],
        },
      ],
      asOfDate: '2025-03-01',
    })

    expect(result.applicable).toBe(false)
    expect(result.status).toBe('not_va')
  })

  it('is not applicable when fewer than 2 valid executed periods exist', () => {
    const result = calculateVaVsDcaBenchmark({
      plan: baseVaPlan,
      records: [
        {
          planId: 'va-1',
          periodIndex: 0,
          date: '2025-01-01',
          tag: 'normal',
          assets: [{ ticker: 'SPY', price: 100, actualShares: 10, actualAmount: 1000 }],
        },
        {
          planId: 'va-1',
          periodIndex: 1,
          date: '2025-02-01',
          tag: 'paused',
          assets: [{ ticker: 'SPY', price: 110, actualShares: 0, actualAmount: 0 }],
        },
      ],
      asOfDate: '2025-03-01',
    })

    expect(result.applicable).toBe(false)
    expect(result.status).toBe('insufficient_periods')
    expect(result.periodCount).toBe(1)
    expect(result.skippedPausedCount).toBe(1)
  })

  it('shows VA outperforming equal DCA in an oscillating market', () => {
    // Oscillating prices: 100 -> 60 -> 120 -> 110 (latest)
    // VA buys more at 60 ($2400) and less at 120 ($200), total $3600 ($1200/period DCA)
    const records = [
      {
        planId: 'va-1',
        periodIndex: 0,
        date: '2025-01-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 100, actualShares: 10, actualAmount: 1000 }],
      },
      {
        planId: 'va-1',
        periodIndex: 1,
        date: '2025-02-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 60, actualShares: 40, actualAmount: 2400 }],
      },
      {
        planId: 'va-1',
        periodIndex: 2,
        date: '2025-03-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 120, actualShares: 200 / 120, actualAmount: 200 }],
      },
    ]

    const result = calculateVaVsDcaBenchmark({
      plan: baseVaPlan,
      records,
      snapshots: { SPY: { price: 110, source: 'auto', reliable: true } },
      asOfDate: '2025-04-01',
    })

    // VA shares = 10 + 40 + 1.66666667 = 51.66666667 => value = 5683.33
    // DCA ($1200 each): 12 + 20 + 10 = 42 shares => value = 4620.00
    expect(result.status).toBe('ok')
    expect(result.outcome).toBe('outperform')
    expect(result.usesLatestQuote).toBe(true)
    expect(result.priceSourceKind).toBe('live')
    expect(result.va.marketValue).toBeCloseTo(5683.33, 1)
    expect(result.dca.marketValue).toBeCloseTo(4620, 2)
    expect(result.excessAmount).toBeGreaterThan(1060)
    expect(result.excessReturnPct).toBeGreaterThan(29)
    expect(result.portfolioCostChangePct).toBeLessThan(0)
  })

  it('shows VA underperforming equal DCA in a single-direction diverging trend', () => {
    // Multi-asset: QQQ surges monotonically (100 -> 150 -> 220), BND slides (100 -> 90 -> 80)
    // VA stops adding to surging QQQ and pours capital into falling BND; equal DCA stays 50/50.
    const multiPlan = {
      ...baseVaPlan,
      assets: [
        { ticker: 'QQQ', weight: 0.5, initialShares: 0, currentShares: 0 },
        { ticker: 'BND', weight: 0.5, initialShares: 0, currentShares: 0 },
      ],
    }

    const records = [
      {
        planId: 'va-1',
        periodIndex: 0,
        date: '2025-01-01',
        tag: 'normal',
        assets: [
          { ticker: 'QQQ', price: 100, actualShares: 5, actualAmount: 500 },
          { ticker: 'BND', price: 100, actualShares: 5, actualAmount: 500 },
        ],
      },
      {
        planId: 'va-1',
        periodIndex: 1,
        date: '2025-02-01',
        tag: 'normal',
        assets: [
          { ticker: 'QQQ', price: 150, actualShares: 0, actualAmount: 0 },
          { ticker: 'BND', price: 90, actualShares: 10, actualAmount: 900 },
        ],
      },
      {
        planId: 'va-1',
        periodIndex: 2,
        date: '2025-03-01',
        tag: 'normal',
        assets: [
          { ticker: 'QQQ', price: 220, actualShares: 0, actualAmount: 0 },
          { ticker: 'BND', price: 80, actualShares: 13.75, actualAmount: 1100 },
        ],
      },
    ]

    const result = calculateVaVsDcaBenchmark({
      plan: multiPlan,
      records,
      snapshots: {
        QQQ: { price: 220, source: 'record-manual', reliable: true },
        BND: { price: 80, source: 'record-manual', reliable: true },
      },
      asOfDate: '2025-03-01',
    })

    expect(result.status).toBe('ok')
    expect(result.outcome).toBe('underperform')
    expect(result.usesLatestQuote).toBe(false)
    expect(result.priceSourceKind).toBe('historical')
    expect(result.va.returnPct).toBeLessThan(result.dca.returnPct)
    expect(result.excessReturnPct).toBeLessThan(0)
    expect(result.excessAmount).toBeLessThan(0)
    expect(result.portfolioCostChangePct).toBeGreaterThan(0)
  })

  it('excludes paused periods while keeping active 0-share VA periods in benchmark', () => {
    const records = [
      {
        planId: 'va-1',
        periodIndex: 0,
        date: '2025-01-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 100, actualShares: 10, actualAmount: 1000 }],
      },
      {
        planId: 'va-1',
        periodIndex: 1,
        date: '2025-02-01',
        tag: 'paused',
        assets: [{ ticker: 'SPY', price: 150, actualShares: 0, actualAmount: 0 }],
      },
      {
        planId: 'va-1',
        periodIndex: 2,
        date: '2025-03-01',
        tag: 'normal',
        // VA chose 0 shares at peak price 200
        assets: [{ ticker: 'SPY', price: 200, actualShares: 0, actualAmount: 0 }],
      },
      {
        planId: 'va-1',
        periodIndex: 3,
        date: '2025-04-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 100, actualShares: 20, actualAmount: 2000 }],
      },
    ]

    const result = calculateVaVsDcaBenchmark({
      plan: baseVaPlan,
      records,
      snapshots: { SPY: { price: 100, source: 'auto', reliable: true } },
      asOfDate: '2025-05-01',
    })

    // 3 active periods (index 0, 2, 3), 1 paused skipped (index 1)
    // Total invested = $3000 => DCA invests $1000 in each of the 3 active periods:
    // 10 + 5 + 10 = 25 shares ($2500), VA has 10 + 0 + 20 = 30 shares ($3000)
    expect(result.status).toBe('ok')
    expect(result.periodCount).toBe(3)
    expect(result.skippedPausedCount).toBe(1)
    expect(result.installmentPerPeriod).toBeCloseTo(1000, 4)
    expect(result.va.marketValue).toBeCloseTo(3000, 2)
    expect(result.dca.marketValue).toBeCloseTo(2500, 2)
    expect(result.outcome).toBe('outperform')
  })

  it('adjusts historical execution prices and shares consistently across splits and reverse splits', () => {
    const splitPlan = {
      ...baseVaPlan,
      splitEvents: [
        {
          id: 'split-1',
          ticker: 'SPY',
          effectiveDate: '2025-03-01',
          newShares: 2,
          oldShares: 1,
        },
      ],
    }

    const records = [
      {
        planId: 'va-1',
        periodIndex: 0,
        date: '2025-01-01',
        tag: 'normal',
        // Pre-split: $200/sh, 10 shares = $2000 => post-split 20 shares
        assets: [{ ticker: 'SPY', price: 200, actualShares: 10, actualAmount: 2000 }],
      },
      {
        planId: 'va-1',
        periodIndex: 1,
        date: '2025-04-01',
        tag: 'normal',
        // Post-split: $80/sh, 50 shares = $4000 => 50 shares
        assets: [{ ticker: 'SPY', price: 80, actualShares: 50, actualAmount: 4000 }],
      },
    ]

    const result = calculateVaVsDcaBenchmark({
      plan: splitPlan,
      records,
      snapshots: { SPY: { price: 110, source: 'auto', reliable: true } },
      asOfDate: '2025-06-01',
    })

    // VA: 70 shares * 110 = 7700 (+28.333%)
    // DCA ($3000/period): (3000/200)*2 + (3000/80)*1 = 30 + 37.5 = 67.5 shares * 110 = 7425 (+23.75%)
    expect(result.status).toBe('ok')
    expect(result.va.marketValue).toBeCloseTo(7700, 2)
    expect(result.dca.marketValue).toBeCloseTo(7425, 2)
    expect(result.excessAmount).toBeCloseTo(275, 2)
    expect(result.excessReturnPct).toBeCloseTo(28.3333 - 23.75, 2)
    expect(result.portfolioCostChangePct).toBeCloseTo((7425 / 7700 - 1) * 100, 3)

    // Reverse split (1:2) equivalence check
    const reverseSplitPlan = {
      ...baseVaPlan,
      splitEvents: [
        {
          id: 'rsplit-1',
          ticker: 'SPY',
          effectiveDate: '2025-03-01',
          newShares: 1,
          oldShares: 2,
        },
      ],
    }

    const reverseResult = calculateVaVsDcaBenchmark({
      plan: reverseSplitPlan,
      records: [
        {
          planId: 'va-1',
          periodIndex: 0,
          date: '2025-01-01',
          tag: 'normal',
          assets: [{ ticker: 'SPY', price: 50, actualShares: 20, actualAmount: 1000 }],
        },
        {
          planId: 'va-1',
          periodIndex: 1,
          date: '2025-04-01',
          tag: 'normal',
          assets: [{ ticker: 'SPY', price: 100, actualShares: 10, actualAmount: 1000 }],
        },
      ],
      snapshots: { SPY: { price: 120, source: 'auto', reliable: true } },
      asOfDate: '2025-06-01',
    })

    // Equal amounts at identical split-adjusted price ($100) => exact tie
    expect(reverseResult.status).toBe('ok')
    expect(reverseResult.outcome).toBe('tie')
    expect(reverseResult.excessAmount).toBeCloseTo(0, 6)
    expect(reverseResult.va.marketValue).toBeCloseTo(2400, 2)
    expect(reverseResult.dca.marketValue).toBeCloseTo(2400, 2)
  })

  it('allocates equal DCA across multiple weighted assets and reports mixed price sources', () => {
    const multiPlan = {
      ...baseVaPlan,
      assets: [
        { ticker: 'VOO', weight: 0.7, initialShares: 0, currentShares: 0 },
        { ticker: 'SCHD', weight: 0.3, initialShares: 0, currentShares: 0 },
      ],
    }

    const records = [
      {
        planId: 'va-1',
        periodIndex: 0,
        date: '2025-01-01',
        tag: 'normal',
        assets: [
          { ticker: 'VOO', price: 100, actualShares: 7, actualAmount: 700 },
          { ticker: 'SCHD', price: 50, actualShares: 6, actualAmount: 300 },
        ],
      },
      {
        planId: 'va-1',
        periodIndex: 1,
        date: '2025-02-01',
        tag: 'normal',
        assets: [
          { ticker: 'VOO', price: 100, actualShares: 7, actualAmount: 700 },
          { ticker: 'SCHD', price: 50, actualShares: 6, actualAmount: 300 },
        ],
      },
    ]

    const result = calculateVaVsDcaBenchmark({
      plan: multiPlan,
      records,
      snapshots: {
        VOO: { price: 110, source: 'auto', reliable: true },
        SCHD: { price: 55, source: 'record-manual', reliable: true },
      },
      asOfDate: '2025-03-01',
    })

    expect(result.status).toBe('ok')
    expect(result.outcome).toBe('tie')
    expect(result.priceSourceKind).toBe('mixed')
    expect(result.usesLatestQuote).toBe(true)
    expect(result.assets).toHaveLength(2)
    expect(result.assets.find((a) => a.ticker === 'VOO')?.dcaShares).toBeCloseTo(14, 6)
    expect(result.assets.find((a) => a.ticker === 'SCHD')?.dcaShares).toBeCloseTo(12, 6)
  })

  it('returns incomplete_valuation when latest valuation snapshot is unreliable', () => {
    const records = [
      {
        planId: 'va-1',
        periodIndex: 0,
        date: '2025-01-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 100, actualShares: 10, actualAmount: 1000 }],
      },
      {
        planId: 'va-1',
        periodIndex: 1,
        date: '2025-02-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 110, actualShares: 8, actualAmount: 880 }],
      },
    ]

    const result = calculateVaVsDcaBenchmark({
      plan: baseVaPlan,
      records,
      snapshots: { SPY: { price: null, source: 'missing', reliable: false } },
      asOfDate: '2025-03-01',
    })

    expect(result.applicable).toBe(true)
    expect(result.status).toBe('incomplete_valuation')
  })

  it('returns unreliable_basis when split event metadata is invalid', () => {
    const brokenSplitPlan = {
      ...baseVaPlan,
      splitEvents: [{ id: '', ticker: 'SPY', effectiveDate: 'bad-date', newShares: 2, oldShares: 1 }],
    }
    const records = [
      {
        planId: 'va-1',
        periodIndex: 0,
        date: '2025-01-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 100, actualShares: 10, actualAmount: 1000 }],
      },
      {
        planId: 'va-1',
        periodIndex: 1,
        date: '2025-02-01',
        tag: 'normal',
        assets: [{ ticker: 'SPY', price: 90, actualShares: 12, actualAmount: 1080 }],
      },
    ]

    const result = calculateVaVsDcaBenchmark({
      plan: brokenSplitPlan,
      records,
      snapshots: { SPY: { price: 105, source: 'auto', reliable: true } },
      asOfDate: '2025-03-01',
    })

    expect(result.applicable).toBe(true)
    expect(result.status).toBe('unreliable_basis')
  })
})
