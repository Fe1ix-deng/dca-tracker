import { saveLastReadReleaseVersion } from './storage'

export const RELEASE_READ_EVENT = 'dca-tracker:release-read'

export const CURRENT_RELEASE = {
  version: '2.8.1',
  date: '2026-12-28',
  autoOpenModal: false,
  title: '提前结项、全新三套战报卡片与界面精简',
  highlights: [
    {
      id: 'early-completion',
      title: '提前结束定投 & 一键恢复',
      summary: '支持对未满期或无限定投计划手动结项归档（保留全部持仓与历史记录），随时可一键恢复。',
    },
    {
      id: 'report-card-declutter',
      title: '全新 3 套战报卡片 & 界面精简',
      summary: '推出「回执票据」「工业海报 · 浅/暗」三套去模板化战报风格；精简多余副标题与重复输入项，历史记录支持整行点击展开。',
    },
  ],
  items: [
    '提前结束定投 & 一键恢复：支持对未满期或无限定投计划手动结项归档（保留全部持仓与历史记录），随时可一键恢复。',
    '全新 3 套战报卡片 & 界面精简：推出「回执票据」「工业海报 · 浅/暗」三套去模板化战报风格；精简多余副标题与重复输入项，历史记录支持整行点击展开。',
  ],
}

export const RELEASE_HISTORY = [
  {
    version: '2.8.0',
    date: '2026-12-27',
    items: [
      'XIRR 真实年化收益率：按每期真实投入日期与现金流计算年化，满 30 天且至少 2 期后显示，避免短期失真。',
      'VA vs 同期等额 DCA 对照：VA 计划自动测算同期等额 DCA 基准，直观量化策略跑赢幅度与成本优势。',
      '定投战报卡片与完成仪式：随时生成并下载高清 PNG 战报卡（默认隐私脱敏隐藏本金与股数）；计划完成后支持一键沿用标的开启新一轮。',
      '日历提醒（.ics）与双端体验升级：一键导出定投周期到系统日历防忘买；重构移动端顶栏与总览适配，行情直连 Cloudflare 更稳定。',
    ],
  },
  {
    version: '2.7.1',
    date: '2026-10-28',
    items: [
      '建议股数向下取整，实际买入股数支持两位小数。',
      '精简卡片重复说明，修复资产权重布局。',
    ],
  },
  {
    version: '2.6.1',
    date: '2026-09-08',
    items: [
      '新增完整 SEO 元数据、社交媒体预览图和搜索引擎配置文件。',
      '新增单独删除当前计划的入口，并同步清理该计划的历史记录。',
    ],
  },
]

function parseSemver(version) {
  if (typeof version !== 'string') return null
  const match = version.trim().match(/^(\d+)\.(\d+)\.(\d+)$/)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

/**
 * Compares two semver strings. Returns -1 when a < b, 0 when equal, 1 when a > b.
 * Missing or invalid versions are treated as strictly older than any valid version.
 */
export function compareReleaseVersions(a, b) {
  const parsedA = parseSemver(a)
  const parsedB = parseSemver(b)
  if (!parsedA && !parsedB) return 0
  if (!parsedA) return -1
  if (!parsedB) return 1
  for (let i = 0; i < 3; i += 1) {
    if (parsedA[i] < parsedB[i]) return -1
    if (parsedA[i] > parsedB[i]) return 1
  }
  return 0
}

export function shouldShowReleaseNotice(lastReadVersion, currentVersion = CURRENT_RELEASE.version) {
  return compareReleaseVersions(lastReadVersion, currentVersion) < 0
}

/**
 * Returns true when persisted state contains at least one real (non-demo) plan
 * or at least one record that does not belong to a demo plan.
 */
export function hasRealUserData(plans = [], records = []) {
  const safePlans = Array.isArray(plans) ? plans : []
  const safeRecords = Array.isArray(records) ? records : []
  const demoPlanIds = new Set(
    safePlans
      .filter((plan) => plan && typeof plan === 'object' && plan.isDemo === true && plan.id)
      .map((plan) => plan.id),
  )

  if (safePlans.some((plan) => plan && typeof plan === 'object' && plan.isDemo !== true)) {
    return true
  }

  return safeRecords.some(
    (record) => record && typeof record === 'object' && !demoPlanIds.has(record.planId),
  )
}

/**
 * Determines whether the one-time major update modal should auto-open on initial load.
 * Strictly gated to existing real users with an older read version and healthy UI state.
 */
export function shouldAutoOpenReleaseModal({
  hadRealUserDataAtInit = false,
  lastReadVersion = null,
  currentVersion = CURRENT_RELEASE.version,
  autoOpenModal = CURRENT_RELEASE.autoOpenModal !== false,
  hasIntegrityIssue = false,
  hasStorageError = false,
  hasBlockingModal = false,
} = {}) {
  if (!autoOpenModal) return false
  if (!hadRealUserDataAtInit) return false
  if (hasIntegrityIssue || hasStorageError || hasBlockingModal) return false
  return shouldShowReleaseNotice(lastReadVersion, currentVersion)
}

export function acknowledgeCurrentRelease(version = CURRENT_RELEASE.version) {
  try {
    saveLastReadReleaseVersion(version)
  } catch {
    // Graceful degradation when localStorage is blocked or unavailable.
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new Event(RELEASE_READ_EVENT))
    } catch {
      // Ignore event dispatch failures in restricted environments.
    }
  }
}
