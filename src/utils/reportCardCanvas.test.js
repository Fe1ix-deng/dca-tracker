import { describe, expect, it, vi } from 'vitest'
import {
  buildReportCardData,
  getReportCardFilename,
  getReportCardVisibleFields,
  renderReportCardToCanvas,
  REPORT_CARD_HEIGHT,
  REPORT_CARD_SCALE,
  REPORT_CARD_WATERMARK,
  REPORT_CARD_WIDTH,
} from './reportCardCanvas'

const samplePlan = {
  id: 'plan-rc-1',
  name: '美股核心 VA 计划',
  strategy: 'VA',
  market: 'US',
  budgetMode: 'fixed',
  totalBudget: 24000,
  reserveRatio: 0.2,
  totalPeriods: 12,
  frequency: 'monthly',
  assets: [
    { ticker: 'VOO', weight: 0.5, currentShares: 12.34 },
    { ticker: 'QQQ', weight: 0.3, currentShares: 8.5 },
    { ticker: 'SCHD', weight: 0.2, currentShares: 30 },
  ],
}

const sampleRecords = [
  { id: 'r1', planId: 'plan-rc-1', periodIndex: 0, date: '2026-01-15', cumulativeInvested: 2000, totalActualAmount: 2000, assets: [] },
  { id: 'r2', planId: 'plan-rc-1', periodIndex: 1, date: '2026-06-15', cumulativeInvested: 8500, totalActualAmount: 1800, assets: [] },
]

describe('reportCardCanvas', () => {
  it('hides principal, market value, profit amounts, and share counts by default in privacy mode', () => {
    const data = buildReportCardData({
      plan: samplePlan,
      records: sampleRecords,
      marketValue: 10200,
      valuationComplete: true,
      costBasis: 8500,
      hasKnownCost: true,
      xirrResult: { status: 'ok', annualizedPct: 24.5 },
      vaBenchmark: { applicable: true, status: 'ok', outcome: 'outperform', excessReturnPct: 2.35 },
      contributionState: { status: 'upcoming' },
      asOfDate: '2026-06-20',
    })

    const masked = getReportCardVisibleFields(data, { privacyMode: true, language: 'zh-CN' })
    expect(masked.privacyMode).toBe(true)
    expect(masked.financialRows).toBeNull()
    expect(masked.privacyNotice).toContain('隐私脱敏')
    expect(masked.returnValue).toBe('+20.00%')
    expect(masked.highlights.map((h) => h.id)).toEqual(['xirr', 'va-excess'])
    expect(masked.watermark).toBe(REPORT_CARD_WATERMARK)
    expect(JSON.stringify(masked)).not.toContain('10,200')
    expect(JSON.stringify(masked)).not.toContain('8,500')
    expect(JSON.stringify(masked)).not.toContain('12.34')

    const unmasked = getReportCardVisibleFields(data, { privacyMode: false, language: 'zh-CN' })
    expect(unmasked.privacyMode).toBe(false)
    expect(unmasked.financialRows).toHaveLength(3)
    expect(unmasked.financialRows.map((r) => r.value)).toEqual(['$8,500', '$10,200', '+$1,700'])
    expect(unmasked.privacyNotice).toBeNull()
  })

  it('omits XIRR when boundary is not met and shows completion badge when plan completes', () => {
    const data = buildReportCardData({
      plan: { ...samplePlan, strategy: 'DCA', totalPeriods: 2 },
      records: sampleRecords,
      marketValue: 9000,
      valuationComplete: true,
      costBasis: 8500,
      hasKnownCost: true,
      xirrResult: { status: 'insufficient_period' },
      vaBenchmark: { applicable: false },
      contributionState: { status: 'completed' },
      asOfDate: '2026-06-20',
    })

    const view = getReportCardVisibleFields(data, { privacyMode: true, showPlanName: false, language: 'en-US' })
    expect(view.badgeText).toBe('PLAN COMPLETED')
    expect(view.title).toBe('Disciplined DCA Report')
    expect(view.highlights).toEqual([])
  })

  it('renders at 2x HiDPI resolution onto Canvas 2D without errors', () => {
    const calls = []
    const gradientStub = { addColorStop: vi.fn() }
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      createLinearGradient: vi.fn(() => gradientStub),
      createRadialGradient: vi.fn(() => gradientStub),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      arc: vi.fn(),
      measureText: vi.fn((text) => ({ width: String(text).length * 7 })),
      fillText: vi.fn((text) => calls.push(String(text))),
    }
    const canvas = { width: 0, height: 0, getContext: vi.fn(() => ctx) }
    const data = buildReportCardData({
      plan: samplePlan,
      records: sampleRecords,
      marketValue: 10200,
      valuationComplete: true,
      costBasis: 8500,
      hasKnownCost: true,
      xirrResult: { status: 'ok', annualizedPct: 24.5 },
      vaBenchmark: { applicable: true, status: 'ok', outcome: 'outperform', excessReturnPct: 2.35 },
      asOfDate: '2026-06-20',
    })

    const rendered = renderReportCardToCanvas(canvas, data, {
      privacyMode: true,
      cardTheme: 'light',
      language: 'zh-CN',
    })

    expect(rendered.width).toBe(REPORT_CARD_WIDTH * REPORT_CARD_SCALE)
    expect(rendered.height).toBe(REPORT_CARD_HEIGHT * REPORT_CARD_SCALE)
    expect(calls).toContain(REPORT_CARD_WATERMARK)
    expect(calls).toContain('+20.00%')
    expect(calls.join(' ')).not.toContain('$10,200.00')
  })

  it('generates readable PNG filename from date', () => {
    expect(getReportCardFilename({ asOfDate: '2026-12-26' })).toBe('dca-report-2026-12.png')
  })
})
