import { describe, expect, it } from 'vitest'
import { normalizeLanguage, translate } from './index'

describe('i18n', () => {
  it('normalizes unsupported locales to Chinese', () => {
    expect(normalizeLanguage('fr-FR')).toBe('zh-CN')
  })

  it('translates and interpolates English copy', () => {
    expect(translate('en-US', '第 {period} 期', { period: 3 })).toBe('Period 3')
  })

  it('falls back to Chinese source copy', () => {
    expect(translate('en-US', '尚未收录的文案')).toBe('尚未收录的文案')
  })

  it('translates clarified VA operation metrics', () => {
    expect(translate('en-US', '计划内当前市值')).toBe('In-plan current market value')
    expect(translate('en-US', '本期目标持仓市值')).toBe('Target in-plan market value')
    expect(translate('en-US', '距目标还需投入')).toBe('Amount needed to reach target')
  })

  it('covers user-facing stage three labels in English', () => {
    const keys = [
      '总览',
      '本期操作',
      '历史记录',
      '计划设置',
      '确认本期记录',
      '可以保存',
      '请补充信息',
      '执行状态',
      '仓位偏离',
      '暂无记录',
      'VA 定投',
      'DCA 定投',
      '正常执行',
      '主动低配',
      '本期暂停',
      '标的',
      '保存前检查',
      'Personal Console',
      '年化收益率 (XIRR)',
      '满 30 天且至少 2 期后显示。',
      'VA vs 等额 DCA 对照',
      '当前 VA 策略',
      '同期等额 DCA 模拟',
      '超额表现',
      'VA 跑赢',
      'VA 暂落后',
      '两者持平',
      '加载示例组合体验',
      '生成战报卡片',
      '加入日历 (.ics)',
      '当前为示例演示数据，不代表真实资产',
      '退出并清空示例，创建我的计划',
      '本轮定投计划已圆满完成',
      '沿用当前标的，开启新一轮定投',
      '恭喜完成本轮定投计划',
      '隐私脱敏',
      '卡片风格',
      '回执票据',
      '工业海报 · 浅',
      '工业海报 · 暗',
      '下载高清 PNG',
      '计划已完成',
      '提前结项、全新三套战报卡片与界面精简',
      '提前结束定投 & 一键恢复',
      '全新 3 套战报卡片 & 界面精简',
      '全新收益分析、战报分享与日历提醒上线',
      'XIRR 真实年化收益率',
      'VA vs 同期等额 DCA 对照',
      '定投战报卡片与完成仪式',
      '日历提醒（.ics）与双端体验升级',
      '知道了',
      '历史版本记录',
      '计划结项',
      '提前结束定投',
      '结束当前定投计划',
      '至少记录 1 期后可提前结项',
      '恢复定投',
      '确认结项',
      '本轮定投计划已结项',
      '查看战报卡片',
      '该计划已结项',
      '查看总览',
      '去设置恢复定投',
    ]

    keys.forEach((key) => {
      expect(translate('en-US', key), key).not.toBe(key)
    })
  })
})
