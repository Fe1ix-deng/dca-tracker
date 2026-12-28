// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Dashboard from './Dashboard'
import MilestoneShareModal from './MilestoneShareModal'
import OperationPanel from './OperationPanel'
import PlanCompletionSection from './PlanCompletionSection'
import { buildReportCardData } from '../utils/reportCardCanvas'

const basePlan = {
  id: 'plan-early-ui',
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

const sampleRecords = [
  {
    id: 'r1',
    planId: 'plan-early-ui',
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
    planId: 'plan-early-ui',
    periodIndex: 1,
    date: '2026-02-15',
    tag: 'normal',
    totalActualAmount: 2000,
    cumulativeInvested: 4000,
    assets: [
      { ticker: 'VOO', price: 200, actualShares: 6, actualAmount: 1200 },
      { ticker: 'QQQ', price: 200, actualShares: 4, actualAmount: 800 },
    ],
  },
]

describe('Early completion & resume UI flows', () => {
  it('disables early completion when there are 0 records and confirms/resumes cleanly', () => {
    const onEndPlanEarly = vi.fn(() => ({ ok: true }))
    const onResumePlan = vi.fn(() => ({ ok: true }))

    const { rerender } = render(
      <PlanCompletionSection
        plan={{ ...basePlan, currentPeriod: 0 }}
        records={[]}
        onEndPlanEarly={onEndPlanEarly}
        onResumePlan={onResumePlan}
      />,
    )

    const disabledBtn = screen.getByRole('button', { name: '提前结束定投' })
    expect(disabledBtn).toBeDisabled()
    expect(screen.getByText('至少记录 1 期后可提前结项')).toBeInTheDocument()

    // Open-ended plan with records shows open-ended label and inline confirmation
    rerender(
      <PlanCompletionSection
        plan={{ ...basePlan, budgetMode: 'open-ended' }}
        records={sampleRecords}
        onEndPlanEarly={onEndPlanEarly}
        onResumePlan={onResumePlan}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '结束当前定投计划' }))
    expect(screen.getByText('仅停止后续定投提醒与期数推进，不会清仓或删除任何持仓与历史记录，随时可恢复。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '确认结项' }))
    expect(onEndPlanEarly).toHaveBeenCalledWith('plan-early-ui')

    // Ended-early state switches to one-click Resume
    rerender(
      <PlanCompletionSection
        plan={{ ...basePlan, endedEarly: true, endedAt: '2026-04-20' }}
        records={sampleRecords}
        onEndPlanEarly={onEndPlanEarly}
        onResumePlan={onResumePlan}
      />,
    )

    const resumeBtn = screen.getByRole('button', { name: '恢复定投' })
    fireEvent.click(resumeBtn)
    expect(onResumePlan).toHaveBeenCalledWith('plan-early-ui')
  })

  it('shows archived completion banner and hides calendar/operation CTAs on Dashboard', () => {
    const onStartNewRound = vi.fn()
    render(
      <Dashboard
        plan={{ ...basePlan, endedEarly: true, endedAt: '2026-04-20' }}
        records={sampleRecords}
        onNavigate={() => {}}
        onStartNewRound={onStartNewRound}
        asOfDate="2026-04-20"
      />,
    )

    expect(screen.getByText('本轮定投计划已结项')).toBeInTheDocument()
    expect(screen.getByText('已提前结项 · 共完成 2 / 12 期，历史记录与持仓已完整保留。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '加入日历 (.ics)' })).toBeNull()
    expect(screen.queryByRole('button', { name: /进入本期操作/ })).toBeNull()
    expect(screen.getByRole('button', { name: '查看战报卡片' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '沿用当前标的，开启新一轮定投' }))
    expect(onStartNewRound).toHaveBeenCalledWith(expect.objectContaining({ id: 'plan-early-ui' }))
  })

  it('locks OperationPanel submission when plan is ended early and offers quick navigation', () => {
    const onNavigate = vi.fn()
    const onSaveRecord = vi.fn()
    render(
      <OperationPanel
        plan={{ ...basePlan, endedEarly: true, endedAt: '2026-04-20' }}
        records={sampleRecords}
        onSaveRecord={onSaveRecord}
        onNavigate={onNavigate}
        asOfDate="2026-04-20"
      />,
    )

    expect(screen.getByText('该计划已结项')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '确认记录本期操作' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '查看总览' }))
    expect(onNavigate).toHaveBeenCalledWith('dashboard')

    fireEvent.click(screen.getByRole('button', { name: '去设置恢复定投' }))
    expect(onNavigate).toHaveBeenCalledWith('settings')
  })

  it('renders honest early-completion copy in MilestoneShareModal', () => {
    const endedPlan = { ...basePlan, endedEarly: true, endedAt: '2026-04-20' }
    const reportData = buildReportCardData({
      plan: endedPlan,
      records: sampleRecords,
      marketValue: 4400,
      valuationComplete: true,
      costBasis: 4000,
      hasKnownCost: true,
      asOfDate: '2026-04-20',
    })

    render(
      <MilestoneShareModal
        isOpen
        mode="completion"
        plan={endedPlan}
        reportData={reportData}
        asOfDate="2026-04-20"
        onClose={() => {}}
        onStartNewRound={() => {}}
      />,
    )

    expect(screen.getByText('本轮定投计划已结项')).toBeInTheDocument()
    expect(screen.getByText('已完成 2 / 12 期纪律执行，计划已提前结项。')).toBeInTheDocument()
  })
})
