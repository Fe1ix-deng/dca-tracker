import { getLocalDate, parseExecutionDate } from './executionDate'

export function normalizeEndedAt(value) {
  if (value === undefined || value === null || value === '') return null
  return parseExecutionDate(value) || null
}

export function getPlanRecordCount(plan, records) {
  if (!plan) return 0
  if (Array.isArray(records)) {
    return records.filter((record) => record?.planId === plan.id).length
  }
  return Math.max(0, Number(plan.currentPeriod) || 0)
}

export function isPlanNaturallyCompleted(plan, records) {
  if (!plan || plan.budgetMode === 'open-ended') return false
  const totalPeriods = Math.max(1, Number(plan.totalPeriods) || 1)
  return getPlanRecordCount(plan, records) >= totalPeriods
}

export function isPlanEndedEarly(plan, records) {
  if (!plan || plan.endedEarly !== true) return false
  if (isPlanNaturallyCompleted(plan, records)) return false
  return getPlanRecordCount(plan, records) > 0
}

export function isPlanCompleted(plan, records) {
  return isPlanNaturallyCompleted(plan, records) || isPlanEndedEarly(plan, records)
}

export function getPlanCompletionState(plan, records) {
  const isOpenEnded = plan?.budgetMode === 'open-ended'
  const totalPeriods = Math.max(1, Number(plan?.totalPeriods) || 1)
  const completedPeriods = getPlanRecordCount(plan, records)
  const isNaturallyCompleted = Boolean(plan && !isOpenEnded && completedPeriods >= totalPeriods)
  const isEndedEarly = Boolean(plan && plan.endedEarly === true && completedPeriods > 0 && !isNaturallyCompleted)
  const isCompleted = isNaturallyCompleted || isEndedEarly
  const endedAt = isEndedEarly ? normalizeEndedAt(plan?.endedAt) : null

  return {
    isCompleted,
    isNaturallyCompleted,
    isEndedEarly,
    isOpenEnded,
    completedPeriods,
    totalPeriods,
    endedAt,
  }
}

export function canEndPlanEarly(plan, records) {
  if (!plan) return { allowed: false, reason: 'missing-plan' }
  if (isPlanCompleted(plan, records)) return { allowed: false, reason: 'already-completed' }
  if (getPlanRecordCount(plan, records) < 1) return { allowed: false, reason: 'no-records' }
  return { allowed: true, reason: '' }
}

export function endPlanEarly(plan, records, { asOfDate = getLocalDate() } = {}) {
  const eligibility = canEndPlanEarly(plan, records)
  if (!eligibility.allowed) {
    return { ok: false, reason: eligibility.reason, plan }
  }
  const endedAt = normalizeEndedAt(asOfDate) || getLocalDate()
  return {
    ok: true,
    reason: '',
    plan: {
      ...plan,
      endedEarly: true,
      endedAt,
    },
  }
}

export function resumePlan(plan) {
  if (!plan || plan.endedEarly !== true) {
    return { ok: false, reason: 'not-ended-early', plan }
  }
  const { endedEarly: _endedEarly, endedAt: _endedAt, ...rest } = plan
  return {
    ok: true,
    reason: '',
    plan: rest,
  }
}

export function sanitizePlanCompletionFields(plan, completedPeriods) {
  if (!plan || typeof plan !== 'object') return plan
  const count = Math.max(0, Number(completedPeriods) || 0)
  const isOpenEnded = plan.budgetMode === 'open-ended'
  const totalPeriods = Math.max(1, Number(plan.totalPeriods) || 1)
  const isNaturallyCompleted = !isOpenEnded && count >= totalPeriods

  if (plan.endedEarly === true && count > 0 && !isNaturallyCompleted) {
    const endedAt = normalizeEndedAt(plan.endedAt)
    if (endedAt) {
      return { ...plan, endedEarly: true, endedAt }
    }
    const { endedAt: _removedEndedAt, ...rest } = plan
    return { ...rest, endedEarly: true }
  }

  if (Object.prototype.hasOwnProperty.call(plan, 'endedEarly') || Object.prototype.hasOwnProperty.call(plan, 'endedAt')) {
    const { endedEarly: _removedEarly, endedAt: _removedAt, ...rest } = plan
    return rest
  }

  return plan
}
