// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Dashboard from './Dashboard'
import DemoModeBanner from './DemoModeBanner'
import MilestoneShareModal from './MilestoneShareModal'
import { buildReportCardData } from '../utils/reportCardCanvas'

const activePlan = {
  id: 'plan-3b',
  name: 'Core VA Plan',
  strategy: 'VA',
  market: 'US',
  budgetMode: 'fixed',
  totalBudget: 24000,
  reserveRatio: 0.2,
  totalPeriods: 12,
  currentPeriod: 2,
  frequency: 'monthly',
  createdAt: '2026-01-15T00:00:00.000Z',
  assets: [
    { ticker: 'VOO', weight: 0.6, currentShares: 10, initialShares: 0 },
    { ticker: 'QQQ', weight: 0.4, currentShares: 8, initialShares: 0 },
  ],
}

const activeRecords = [
  {
    id: 'r1',
    planId: 'plan-3b',
    periodIndex: 0,
    date: '2026-01-15',
    tag: 'normal',
    totalActualAmount: 2000,
    cumulativeInvested: 2000,
    assets: [
      { ticker: 'VOO', price: 200, actualShares: 6, actualAmount: 1200 },
      { ticker: 'QQQ', price: 200, actualShares: 4, actualAmount: 800 },
    ],
  },
  {
    id: 'r2',
    planId: 'plan-3b',
    periodIndex: 1,
    date: '2026-04-15',
    tag: 'normal',
    totalActualAmount: 1600,
    cumulativeInvested: 3600,
    assets: [
      { ticker: 'VOO', price: 200, actualShares: 4, actualAmount: 800 },
      { ticker: 'QQQ', price: 200, actualShares: 4, actualAmount: 800 },
    ],
  },
]

describe('Phase 3B UI flows', () => {
  it('offers demo portfolio button only on empty Dashboard state', () => {
    const onLoadDemo = vi.fn()
    const { rerender } = render(
      <Dashboard plan={null} records={[]} onNavigate={() => {}} onLoadDemo={onLoadDemo} />,
    )

    const demoButton = screen.getByRole('button', { name: '加载示例组合体验' })
    fireEvent.click(demoButton)
    expect(onLoadDemo).toHaveBeenCalledTimes(1)

    rerender(
      <Dashboard plan={activePlan} records={activeRecords} onNavigate={() => {}} onLoadDemo={onLoadDemo} asOfDate="2026-04-20" />,
    )
    expect(screen.queryByRole('button', { name: '加载示例组合体验' })).toBeNull()
  })

  it('shows report card and calendar buttons for active plans and completion banner for completed plans', () => {
    const onStartNewRound = vi.fn()
    const { rerender } = render(
      <Dashboard
        plan={activePlan}
        records={activeRecords}
        onNavigate={() => {}}
        onStartNewRound={onStartNewRound}
        asOfDate="2026-04-20"
      />,
    )

    expect(screen.getByRole('button', { name: '生成战报卡片' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '加入日历 (.ics)' })).toBeInTheDocument()
    expect(screen.queryByText('本轮定投计划已圆满完成')).toBeNull()

    rerender(
      <Dashboard
        plan={{ ...activePlan, totalPeriods: 2 }}
        records={activeRecords}
        onNavigate={() => {}}
        onStartNewRound={onStartNewRound}
        asOfDate="2026-04-20"
      />,
    )

    expect(screen.getByText('本轮定投计划已圆满完成')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '加入日历 (.ics)' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '沿用当前标的，开启新一轮定投' }))
    expect(onStartNewRound).toHaveBeenCalledWith(expect.objectContaining({ id: 'plan-3b' }))
  })

  it('defaults privacy masking ON in MilestoneShareModal and toggles cleanly', () => {
    const reportData = buildReportCardData({
      plan: { ...activePlan, totalPeriods: 2 },
      records: activeRecords,
      marketValue: 4000,
      valuationComplete: true,
      costBasis: 3600,
      hasKnownCost: true,
      contributionState: { status: 'completed' },
      asOfDate: '2026-04-20',
    })
    const onClose = vi.fn()
    const onStartNewRound = vi.fn()

    render(
      <MilestoneShareModal
        isOpen
        mode="completion"
        plan={{ ...activePlan, totalPeriods: 2 }}
        reportData={reportData}
        asOfDate="2026-04-20"
        onClose={onClose}
        onStartNewRound={onStartNewRound}
      />,
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('恭喜完成本轮定投计划')).toBeInTheDocument()
    const privacySwitch = screen.getByRole('switch', { name: '隐私脱敏' })
    expect(privacySwitch).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(privacySwitch)
    expect(privacySwitch).toHaveAttribute('aria-checked', 'false')

    const receiptBtn = screen.getByRole('button', { name: '回执票据' })
    expect(receiptBtn).toHaveAttribute('aria-pressed', 'true')

    const posterLightBtn = screen.getByRole('button', { name: '工业海报 · 浅' })
    fireEvent.click(posterLightBtn)
    expect(posterLightBtn).toHaveAttribute('aria-pressed', 'true')

    const posterDarkBtn = screen.getByRole('button', { name: '工业海报 · 暗' })
    fireEvent.click(posterDarkBtn)
    expect(posterDarkBtn).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders DemoModeBanner and triggers exit callback', () => {
    const onExitDemo = vi.fn()
    render(<DemoModeBanner onExitDemo={onExitDemo} />)
    expect(screen.getByText('当前为示例演示数据，不代表真实资产')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '退出并清空示例，创建我的计划' }))
    expect(onExitDemo).toHaveBeenCalledTimes(1)
  })
})
