import { describe, expect, it } from 'vitest'
import {
  canEndPlanEarly,
  endPlanEarly,
  getPlanCompletionState,
  isPlanCompleted,
  isPlanEndedEarly,
  isPlanNaturallyCompleted,
  resumePlan,
} from './planCompletion'
import { rebuildPlanState, rebuildStateAfterRecordDeletion } from './rebuildPlanState'
import { createNewRoundDraft } from './newRoundDraft'
import { getContributionState } from './contributionSchedule'
import { buildPlanCalendarIcs } from './calendarIcs'
import { buildBackupPayload, parseBackupPayload } from './backup'
import { BackupValidationError } from './backupSchema'
import { persistPlanSave } from './savePlanTransaction'
import { buildReportCardData, getReportCardVisibleFields } from './reportCardCanvas'

const fixedPlan = {
  id: 'plan-fixed',
  name: 'US Core VA',
  strategy: 'VA',
  market: 'US',
  budgetMode: 'fixed',
  totalBudget: 24000,
  reserveRatio: 0.2,
  totalPeriods: 12,
  periodicTarget: 2000,
  currentPeriod: 2,
  frequency: 'monthly',
  targetAnnualReturn: 0.1,
  createdAt: '2026-01-15T00:00:00.000Z',
  assets: [
    { ticker: 'VOO', name: 'VOO', weight: 0.6, currentShares: 10, initialShares: 0, initialSharesOriginal: 0, initialAverageCost: 0, initialAverageCostOriginal: 0 },
    { ticker: 'QQQ', name: 'QQQ', weight: 0.4, currentShares: 8, initialShares: 0, initialSharesOriginal: 0, initialAverageCost: 0, initialAverageCostOriginal: 0 },
  ],
  splitEvents: [],
}

const openEndedPlan = {
  ...fixedPlan,
  id: 'plan-open',
  name: 'Long-Term DCA',
  strategy: 'DCA',
  budgetMode: 'open-ended',
  totalBudget: 0,
  reserveRatio: 0,
  totalPeriods: 9999,
  periodicTarget: 1500,
}

const makeRecords = (planId, count = 2) => Array.from({ length: count }, (_, idx) => ({
  id: `rec-${planId}-${idx + 1}`,
  planId,
  periodIndex: idx,
  date: `2026-0${idx + 1}-15`,
  tag: 'normal',
  totalActualAmount: 2000,
  cumulativeInvested: (idx + 1) * 2000,
  assets: [
    { ticker: 'VOO', price: 200, actualShares: 6, actualAmount: 1200 },
    { ticker: 'QQQ', price: 200, actualShares: 4, actualAmount: 800 },
  ],
}))

describe('planCompletion pure model', () => {
  it('supports early completion for fixed-period plans with at least 1 record', () => {
    const records = makeRecords(fixedPlan.id, 2)
    expect(canEndPlanEarly(fixedPlan, records)).toEqual({ allowed: true, reason: '' })
    expect(isPlanCompleted(fixedPlan, records)).toBe(false)

    const ended = endPlanEarly(fixedPlan, records, { asOfDate: '2026-04-20' })
    expect(ended.ok).toBe(true)
    expect(ended.plan.endedEarly).toBe(true)
    expect(ended.plan.endedAt).toBe('2026-04-20')
    expect(isPlanCompleted(ended.plan, records)).toBe(true)
    expect(isPlanEndedEarly(ended.plan, records)).toBe(true)
    expect(isPlanNaturallyCompleted(ended.plan, records)).toBe(false)
    expect(getPlanCompletionState(ended.plan, records)).toMatchObject({
      isCompleted: true,
      isEndedEarly: true,
      isNaturallyCompleted: false,
      completedPeriods: 2,
      totalPeriods: 12,
      endedAt: '2026-04-20',
    })
  })

  it('supports manual completion for open-ended plans with at least 1 record', () => {
    const records = makeRecords(openEndedPlan.id, 3)
    const ended = endPlanEarly(openEndedPlan, records, { asOfDate: '2026-05-01' })
    expect(ended.ok).toBe(true)
    expect(ended.plan.endedEarly).toBe(true)
    expect(ended.plan.endedAt).toBe('2026-05-01')
    expect(isPlanCompleted(ended.plan, records)).toBe(true)
    expect(isPlanEndedEarly(ended.plan, records)).toBe(true)
    expect(isPlanNaturallyCompleted(ended.plan, records)).toBe(false)
  })

  it('forbids ending early when a plan has 0 records or is already naturally completed', () => {
    expect(canEndPlanEarly(fixedPlan, [])).toEqual({ allowed: false, reason: 'no-records' })
    expect(endPlanEarly(fixedPlan, [], { asOfDate: '2026-04-20' }).ok).toBe(false)

    const fullRecords = makeRecords(fixedPlan.id, 2)
    const donePlan = { ...fixedPlan, totalPeriods: 2 }
    expect(canEndPlanEarly(donePlan, fullRecords)).toEqual({ allowed: false, reason: 'already-completed' })
    expect(endPlanEarly(donePlan, fullRecords, { asOfDate: '2026-04-20' }).ok).toBe(false)
  })

  it('resumes an ended-early plan cleanly without losing fields', () => {
    const records = makeRecords(fixedPlan.id, 2)
    const ended = endPlanEarly(fixedPlan, records, { asOfDate: '2026-04-20' }).plan
    const resumed = resumePlan(ended)
    expect(resumed.ok).toBe(true)
    expect(Object.prototype.hasOwnProperty.call(resumed.plan, 'endedEarly')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(resumed.plan, 'endedAt')).toBe(false)
    expect(isPlanCompleted(resumed.plan, records)).toBe(false)
    expect(resumePlan(fixedPlan).ok).toBe(false)
  })

  it('preserves endedEarly/endedAt during rebuildPlanState and clears them if all records are deleted', () => {
    const records = makeRecords(fixedPlan.id, 1)
    const endedPlan = endPlanEarly(fixedPlan, records, { asOfDate: '2026-04-20' }).plan

    const rebuiltWithRecord = rebuildPlanState(endedPlan, records, records, { asOfDate: '2026-04-20' })
    expect(rebuiltWithRecord.nextPlan.endedEarly).toBe(true)
    expect(rebuiltWithRecord.nextPlan.endedAt).toBe('2026-04-20')

    const rebuiltAfterDelete = rebuildStateAfterRecordDeletion(endedPlan, records, records[0].id)
    expect(rebuiltAfterDelete.nextPlan.currentPeriod).toBe(0)
    expect(rebuiltAfterDelete.nextPlan.endedEarly).toBeUndefined()
    expect(rebuiltAfterDelete.nextPlan.endedAt).toBeUndefined()
    expect(isPlanCompleted(rebuiltAfterDelete.nextPlan, rebuiltAfterDelete.nextRecords)).toBe(false)
  })

  it('does not inherit endedEarly or endedAt in createNewRoundDraft', () => {
    const records = makeRecords(fixedPlan.id, 2)
    const endedPlan = endPlanEarly(fixedPlan, records, { asOfDate: '2026-04-20' }).plan
    const nextDraft = createNewRoundDraft(endedPlan, { language: 'zh-CN' })
    expect(nextDraft.endedEarly).toBeUndefined()
    expect(nextDraft.endedAt).toBeUndefined()
    expect(nextDraft.currentPeriod).toBe(0)
    expect(nextDraft.assets.map((a) => a.ticker)).toEqual(['VOO', 'QQQ'])
  })

  it('stops schedule reminders and ICS export when ended early', () => {
    const records = makeRecords(fixedPlan.id, 2)
    const endedPlan = endPlanEarly(fixedPlan, records, { asOfDate: '2026-04-20' }).plan
    const state = getContributionState({ plan: endedPlan, records, today: '2026-06-01' })
    expect(state).toEqual({ status: 'completed', nextDate: null, nextPeriod: null, reason: 'ended-early' })

    const ics = buildPlanCalendarIcs({ plan: endedPlan, records, today: '2026-06-01', nextDate: '2026-06-15' })
    expect(ics.ok).toBe(false)
    expect(ics.reason).toBe('plan-completed')
  })

  it('round-trips endedEarly/endedAt in v2.0 JSON backups and remains backward-compatible with legacy backups', () => {
    const records = makeRecords(fixedPlan.id, 2)
    const endedPlan = endPlanEarly(fixedPlan, records, { asOfDate: '2026-04-20' }).plan
    const exported = buildBackupPayload(endedPlan, [endedPlan], records)
    const parsed = parseBackupPayload(exported)
    expect(parsed.plans[0].endedEarly).toBe(true)
    expect(parsed.plans[0].endedAt).toBe('2026-04-20')

    const legacyExport = buildBackupPayload(fixedPlan, [fixedPlan], records)
    const parsedLegacy = parseBackupPayload(legacyExport)
    expect(Object.prototype.hasOwnProperty.call(parsedLegacy.plans[0], 'endedEarly')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(parsedLegacy.plans[0], 'endedAt')).toBe(false)

    // 0-record plan with endedEarly: true in backup is auto-cleaned
    const zeroRecordBackup = { ...exported, records: [] }
    const parsedZero = parseBackupPayload(zeroRecordBackup)
    expect(parsedZero.plans[0].endedEarly).toBeUndefined()
    expect(parsedZero.plans[0].endedAt).toBeUndefined()

    // Invalid types fail validation
    expect(() => parseBackupPayload({
      ...exported,
      plans: [{ ...endedPlan, endedEarly: 'yes' }],
    })).toThrow(BackupValidationError)
    expect(() => parseBackupPayload({
      ...exported,
      plans: [{ ...endedPlan, endedAt: 'not-a-date' }],
    })).toThrow(BackupValidationError)
  })

  it('rolls back all localStorage keys if persistPlanSave fails mid-write during early completion', () => {
    const records = makeRecords(fixedPlan.id, 2)
    const initialStore = new Map([
      ['dca_plans', JSON.stringify([fixedPlan])],
      ['dca_active_plan_id', JSON.stringify(fixedPlan.id)],
      ['dca_plan', JSON.stringify(fixedPlan)],
      ['dca_records', JSON.stringify(records)],
    ])

    let writes = 0
    const failingAdapter = {
      read: (key) => (initialStore.has(key) ? initialStore.get(key) : null),
      write: (key, value) => {
        writes += 1
        if (writes === 3) {
          throw new Error('QuotaExceededError')
        }
        initialStore.set(key, value)
      },
      remove: (key) => initialStore.delete(key),
    }

    const endedPlan = endPlanEarly(fixedPlan, records, { asOfDate: '2026-04-20' }).plan
    const result = persistPlanSave({
      next: { plans: [endedPlan], activePlanId: endedPlan.id, plan: endedPlan, records },
    }, failingAdapter)

    expect(result.ok).toBe(false)
    expect(result.rollbackFailed).toBe(false)
    expect(JSON.parse(initialStore.get('dca_plans'))[0].endedEarly).toBeUndefined()
    expect(JSON.parse(initialStore.get('dca_plan')).endedEarly).toBeUndefined()
  })

  it('distinguishes early completion from natural completion in report card fields (zh & en)', () => {
    const fixedRecords = makeRecords(fixedPlan.id, 2)
    const endedFixed = endPlanEarly(fixedPlan, fixedRecords, { asOfDate: '2026-04-20' }).plan
    const fixedReport = buildReportCardData({
      plan: endedFixed,
      records: fixedRecords,
      marketValue: 4400,
      valuationComplete: true,
      costBasis: 4000,
      hasKnownCost: true,
      asOfDate: '2026-04-20',
    })
    expect(fixedReport.isEndedEarly).toBe(true)
    expect(fixedReport.isCompleted).toBe(true)

    const zhFixed = getReportCardVisibleFields(fixedReport, { language: 'zh-CN' })
    expect(zhFixed.badgeText).toBe('提前结项 · 第 2 / 12 期')
    expect(zhFixed.progressText).toBe('提前结项 · 第 2 / 12 期')

    const enFixed = getReportCardVisibleFields(fixedReport, { language: 'en-US' })
    expect(enFixed.badgeText).toBe('ENDED EARLY · 2/12')
    expect(enFixed.progressText).toBe('Ended early · 2 / 12')

    const openRecords = makeRecords(openEndedPlan.id, 3)
    const endedOpen = endPlanEarly(openEndedPlan, openRecords, { asOfDate: '2026-05-01' }).plan
    const openReport = buildReportCardData({
      plan: endedOpen,
      records: openRecords,
      marketValue: 6600,
      valuationComplete: true,
      costBasis: 6000,
      hasKnownCost: true,
      asOfDate: '2026-05-01',
    })
    const zhOpen = getReportCardVisibleFields(openReport, { language: 'zh-CN' })
    expect(zhOpen.badgeText).toBe('阶段结项 · 累计 3 期')
    const enOpen = getReportCardVisibleFields(openReport, { language: 'en-US' })
    expect(enOpen.badgeText).toBe('PLAN ARCHIVED · 3P')
  })
})
