import { getContributionState } from './contributionSchedule'
import { downloadFile } from './download'
import { isPlanCompleted } from './planCompletion'

export const DCA_TOOL_URL = 'https://dca.020023.xyz'

const FREQUENCY_RRULE_MAP = {
  weekly: 'FREQ=WEEKLY',
  biweekly: 'FREQ=WEEKLY;INTERVAL=2',
  monthly: 'FREQ=MONTHLY',
  quarterly: 'FREQ=MONTHLY;INTERVAL=3',
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function parseDateParts(value) {
  const match = String(value || '').trim().slice(0, 10).match(DATE_PATTERN)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))

  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return null
  }

  return { year, month, day }
}

function formatIcsDate({ year, month, day }) {
  return `${year}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`
}

function addOneDay(parts) {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day))
  date.setUTCDate(date.getUTCDate() + 1)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  }
}

function formatUtcTimestamp(dateInput) {
  const date = dateInput instanceof Date && Number.isFinite(dateInput.getTime())
    ? dateInput
    : new Date()
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  const hh = String(date.getUTCHours()).padStart(2, '0')
  const mm = String(date.getUTCMinutes()).padStart(2, '0')
  const ss = String(date.getUTCSeconds()).padStart(2, '0')
  return `${y}${m}${d}T${hh}${mm}${ss}Z`
}

function utf8CharByteLength(char) {
  const codePoint = char.codePointAt(0)
  if (codePoint <= 0x7f) return 1
  if (codePoint <= 0x7ff) return 2
  if (codePoint <= 0xffff) return 3
  return 4
}

/**
 * Escapes RFC 5545 TEXT values (\, ;, ,, and line breaks).
 */
export function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

/**
 * Folds a single iCalendar content line so no line exceeds 75 UTF-8 octets
 * (RFC 5545 Section 3.1) without splitting multi-byte UTF-8 characters.
 */
export function foldIcsLine(line, maxOctets = 75) {
  const text = String(line ?? '')
  const segments = []
  let current = ''
  let currentBytes = 0
  let limit = maxOctets

  for (const char of text) {
    const charBytes = utf8CharByteLength(char)
    if (current && currentBytes + charBytes > limit) {
      segments.push(current)
      current = char
      currentBytes = charBytes
      // Continuation lines start with a single SPACE octet (1 byte)
      limit = Math.max(4, maxOctets - 1)
    } else {
      current += char
      currentBytes += charBytes
    }
  }

  if (current || segments.length === 0) {
    segments.push(current)
  }

  return segments.join('\r\n ')
}

export function getFrequencyRRuleBase(frequency) {
  return FREQUENCY_RRULE_MAP[String(frequency || '').toLowerCase()] || null
}

function sanitizeUidPart(value) {
  return String(value || 'plan')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'plan'
}

export function getCalendarIcsFilename(plan, nextDate = '') {
  const safeName = String(plan?.name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32)
  const dateTag = String(nextDate || '').slice(0, 7)
  const parts = ['dca-schedule', safeName, dateTag].filter(Boolean)
  return `${parts.join('-')}.ics`
}

/**
 * Builds an RFC 5545 compliant recurring .ics calendar file for a DCA/VA plan.
 */
export function buildPlanCalendarIcs({
  plan,
  records = [],
  today,
  nextDate: explicitNextDate,
  remainingPeriods: explicitRemainingPeriods,
  language = 'zh-CN',
  now,
} = {}) {
  if (!plan || typeof plan !== 'object') {
    return { ok: false, reason: 'missing-plan', content: '', filename: '' }
  }

  const rruleBase = getFrequencyRRuleBase(plan.frequency)
  if (!rruleBase) {
    return { ok: false, reason: 'invalid-frequency', content: '', filename: '' }
  }

  const isOpenEnded = plan.budgetMode === 'open-ended'
  const planRecords = (Array.isArray(records) ? records : []).filter((record) => record.planId === plan.id)
  const completedPeriods = planRecords.length
  const totalPeriods = Math.max(1, Number(plan.totalPeriods) || 1)
  const remainingPeriods = Number.isSafeInteger(explicitRemainingPeriods)
    ? explicitRemainingPeriods
    : isOpenEnded
      ? null
      : Math.max(0, totalPeriods - completedPeriods)

  if (isPlanCompleted(plan, planRecords) || (!isOpenEnded && remainingPeriods <= 0)) {
    return { ok: false, reason: 'plan-completed', content: '', filename: '' }
  }

  let resolvedNextDate = explicitNextDate || ''
  if (!resolvedNextDate && today) {
    const contributionState = getContributionState({ plan, records, today })
    if (contributionState.status === 'completed') {
      return { ok: false, reason: 'plan-completed', content: '', filename: '' }
    }
    resolvedNextDate = contributionState.nextDate || ''
  }

  const startParts = parseDateParts(resolvedNextDate)
  if (!startParts) {
    return { ok: false, reason: 'invalid-date', content: '', filename: '' }
  }

  const endParts = addOneDay(startParts)
  const dtStart = formatIcsDate(startParts)
  const dtEnd = formatIcsDate(endParts)
  const dtStamp = formatUtcTimestamp(now)
  const isEnglish = language === 'en-US'
  const strategyLabel = plan.strategy === 'VA'
    ? (isEnglish ? 'VA' : 'VA 定投')
    : (isEnglish ? 'DCA' : 'DCA 定投')
  const planName = String(plan.name || '').trim() || (isEnglish ? 'DCA Plan' : '定投计划')
  const summary = isEnglish
    ? `DCA Reminder: ${planName} (${strategyLabel})`
    : `定投提醒：${planName}（${strategyLabel}）`

  const assetsSummary = (Array.isArray(plan.assets) ? plan.assets : [])
    .map((asset) => `${asset.ticker} ${Math.round((Number(asset.weight) || 0) * 100)}%`)
    .join(' / ')

  const descriptionLines = isEnglish
    ? [
      `Plan: ${planName}`,
      `Strategy: ${strategyLabel}`,
      assetsSummary ? `Targets: ${assetsSummary}` : '',
      !isOpenEnded ? `Remaining periods: ${remainingPeriods}` : 'Mode: Open-ended',
      `Open DCA Tracker: ${DCA_TOOL_URL}`,
    ].filter(Boolean)
    : [
      `计划：${planName}`,
      `策略：${strategyLabel}`,
      assetsSummary ? `目标配置：${assetsSummary}` : '',
      !isOpenEnded ? `剩余期数：${remainingPeriods} 期` : '模式：无限定投',
      `打开工具记录本期操作：${DCA_TOOL_URL}`,
    ].filter(Boolean)

  const alarmDescription = isEnglish
    ? `Time to execute your scheduled ${strategyLabel} contribution for ${planName}.`
    : `今天是「${planName}」计划执行日，记得打开工具记录本期定投。`

  const rrule = !isOpenEnded && remainingPeriods >= 1
    ? `${rruleBase};COUNT=${remainingPeriods}`
    : rruleBase

  const uid = `dca-${sanitizeUidPart(plan.id)}-${dtStart}@dca.020023.xyz`

  const rawLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DCA Tracker//dca.020023.xyz//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `RRULE:${rrule}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    `URL:${DCA_TOOL_URL}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT9H',
    `DESCRIPTION:${escapeIcsText(alarmDescription)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]

  const content = `${rawLines.map((line) => foldIcsLine(line)).join('\r\n')}\r\n`
  const filename = getCalendarIcsFilename(plan, resolvedNextDate)

  return {
    ok: true,
    reason: '',
    content,
    filename,
    nextDate: resolvedNextDate,
    remainingPeriods,
  }
}

export function downloadPlanCalendarIcs(options) {
  const result = buildPlanCalendarIcs(options)
  if (!result.ok) return result
  downloadFile(result.filename, result.content, 'text/calendar;charset=utf-8')
  return result
}
