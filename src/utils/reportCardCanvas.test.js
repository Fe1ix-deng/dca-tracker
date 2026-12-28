import { describe, expect, it, vi } from 'vitest'
import { endPlanEarly } from './planCompletion'
import {
  buildReportCardData,
  getReportCardFilename,
  getReportCardVisibleFields,
  normalizeReportCardTheme,
  renderReportCardToCanvas,
  REPORT_CARD_HEIGHT,
  REPORT_CARD_SCALE,
  REPORT_CARD_THEMES,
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
  {
    id: 'r1',
    planId: 'plan-rc-1',
    periodIndex: 0,
    date: '2026-01-15',
    cumulativeInvested: 2000,
    totalActualAmount: 2000,
    assets: [],
  },
  {
    id: 'r2',
    planId: 'plan-rc-1',
    periodIndex: 1,
    date: '2026-06-15',
    cumulativeInvested: 8500,
    totalActualAmount: 1800,
    assets: [],
  },
]

function createMockCanvas() {
  const calls = []
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    setLineDash: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    measureText: vi.fn((text) => ({ width: String(text).length * 7 })),
    fillText: vi.fn((text) => calls.push(String(text))),
  }
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => ctx) }
  return { canvas, ctx, calls }
}

describe('reportCardCanvas', () => {
  it('hides principal, market value, and share counts in privacy mode without printing a privacy notice banner', () => {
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
    expect(masked.spanText).toBe('2026.01.15 — 2026.06.15')
    expect(masked.returnValue).toBe('+20.00%')
    expect(masked.highlights.map((h) => h.id)).toEqual(['xirr', 'va-excess'])
    expect(masked.watermark).toBe(REPORT_CARD_WATERMARK)
    expect(JSON.stringify(masked)).not.toContain('隐私脱敏')
    expect(JSON.stringify(masked)).not.toContain('10,200')
    expect(JSON.stringify(masked)).not.toContain('8,500')
    expect(JSON.stringify(masked)).not.toContain('12.34')

    const unmasked = getReportCardVisibleFields(data, { privacyMode: false, language: 'zh-CN' })
    expect(unmasked.privacyMode).toBe(false)
    expect(unmasked.financialRows).toHaveLength(2)
    expect(unmasked.financialRows.map((r) => r.value)).toEqual(['$8,500', '$10,200'])
  })

  it('shows single date when only one period is executed and summarizes >5 assets as top 4 + overflow', () => {
    const manyAssetsPlan = {
      ...samplePlan,
      assets: [
        { ticker: 'VOO', weight: 0.3, currentShares: 5 },
        { ticker: 'QQQ', weight: 0.25, currentShares: 4 },
        { ticker: 'SCHD', weight: 0.15, currentShares: 10 },
        { ticker: 'VXUS', weight: 0.1, currentShares: 8 },
        { ticker: 'BND', weight: 0.1, currentShares: 6 },
        { ticker: 'GLD', weight: 0.1, currentShares: 2 },
      ],
    }
    const data = buildReportCardData({
      plan: manyAssetsPlan,
      records: [sampleRecords[0]],
      marketValue: 2100,
      valuationComplete: true,
      costBasis: 2000,
      hasKnownCost: true,
      asOfDate: '2026-06-20',
    })

    const zhView = getReportCardVisibleFields(data, { language: 'zh-CN' })
    expect(zhView.spanText).toBe('2026.01.15')
    expect(zhView.displayAssets).toHaveLength(5)
    expect(zhView.displayAssets[4]).toEqual({
      ticker: '其余 2 项',
      weightPct: 20,
      isOverflow: true,
    })

    const enView = getReportCardVisibleFields(data, { language: 'en-US' })
    expect(enView.displayAssets[4]).toEqual({
      ticker: '2 more',
      weightPct: 20,
      isOverflow: true,
    })
  })

  it('handles early completion, natural completion, >12 period normalization, and open-ended plans', () => {
    const endedPlan = endPlanEarly(
      { ...samplePlan, totalPeriods: 24 },
      sampleRecords,
      { asOfDate: '2026-06-18' },
    ).plan
    const earlyData = buildReportCardData({
      plan: endedPlan,
      records: sampleRecords,
      marketValue: 9200,
      valuationComplete: true,
      costBasis: 8500,
      hasKnownCost: true,
    })
    const earlyView = getReportCardVisibleFields(earlyData, { language: 'zh-CN' })
    expect(earlyView.badgeText).toBe('提前结项 · 2 / 24 期')
    expect(earlyView.progressCells).toEqual({ mode: 'discrete', total: 10, filled: 1 })

    const openEndedData = buildReportCardData({
      plan: { ...samplePlan, budgetMode: 'open-ended', totalPeriods: null },
      records: sampleRecords,
      marketValue: 9200,
      valuationComplete: true,
      costBasis: 8500,
      hasKnownCost: true,
    })
    const openView = getReportCardVisibleFields(openEndedData, { language: 'en-US' })
    expect(openView.progressCells).toEqual({ mode: 'open-ended', total: 0, filled: 2 })

    const completedData = buildReportCardData({
      plan: { ...samplePlan, strategy: 'DCA', totalPeriods: 2 },
      records: sampleRecords,
      marketValue: 9000,
      valuationComplete: true,
      costBasis: 8500,
      hasKnownCost: true,
      xirrResult: { status: 'insufficient_period' },
      vaBenchmark: { applicable: false },
      contributionState: { status: 'completed' },
    })
    const completedView = getReportCardVisibleFields(completedData, {
      privacyMode: true,
      showPlanName: false,
      language: 'en-US',
    })
    expect(completedView.badgeText).toBe('COMPLETED')
    expect(completedView.title).toBe('Disciplined DCA Report')
    expect(completedView.highlights).toEqual([])
  })

  it('renders all 3 themes (receipt, poster-light, poster-dark) at 2x HiDPI for single & multi-asset, masked & unmasked', () => {
    const singleAssetData = buildReportCardData({
      plan: {
        ...samplePlan,
        assets: [{ ticker: 'VOO', weight: 1, currentShares: 12 }],
      },
      records: sampleRecords,
      marketValue: 10200,
      valuationComplete: true,
      costBasis: 8500,
      hasKnownCost: true,
      xirrResult: { status: 'ok', annualizedPct: 24.5 },
      vaBenchmark: { applicable: true, status: 'ok', outcome: 'outperform', excessReturnPct: 0.71 },
    })

    for (const theme of REPORT_CARD_THEMES) {
      for (const privacyMode of [true, false]) {
        const { canvas, calls } = createMockCanvas()
        const rendered = renderReportCardToCanvas(canvas, singleAssetData, {
          privacyMode,
          cardTheme: theme,
          language: 'zh-CN',
        })
        expect(rendered.theme).toBe(theme)
        expect(rendered.width).toBe(REPORT_CARD_WIDTH * REPORT_CARD_SCALE)
        expect(rendered.height).toBe(REPORT_CARD_HEIGHT * REPORT_CARD_SCALE)
        expect(calls).toContain(REPORT_CARD_WATERMARK)
        expect(calls).toContain('+20.00%')
        expect(calls.join(' ')).not.toContain('隐私脱敏')
        if (privacyMode) {
          expect(calls.join(' ')).not.toContain('$10,200')
        } else {
          expect(calls.join(' ')).toContain('$10,200')
          expect(calls.join(' ')).toContain('$8,500')
        }
      }
    }

    expect(normalizeReportCardTheme('light')).toBe('poster-light')
    expect(normalizeReportCardTheme('dark')).toBe('poster-dark')
    expect(normalizeReportCardTheme('unknown')).toBe('receipt')
  })

  it('generates readable PNG filename from date', () => {
    expect(getReportCardFilename({ asOfDate: '2026-12-26' })).toBe('dca-report-2026-12.png')
  })
})
