import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import Dashboard from './Dashboard'

const dashboardSource = readFileSync(new URL('./Dashboard.jsx', import.meta.url), 'utf8')
const stylesSource = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

describe('dashboard weight cells', () => {
  it('uses a compact allocation table with deviation and market value', () => {
    expect(dashboardSource).toContain('dashboard-allocation-table')
    expect(dashboardSource).toContain('dashboard-allocation-table-footer')
    expect(dashboardSource).not.toContain('dashboard-allocation-footer')
    expect(dashboardSource).toContain('当前 / 目标')
    expect(dashboardSource).toContain('市值')
    expect(dashboardSource).toContain('没有超过')
    expect(dashboardSource).not.toContain('<span>行情 {quoteDisplayState.text}</span>')
  })

  it('does not explain the interface inside compact status cards', () => {
    expect(dashboardSource).not.toContain('看执行是否稳定，不再重复展示金额趋势。')
    expect(dashboardSource).not.toContain('只显示需要关注的权重偏离。')
  })

  it('fills the overview height and keeps the action card content aligned', () => {
    expect(stylesSource).toMatch(/\.dashboard-overview-layout\s*\{[\s\S]*align-items:\s*start;/)
    expect(stylesSource).toMatch(/\.dashboard-action-summary\s*\{[\s\S]*align-self:\s*stretch;/)
    expect(stylesSource).toMatch(/\.dashboard-action-summary\s*\{[\s\S]*height:\s*auto;/)
  })

  it('does not render chart-only or cost-detail presentation', () => {
    expect(dashboardSource).not.toContain('dashboard-weight-value')
    expect(dashboardSource).not.toContain('成本已知')
    expect(dashboardSource).not.toContain('成本待补')
    expect(dashboardSource).not.toContain('ActiveWeightShape')
    expect(dashboardSource).not.toContain('activeIndex=')
  })

  it('leaves release notices to the global shell toolbar', () => {
    expect(dashboardSource).not.toContain("import ReleaseNotice from './ReleaseNotice'")
    expect(dashboardSource).not.toContain('<ReleaseNotice />')
  })
})

const plan = {
  id: 'plan-1',
  name: '长期计划',
  strategy: 'DCA',
  frequency: 'monthly',
  budgetMode: 'fixed',
  totalBudget: 12000,
  totalPeriods: 12,
  reserveRatio: 0,
  createdAt: '2026-08-12T09:30:00.000Z',
  assets: [
    {
      ticker: 'SCHB',
      weight: 1,
      currentShares: 3,
    },
  ],
}

function createRecord(periodIndex, tag = 'normal') {
  return {
    planId: plan.id,
    periodIndex,
    tag,
    date: '2026-08-12',
    totalActualAmount: 100,
    cumulativeInvested: periodIndex * 100,
    assets: [{ ticker: 'SCHB', price: 100, actualShares: 0, actualAmount: 0 }],
  }
}

function renderDashboard(records) {
  return renderToStaticMarkup(createElement(Dashboard, {
    plan,
    records,
    onNavigate: () => {},
  }))
}

describe('dashboard execution continuity', () => {
  it('counts backward from the latest record until a gap or pause', () => {
    expect(renderDashboard([
      createRecord(1),
      createRecord(2),
      createRecord(3),
    ])).toContain('已连续执行 3 期')

    expect(renderDashboard([
      createRecord(1),
      createRecord(3),
    ])).toContain('已连续执行 1 期')

    const pausedMarkup = renderDashboard([
      createRecord(1),
      createRecord(2, 'paused'),
    ])
    expect(pausedMarkup).toContain('最近一期已暂停')
    expect(pausedMarkup).not.toContain('等待首次执行')
  })
})

describe('dashboard metric rendering', () => {
  it('renders the approved fixed-budget metrics including XIRR without chart headings', () => {
    const markup = renderDashboard([createRecord(1)])

    expect(markup).toContain('当前总市值')
    expect(markup).toContain('浮动盈亏')
    expect(markup).toContain('年化收益率 (XIRR)')
    expect(markup).toContain('满 30 天且至少 2 期后显示。')
    expect(markup).toContain('执行进度')
    expect(markup).toContain('剩余可投')
    expect(markup).not.toContain('累计总投入')
    expect(markup).not.toContain('资产表现')
    expect(markup).not.toContain('投入节奏')
    expect(markup).not.toContain('VA vs 等额 DCA 对照')
  })

  it('renders XIRR and VA vs equal DCA comparison card for eligible VA plans', () => {
    const vaPlan = {
      ...plan,
      id: 'plan-va',
      strategy: 'VA',
      createdAt: '2025-01-01T00:00:00.000Z',
      assets: [{ ticker: 'SCHB', weight: 1, initialShares: 0, currentShares: 50 }],
    }
    const vaRecords = [
      {
        planId: 'plan-va',
        periodIndex: 0,
        tag: 'normal',
        date: '2025-01-01',
        totalActualAmount: 1000,
        cumulativeInvested: 1000,
        assets: [{ ticker: 'SCHB', price: 100, actualShares: 10, actualAmount: 1000 }],
      },
      {
        planId: 'plan-va',
        periodIndex: 1,
        tag: 'normal',
        date: '2025-02-01',
        totalActualAmount: 2400,
        cumulativeInvested: 3400,
        assets: [{ ticker: 'SCHB', price: 60, actualShares: 40, actualAmount: 2400 }],
      },
      {
        planId: 'plan-va',
        periodIndex: 2,
        tag: 'normal',
        date: '2025-06-01',
        totalActualAmount: 0,
        cumulativeInvested: 3400,
        assets: [{ ticker: 'SCHB', price: 100, actualShares: 0, actualAmount: 0 }],
      },
    ]

    const markup = renderToStaticMarkup(createElement(Dashboard, {
      plan: vaPlan,
      records: vaRecords,
      onNavigate: () => {},
      asOfDate: '2025-06-01',
    }))

    expect(markup).toContain('年化收益率 (XIRR)')
    expect(markup).toContain('按实际现金流日期年化。')
    expect(markup).toContain('VA vs 等额 DCA 对照')
    expect(markup).toContain('VA 跑赢')
    expect(markup).toContain('假设将累计投入按期等额买入同标的测算')
  })

  it('renders current holding shares for each ticker in the allocation table', () => {
    const markup = renderDashboard([createRecord(1)])

    expect(markup).toContain('持仓股数')
    expect(markup).toContain('3 股')
  })

  it('renders the next period number and estimated contribution date', () => {
    const markup = renderDashboard([createRecord(1)])

    expect(markup).toContain('第 2 期')
    expect(markup).toContain('预计日期')
    expect(markup).toContain('2026年9月12日')
  })

  it('shows recent investment instead of remaining budget for open-ended plans', () => {
    const markup = renderToStaticMarkup(createElement(Dashboard, {
      plan: { ...plan, budgetMode: 'open-ended' },
      records: [createRecord(1)],
      onNavigate: () => {},
    }))

    expect(markup).toContain('最近投入')
    expect(markup).not.toContain('剩余可投')
  })

  it('renders CN prices with three decimals and US prices without padded zeros', () => {
    const cnMarkup = renderToStaticMarkup(createElement(Dashboard, {
      plan: { ...plan, market: 'CN', assets: [{ ticker: '600519', weight: 1, currentShares: 3 }] },
      records: [{ ...createRecord(1), assets: [{ ticker: '600519', price: 12.345, actualShares: 0, actualAmount: 0 }] }],
      onNavigate: () => {},
    }))
    expect(cnMarkup).toContain('12.345')

    const usMarkup = renderDashboard([createRecord(1)])
    expect(usMarkup).toContain('100')
    expect(usMarkup).not.toContain('100.000')
  })
})
