import { describe, expect, it } from 'vitest'
import { createDemoDataset, DEMO_PLAN_ID, hasDemoPlans, isDemoPlan, stripDemoData } from './demoPlan'
import { stateNeedsRebuild } from './rebuildPlanState'
import { calculatePlanXirr } from './xirr'
import { calculateVaVsDcaBenchmark } from './vaBenchmark'

describe('demoPlan', () => {
  it('builds a realistic 3-asset VA demo portfolio spanning >90 days with valid XIRR and VA outperformance', () => {
    const asOfDate = '2026-12-26'
    const dataset = createDemoDataset({ asOfDate, language: 'zh-CN' })

    expect(dataset.plan.id).toBe(DEMO_PLAN_ID)
    expect(isDemoPlan(dataset.plan)).toBe(true)
    expect(hasDemoPlans(dataset.plans)).toBe(true)
    expect(dataset.plan.strategy).toBe('VA')
    expect(dataset.plan.assets).toHaveLength(3)
    expect(dataset.records).toHaveLength(5)
    expect(stateNeedsRebuild(dataset.plan, dataset.records, { asOfDate })).toBe(false)

    // Verify span > 90 days
    const sorted = dataset.records.slice().sort((a, b) => a.periodIndex - b.periodIndex)
    const firstMs = Date.parse(sorted[0].date)
    const lastMs = Date.parse(sorted[sorted.length - 1].date)
    expect((lastMs - firstMs) / (1000 * 60 * 60 * 24)).toBeGreaterThanOrEqual(120)

    // Build historical snapshot map from latest record prices
    const latest = sorted[sorted.length - 1]
    const snapshots = Object.fromEntries(
      latest.assets.map((asset) => [asset.ticker, { price: asset.price, reliable: true, source: 'record-manual' }]),
    )
    const holdings = Object.fromEntries(
      dataset.plan.assets.map((asset) => [asset.ticker, { shares: asset.currentShares, initialShares: 0, reliable: true }]),
    )
    const marketValue = dataset.plan.assets.reduce(
      (sum, asset) => sum + asset.currentShares * snapshots[asset.ticker].price,
      0,
    )

    const xirr = calculatePlanXirr({
      plan: dataset.plan,
      records: sorted,
      marketValue,
      valuationComplete: true,
      asOfDate,
      holdings,
      snapshots,
    })
    expect(xirr.status).toBe('ok')
    expect(xirr.annualizedPct).toBeGreaterThanOrEqual(12)
    expect(xirr.annualizedPct).toBeLessThanOrEqual(25)

    const benchmark = calculateVaVsDcaBenchmark({
      plan: dataset.plan,
      records: sorted,
      snapshots,
      asOfDate,
    })
    expect(benchmark.applicable).toBe(true)
    expect(benchmark.status).toBe('ok')
    expect(benchmark.outcome).toBe('outperform')
    expect(benchmark.excessReturnPct).toBeGreaterThan(0)
  })

  it('strips demo plans and their records without touching real plans', () => {
    const demo = createDemoDataset({ asOfDate: '2026-12-26', language: 'en-US' })
    const realPlan = { id: 'real-1', name: 'Real Plan', strategy: 'DCA', assets: [] }
    const realRecord = { id: 'real-r1', planId: 'real-1', periodIndex: 0, date: '2026-11-01', assets: [] }

    const cleaned = stripDemoData({
      plans: [demo.plan, realPlan],
      records: [...demo.records, realRecord],
      activePlanId: demo.plan.id,
    })

    expect(cleaned.plans).toEqual([realPlan])
    expect(cleaned.records).toEqual([realRecord])
    expect(cleaned.activePlanId).toBe('real-1')
    expect(hasDemoPlans(cleaned.plans)).toBe(false)

    const cleanedEmpty = stripDemoData({
      plans: demo.plans,
      records: demo.records,
      activePlanId: demo.activePlanId,
    })
    expect(cleanedEmpty.plans).toEqual([])
    expect(cleanedEmpty.records).toEqual([])
    expect(cleanedEmpty.activePlanId).toBeNull()
  })
})
