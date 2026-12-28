import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Download, MinusCircle, Pencil, Trash2 } from 'lucide-react'
import { formatNumericInput, normalizeNumericInput, toNumberOrFallback } from '../utils/numericInput'
import { downloadFile } from '../utils/download'
import BackupImportButton from './BackupImportButton'
import { formatPrice, normalizePriceInput, roundPrice } from '../utils/marketPrecision'
import { formatMoney, roundToTwo } from '../utils/money'
import { useI18n } from '../i18n/index.jsx'
import { parseExecutionDate } from '../utils/executionDate'

const filters = [
  { value: 'all', label: '全部' },
  { value: 'normal', label: '正常执行' },
  { value: 'underweight', label: '主动低配' },
  { value: 'paused', label: '本期暂停' },
]


export function formatHistoryPrice(value, marketOrPlan) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? formatPrice(numeric, marketOrPlan) : ''
}

function formatDate(value) {
  return parseExecutionDate(value) || '日期未知'
}

function getTagClass(tag) {
  if (tag === 'normal') return 'badge-neutral'
  if (tag === 'underweight') return 'badge-warning'
  if (tag === 'paused') return 'badge-warning'
  return 'badge-neutral'
}

function getFilterLabel(value, t = (source) => source) {
  return t(filters.find((filter) => filter.value === value)?.label || value || '未标记')
}

function isZeroShareAsset(asset) {
  return roundToTwo(asset?.actualShares) === 0
}

function escapeCsvField(value) {
  const text = String(value ?? '')
  const safeText = typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safeText) ? `"${safeText.replaceAll('"', '""')}"` : safeText
}

export function toCsv(records) {
  const header = [
    'periodIndex',
    'date',
    'tag',
    'note',
    'ticker',
    'price',
    'priceSource',
    'targetValue',
    'currentValueBefore',
    'requiredAmount',
    'suggestedShares',
    'actualShares',
    'actualAmount',
    'adjustedShares',
    'adjustedPrice',
    'totalActualAmount',
    'cumulativeInvested',
    'remainingBudget',
  ]

  const rows = records.flatMap((record) =>
    record.assets.map((asset) => [
      record.periodIndex + 1,
      parseExecutionDate(record.date) || '日期未知',
      record.tag,
      record.note || '',
      asset.ticker,
      asset.price,
      asset.priceSource,
      asset.targetValue,
      asset.currentValueBefore,
      asset.requiredAmount,
      asset.suggestedShares,
      asset.actualShares,
      asset.actualAmount,
      asset.adjustedShares ?? asset.actualShares,
      asset.adjustedPrice ?? asset.price,
      record.totalActualAmount,
      record.cumulativeInvested,
      record.remainingBudget,
    ]),
  )

  return [header, ...rows].map((row) => row.map(escapeCsvField).join(',')).join('\r\n')
}

export function createHistoryEditDraft(record, marketOrPlan) {
  const market = marketOrPlan ?? record?.market
  return {
    tag: record.tag,
    note: record.note || '',
    assets: record.assets.map((asset) => ({
      ticker: asset.ticker,
      price: Number.isFinite(Number(asset.price)) ? formatHistoryPrice(asset.price, market) : '',
      actualShares: formatNumericInput(asset.actualShares),
    })),
  }
}

export function getAdjustedAssetDisplay(asset) {
  const adjustedShares = Number(asset?.adjustedShares)
  const adjustedPrice = Number(asset?.adjustedPrice)
  const hasAdjustment = Number(asset?.splitFactor) > 0 && Number(asset.splitFactor) !== 1

  return {
    hasAdjustment,
    shares: Number.isFinite(adjustedShares) ? adjustedShares : Number(asset?.actualShares) || 0,
    price: Number.isFinite(adjustedPrice) ? adjustedPrice : Number(asset?.price) || 0,
  }
}

function buildRecordWithAssets(record, assets, overrides = {}) {
  const totalActualAmount = roundToTwo(assets.reduce((sum, asset) => sum + (Number(asset.actualAmount) || 0), 0))

  return {
    ...record,
    ...overrides,
    assets,
    totalActualAmount,
  }
}

export default function History({ plan, records, onDeleteRecord, onEditRecord, onImportBackup, onExportBackup, onNavigate }) {
  const { t } = useI18n()
  const [activeFilter, setActiveFilter] = useState('all')
  const [expandedId, setExpandedId] = useState('')
  const [editingId, setEditingId] = useState('')
  const [editDraft, setEditDraft] = useState(null)
  const isOpenEnded = plan?.budgetMode === 'open-ended'

  const planRecords = useMemo(() => {
    const scoped = plan ? records.filter((record) => record.planId === plan.id) : []
    return scoped.slice().sort((left, right) => right.periodIndex - left.periodIndex)
  }, [plan, records])

  const filteredRecords = useMemo(() => {
    if (activeFilter === 'all') return planRecords
    return planRecords.filter((record) => record.tag === activeFilter)
  }, [activeFilter, planRecords])

  const latestRecord = planRecords[0] || null
  const totalInvested = planRecords.reduce((sum, record) => sum + (Number(record.totalActualAmount) || 0), 0)
  const latestRecordTagLabel = latestRecord ? getFilterLabel(latestRecord.tag, t) : t('暂无记录')

  const handleExportCsv = () => {
    if (!planRecords.length) return
    const csv = toCsv(planRecords)
    downloadFile(`${plan?.name || 'dca-tracker'}-history.csv`, csv, 'text/csv;charset=utf-8;')
  }

  const handleExportJson = () => {
    onExportBackup?.()
  }

  const handleDelete = (record) => {
    const confirmed = window.confirm(t('确认删除第 {period} 期记录？此操作不可撤销', { period: record.periodIndex + 1 }))
    if (!confirmed) {
      return
    }

    if (expandedId === record.id) {
      setExpandedId('')
    }
    if (editingId === record.id) {
      setEditingId('')
      setEditDraft(null)
    }

    onDeleteRecord?.(record.id)
  }

  const startEditing = (record) => {
    setExpandedId(record.id)
    setEditingId(record.id)
    setEditDraft(createHistoryEditDraft(record, plan))
  }

  const cancelEditing = () => {
    setEditingId('')
    setEditDraft(null)
  }

  const updateDraftAsset = (ticker, patch) => {
    setEditDraft((current) => ({
      ...current,
      assets: current.assets.map((asset) => (asset.ticker === ticker ? { ...asset, ...patch } : asset)),
    }))
  }

  const buildEditedRecord = (record, draft) => {
    const nextAssets = record.assets.map((asset) => {
      const patch = draft.assets.find((item) => item.ticker === asset.ticker)
      const price = roundPrice(toNumberOrFallback(patch?.price, asset.price), plan)
      const actualShares = roundToTwo(toNumberOrFallback(patch?.actualShares, 0))
      return {
        ...asset,
        price,
        actualShares,
        actualAmount: roundToTwo(price * actualShares),
      }
    })

    return buildRecordWithAssets(record, nextAssets, {
      tag: draft.tag,
      note: draft.note,
    })
  }

  const handleSaveEdit = (record) => {
    if (!editDraft) {
      return
    }

    onEditRecord?.(buildEditedRecord(record, editDraft))

    setEditingId('')
    setEditDraft(null)
  }

  const handleDeleteAsset = (record, asset) => {
    if (record.assets.length <= 1) {
      return
    }

    const sourceRecord = editingId === record.id && editDraft ? buildEditedRecord(record, editDraft) : record
    const sourceAsset = sourceRecord.assets.find((item) => item.ticker === asset.ticker)

    if (!isZeroShareAsset(sourceAsset)) {
      return
    }

    const confirmed = window.confirm(t('确认从第 {period} 期删除 {ticker}？此操作只会删除该期的这个标的。', { period: record.periodIndex + 1, ticker: asset.ticker }))
    if (!confirmed) {
      return
    }

    const nextAssets = sourceRecord.assets.filter((item) => item.ticker !== asset.ticker)

    onEditRecord?.(buildRecordWithAssets(sourceRecord, nextAssets))
    setEditingId('')
    setEditDraft(null)
  }

  const handleImportBackup = (payload) => {
    cancelEditing()
    setExpandedId('')
    onImportBackup?.(payload)
  }

  if (!plan) {
    return (
      <section className="section-shell">
        <div className="empty-state text-textSoft">

          <h2 className="empty-state-title">{t('还没有计划')}</h2>
          <p className="body-copy mx-auto mt-3 max-w-xl">{t('请先创建计划，历史记录会在执行后自动累积。')}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="control-button-primary" onClick={() => onNavigate?.('settings')}>
              {t('创建第一份计划')}
            </button>
            <BackupImportButton onImportBackup={handleImportBackup} />
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="section-shell">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">

            <h2 className="section-title">{t('历史记录')}</h2>

          </div>

          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!planRecords.length}
              className="control-button"
            >
              <Download size={16} />
              {t('导出 CSV')}
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="control-button"
            >
              <Download size={16} />
              {t('导出备份')}
            </button>
            <BackupImportButton onImportBackup={handleImportBackup} />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="surface-stat">
            <p className="mini-kicker">{t('记录数')}</p>
            <p className="mt-2.5 data-value text-lg sm:text-xl">{planRecords.length}</p>
          </div>
          <div className="surface-stat">
            <p className="mini-kicker">{t('累计投入')}</p>
            <p className="mt-2.5 data-value text-lg sm:text-xl">{formatMoney(totalInvested, plan)}</p>
          </div>
          <div className="surface-stat">
            <p className="mini-kicker">{t('最近记录')}</p>
            <p className="mt-2.5 data-value text-lg sm:text-xl">{latestRecord ? formatDate(latestRecord.date) : '--'}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{latestRecordTagLabel}</p>
          </div>
          <div className="surface-stat">
            <p className="mini-kicker">{t('模式')}</p>
            <p className="mt-2.5 text-base font-medium text-white">{isOpenEnded ? t('无限定投') : t('固定预算')}</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {filters.map((filter) => {
            const active = activeFilter === filter.value
            return (
              <button
                key={filter.value}
                type="button"
                onClick={() => setActiveFilter(filter.value)}
                className={`filter-chip ${active ? 'filter-chip-active' : ''}`}
              >
                {t(filter.label)}
              </button>
            )
          })}
        </div>
      </div>

      <div className="timeline-list">
        {filteredRecords.length ? (
          filteredRecords.map((record) => {
            const expanded = expandedId === record.id
            const editing = editingId === record.id && editDraft

            const toggleExpanded = () => {
              if (editing) return
              setExpandedId(expanded ? '' : record.id)
            }

            return (
              <article key={record.id} className={editing ? 'timeline-card timeline-card-editing' : 'timeline-card'}>
                <div
                  className={`timeline-card-header flex flex-wrap items-start justify-between gap-4 ${editing ? '' : 'cursor-pointer'}`}
                  onClick={toggleExpanded}
                >
                  <div
                    className="timeline-card-trigger min-w-0 flex-1"
                    role={editing ? undefined : 'button'}
                    tabIndex={editing ? undefined : 0}
                    aria-expanded={editing ? undefined : expanded}
                    onKeyDown={(event) => {
                      if (editing || event.target !== event.currentTarget) return
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        toggleExpanded()
                      }
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-[1.02rem] font-semibold tracking-[-0.02em] text-white">
                        {editing
                          ? t('编辑第 {period} 期', { period: record.periodIndex + 1 })
                          : t('第 {period} 期', { period: record.periodIndex + 1 })}
                      </h3>
                      <span className="data-subtle text-sm">{formatDate(record.date)}</span>
                      <span className={getTagClass(record.tag)}>
                        {getFilterLabel(record.tag, t)}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-3 md:grid-cols-3">
                      <div className="subtle-panel p-4">
                        <p className="mini-kicker">{t('本期投入')}</p>
                        <p className="mt-3 data-value text-xl">{formatMoney(record.totalActualAmount, plan)}</p>
                      </div>
                      <div className="subtle-panel p-4">
                        <p className="mini-kicker">{t('累计投入')}</p>
                        <p className="mt-3 data-value text-xl">{formatMoney(record.cumulativeInvested, plan)}</p>
                      </div>
                      <div className="subtle-panel p-4">
                        <p className="mini-kicker">{isOpenEnded ? t('标的数量') : t('当期剩余可投')}</p>
                        <p className="mt-3 data-value text-xl">
                          {isOpenEnded ? record.assets.length : formatMoney(record.remainingBudget, plan)}
                        </p>
                      </div>
                    </div>

                    {record.note ? <p className="mt-4 line-clamp-2 max-w-3xl text-sm leading-6 text-muted-foreground">{record.note}</p> : null}
                  </div>

                  <div className="history-card-actions flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        setExpandedId(expanded ? '' : record.id)
                      }}
                      className="control-button"
                    >
                      {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      {expanded ? t('收起详情') : t('展开详情')}
                    </button>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        startEditing(record)
                      }}
                      className="control-button-positive"
                    >
                      <Pencil size={16} />
                      {t('编辑记录')}
                    </button>
                    <div className="history-record-danger-group">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          handleDelete(record)
                        }}
                        className="control-button-danger"
                      >
                        <Trash2 size={15} />
                        {t('删除整条记录')}
                      </button>
                    </div>
                  </div>
                </div>

                {editing ? (
                  <div className="mt-5 border-t border-white/[0.06] pt-5">
                    <div className="grid gap-4 xl:grid-cols-2">
                      {record.assets.map((asset) => {
                        const draftAsset = editDraft.assets.find((item) => item.ticker === asset.ticker) || {
                          price: Number(asset.price) || 0,
                          actualShares: Number(asset.actualShares) || 0,
                        }

                        return (
                          <div key={asset.ticker} className="subtle-panel p-4">
                            <div className="flex items-center justify-between gap-3">
                              <p className="data-value text-base">{asset.ticker}</p>
                              <span className="mini-kicker">{asset.priceSource === 'auto' ? t('自动价格') : t('手动价格')}</span>
                            </div>
                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                              <label className="space-y-2">
                                <span className="text-sm text-muted-foreground">{t('操作价格')}</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  step="0.01"
                                  value={draftAsset.price}
                                  onChange={(event) => updateDraftAsset(asset.ticker, { price: normalizePriceInput(event.target.value, plan) })}
                                  onBlur={() => {
                                    if (draftAsset.price === '') return
                                    updateDraftAsset(asset.ticker, { price: formatPrice(toNumberOrFallback(draftAsset.price, 0), plan) })
                                  }}
                                  className="surface-input financial-input"
                                />
                              </label>
                              <label className="space-y-2">
                                <span className="text-sm text-muted-foreground">{t('实际买入股数')}</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  step="0.01"
                                  value={draftAsset.actualShares}
                                  onChange={(event) => updateDraftAsset(asset.ticker, { actualShares: normalizeNumericInput(event.target.value) })}
                                  onBlur={() => updateDraftAsset(asset.ticker, { actualShares: formatNumericInput(draftAsset.actualShares) })}
                                  className="surface-input financial-input"
                                />
                              </label>
                            </div>
                            <div className="mt-4 subtle-row">
                              <span>{t('实际投入')}</span>
                              <span className="data-subtle">
                                {formatMoney(roundToTwo(toNumberOrFallback(draftAsset.price, 0) * toNumberOrFallback(draftAsset.actualShares, 0)), plan)}
                              </span>
                            </div>
                            {isZeroShareAsset(draftAsset) && record.assets.length > 1 ? (
                              <div className="history-asset-remove-bar mt-3.5 flex justify-end border-t border-white/[0.06] pt-3">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAsset(record, asset)}
                                  className="control-button-danger-subtle px-3 py-1.5 text-xs"
                                >
                                  <MinusCircle size={14} aria-hidden="true" />
                                  {t('移除该标的')}
                                </button>
                              </div>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>

                    <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(220px,0.36fr)_minmax(0,1fr)]">
                      <label className="space-y-2">
                        <span className="text-sm text-muted-foreground">{t('决策标签')}</span>
                        <select
                          value={editDraft.tag}
                          onChange={(event) => setEditDraft((current) => ({ ...current, tag: event.target.value }))}
                          className="surface-select"
                        >
                          {filters.filter((filter) => filter.value !== 'all').map((filter) => (
                            <option key={filter.value} value={filter.value}>
                              {t(filter.label)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-2">
                        <span className="text-sm text-muted-foreground">{t('备注')}</span>
                        <textarea
                          rows="4"
                          value={editDraft.note}
                          onChange={(event) => setEditDraft((current) => ({ ...current, note: event.target.value }))}
                          className="surface-textarea"
                        />
                      </label>
                    </div>

                    <div className="mt-5 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="control-button"
                      >
                        {t('取消')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(record)}
                        className="control-button-primary"
                      >
                        {t('保存记录')}
                      </button>
                    </div>
                  </div>
                ) : expanded ? (
                  <div className="mt-5 border-t border-white/[0.06] pt-5">
                    <div className="grid gap-3">
                      {record.assets.map((asset) => {
                        const adjusted = getAdjustedAssetDisplay(asset)
                        return (
                        <div key={asset.ticker} className="subtle-panel p-4">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <p className="data-value text-base">{asset.ticker}</p>
                            </div>
                            <div className="grid gap-1.5 text-right">
                              <p className="text-sm text-muted-foreground">
                                {t('操作价格')} <span className="data-subtle">{formatHistoryPrice(asset.price, plan)}</span>
                              </p>
                              <p className="text-sm text-muted-foreground">
                                {t('目标值')} <span className="data-subtle">{formatMoney(asset.targetValue, plan)}</span>
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                            <div className="surface-stat">
                              <p className="mini-kicker">{asset.totalCurrentValueBefore !== undefined ? t('计划内持仓价值') : t('前持仓价值')}</p>
                              <p className="mt-3 data-value text-base">{formatMoney(asset.currentValueBefore, plan)}</p>
                              {asset.totalCurrentValueBefore !== undefined ? (
                                <p className="mt-2 text-xs text-muted-foreground">{t('全部持仓价值')} {formatMoney(asset.totalCurrentValueBefore, plan)}</p>
                              ) : null}
                            </div>
                            <div className="surface-stat">
                              <p className="mini-kicker">{t('建议买入')}</p>
                              <p className="mt-3 data-value text-base">{formatMoney(asset.requiredAmount, plan)}</p>
                            </div>
                            <div className="surface-stat">
                              <p className="mini-kicker">{t('建议股数')}</p>
                              <p className="mt-3 data-value text-base">{asset.suggestedShares}</p>
                            </div>
                            <div className="surface-stat">
                              <p className="mini-kicker">{t('实际买入')}</p>
                              <p className="mt-3 data-value text-base">{asset.actualShares} {t('股')}</p>
                              <p className="mt-2 data-subtle text-sm">{formatMoney(asset.actualAmount, plan)}</p>
                            </div>
                          </div>
                          {adjusted.hasAdjustment ? (
                            <div className="mt-3 rounded-md border border-accent/20 bg-accent/10 px-3 py-3 text-sm text-textSoft">
                              {t('拆股调整后口径：')}{adjusted.shares} {t('股')} · {formatHistoryPrice(adjusted.price, plan)}/{t('股')}
                            </div>
                          ) : null}
                          {isZeroShareAsset(asset) && record.assets.length > 1 ? (
                            <div className="history-asset-remove-bar mt-3.5 flex justify-end border-t border-white/[0.06] pt-3">
                              <button
                                type="button"
                                onClick={() => handleDeleteAsset(record, asset)}
                                className="control-button-danger-subtle px-3 py-1.5 text-xs"
                              >
                                <MinusCircle size={14} aria-hidden="true" />
                                {t('移除该标的')}
                              </button>
                            </div>
                          ) : null}
                        </div>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
              </article>
            )
          })
        ) : (
          <div className="empty-state text-muted-foreground">
            <h2 className="empty-state-title">{t('当前筛选条件下还没有记录')}</h2>
          </div>
        )}
      </div>
    </section>
  )
}
