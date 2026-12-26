import { describe, expect, it } from 'vitest'
import {
  buildPlanCalendarIcs,
  DCA_TOOL_URL,
  escapeIcsText,
  foldIcsLine,
  getCalendarIcsFilename,
} from './calendarIcs'

function unfoldIcs(ics) {
  return ics.replace(/\r\n[ \t]/g, '')
}

const basePlan = {
  id: 'plan-ics-1',
  name: '核心美股, VA; 计划',
  strategy: 'VA',
  market: 'US',
  budgetMode: 'fixed',
  totalBudget: 24000,
  reserveRatio: 0.2,
  totalPeriods: 12,
  currentPeriod: 4,
  frequency: 'monthly',
  createdAt: '2026-01-15T00:00:00.000Z',
  assets: [
    { ticker: 'VOO', weight: 0.6 },
    { ticker: 'QQQ', weight: 0.4 },
  ],
}

const sampleRecords = [
  { id: 'r1', planId: 'plan-ics-1', periodIndex: 0, date: '2026-01-15' },
  { id: 'r2', planId: 'plan-ics-1', periodIndex: 1, date: '2026-02-15' },
  { id: 'r3', planId: 'plan-ics-1', periodIndex: 2, date: '2026-03-15' },
  { id: 'r4', planId: 'plan-ics-1', periodIndex: 3, date: '2026-04-15' },
]

describe('calendarIcs', () => {
  it('escapes RFC 5545 special characters and line breaks', () => {
    expect(escapeIcsText('A, B; C\\D\nLine2\r\nLine3')).toBe('A\\, B\\; C\\\\D\\nLine2\\nLine3')
  })

  it('folds lines to at most 75 UTF-8 octets without breaking multi-byte characters', () => {
    const encoder = new TextEncoder()
    const longLine = `DESCRIPTION:${'定投提醒测试数据,'.repeat(12)}`
    const folded = foldIcsLine(longLine)
    const physicalLines = folded.split('\r\n')

    expect(physicalLines.length).toBeGreaterThan(1)
    physicalLines.forEach((line) => {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75)
    })
    expect(unfoldIcs(folded)).toBe(longLine)
  })

  it('generates RFC 5545 monthly recurring calendar with COUNT, VALARM, URL, and escaped fields', () => {
    const result = buildPlanCalendarIcs({
      plan: basePlan,
      records: sampleRecords,
      today: '2026-05-01',
      language: 'zh-CN',
      now: new Date('2026-05-01T12:00:00Z'),
    })

    expect(result.ok).toBe(true)
    expect(result.nextDate).toBe('2026-05-15')
    expect(result.remainingPeriods).toBe(8)
    expect(result.content).toContain('\r\n')

    const unfolded = unfoldIcs(result.content)
    expect(unfolded).toContain('BEGIN:VCALENDAR')
    expect(unfolded).toContain('VERSION:2.0')
    expect(unfolded).toContain('DTSTAMP:20260501T120000Z')
    expect(unfolded).toContain('DTSTART;VALUE=DATE:20260515')
    expect(unfolded).toContain('DTEND;VALUE=DATE:20260516')
    expect(unfolded).toContain('RRULE:FREQ=MONTHLY;COUNT=8')
    expect(unfolded).toContain('SUMMARY:定投提醒：核心美股\\, VA\\; 计划（VA 定投）')
    expect(unfolded).toContain(`URL:${DCA_TOOL_URL}`)
    expect(unfolded).toContain('BEGIN:VALARM')
    expect(unfolded).toContain('ACTION:DISPLAY')
    expect(unfolded).toContain('TRIGGER:PT9H')
    expect(unfolded).toContain('END:VALARM')
    expect(unfolded).toContain('END:VCALENDAR')
  })

  it('supports biweekly and weekly frequencies accurately', () => {
    const biweekly = buildPlanCalendarIcs({
      plan: { ...basePlan, frequency: 'biweekly' },
      records: sampleRecords,
      today: '2026-04-20',
      language: 'en-US',
      now: new Date('2026-04-20T00:00:00Z'),
    })
    expect(biweekly.ok).toBe(true)
    expect(biweekly.nextDate).toBe('2026-04-29')
    const unfoldedBiweekly = unfoldIcs(biweekly.content)
    expect(unfoldedBiweekly).toContain('DTSTART;VALUE=DATE:20260429')
    expect(unfoldedBiweekly).toContain('DTEND;VALUE=DATE:20260430')
    expect(unfoldedBiweekly).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=8')
    expect(unfoldedBiweekly).toContain('SUMMARY:DCA Reminder: 核心美股\\, VA\\; 计划 (VA)')

    const weekly = buildPlanCalendarIcs({
      plan: { ...basePlan, frequency: 'weekly', totalPeriods: 10 },
      records: sampleRecords,
      nextDate: '2026-05-01',
      language: 'en-US',
      now: new Date('2026-05-01T00:00:00Z'),
    })
    expect(weekly.ok).toBe(true)
    expect(unfoldIcs(weekly.content)).toContain('RRULE:FREQ=WEEKLY;COUNT=6')
  })

  it('omits COUNT for open-ended plans', () => {
    const openEnded = buildPlanCalendarIcs({
      plan: { ...basePlan, budgetMode: 'open-ended', frequency: 'monthly' },
      records: sampleRecords,
      today: '2026-05-01',
    })
    expect(openEnded.ok).toBe(true)
    expect(openEnded.remainingPeriods).toBeNull()
    const unfolded = unfoldIcs(openEnded.content)
    expect(unfolded).toContain('RRULE:FREQ=MONTHLY\r\n')
    expect(unfolded).not.toContain('COUNT=')
  })

  it('refuses to generate reminders for completed plans or unsupported frequencies', () => {
    const completed = buildPlanCalendarIcs({
      plan: { ...basePlan, totalPeriods: 4 },
      records: sampleRecords,
      today: '2026-05-01',
    })
    expect(completed.ok).toBe(false)
    expect(completed.reason).toBe('plan-completed')

    const badFreq = buildPlanCalendarIcs({
      plan: { ...basePlan, frequency: 'daily' },
      records: sampleRecords,
      today: '2026-05-01',
    })
    expect(badFreq.ok).toBe(false)
    expect(badFreq.reason).toBe('invalid-frequency')
  })

  it('produces clean filenames', () => {
    expect(getCalendarIcsFilename({ name: 'US Core VA' }, '2026-05-15')).toBe('dca-schedule-us-core-va-2026-05.ics')
    expect(getCalendarIcsFilename({ name: '中文计划' }, '2026-05-15')).toBe('dca-schedule-2026-05.ics')
  })
})
