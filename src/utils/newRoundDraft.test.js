import { describe, expect, it } from 'vitest'
import { createNewRoundDraft } from './newRoundDraft'

describe('createNewRoundDraft', () => {
  it('inherits strategy, market, frequency, and target weights with fresh id and zeroed holdings', () => {
    const completed = {
      id: 'plan-old',
      name: '核心美股计划',
      strategy: 'VA',
      market: 'US',
      budgetMode: 'fixed',
      totalBudget: 24000,
      reserveRatio: 0.2,
      totalPeriods: 12,
      periodicTarget: 0,
      currentPeriod: 12,
      frequency: 'biweekly',
      targetAnnualReturn: 0.12,
      createdAt: '2025-01-01T00:00:00.000Z',
      splitEvents: [{ id: 's1', ticker: 'VOO', effectiveDate: '2025-06-01', newShares: 2, oldShares: 1 }],
      assets: [
        { ticker: 'VOO', name: 'VOO', weight: 0.6, currentShares: 20, initialShares: 5, initialAverageCost: 420 },
        { ticker: 'QQQ', name: 'QQQ', weight: 0.4, currentShares: 15, initialShares: 0, initialAverageCost: 0 },
      ],
    }

    const draft = createNewRoundDraft(completed, { language: 'zh-CN' })
    expect(draft.id).not.toBe(completed.id)
    expect(draft.name).toBe('核心美股计划（第 2 轮）')
    expect(draft.strategy).toBe('VA')
    expect(draft.market).toBe('US')
    expect(draft.frequency).toBe('biweekly')
    expect(draft.currentPeriod).toBe(0)
    expect(draft.createdAt).toBe('')
    expect(draft.splitEvents).toEqual([])
    expect(draft.assets).toEqual([
      {
        ticker: 'VOO',
        name: 'VOO',
        weight: 0.6,
        currentShares: '',
        initialShares: 0,
        initialSharesOriginal: 0,
        initialAverageCost: '',
        initialAverageCostOriginal: 0,
      },
      {
        ticker: 'QQQ',
        name: 'QQQ',
        weight: 0.4,
        currentShares: '',
        initialShares: 0,
        initialSharesOriginal: 0,
        initialAverageCost: '',
        initialAverageCostOriginal: 0,
      },
    ])
  })

  it('increments existing round labels in both Chinese and English', () => {
    const zhNext = createNewRoundDraft({ id: 'p1', name: '长期定投（第 2 轮）', assets: [] }, { language: 'zh-CN' })
    expect(zhNext.name).toBe('长期定投（第 3 轮）')

    const enNext = createNewRoundDraft({ id: 'p2', name: 'Core ETF (Round 2)', assets: [] }, { language: 'en-US' })
    expect(enNext.name).toBe('Core ETF (Round 3)')
  })
})
