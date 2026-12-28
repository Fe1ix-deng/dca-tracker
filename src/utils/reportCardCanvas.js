import { formatMoney, formatSignedMoney } from './money'
import { getPlanCompletionState } from './planCompletion'

export const REPORT_CARD_WIDTH = 540
export const REPORT_CARD_HEIGHT = 720
export const REPORT_CARD_SCALE = 2
export const REPORT_CARD_WATERMARK = 'dca.020023.xyz'

const ASSET_SWATCHES = ['#6366f1', '#10b981', '#f59e0b', '#38bdf8', '#ec4899', '#a855f7']

function parseDateMs(value) {
  const iso = String(value || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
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

function formatExcessPoints(value, language) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '--'
  }
  const numeric = Number(value)
  const signed = `${numeric >= 0 ? '+' : ''}${numeric.toFixed(2)}`
  return language === 'en-US' ? `${signed} pp` : `${signed} 个百分点`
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
  const endDate = completionState.endedAt || (latestRecord ? String(latestRecord.date || '').slice(0, 10) : '')
  const startMs = parseDateMs(startDate)
  const endMs = parseDateMs(asOfDate) ?? parseDateMs(endDate)
  const spanDays = startMs !== null && endMs !== null
    ? Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)))
    : null

  const totalInvested = Number(latestRecord?.cumulativeInvested) || 0
  const floatingProfit = hasKnownCost && valuationComplete && costBasis !== null
    ? marketValue - costBasis
    : null
  const cumulativeReturnPct = floatingProfit !== null && costBasis > 0
    ? (floatingProfit / costBasis) * 100
    : null

  const xirrPct = xirrResult?.status === 'ok' && Number.isFinite(Number(xirrResult.annualizedPct))
    ? Number(xirrResult.annualizedPct)
    : null

  const vaApplicable = Boolean(vaBenchmark?.applicable && vaBenchmark?.status === 'ok')
  const vaExcessPct = vaApplicable && Number.isFinite(Number(vaBenchmark.excessReturnPct))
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
    spanDays,
    assets,
    cumulativeReturnPct,
    xirrPct,
    vaExcessPct,
    vaOutcome,
    totalInvestedFormatted: formatMoney(totalInvested, plan),
    marketValueFormatted: valuationComplete && marketValue !== null ? formatMoney(marketValue, plan) : '--',
    floatingProfitFormatted: floatingProfit !== null ? formatSignedMoney(floatingProfit, plan) : '--',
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
 * Pure view-model resolving what text/sections are visible under the chosen privacy & theme options.
 * Shared by both the Canvas 2D renderer and unit tests.
 */
export function getReportCardVisibleFields(data, {
  privacyMode = true,
  showPlanName = true,
  language = 'zh-CN',
} = {}) {
  const isEnglish = language === 'en-US'
  const strategyLabel = data.strategy === 'VA'
    ? (isEnglish ? 'VA Strategy' : 'VA 价值平均')
    : (isEnglish ? 'DCA Strategy' : 'DCA 定额投资')
  const marketLabel = data.market === 'CN'
    ? (isEnglish ? 'A-Share' : 'A股')
    : (isEnglish ? 'US Equity' : '美股')

  const badgeText = data.isEndedEarly
    ? (data.isOpenEnded
      ? (isEnglish ? `PLAN ARCHIVED · ${data.completedPeriods}P` : `阶段结项 · 累计 ${data.completedPeriods} 期`)
      : (isEnglish ? `ENDED EARLY · ${data.completedPeriods}/${data.totalPeriods}` : `提前结项 · 第 ${data.completedPeriods} / ${data.totalPeriods} 期`))
    : data.isCompleted
      ? (isEnglish ? 'PLAN COMPLETED' : '计划圆满完成')
      : (isEnglish ? `MILESTONE · PERIOD ${data.completedPeriods}` : `阶段战报 · 第 ${data.completedPeriods} 期`)

  const title = showPlanName
    ? (data.planName || (isEnglish ? 'My DCA Portfolio' : '我的定投计划'))
    : (isEnglish ? 'Disciplined DCA Report' : '定投执行战报')

  const progressText = data.isEndedEarly
    ? (data.isOpenEnded
      ? (isEnglish ? `Archived · ${data.completedPeriods} periods` : `阶段结项 · 累计 ${data.completedPeriods} 期`)
      : (isEnglish ? `Ended early · ${data.completedPeriods} / ${data.totalPeriods}` : `提前结项 · 第 ${data.completedPeriods} / ${data.totalPeriods} 期`))
    : data.isOpenEnded
      ? (isEnglish ? `${data.completedPeriods} periods completed` : `已坚持 ${data.completedPeriods} 期`)
      : (isEnglish
        ? `${data.completedPeriods} / ${data.totalPeriods} periods`
        : `已坚持 ${data.completedPeriods} / ${data.totalPeriods} 期`)

  const spanText = data.startDate
    ? `${formatCompactDate(data.startDate)} — ${formatCompactDate(data.endDate)}${data.spanDays ? (isEnglish ? ` · ${data.spanDays}d` : ` · ${data.spanDays} 天`) : ''}`
    : formatCompactDate(data.endDate)

  const highlights = []
  if (data.xirrPct !== null) {
    highlights.push({
      id: 'xirr',
      label: isEnglish ? 'Annualized (XIRR)' : '年化收益率 (XIRR)',
      value: formatSignedPercent(data.xirrPct),
      positive: data.xirrPct >= 0,
    })
  }
  if (data.strategy === 'VA' && data.vaExcessPct !== null) {
    const label = data.vaOutcome === 'outperform'
      ? (isEnglish ? 'VA Outperformed Equal DCA' : 'VA 跑赢同期等额 DCA')
      : data.vaOutcome === 'underperform'
        ? (isEnglish ? 'VA vs. Equal DCA' : 'VA 对比同期等额 DCA')
        : (isEnglish ? 'VA vs. Equal DCA (Tied)' : 'VA 与同期等额 DCA 持平')
    highlights.push({
      id: 'va-excess',
      label,
      value: formatExcessPoints(data.vaExcessPct, language),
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
      {
        id: 'profit',
        label: isEnglish ? 'Unrealized P&L' : '浮动盈亏',
        value: data.floatingProfitFormatted,
        tone: data.floatingProfitPositive === null ? 'neutral' : data.floatingProfitPositive ? 'positive' : 'negative',
      },
    ]

  return {
    privacyMode: Boolean(privacyMode),
    strategyLabel,
    marketLabel,
    badgeText,
    title,
    progressText,
    progressRatio: data.isOpenEnded
      ? 1
      : Math.min(1, Math.max(0, data.completedPeriods / Math.max(1, data.totalPeriods))),
    spanText,
    returnLabel: isEnglish ? 'Cumulative Return' : '累计收益率',
    returnValue: formatSignedPercent(data.cumulativeReturnPct),
    returnPositive: data.cumulativeReturnPct === null ? null : data.cumulativeReturnPct >= 0,
    highlights,
    financialRows,
    privacyNotice: privacyMode
      ? (isEnglish ? 'Privacy mode · Principal, value & share counts hidden' : '已开启隐私脱敏 · 隐藏本金、市值与持仓股数')
      : null,
    allocationTitle: isEnglish ? 'Portfolio & Target Weights' : '标的组合与目标权重',
    assets: data.assets,
    watermark: data.watermark || REPORT_CARD_WATERMARK,
  }
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function truncateText(ctx, text, maxWidth) {
  const raw = String(text || '')
  if (ctx.measureText(raw).width <= maxWidth) return raw
  let end = raw.length
  while (end > 1 && ctx.measureText(`${raw.slice(0, end)}…`).width > maxWidth) {
    end -= 1
  }
  return `${raw.slice(0, end)}…`
}

const PALETTES = {
  dark: {
    bgTop: '#0b0e14',
    bgMid: '#10141f',
    bgBottom: '#080a0f',
    glowPrimary: 'rgba(99, 102, 241, 0.22)',
    glowCompleted: 'rgba(16, 185, 129, 0.22)',
    glowSecondary: 'rgba(56, 189, 248, 0.10)',
    border: 'rgba(255, 255, 255, 0.11)',
    cardBg: 'rgba(255, 255, 255, 0.045)',
    cardBorder: 'rgba(255, 255, 255, 0.09)',
    pillBg: 'rgba(255, 255, 255, 0.08)',
    pillText: '#d6dce8',
    badgeBg: 'rgba(99, 102, 241, 0.20)',
    badgeBorder: 'rgba(129, 140, 248, 0.42)',
    badgeText: '#c7d2fe',
    badgeDoneBg: 'rgba(16, 185, 129, 0.18)',
    badgeDoneBorder: 'rgba(52, 211, 153, 0.44)',
    badgeDoneText: '#6ee7b7',
    textPrimary: '#f8fafc',
    textSecondary: '#9aa3b2',
    textMuted: '#737c8c',
    positive: '#34d399',
    negative: '#f87171',
    accent: '#818cf8',
    trackBg: 'rgba(255, 255, 255, 0.08)',
    divider: 'rgba(255, 255, 255, 0.09)',
    brandBg: '#5e6ad2',
    brandText: '#ffffff',
  },
  light: {
    bgTop: '#ffffff',
    bgMid: '#fafbfe',
    bgBottom: '#f2f4f8',
    glowPrimary: 'rgba(94, 106, 210, 0.11)',
    glowCompleted: 'rgba(16, 185, 129, 0.12)',
    glowSecondary: 'rgba(56, 189, 248, 0.07)',
    border: 'rgba(15, 23, 42, 0.10)',
    cardBg: '#ffffff',
    cardBorder: 'rgba(15, 23, 42, 0.09)',
    pillBg: 'rgba(15, 23, 42, 0.055)',
    pillText: '#334155',
    badgeBg: 'rgba(94, 106, 210, 0.10)',
    badgeBorder: 'rgba(94, 106, 210, 0.28)',
    badgeText: '#4338ca',
    badgeDoneBg: 'rgba(16, 185, 129, 0.12)',
    badgeDoneBorder: 'rgba(16, 185, 129, 0.34)',
    badgeDoneText: '#047857',
    textPrimary: '#0f172a',
    textSecondary: '#475569',
    textMuted: '#64748b',
    positive: '#059669',
    negative: '#dc2626',
    accent: '#4f46e5',
    trackBg: 'rgba(15, 23, 42, 0.08)',
    divider: 'rgba(15, 23, 42, 0.09)',
    brandBg: '#4f46e5',
    brandText: '#ffffff',
  },
}

const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Public Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'
const FONT_MONO = '"SFMono-Regular", ui-monospace, Menlo, Monaco, Consolas, monospace'

/**
 * Draws the report card directly onto an HTMLCanvasElement at 2x HiDPI resolution.
 */
export function renderReportCardToCanvas(canvas, data, {
  privacyMode = true,
  cardTheme = 'dark',
  showPlanName = true,
  language = 'zh-CN',
  scale = REPORT_CARD_SCALE,
} = {}) {
  if (!canvas || !data) return null

  const width = REPORT_CARD_WIDTH
  const height = REPORT_CARD_HEIGHT
  canvas.width = width * scale
  canvas.height = height * scale

  const ctx = canvas.getContext?.('2d')
  if (!ctx) return null

  const palette = cardTheme === 'light' ? PALETTES.light : PALETTES.dark
  const view = getReportCardVisibleFields(data, { privacyMode, showPlanName, language })
  const pad = 34
  const innerWidth = width - pad * 2

  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, 0, 0)

  // 1. Background gradient
  const bgGradient = ctx.createLinearGradient(0, 0, width, height)
  bgGradient.addColorStop(0, palette.bgTop)
  bgGradient.addColorStop(0.55, palette.bgMid)
  bgGradient.addColorStop(1, palette.bgBottom)
  ctx.fillStyle = bgGradient
  ctx.fillRect(0, 0, width, height)

  // Ambient glows
  const topGlow = ctx.createRadialGradient(width - 70, 50, 12, width - 70, 50, 290)
  topGlow.addColorStop(0, data.isCompleted ? palette.glowCompleted : palette.glowPrimary)
  topGlow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = topGlow
  ctx.fillRect(0, 0, width, height)

  const bottomGlow = ctx.createRadialGradient(90, height - 90, 10, 90, height - 90, 240)
  bottomGlow.addColorStop(0, palette.glowSecondary)
  bottomGlow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = bottomGlow
  ctx.fillRect(0, 0, width, height)

  // Subtle frame border
  drawRoundedRect(ctx, 12, 12, width - 24, height - 24, 22)
  ctx.strokeStyle = palette.border
  ctx.lineWidth = 1
  ctx.stroke()

  // 2. Top Pills Row (Strategy + Market on left, Milestone/Completion badge on right)
  let y = 38
  ctx.font = `600 12px ${FONT_SANS}`
  const leftPillText = `${view.strategyLabel} · ${view.marketLabel}`
  const leftPillW = Math.min(220, ctx.measureText(leftPillText).width + 24)
  drawRoundedRect(ctx, pad, y, leftPillW, 28, 14)
  ctx.fillStyle = palette.pillBg
  ctx.fill()
  ctx.fillStyle = palette.pillText
  ctx.textBaseline = 'middle'
  ctx.fillText(truncateText(ctx, leftPillText, leftPillW - 20), pad + 12, y + 14.5)

  const rightPillText = view.badgeText
  const rightPillW = Math.min(236, ctx.measureText(rightPillText).width + 24)
  const rightPillX = width - pad - rightPillW
  drawRoundedRect(ctx, rightPillX, y, rightPillW, 28, 14)
  ctx.fillStyle = data.isCompleted ? palette.badgeDoneBg : palette.badgeBg
  ctx.fill()
  ctx.strokeStyle = data.isCompleted ? palette.badgeDoneBorder : palette.badgeBorder
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = data.isCompleted ? palette.badgeDoneText : palette.badgeText
  ctx.fillText(truncateText(ctx, rightPillText, rightPillW - 20), rightPillX + 12, y + 14.5)

  // 3. Plan Title + Date Span + Progress Bar
  y += 50
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 26px ${FONT_SANS}`
  ctx.fillStyle = palette.textPrimary
  ctx.fillText(truncateText(ctx, view.title, innerWidth), pad, y + 18)

  y += 38
  ctx.font = `500 13px ${FONT_SANS}`
  ctx.fillStyle = palette.textSecondary
  ctx.fillText(truncateText(ctx, view.spanText, innerWidth * 0.56), pad, y)

  ctx.textAlign = 'right'
  ctx.fillStyle = palette.textPrimary
  ctx.font = `600 13px ${FONT_SANS}`
  ctx.fillText(truncateText(ctx, view.progressText, innerWidth * 0.42), width - pad, y)
  ctx.textAlign = 'left'

  y += 12
  drawRoundedRect(ctx, pad, y, innerWidth, 6, 3)
  ctx.fillStyle = palette.trackBg
  ctx.fill()
  const fillW = Math.max(8, Math.round(innerWidth * view.progressRatio))
  drawRoundedRect(ctx, pad, y, fillW, 6, 3)
  ctx.fillStyle = data.isCompleted ? palette.positive : palette.accent
  ctx.fill()

  // 4. Hero Return Card
  y += 24
  const hasHighlights = view.highlights.length > 0
  const heroHeight = hasHighlights ? 186 : 122
  drawRoundedRect(ctx, pad, y, innerWidth, heroHeight, 16)
  ctx.fillStyle = palette.cardBg
  ctx.fill()
  ctx.strokeStyle = palette.cardBorder
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.font = `600 12px ${FONT_SANS}`
  ctx.fillStyle = palette.textMuted
  ctx.fillText(view.returnLabel.toUpperCase(), pad + 22, y + 30)

  ctx.font = `700 46px ${FONT_MONO}`
  ctx.fillStyle = view.returnPositive === null
    ? palette.textPrimary
    : view.returnPositive
      ? palette.positive
      : palette.negative
  ctx.fillText(view.returnValue, pad + 22, y + 88)

  if (hasHighlights) {
    const subY = y + 108
    ctx.strokeStyle = palette.divider
    ctx.beginPath()
    ctx.moveTo(pad + 20, subY)
    ctx.lineTo(width - pad - 20, subY)
    ctx.stroke()

    const cols = view.highlights.length
    const colW = (innerWidth - 44) / cols
    view.highlights.forEach((item, idx) => {
      const colX = pad + 22 + idx * colW
      ctx.font = `500 11.5px ${FONT_SANS}`
      ctx.fillStyle = palette.textSecondary
      ctx.fillText(truncateText(ctx, item.label, colW - 12), colX, subY + 25)

      ctx.font = `700 19px ${FONT_MONO}`
      ctx.fillStyle = item.positive ? palette.positive : palette.negative
      ctx.fillText(item.value, colX, subY + 54)
    })
  }

  y += heroHeight + 16

  // 5. Financial Strip (when privacyMode is OFF) OR Privacy Shield Bar (when privacyMode is ON)
  if (view.financialRows) {
    const stripHeight = 82
    drawRoundedRect(ctx, pad, y, innerWidth, stripHeight, 14)
    ctx.fillStyle = palette.cardBg
    ctx.fill()
    ctx.strokeStyle = palette.cardBorder
    ctx.lineWidth = 1
    ctx.stroke()

    const colW = innerWidth / 3
    view.financialRows.forEach((row, idx) => {
      const colX = pad + idx * colW
      if (idx > 0) {
        ctx.strokeStyle = palette.divider
        ctx.beginPath()
        ctx.moveTo(colX, y + 16)
        ctx.lineTo(colX, y + stripHeight - 16)
        ctx.stroke()
      }

      ctx.font = `500 11.5px ${FONT_SANS}`
      ctx.fillStyle = palette.textMuted
      ctx.fillText(row.label, colX + 16, y + 29)

      ctx.font = `700 16px ${FONT_MONO}`
      ctx.fillStyle = row.tone === 'positive'
        ? palette.positive
        : row.tone === 'negative'
          ? palette.negative
          : palette.textPrimary
      ctx.fillText(truncateText(ctx, row.value, colW - 24), colX + 16, y + 58)
    })
    y += stripHeight + 18
  } else if (view.privacyNotice) {
    const noticeHeight = 38
    drawRoundedRect(ctx, pad, y, innerWidth, noticeHeight, 11)
    ctx.fillStyle = palette.pillBg
    ctx.fill()
    ctx.font = `500 12px ${FONT_SANS}`
    ctx.fillStyle = palette.textSecondary
    ctx.textBaseline = 'middle'
    ctx.fillText(truncateText(ctx, view.privacyNotice, innerWidth - 28), pad + 14, y + noticeHeight / 2)
    ctx.textBaseline = 'alphabetic'
    y += noticeHeight + 18
  }

  // 6. Portfolio Allocation Section
  const footerY = height - 64
  const allocHeight = Math.max(120, footerY - y - 16)
  drawRoundedRect(ctx, pad, y, innerWidth, allocHeight, 16)
  ctx.fillStyle = palette.cardBg
  ctx.fill()
  ctx.strokeStyle = palette.cardBorder
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.font = `600 12px ${FONT_SANS}`
  ctx.fillStyle = palette.textMuted
  ctx.fillText(view.allocationTitle.toUpperCase(), pad + 20, y + 28)

  // Stacked weight bar
  const barX = pad + 20
  const barY = y + 42
  const barW = innerWidth - 40
  const barH = 10
  drawRoundedRect(ctx, barX, barY, barW, barH, 5)
  ctx.fillStyle = palette.trackBg
  ctx.fill()

  const totalPct = view.assets.reduce((sum, item) => sum + Math.max(0, item.weightPct), 0) || 100
  let cursorX = barX
  view.assets.forEach((asset, index) => {
    const segW = Math.max(4, (Math.max(0, asset.weightPct) / totalPct) * barW)
    const drawW = Math.min(segW, barX + barW - cursorX)
    if (drawW > 0) {
      drawRoundedRect(ctx, cursorX, barY, Math.max(2, drawW - (index < view.assets.length - 1 ? 2 : 0)), barH, 4)
      ctx.fillStyle = ASSET_SWATCHES[index % ASSET_SWATCHES.length]
      ctx.fill()
      cursorX += segW
    }
  })

  // Asset target weight grid (2 columns, up to 6 entries + overflow badge)
  const displayAssets = view.assets.slice(0, 6)
  const overflowCount = Math.max(0, view.assets.length - displayAssets.length)
  const gridTop = barY + 28
  const colGap = 18
  const cellW = (barW - colGap) / 2
  const rowStep = 28

  displayAssets.forEach((asset, index) => {
    const col = index % 2
    const row = Math.floor(index / 2)
    const cx = barX + col * (cellW + colGap)
    const cy = gridTop + row * rowStep

    if (cy > y + allocHeight - 14) return

    ctx.fillStyle = ASSET_SWATCHES[index % ASSET_SWATCHES.length]
    ctx.beginPath()
    ctx.arc(cx + 5, cy - 4, 4, 0, Math.PI * 2)
    ctx.fill()

    ctx.font = `600 13.5px ${FONT_SANS}`
    ctx.fillStyle = palette.textPrimary
    ctx.fillText(truncateText(ctx, asset.ticker, cellW - 72), cx + 16, cy)

    ctx.textAlign = 'right'
    ctx.font = `600 13px ${FONT_MONO}`
    ctx.fillStyle = palette.textSecondary
    ctx.fillText(`${asset.weightPct}%`, cx + cellW, cy)
    ctx.textAlign = 'left'
  })

  if (overflowCount > 0) {
    ctx.font = `500 11.5px ${FONT_SANS}`
    ctx.fillStyle = palette.textMuted
    ctx.fillText(
      language === 'en-US' ? `+${overflowCount} more assets` : `+ 其余 ${overflowCount} 个标的`,
      barX,
      y + allocHeight - 14,
    )
  }

  // 7. Footer Watermark
  ctx.strokeStyle = palette.divider
  ctx.beginPath()
  ctx.moveTo(pad, footerY)
  ctx.lineTo(width - pad, footerY)
  ctx.stroke()

  const brandY = footerY + 14
  drawRoundedRect(ctx, pad, brandY, 24, 24, 6)
  ctx.fillStyle = palette.brandBg
  ctx.fill()
  ctx.font = `700 11px ${FONT_SANS}`
  ctx.fillStyle = palette.brandText
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText('DC', pad + 12, brandY + 12.5)

  ctx.textAlign = 'left'
  ctx.font = `600 13px ${FONT_SANS}`
  ctx.fillStyle = palette.textPrimary
  ctx.fillText('DCA Tracker', pad + 32, brandY + 12.5)

  ctx.textAlign = 'right'
  ctx.font = `500 12px ${FONT_MONO}`
  ctx.fillStyle = palette.textMuted
  ctx.fillText(view.watermark, width - pad, brandY + 12.5)

  ctx.restore()
  return {
    width: canvas.width,
    height: canvas.height,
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
          resolve({ ok: true, filename: resolvedFilename, width: canvas.width, height: canvas.height })
        } else {
          const dataUrl = canvas.toDataURL('image/png')
          triggerDownload(dataUrl, false)
          resolve({ ok: true, filename: resolvedFilename, width: canvas.width, height: canvas.height })
        }
      }, 'image/png')
    })
  }

  const dataUrl = canvas.toDataURL('image/png')
  triggerDownload(dataUrl, false)
  return Promise.resolve({ ok: true, filename: resolvedFilename, width: canvas.width, height: canvas.height })
}
