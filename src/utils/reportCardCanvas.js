import { formatMoney, formatSignedMoney } from './money'
import { getPlanCompletionState } from './planCompletion'

export const REPORT_CARD_WIDTH = 540
export const REPORT_CARD_HEIGHT = 720
export const REPORT_CARD_SCALE = 2
export const REPORT_CARD_WATERMARK = 'dca.020023.xyz'
export const REPORT_CARD_THEMES = ['receipt', 'poster-light', 'poster-dark']

const FONT_SANS =
  '-apple-system, BlinkMacSystemFont, "Public Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'
const FONT_MONO = '"SFMono-Regular", ui-monospace, Menlo, Monaco, Consolas, monospace'

const POSTER_LIGHT_SWATCHES = ['#111111', '#D63A26', '#5C5A55', '#8E8B84', '#BDB9B0']
const POSTER_DARK_SWATCHES = ['#F2EFE9', '#D63A26', '#9B9EA6', '#676B73', '#45484F']

export function normalizeReportCardTheme(theme) {
  if (theme === 'receipt' || theme === 'poster-light' || theme === 'poster-dark') {
    return theme
  }
  if (theme === 'light') return 'poster-light'
  if (theme === 'dark') return 'poster-dark'
  return 'receipt'
}

function formatCompactDate(value) {
  const iso = String(value || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '--'
  return iso.replace(/-/g, '.')
}

function formatSignedPercent(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '--'
  }
  const numeric = Number(value)
  return `${numeric >= 0 ? '+' : ''}${numeric.toFixed(2)}%`
}

function formatExcessParts(value, language) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return { text: '--', number: '--', unit: '' }
  }
  const numeric = Number(value)
  const number = `${numeric >= 0 ? '+' : ''}${numeric.toFixed(2)}`
  const unit = language === 'en-US' ? 'pp' : '个百分点'
  return {
    text: language === 'en-US' ? `${number} ${unit}` : `${number}${unit}`,
    number,
    unit,
  }
}

function getDisplayAssets(assets, isEnglish) {
  const list = Array.isArray(assets) ? assets : []
  if (list.length <= 5) {
    return list.map((asset) => ({
      ticker: asset.ticker,
      weightPct: asset.weightPct,
      isOverflow: false,
    }))
  }
  const head = list.slice(0, 4).map((asset) => ({
    ticker: asset.ticker,
    weightPct: asset.weightPct,
    isOverflow: false,
  }))
  const rest = list.slice(4)
  const restWeight = Number(
    rest.reduce((sum, item) => sum + (Number(item.weightPct) || 0), 0).toFixed(1),
  )
  head.push({
    ticker: isEnglish ? `${rest.length} more` : `其余 ${rest.length} 项`,
    weightPct: restWeight,
    isOverflow: true,
  })
  return head
}

function hashSeed(input) {
  let hash = 2166136261
  const text = String(input || 'dca-tracker')
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function buildBarcodePattern(seedText, targetWidth) {
  let state = hashSeed(seedText) || 1337
  const bars = []
  let x = 0

  // Start guard
  bars.push({ x: 0, w: 2 }, { x: 4, w: 1 })
  x = 8

  while (x < targetWidth - 10) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const barW = 1 + (state % 3)
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const gapW = 1 + (state % 3)
    if (x + barW <= targetWidth - 8) {
      bars.push({ x, w: barW })
    }
    x += barW + gapW
  }

  // End guard
  bars.push({ x: targetWidth - 6, w: 1 }, { x: targetWidth - 3, w: 2 })
  return bars
}

/**
 * Builds the structured dataset used to preview and draw a milestone/completion report card.
 */
export function buildReportCardData({
  plan,
  records = [],
  marketValue = null,
  valuationComplete = false,
  costBasis = null,
  hasKnownCost = false,
  xirrResult = null,
  vaBenchmark = null,
  contributionState = null,
  asOfDate = '',
} = {}) {
  const planRecords = (Array.isArray(records) ? records : [])
    .filter((record) => record.planId === plan?.id)
    .slice()
    .sort((left, right) => left.periodIndex - right.periodIndex)

  const firstRecord = planRecords[0] || null
  const latestRecord = planRecords[planRecords.length - 1] || null
  const completionState = getPlanCompletionState(plan, planRecords)
  const isOpenEnded = completionState.isOpenEnded
  const totalPeriods = completionState.totalPeriods
  const completedPeriods = completionState.completedPeriods
  const isEndedEarly = completionState.isEndedEarly
  const isNaturallyCompleted = completionState.isNaturallyCompleted
  const isCompleted = completionState.isCompleted || contributionState?.status === 'completed'

  const startDate = firstRecord ? String(firstRecord.date || '').slice(0, 10) : ''
  const endDate =
    completionState.endedAt || (latestRecord ? String(latestRecord.date || '').slice(0, 10) : '')

  const totalInvested = Number(latestRecord?.cumulativeInvested) || 0
  const floatingProfit =
    hasKnownCost && valuationComplete && costBasis !== null ? marketValue - costBasis : null
  const cumulativeReturnPct =
    floatingProfit !== null && costBasis > 0 ? (floatingProfit / costBasis) * 100 : null

  const xirrPct =
    xirrResult?.status === 'ok' && Number.isFinite(Number(xirrResult.annualizedPct))
      ? Number(xirrResult.annualizedPct)
      : null

  const vaApplicable = Boolean(vaBenchmark?.applicable && vaBenchmark?.status === 'ok')
  const vaExcessPct =
    vaApplicable && Number.isFinite(Number(vaBenchmark.excessReturnPct))
      ? Number(vaBenchmark.excessReturnPct)
      : null
  const vaOutcome = vaApplicable ? vaBenchmark.outcome : null

  const assets = (Array.isArray(plan?.assets) ? plan.assets : []).map((asset) => ({
    ticker: String(asset.ticker || '').toUpperCase(),
    weightPct: Number(((Number(asset.weight) || 0) * 100).toFixed(1)),
  }))

  return {
    planId: plan?.id || '',
    planName: String(plan?.name || '').trim(),
    strategy: plan?.strategy === 'VA' ? 'VA' : 'DCA',
    market: plan?.market === 'CN' ? 'CN' : 'US',
    frequency: plan?.frequency === 'biweekly' ? 'biweekly' : 'monthly',
    isOpenEnded,
    isCompleted,
    isEndedEarly,
    isNaturallyCompleted,
    endedAt: completionState.endedAt,
    completedPeriods,
    totalPeriods,
    startDate,
    endDate: endDate || String(asOfDate || '').slice(0, 10),
    assets,
    cumulativeReturnPct,
    xirrPct,
    vaExcessPct,
    vaOutcome,
    totalInvestedFormatted: formatMoney(totalInvested, plan),
    marketValueFormatted:
      valuationComplete && marketValue !== null ? formatMoney(marketValue, plan) : '--',
    floatingProfitFormatted:
      floatingProfit !== null ? formatSignedMoney(floatingProfit, plan) : '--',
    floatingProfitPositive: floatingProfit !== null ? floatingProfit >= 0 : null,
    watermark: REPORT_CARD_WATERMARK,
  }
}

export function getReportCardFilename({ asOfDate } = {}) {
  const dateSource = /^\d{4}-\d{2}/.test(String(asOfDate || ''))
    ? String(asOfDate)
    : new Date().toISOString()
  return `dca-report-${dateSource.slice(0, 7)}.png`
}

/**
 * Pure view-model resolving what text/sections are visible under the chosen privacy & language options.
 * Shared by both the Canvas 2D renderer and unit tests.
 */
export function getReportCardVisibleFields(
  data,
  { privacyMode = true, showPlanName = true, language = 'zh-CN' } = {},
) {
  const isEnglish = language === 'en-US'
  const strategyLabel =
    data.strategy === 'VA'
      ? isEnglish
        ? 'VA Strategy'
        : 'VA 价值平均'
      : isEnglish
        ? 'DCA Strategy'
        : 'DCA 定额投资'
  const marketLabel =
    data.market === 'CN' ? (isEnglish ? 'A-Share' : 'A股') : isEnglish ? 'US Equity' : '美股'

  const badgeText = data.isEndedEarly
    ? data.isOpenEnded
      ? isEnglish
        ? `ARCHIVED · ${data.completedPeriods}P`
        : `阶段结项 · ${data.completedPeriods} 期`
      : isEnglish
        ? `ENDED EARLY · ${data.completedPeriods}/${data.totalPeriods}`
        : `提前结项 · ${data.completedPeriods} / ${data.totalPeriods} 期`
    : data.isCompleted
      ? isEnglish
        ? 'COMPLETED'
        : '圆满完成'
      : isEnglish
        ? `MILESTONE · P.${data.completedPeriods}`
        : `阶段战报 · 第 ${data.completedPeriods} 期`

  const title = showPlanName
    ? data.planName || (isEnglish ? 'My DCA Portfolio' : '我的定投计划')
    : isEnglish
      ? 'Disciplined DCA Report'
      : '定投执行战报'

  const progressText = data.isEndedEarly
    ? data.isOpenEnded
      ? isEnglish
        ? `${data.completedPeriods} periods archived`
        : `累计 ${data.completedPeriods} 期`
      : isEnglish
        ? `${data.completedPeriods} / ${data.totalPeriods} periods`
        : `${data.completedPeriods} / ${data.totalPeriods} 期`
    : data.isOpenEnded
      ? isEnglish
        ? `${data.completedPeriods} periods`
        : `已坚持 ${data.completedPeriods} 期`
      : isEnglish
        ? `${data.completedPeriods} / ${data.totalPeriods} periods`
        : `已坚持 ${data.completedPeriods} / ${data.totalPeriods} 期`

  const startFormatted = formatCompactDate(data.startDate)
  const endFormatted = formatCompactDate(data.endDate)
  const hasRange =
    Boolean(data.startDate) &&
    Boolean(data.endDate) &&
    data.startDate !== data.endDate &&
    data.completedPeriods > 1
  const spanText = hasRange
    ? `${startFormatted} — ${endFormatted}`
    : data.startDate
      ? startFormatted
      : endFormatted

  const highlights = []
  if (data.xirrPct !== null) {
    const formatted = formatSignedPercent(data.xirrPct)
    highlights.push({
      id: 'xirr',
      label: isEnglish ? 'Annualized (XIRR)' : '年化收益率 (XIRR)',
      value: formatted,
      valueNumber: formatted,
      valueUnit: '',
      positive: data.xirrPct >= 0,
    })
  }
  if (data.strategy === 'VA' && data.vaExcessPct !== null) {
    const label =
      data.vaOutcome === 'outperform'
        ? isEnglish
          ? 'VA vs. Equal DCA'
          : 'VA 跑赢同期等额 DCA'
        : data.vaOutcome === 'underperform'
          ? isEnglish
            ? 'VA vs. Equal DCA'
            : 'VA 对比同期等额 DCA'
          : isEnglish
            ? 'VA vs. Equal DCA'
            : 'VA 与同期等额 DCA 持平'
    const parts = formatExcessParts(data.vaExcessPct, language)
    highlights.push({
      id: 'va-excess',
      label,
      value: parts.text,
      valueNumber: parts.number,
      valueUnit: parts.unit,
      positive: data.vaExcessPct >= 0,
    })
  }

  const financialRows = privacyMode
    ? null
    : [
        {
          id: 'invested',
          label: isEnglish ? 'Total Invested' : '累计投入',
          value: data.totalInvestedFormatted,
          tone: 'neutral',
        },
        {
          id: 'marketValue',
          label: isEnglish ? 'Market Value' : '当前市值',
          value: data.marketValueFormatted,
          tone: 'neutral',
        },
      ]

  const progressCells = data.isOpenEnded
    ? { mode: 'open-ended', total: 0, filled: data.completedPeriods }
    : data.totalPeriods <= 12
      ? {
          mode: 'discrete',
          total: Math.max(1, data.totalPeriods),
          filled: Math.min(Math.max(0, data.completedPeriods), Math.max(1, data.totalPeriods)),
        }
      : {
          mode: 'discrete',
          total: 10,
          filled: Math.min(
            10,
            Math.max(0, Math.round((data.completedPeriods / Math.max(1, data.totalPeriods)) * 10)),
          ),
        }

  return {
    privacyMode: Boolean(privacyMode),
    strategyLabel,
    marketLabel,
    badgeText,
    title,
    progressText,
    progressCells,
    progressRatio: data.isOpenEnded
      ? 1
      : Math.min(1, Math.max(0, data.completedPeriods / Math.max(1, data.totalPeriods))),
    spanText,
    returnLabel: isEnglish ? 'Cumulative Return' : '累计收益率',
    returnValue: formatSignedPercent(data.cumulativeReturnPct),
    returnPositive: data.cumulativeReturnPct === null ? null : data.cumulativeReturnPct >= 0,
    highlights,
    financialRows,
    allocationTitle: isEnglish ? 'Portfolio' : '标的组合',
    assets: data.assets,
    displayAssets: getDisplayAssets(data.assets, isEnglish),
    watermark: data.watermark || REPORT_CARD_WATERMARK,
  }
}

function truncateText(ctx, text, maxWidth) {
  const raw = String(text || '')
  if (maxWidth <= 0) return ''
  if (ctx.measureText(raw).width <= maxWidth) return raw
  let end = raw.length
  while (end > 1 && ctx.measureText(`${raw.slice(0, end)}…`).width > maxWidth) {
    end -= 1
  }
  return `${raw.slice(0, end)}…`
}

function drawDiscreteProgress(ctx, { x, y, width, height, progressCells, fillColor, strokeColor, bgColor }) {
  if (progressCells.mode === 'open-ended') {
    ctx.fillStyle = fillColor
    ctx.fillRect(x, y, width, height)
    // Draw refined vertical scale ticks across the solid bar
    const tickCount = 10
    const step = width / tickCount
    ctx.fillStyle = bgColor
    for (let i = 1; i < tickCount; i += 1) {
      const tx = Math.round(x + i * step)
      ctx.fillRect(tx, y + Math.floor(height * 0.45), 1.5, Math.ceil(height * 0.55))
    }
    return
  }

  const count = Math.max(1, progressCells.total)
  const gap = count >= 10 ? 5 : 6
  const cellW = (width - (count - 1) * gap) / count

  for (let i = 0; i < count; i += 1) {
    const cx = x + i * (cellW + gap)
    if (i < progressCells.filled) {
      ctx.fillStyle = fillColor
      ctx.fillRect(cx, y, cellW, height)
    } else {
      ctx.fillStyle = bgColor
      ctx.fillRect(cx, y, cellW, height)
      ctx.strokeStyle = strokeColor
      ctx.lineWidth = 1.5
      ctx.strokeRect(cx + 0.75, y + 0.75, Math.max(1, cellW - 1.5), Math.max(1, height - 1.5))
    }
  }
}

function drawRightAlignedMetricValue(ctx, {
  rightX,
  y,
  numberText,
  unitText,
  numberFont,
  unitFont,
  color,
  gap = 3,
}) {
  ctx.fillStyle = color
  ctx.textAlign = 'right'
  if (unitText) {
    ctx.font = unitFont
    const unitW = ctx.measureText(unitText).width
    ctx.fillText(unitText, rightX, y)
    ctx.font = numberFont
    ctx.fillText(numberText, rightX - unitW - gap, y)
    const numW = ctx.measureText(numberText).width
    ctx.textAlign = 'left'
    return unitW + gap + numW
  }
  ctx.font = numberFont
  ctx.fillText(numberText, rightX, y)
  const totalW = ctx.measureText(numberText).width
  ctx.textAlign = 'left'
  return totalW
}

function drawLeftAlignedMetricValue(ctx, {
  x,
  y,
  numberText,
  unitText,
  numberFont,
  unitFont,
  color,
  gap = 4,
}) {
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.font = numberFont
  ctx.fillText(numberText, x, y)
  if (unitText) {
    const numW = ctx.measureText(numberText).width
    ctx.font = unitFont
    ctx.fillText(unitText, x + numW + gap, y)
  }
}

function drawDotLeaderRow(ctx, {
  leftX,
  rightX,
  y,
  label,
  valueNumber,
  valueUnit = '',
  labelFont,
  valueFont,
  unitFont,
  labelColor,
  valueColor,
  dotColor,
}) {
  const valueWidth = drawRightAlignedMetricValue(ctx, {
    rightX,
    y,
    numberText: valueNumber,
    unitText: valueUnit,
    numberFont: valueFont,
    unitFont: unitFont || labelFont,
    color: valueColor,
  })

  ctx.font = labelFont
  ctx.fillStyle = labelColor
  ctx.textAlign = 'left'
  const maxLabelW = Math.max(60, rightX - leftX - valueWidth - 22)
  const fittedLabel = truncateText(ctx, label, maxLabelW)
  ctx.fillText(fittedLabel, leftX, y)
  const labelW = ctx.measureText(fittedLabel).width

  const dotStart = leftX + labelW + 8
  const dotEnd = rightX - valueWidth - 8
  if (dotEnd - dotStart > 8) {
    ctx.save()
    ctx.strokeStyle = dotColor
    ctx.lineWidth = 1
    ctx.setLineDash?.([1.5, 4])
    ctx.beginPath()
    ctx.moveTo(dotStart, y - 3)
    ctx.lineTo(dotEnd, y - 3)
    ctx.stroke()
    ctx.restore()
  }
}

function drawTearLine(ctx, y, width, notchFill, notchStroke, dashColor) {
  const radius = 10
  ctx.save()
  ctx.strokeStyle = dashColor
  ctx.lineWidth = 1
  ctx.setLineDash?.([5, 4])
  ctx.beginPath()
  ctx.moveTo(radius + 4, y)
  ctx.lineTo(width - radius - 4, y)
  ctx.stroke()
  ctx.restore()

  // Left semicircular cutout
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, y, radius, -Math.PI / 2, Math.PI / 2)
  ctx.closePath()
  ctx.fillStyle = notchFill
  ctx.fill()
  ctx.strokeStyle = notchStroke
  ctx.lineWidth = 1
  ctx.stroke()

  // Right semicircular cutout
  ctx.beginPath()
  ctx.arc(width, y, radius, Math.PI / 2, (3 * Math.PI) / 2)
  ctx.closePath()
  ctx.fillStyle = notchFill
  ctx.fill()
  ctx.strokeStyle = notchStroke
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}

function renderReceiptCard(ctx, data, view) {
  const width = REPORT_CARD_WIDTH
  const height = REPORT_CARD_HEIGHT
  const pad = 28
  const innerW = width - pad * 2

  const bg = '#F3F0E8'
  const ink = '#111111'
  const inkSecondary = '#4B4740'
  const inkMuted = '#787268'
  const dotColor = '#B5AEA2'
  const vermilion = '#C93424'
  const positive = '#1E6B47'
  const negative = '#B93728'

  // Paper base
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // 1. Top solid black bar
  ctx.fillStyle = ink
  ctx.fillRect(0, 0, width, 42)
  ctx.textBaseline = 'middle'
  ctx.font = `700 13.5px ${FONT_SANS}`
  ctx.fillStyle = '#F3F0E8'
  ctx.textAlign = 'left'
  ctx.fillText('DCA Tracker', pad, 21)

  ctx.font = `500 11.5px ${FONT_SANS}`
  ctx.fillStyle = '#D5D0C6'
  ctx.textAlign = 'right'
  ctx.fillText(`${view.strategyLabel} · ${view.marketLabel}`, width - pad, 21)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // 2. Title sandwiched by double black lines + tilted vermilion stamp
  const topDoubleY = 58
  const bottomDoubleY = 128

  ctx.fillStyle = ink
  ctx.fillRect(pad, topDoubleY, innerW, 2)
  ctx.fillRect(pad, topDoubleY + 4, innerW, 1)

  ctx.fillRect(pad, bottomDoubleY - 4, innerW, 1)
  ctx.fillRect(pad, bottomDoubleY - 1, innerW, 2)

  // Measure stamp first to reserve exact space for plan title
  ctx.font = `700 11px ${FONT_SANS}`
  const stampText = truncateText(ctx, view.badgeText, 168)
  const stampW = Math.min(182, Math.max(92, ctx.measureText(stampText).width + 24))
  const stampH = 28
  const stampCenterX = width - pad - stampW / 2 - 2
  const stampCenterY = (topDoubleY + bottomDoubleY) / 2 + 1

  ctx.font = `700 23px ${FONT_SANS}`
  ctx.fillStyle = ink
  ctx.textBaseline = 'middle'
  ctx.fillText(truncateText(ctx, view.title, innerW - stampW - 18), pad, stampCenterY)
  ctx.textBaseline = 'alphabetic'

  // Tilted vermilion double-line rectangular stamp (-3 deg)
  ctx.save()
  ctx.translate?.(stampCenterX, stampCenterY)
  ctx.rotate?.((-3 * Math.PI) / 180)
  ctx.strokeStyle = vermilion
  ctx.lineWidth = 1.8
  ctx.strokeRect(-stampW / 2, -stampH / 2, stampW, stampH)
  ctx.lineWidth = 0.8
  ctx.strokeRect(-stampW / 2 + 3, -stampH / 2 + 3, stampW - 6, stampH - 6)
  ctx.font = `700 11px ${FONT_SANS}`
  ctx.fillStyle = vermilion
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(stampText, 0, 0.5)
  ctx.restore()

  // 3. Progress row + discrete solid square cells
  const metaY = 154
  ctx.font = `500 12px ${FONT_MONO}`
  ctx.fillStyle = inkSecondary
  ctx.textAlign = 'left'
  ctx.fillText(view.spanText, pad, metaY)

  ctx.font = `600 12px ${FONT_SANS}`
  ctx.fillStyle = ink
  ctx.textAlign = 'right'
  ctx.fillText(view.progressText, width - pad, metaY)
  ctx.textAlign = 'left'

  drawDiscreteProgress(ctx, {
    x: pad,
    y: 165,
    width: innerW,
    height: 11,
    progressCells: view.progressCells,
    fillColor: ink,
    strokeColor: ink,
    bgColor: bg,
  })

  // 4. First tear notch + dashed line
  const tear1Y = 198
  drawTearLine(ctx, tear1Y, width, '#DCD6CA', '#B5AEA2', '#A8A296')

  // 5. Compute balanced vertical layout for atrium + ledger + portfolio + barcode
  const footerBarcodeTop = 636
  const assetRowStep = 24
  const allocCount = Math.max(1, view.displayAssets.length)
  const allocBlockH = 32 + allocCount * assetRowStep + 14
  const tear2Y = Math.min(516, footerBarcodeTop - allocBlockH - 12)

  const ledgerRows = []
  view.highlights.forEach((item) => {
    ledgerRows.push({
      label: item.label,
      valueNumber: item.valueNumber || item.value,
      valueUnit: item.valueUnit || '',
      color: item.positive ? positive : negative,
    })
  })
  if (view.financialRows) {
    view.financialRows.forEach((row) => {
      ledgerRows.push({
        label: row.label,
        valueNumber: row.value,
        valueUnit: '',
        color: ink,
      })
    })
  }

  const ledgerStep = 28
  const ledgerH = ledgerRows.length > 0 ? 18 + ledgerRows.length * ledgerStep : 0
  const ledgerDividerY = tear2Y - 14 - ledgerH

  // Center hero return inside the atrium between tear1Y and ledgerDividerY
  const atriumTop = tear1Y + 14
  const atriumBottom = ledgerRows.length > 0 ? ledgerDividerY - 10 : tear2Y - 14
  const heroBlockH = 74
  const heroTop = Math.round(atriumTop + Math.max(6, (atriumBottom - atriumTop - heroBlockH) / 2))

  ctx.font = `600 11.5px ${FONT_SANS}`
  ctx.fillStyle = inkMuted
  ctx.textAlign = 'left'
  ctx.fillText(view.returnLabel.toUpperCase(), pad, heroTop + 12)

  ctx.font = `700 54px ${FONT_MONO}`
  ctx.fillStyle =
    view.returnPositive === null ? ink : view.returnPositive ? positive : negative
  ctx.fillText(view.returnValue, pad, heroTop + 68)

  // Dot-leader ledger rows
  if (ledgerRows.length > 0) {
    ctx.fillStyle = '#C9C3B7'
    ctx.fillRect(pad, ledgerDividerY, innerW, 1)

    ledgerRows.forEach((row, idx) => {
      const ry = ledgerDividerY + 28 + idx * ledgerStep
      drawDotLeaderRow(ctx, {
        leftX: pad,
        rightX: width - pad,
        y: ry,
        label: row.label,
        valueNumber: row.valueNumber,
        valueUnit: row.valueUnit,
        labelFont: `500 12.5px ${FONT_SANS}`,
        valueFont: `700 14px ${FONT_MONO}`,
        unitFont: `600 12px ${FONT_SANS}`,
        labelColor: inkSecondary,
        valueColor: row.color,
        dotColor,
      })
    })
  }

  // 6. Second tear notch + dashed line + Portfolio dot-leader section
  drawTearLine(ctx, tear2Y, width, '#DCD6CA', '#B5AEA2', '#A8A296')

  const allocHeaderY = tear2Y + 26
  ctx.font = `600 11px ${FONT_SANS}`
  ctx.fillStyle = inkMuted
  ctx.textAlign = 'left'
  ctx.fillText(view.allocationTitle.toUpperCase(), pad, allocHeaderY)

  view.displayAssets.forEach((asset, idx) => {
    const ay = allocHeaderY + 24 + idx * assetRowStep
    drawDotLeaderRow(ctx, {
      leftX: pad,
      rightX: width - pad,
      y: ay,
      label: asset.ticker,
      valueNumber: `${asset.weightPct}%`,
      valueUnit: '',
      labelFont: asset.isOverflow ? `500 12.5px ${FONT_SANS}` : `700 13px ${FONT_MONO}`,
      valueFont: `600 13px ${FONT_MONO}`,
      labelColor: asset.isOverflow ? inkMuted : ink,
      valueColor: asset.isOverflow ? inkMuted : inkSecondary,
      dotColor,
    })
  })

  // 7. Deterministic geometric barcode + centered monospace URL
  ctx.fillStyle = '#CFC9BD'
  ctx.fillRect(pad, footerBarcodeTop - 10, innerW, 1)

  const barcodeW = 248
  const barcodeH = 26
  const barcodeX = Math.round((width - barcodeW) / 2)
  const barcodeY = footerBarcodeTop + 2
  const seed = `${data.planId}|${data.endDate}|${data.completedPeriods}|${data.strategy}`
  const bars = buildBarcodePattern(seed, barcodeW)
  ctx.fillStyle = ink
  bars.forEach((bar) => {
    ctx.fillRect(barcodeX + bar.x, barcodeY, bar.w, barcodeH)
  })

  ctx.font = `500 11.5px ${FONT_MONO}`
  ctx.fillStyle = inkMuted
  ctx.textAlign = 'center'
  ctx.fillText(view.watermark, width / 2, barcodeY + barcodeH + 22)
  ctx.textAlign = 'left'
}

function drawRegistrationMarks(ctx, width, height, color) {
  const offset = 13
  const arm = 5
  const points = [
    [offset, offset],
    [width - offset, offset],
    [offset, height - offset],
    [width - offset, height - offset],
  ]
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  points.forEach(([px, py]) => {
    ctx.beginPath()
    ctx.moveTo(px - arm, py)
    ctx.lineTo(px + arm, py)
    ctx.moveTo(px, py - arm)
    ctx.lineTo(px, py + arm)
    ctx.stroke()
  })
  ctx.restore()
}

function renderPosterCard(ctx, data, view, isDark) {
  const width = REPORT_CARD_WIDTH
  const height = REPORT_CARD_HEIGHT

  const palette = isDark
    ? {
        bg: '#111214',
        outerLine: '#5A5E66',
        gridLine: '#3A3D42',
        regMark: '#5A5E66',
        textPrimary: '#F2EFE9',
        textSecondary: '#A8ACB4',
        textMuted: '#787C85',
        vermilion: '#D63A26',
        vermilionText: '#FFFFFF',
        positive: '#34C785',
        negative: '#F05D4A',
        progressFill: '#F2EFE9',
        progressStroke: '#5A5E66',
        swatches: POSTER_DARK_SWATCHES,
      }
    : {
        bg: '#F5F3EE',
        outerLine: '#111111',
        gridLine: '#111111',
        regMark: '#6E6B64',
        textPrimary: '#111111',
        textSecondary: '#47443E',
        textMuted: '#736E66',
        vermilion: '#D63A26',
        vermilionText: '#FFFFFF',
        positive: '#1E6B47',
        negative: '#B93728',
        progressFill: '#111111',
        progressStroke: '#111111',
        swatches: POSTER_LIGHT_SWATCHES,
      }

  // Background
  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, width, height)

  // 4-corner print registration '+' marks
  drawRegistrationMarks(ctx, width, height, palette.regMark)

  const fx = 28
  const fy = 28
  const fw = width - fx * 2
  const fh = height - fy * 2
  const cellPad = 20

  // Row 1: Top asymmetric bar
  const topBarH = 54
  const splitX = fx + 296
  const rightCellW = fx + fw - splitX

  // Right signal vermilion block
  ctx.fillStyle = palette.vermilion
  ctx.fillRect(splitX, fy, rightCellW, topBarH)

  ctx.textAlign = 'left'
  ctx.font = `700 14px ${FONT_SANS}`
  ctx.fillStyle = palette.textPrimary
  ctx.fillText('DCA Tracker', fx + cellPad, fy + 24)

  ctx.font = `500 11.5px ${FONT_SANS}`
  ctx.fillStyle = palette.textMuted
  ctx.fillText(`${view.strategyLabel} · ${view.marketLabel}`, fx + cellPad, fy + 42)

  ctx.font = `700 12px ${FONT_SANS}`
  ctx.fillStyle = palette.vermilionText
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(truncateText(ctx, view.badgeText, rightCellW - 16), splitX + rightCellW / 2, fy + topBarH / 2 + 0.5)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  // Row 2: Title + Date/Periods + Discrete square progress
  const row2Y = fy + topBarH
  const row2H = 104

  ctx.font = `700 25px ${FONT_SANS}`
  ctx.fillStyle = palette.textPrimary
  ctx.fillText(truncateText(ctx, view.title, fw - cellPad * 2), fx + cellPad, row2Y + 38)

  ctx.font = `500 12px ${FONT_MONO}`
  ctx.fillStyle = palette.textSecondary
  ctx.fillText(view.spanText, fx + cellPad, row2Y + 64)

  ctx.font = `600 12px ${FONT_SANS}`
  ctx.fillStyle = palette.textPrimary
  ctx.textAlign = 'right'
  ctx.fillText(view.progressText, fx + fw - cellPad, row2Y + 64)
  ctx.textAlign = 'left'

  drawDiscreteProgress(ctx, {
    x: fx + cellPad,
    y: row2Y + 76,
    width: fw - cellPad * 2,
    height: 11,
    progressCells: view.progressCells,
    fillColor: palette.progressFill,
    strokeColor: palette.progressStroke,
    bgColor: palette.bg,
  })

  // Bottom sections anchored upward from frame bottom
  const footerH = 36
  const footerY = fy + fh - footerH

  const assetCount = Math.max(1, view.displayAssets.length)
  const hasMultiBar = view.displayAssets.length > 1
  const assetRowStep = 23
  const allocH = 34 + (hasMultiBar ? 18 : 0) + assetCount * assetRowStep + 12
  const allocY = footerY - allocH

  const hasFinancial = Boolean(view.financialRows && view.financialRows.length > 0)
  const finH = hasFinancial ? 60 : 0
  const finY = allocY - finH

  const hasHighlights = view.highlights.length > 0
  const hlH = hasHighlights ? 74 : 0
  const hlY = finY - hlH

  // Center Atrium: between row2Y + row2H and hlY
  const atriumY = row2Y + row2H
  const atriumH = hlY - atriumY

  ctx.font = `600 11.5px ${FONT_SANS}`
  ctx.fillStyle = palette.textMuted
  ctx.textAlign = 'left'
  ctx.fillText(view.returnLabel.toUpperCase(), fx + cellPad, atriumY + 26)

  const heroFontSize = atriumH >= 220 ? 64 : 56
  ctx.font = `700 ${heroFontSize}px ${FONT_MONO}`
  ctx.fillStyle =
    view.returnPositive === null
      ? palette.textPrimary
      : view.returnPositive
        ? palette.positive
        : palette.negative
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(view.returnValue, fx + fw / 2, atriumY + atriumH / 2 + 12)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  // Highlights row (1 or 2 equal columns)
  if (hasHighlights) {
    const cols = view.highlights.length
    const colW = fw / cols
    view.highlights.forEach((item, idx) => {
      const cx = fx + idx * colW
      ctx.font = `500 11px ${FONT_SANS}`
      ctx.fillStyle = palette.textMuted
      ctx.fillText(truncateText(ctx, item.label, colW - cellPad * 2), cx + cellPad, hlY + 24)

      drawLeftAlignedMetricValue(ctx, {
        x: cx + cellPad,
        y: hlY + 54,
        numberText: item.valueNumber || item.value,
        unitText: item.valueUnit || '',
        numberFont: `700 20px ${FONT_MONO}`,
        unitFont: `600 12.5px ${FONT_SANS}`,
        color: item.positive ? palette.positive : palette.negative,
        gap: 3,
      })
    })
  }

  // Optional financial row (2 equal columns)
  if (hasFinancial) {
    const colW = fw / 2
    view.financialRows.forEach((row, idx) => {
      const cx = fx + idx * colW
      ctx.font = `500 11px ${FONT_SANS}`
      ctx.fillStyle = palette.textMuted
      ctx.fillText(row.label, cx + cellPad, finY + 22)

      ctx.font = `700 16px ${FONT_MONO}`
      ctx.fillStyle = palette.textPrimary
      ctx.fillText(truncateText(ctx, row.value, colW - cellPad * 2), cx + cellPad, finY + 46)
    })
  }

  // Portfolio allocation grid cell
  ctx.font = `600 11px ${FONT_SANS}`
  ctx.fillStyle = palette.textMuted
  ctx.fillText(view.allocationTitle.toUpperCase(), fx + cellPad, allocY + 22)

  let listStartY = allocY + 46
  if (hasMultiBar) {
    const barX = fx + cellPad
    const barY = allocY + 32
    const barW = fw - cellPad * 2
    const barH = 8
    const totalPct =
      view.displayAssets.reduce((sum, item) => sum + Math.max(0, item.weightPct), 0) || 100
    let cursorX = barX
    view.displayAssets.forEach((asset, idx) => {
      const rawW = (Math.max(0, asset.weightPct) / totalPct) * barW
      const isLast = idx === view.displayAssets.length - 1
      const drawW = isLast ? Math.max(2, barX + barW - cursorX) : Math.max(3, rawW - 2)
      ctx.fillStyle = palette.swatches[idx % palette.swatches.length]
      ctx.fillRect(cursorX, barY, drawW, barH)
      cursorX += rawW
    })
    listStartY = allocY + 62
  }

  view.displayAssets.forEach((asset, idx) => {
    const ay = listStartY + idx * assetRowStep
    const rowX = fx + cellPad
    if (hasMultiBar) {
      ctx.fillStyle = palette.swatches[idx % palette.swatches.length]
      ctx.fillRect(rowX, ay - 9, 8, 8)
    }

    ctx.font = asset.isOverflow ? `500 12.5px ${FONT_SANS}` : `700 13px ${FONT_MONO}`
    ctx.fillStyle = asset.isOverflow ? palette.textMuted : palette.textPrimary
    ctx.textAlign = 'left'
    ctx.fillText(
      truncateText(ctx, asset.ticker, fw - cellPad * 2 - 90),
      hasMultiBar ? rowX + 15 : rowX,
      ay,
    )

    ctx.font = `600 13px ${FONT_MONO}`
    ctx.fillStyle = asset.isOverflow ? palette.textMuted : palette.textSecondary
    ctx.textAlign = 'right'
    ctx.fillText(`${asset.weightPct}%`, fx + fw - cellPad, ay)
    ctx.textAlign = 'left'
  })

  // Footer narrow strip
  ctx.font = `500 11.5px ${FONT_MONO}`
  ctx.fillStyle = palette.textMuted
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(view.watermark, fx + fw / 2, footerY + footerH / 2)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  // Crisp architectural grid lines (2px sharp, zero radius)
  ctx.strokeStyle = palette.gridLine
  ctx.lineWidth = 2

  const drawHLine = (y) => {
    ctx.beginPath()
    ctx.moveTo(fx, y)
    ctx.lineTo(fx + fw, y)
    ctx.stroke()
  }

  const drawVLine = (x, y1, y2) => {
    ctx.beginPath()
    ctx.moveTo(x, y1)
    ctx.lineTo(x, y2)
    ctx.stroke()
  }

  drawVLine(splitX, fy, row2Y)
  drawHLine(row2Y)
  drawHLine(atriumY)
  if (hasHighlights) {
    drawHLine(hlY)
    if (view.highlights.length === 2) {
      drawVLine(fx + fw / 2, hlY, hlY + hlH)
    }
  }
  if (hasFinancial) {
    drawHLine(finY)
    drawVLine(fx + fw / 2, finY, finY + finH)
  }
  drawHLine(allocY)
  drawHLine(footerY)

  // Outer frame last so it stays crisp and slightly higher contrast in dark mode
  ctx.strokeStyle = palette.outerLine
  ctx.lineWidth = 2
  ctx.strokeRect(fx, fy, fw, fh)
}

/**
 * Draws the report card directly onto an HTMLCanvasElement at 2x HiDPI resolution.
 */
export function renderReportCardToCanvas(
  canvas,
  data,
  {
    privacyMode = true,
    cardTheme = 'receipt',
    showPlanName = true,
    language = 'zh-CN',
    scale = REPORT_CARD_SCALE,
  } = {},
) {
  if (!canvas || !data) return null

  const width = REPORT_CARD_WIDTH
  const height = REPORT_CARD_HEIGHT
  canvas.width = width * scale
  canvas.height = height * scale

  const ctx = canvas.getContext?.('2d')
  if (!ctx) return null

  const resolvedTheme = normalizeReportCardTheme(cardTheme)
  const view = getReportCardVisibleFields(data, { privacyMode, showPlanName, language })

  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, 0, 0)

  if (resolvedTheme === 'receipt') {
    renderReceiptCard(ctx, data, view)
  } else {
    renderPosterCard(ctx, data, view, resolvedTheme === 'poster-dark')
  }

  ctx.restore()
  return {
    width: canvas.width,
    height: canvas.height,
    theme: resolvedTheme,
    view,
  }
}

export function exportReportCardPng(canvas, filename) {
  if (!canvas) {
    return Promise.resolve({ ok: false, filename: filename || 'dca-report.png' })
  }

  const resolvedFilename = filename || 'dca-report.png'
  const triggerDownload = (href, shouldRevoke = false) => {
    const link = document.createElement('a')
    link.href = href
    link.setAttribute('download', resolvedFilename)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    if (shouldRevoke) {
      URL.revokeObjectURL(href)
    }
  }

  if (typeof canvas.toBlob === 'function') {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (blob) {
          const url = URL.createObjectURL(blob)
          triggerDownload(url, true)
          resolve({
            ok: true,
            filename: resolvedFilename,
            width: canvas.width,
            height: canvas.height,
          })
        } else {
          const dataUrl = canvas.toDataURL('image/png')
          triggerDownload(dataUrl, false)
          resolve({
            ok: true,
            filename: resolvedFilename,
            width: canvas.width,
            height: canvas.height,
          })
        }
      }, 'image/png')
    })
  }

  const dataUrl = canvas.toDataURL('image/png')
  triggerDownload(dataUrl, false)
  return Promise.resolve({
    ok: true,
    filename: resolvedFilename,
    width: canvas.width,
    height: canvas.height,
  })
}
