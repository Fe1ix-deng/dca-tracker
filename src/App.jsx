import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DemoModeBanner from './components/DemoModeBanner'
import Layout from './components/Layout'
import ReleaseAnnouncementModal from './components/ReleaseAnnouncementModal'
import { removePlanState, usePlan } from './hooks/usePlan'
import { useRecords } from './hooks/useRecords'
import useTheme from './hooks/useTheme'
import { clearAll, getBackupStatus, loadLastReadReleaseVersion, markDataChanged } from './utils/storage'
import { downloadBackupJson, rescueRawBackup } from './utils/backup'
import { savePlanDraft } from './utils/planSaveCoordinator'
import { persistPlanSave } from './utils/savePlanTransaction'
import { inspectAssetIntegrity } from './utils/assetIntegrity'
import { BACKUP_LIMITS, draftNumber } from './utils/planConstraints'
import { validatePlanDraft } from './utils/planValidation'
import { validateAndNormalizeBackup } from './utils/backupSchema'
import { createDemoDataset, hasDemoPlans, stripDemoData } from './utils/demoPlan'
import { createNewRoundDraft } from './utils/newRoundDraft'
import { endPlanEarly, resumePlan } from './utils/planCompletion'
import {
  acknowledgeCurrentRelease,
  hasRealUserData,
  shouldAutoOpenReleaseModal,
} from './utils/releaseNotice'
import { useLocalDate } from './hooks/useLocalDate'
import { useI18n } from './i18n/index.jsx'
import { getPathForTab, getTabFromPath } from './utils/navigation'
import {
  rebuildPlanState,
  rebuildStateAfterRecordDeletion,
  rebuildStateAfterRecordEdit,
  stateNeedsRebuild,
} from './utils/rebuildPlanState'

export { rebuildPlanState, stateNeedsRebuild }

const CompletionCelebrationHost = lazy(() => import('./components/CompletionCelebrationHost'))
const Dashboard = lazy(() => import('./components/Dashboard'))
const Faq = lazy(() => import('./components/Faq'))
const History = lazy(() => import('./components/History'))
const OperationPanel = lazy(() => import('./components/OperationPanel'))
const Settings = lazy(() => import('./components/Settings'))

const tabs = {
  dashboard: Dashboard,
  faq: Faq,
  operation: OperationPanel,
  history: History,
  settings: Settings,
}

function ScreenFallback() {
  const { t } = useI18n()
  return (
    <section className="card p-6">
      <p className="label">{t('页面加载中')}</p>
      <p className="body-copy mt-3">{t('正在准备当前页面内容，请稍候。')}</p>
    </section>
  )
}

export default function App() {
  const { t, language } = useI18n()
  const asOfDate = useLocalDate()
  const { plan, plans, activePlanId, setActivePlan, resetPlan, publishPlanState, assetIntegrity: loadedIntegrity, storageError: planStorageError } = usePlan()
  const { records, replaceRecords, publishRecords, storageError: recordStorageError } = useRecords()
  const { accent, setAccent, theme, toggleTheme } = useTheme()
  const [activeTab, setActiveTab] = useState(() => (
    typeof window === 'undefined' ? 'dashboard' : getTabFromPath(window.location.pathname)
  ))
  const [backupStatus, setBackupStatus] = useState(() => getBackupStatus())
  const [saveFailure, setSaveFailure] = useState('')
  const [recoveryRequired, setRecoveryRequired] = useState(false)
  const [pendingPlanDraft, setPendingPlanDraft] = useState(null)
  const [celebrationPlanId, setCelebrationPlanId] = useState(null)
  const [releaseModalState, setReleaseModalState] = useState(() => {
    let lastReadVersion = null
    try {
      lastReadVersion = loadLastReadReleaseVersion()
    } catch {
      lastReadVersion = null
    }
    return {
      hadRealUserDataAtInit: hasRealUserData(plans, records),
      initialLastReadVersion: lastReadVersion,
      dismissed: false,
    }
  })
  const hasDemo = useMemo(() => hasDemoPlans(plans), [plans])
  const celebrationPlan = useMemo(
    () => (celebrationPlanId ? plans.find((item) => item.id === celebrationPlanId) || null : null),
    [celebrationPlanId, plans],
  )
  const consumePendingDraft = useCallback(() => setPendingPlanDraft(null), [])
  const handleDismissReleaseModal = useCallback(() => {
    acknowledgeCurrentRelease()
    setReleaseModalState((prev) => ({ ...prev, dismissed: true }))
  }, [])
  const refreshBackupStatus = useCallback(() => {
    setBackupStatus(getBackupStatus())
  }, [])
  const contextRef = useRef(null)
  const saveContextRef = useRef(0)
  const previousContextRef = useRef({ activePlanId, activeTab })
  if (previousContextRef.current.activePlanId !== activePlanId || previousContextRef.current.activeTab !== activeTab) {
    saveContextRef.current += 1
    previousContextRef.current = { activePlanId, activeTab }
  }
  const saveContext = saveContextRef.current
  contextRef.current = { plans, records, activePlanId, activeTab }
  const currentIntegrity = useMemo(() => inspectAssetIntegrity({ plans, records }), [plans, records])
  const planIntegrity = loadedIntegrity?.byPlanId[plan?.id]?.needsRepair
    ? loadedIntegrity.byPlanId[plan.id] : currentIntegrity.byPlanId[plan?.id]
  const needsRepair = Boolean(planIntegrity?.needsRepair)
  const loadedDraftValidation = plan ? validatePlanDraft(plan, { editingPlanId: plan.id, planRecordCount: records.filter(record => record.planId === plan.id).length }) : { isValid: true }
  const invalidInitialHoldings = (Array.isArray(plan?.assets) ? plan.assets : []).some(asset =>
    ['initialSharesOriginal', 'initialShares', 'initialAverageCostOriginal'].some(field => {
      const value = asset?.[field]
      if (value === undefined || value === null || value === '') return false
      const number = draftNumber(value)
      return !Number.isFinite(number) || number < 0
    }),
  )
  const unassignedIssues = currentIntegrity.issues.filter(issue => !currentIntegrity.byPlanId[issue.planId])
  const publishSaved = useCallback(next => {
    publishPlanState({ plans: next.plans, activePlanId: next.activePlanId })
    publishRecords(next.records)
  }, [publishPlanState, publishRecords])

  const Screen = useMemo(() => tabs[activeTab], [activeTab])

  const navigateTo = useCallback((nextTab) => {
    saveContextRef.current += 1
    const nextPath = getPathForTab(nextTab)
    setActiveTab(nextTab)

    if (window.location.pathname !== nextPath) {
      window.history.pushState({ tab: nextTab }, '', nextPath)
    }

    document.querySelector('.app-scroll-area')?.scrollTo({ top: 0 })
  }, [])

  useEffect(() => {
    const handlePopState = () => setActiveTab(getTabFromPath(window.location.pathname))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    if (!plan || needsRepair || !loadedDraftValidation.isValid || invalidInitialHoldings || recoveryRequired || saveFailure || !stateNeedsRebuild(plan, records, { asOfDate })) {
      return
    }

    const { nextPlan, nextRecords } = rebuildPlanState(plan, records, records, { asOfDate })
    const next = { plans: plans.map(item => item.id === plan.id ? nextPlan : item), activePlanId, plan: nextPlan, records: nextRecords }
    const result = persistPlanSave({ next })
    if (result.ok) publishSaved(next)
    else { setSaveFailure(result.error); setRecoveryRequired(true) }
  }, [plan, plans, records, activePlanId, needsRepair, loadedDraftValidation.isValid, invalidInitialHoldings, recoveryRequired, saveFailure, publishSaved, asOfDate])

  const handleSavePlan = async (nextPlan, submission = {}) => {
    const current = contextRef.current
    if (saveContext !== saveContextRef.current || current.activeTab !== 'settings' || current.activePlanId !== activePlanId) {
      return { ok: false, error: '保存上下文已变化，请重新打开计划。' }
    }
    const editingPlanId = Object.prototype.hasOwnProperty.call(submission, 'editingPlanId')
      ? submission.editingPlanId
      : current.plans.some(item => item.id === nextPlan.id) ? nextPlan.id : null
    const result = savePlanDraft({
      draft: nextPlan,
      plans: current.plans,
      records: current.records,
      editingPlanId,
      rebuild: rebuildPlanState,
      publish: publishSaved,
      markChanged: () => {
        markDataChanged()
        refreshBackupStatus()
      },
    })
    if (!result.ok) { setRecoveryRequired(true); setSaveFailure(result.error) }
    else {
      setRecoveryRequired(false)
      setSaveFailure('')
      if (!hasRealUserData(current.plans, current.records) && !nextPlan?.isDemo) {
        let existingReadVersion = null
        try {
          existingReadVersion = loadLastReadReleaseVersion()
        } catch {
          existingReadVersion = null
        }
        if (!existingReadVersion) {
          acknowledgeCurrentRelease()
        }
      }
    }
    return result
  }

  const commitPersistedState = (next, nextTab) => {
    const result = persistPlanSave({ next })
    if (!result.ok) {
      setSaveFailure(result.error)
      setRecoveryRequired(true)
      return result
    }
    publishSaved(next)
    setSaveFailure('')
    setRecoveryRequired(false)
    markDataChanged()
    refreshBackupStatus()
    if (nextTab) {
      navigateTo(nextTab)
    }
    return { ok: true }
  }

  const handleSaveRecord = (record, nextPlan) => {
    if (needsRepair || records.length >= BACKUP_LIMITS.maxRecords) {
      const error = '数据需要修复或已达到 5000 条记录上限，请导出并整理记录。'
      setSaveFailure(error)
      return { ok: false, error }
    }
    const nextPlans = plans.some((item) => item.id === nextPlan.id)
      ? plans.map((item) => (item.id === nextPlan.id ? nextPlan : item))
      : [nextPlan, ...plans]
    const next = {
      plans: nextPlans,
      activePlanId: nextPlan.id,
      plan: nextPlan,
      records: [record, ...records],
    }
    const previousPlanRecordCount = records.filter((item) => item.planId === nextPlan.id).length
    const totalPeriods = Math.max(1, Number(nextPlan.totalPeriods) || 1)
    const justCompleted = nextPlan.budgetMode !== 'open-ended'
      && previousPlanRecordCount < totalPeriods
      && previousPlanRecordCount + 1 >= totalPeriods
    const result = commitPersistedState(next, 'history')
    if (result.ok && justCompleted) {
      setCelebrationPlanId(nextPlan.id)
    }
    return result
  }

  const handleDeleteRecord = (recordId) => {
    const { nextPlan, nextRecords } = rebuildStateAfterRecordDeletion(plan, records, recordId)
    if (!nextPlan) {
      return { ok: false, error: '当前没有可更新的计划。' }
    }
    const nextPlans = plans.map((item) => (item.id === nextPlan.id ? nextPlan : item))
    return commitPersistedState({ plans: nextPlans, activePlanId, plan: nextPlan, records: nextRecords }, 'history')
  }

  const handleDeletePlan = (planId) => {
    const targetPlan = plans.find((item) => item.id === planId)
    if (!targetPlan) {
      return { ok: false, error: '未找到要删除的计划。' }
    }

    const { plans: nextPlans, activePlanId: nextActivePlanId } = removePlanState({ plans, activePlanId }, planId)
    const nextPlan = nextPlans.find((item) => item.id === nextActivePlanId) || null
    const nextRecords = records.filter((record) => record.planId !== planId)
    return commitPersistedState({ plans: nextPlans, activePlanId: nextActivePlanId, plan: nextPlan, records: nextRecords }, 'settings')
  }

  const handleEndPlanEarly = (planId) => {
    const targetPlan = plans.find((item) => item.id === planId)
    if (!targetPlan) {
      return { ok: false, error: '未找到要结项的计划。' }
    }

    const ended = endPlanEarly(targetPlan, records, { asOfDate })
    if (!ended.ok) {
      return {
        ok: false,
        error: ended.reason === 'no-records'
          ? '至少记录 1 期后可提前结项'
          : '当前计划已处于完成或结项状态。',
      }
    }

    const nextPlans = plans.map((item) => (item.id === planId ? ended.plan : item))
    const result = commitPersistedState(
      { plans: nextPlans, activePlanId: planId, plan: ended.plan, records },
      'dashboard',
    )
    if (result.ok) {
      setCelebrationPlanId(planId)
    }
    return result
  }

  const handleResumePlan = (planId) => {
    const targetPlan = plans.find((item) => item.id === planId)
    if (!targetPlan) {
      return { ok: false, error: '未找到要恢复的计划。' }
    }

    const resumed = resumePlan(targetPlan)
    if (!resumed.ok) {
      return { ok: false, error: '当前计划未处于提前结项状态。' }
    }

    const nextPlans = plans.map((item) => (item.id === planId ? resumed.plan : item))
    const result = commitPersistedState({ plans: nextPlans, activePlanId: planId, plan: resumed.plan, records })
    if (result.ok && celebrationPlanId === planId) {
      setCelebrationPlanId(null)
    }
    return result
  }

  const handleEditRecord = (updatedRecord) => {
    const { nextPlan, nextRecords } = rebuildStateAfterRecordEdit(plan, records, updatedRecord)
    if (!nextPlan) {
      return { ok: false, error: '当前没有可更新的计划。' }
    }
    const nextPlans = plans.map((item) => (item.id === nextPlan.id ? nextPlan : item))
    return commitPersistedState({ plans: nextPlans, activePlanId, plan: nextPlan, records: nextRecords }, 'history')
  }

  const handleImportBackup = (payload) => {
    try {
      const normalized = validateAndNormalizeBackup(payload)
      const hasExistingData = plans.length > 0 || records.length > 0
      if (hasExistingData) {
        if (currentIntegrity.issues.length) rescueRawBackup()
        else downloadBackupJson(plan, plans, records, { label: 'pre-import' })
      }
      const next = { plans: normalized.plans, activePlanId: normalized.activePlanId, plan: normalized.plans.find(item => item.id === normalized.activePlanId) || null, records: normalized.records }
      const result = persistPlanSave({ next })
      if (!result.ok) { setSaveFailure(result.error); setRecoveryRequired(true); return result }
      publishSaved(next)
      setSaveFailure('')
      setRecoveryRequired(false)
      markDataChanged()
      refreshBackupStatus()
      navigateTo(next.plans.length ? 'history' : 'settings')
      return { ok: true }
    } catch (error) {
      const result = { ok: false, error: error?.message || '导入失败。' }
      setSaveFailure(result.error)
      return result
    }
  }

  const handleClearAllData = () => {
    clearAll()
    replaceRecords([])
    resetPlan()
    refreshBackupStatus()
    navigateTo('settings')
  }

  const handleExportBackup = () => {
    try { downloadBackupJson(plan, plans, records) }
    catch (error) { setSaveFailure(error.message); return }
    refreshBackupStatus()
  }

  const handleLoadDemo = () => {
    if (plans.length > 0) return
    const demo = createDemoDataset({ asOfDate, language })
    const result = persistPlanSave({ next: demo })
    if (!result.ok) {
      setSaveFailure(result.error)
      setRecoveryRequired(true)
      return
    }
    publishSaved(demo)
    setSaveFailure('')
    setRecoveryRequired(false)
  }

  const handleExitDemo = () => {
    const stripped = stripDemoData({ plans, records, activePlanId })
    setCelebrationPlanId(null)
    if (stripped.plans.length === 0 && stripped.records.length === 0) {
      clearAll()
      replaceRecords([])
      resetPlan()
      refreshBackupStatus()
      navigateTo('settings')
      return
    }
    const result = persistPlanSave({ next: stripped })
    if (!result.ok) {
      setSaveFailure(result.error)
      setRecoveryRequired(true)
      return
    }
    publishSaved(stripped)
    setSaveFailure('')
    setRecoveryRequired(false)
    navigateTo('settings')
  }

  const handleStartNewRound = (sourcePlan) => {
    const draft = createNewRoundDraft(sourcePlan, { language })
    if (!draft) return
    setCelebrationPlanId(null)
    setPendingPlanDraft(draft)
    navigateTo('settings')
  }

  const showReleaseAnnouncementModal = !releaseModalState.dismissed && shouldAutoOpenReleaseModal({
    hadRealUserDataAtInit: releaseModalState.hadRealUserDataAtInit,
    lastReadVersion: releaseModalState.initialLastReadVersion,
    hasIntegrityIssue: Boolean(needsRepair || unassignedIssues.length || invalidInitialHoldings),
    hasStorageError: Boolean(planStorageError || recordStorageError),
    hasBlockingModal: Boolean(celebrationPlan),
  })

  return (
    <Layout
      activeTab={activeTab}
      onChangeTab={navigateTo}
      plans={plans}
      activePlanId={activePlanId || ''}
      onChangeActivePlan={setActivePlan}
      theme={theme}
      onToggleTheme={toggleTheme}
      accent={accent}
      onChangeAccent={setAccent}
      backupStatus={backupStatus}
      onExportBackup={handleExportBackup}
      suppressBackupBanner={hasDemo && plans.every((item) => item?.isDemo)}
    >
      {hasDemo ? <DemoModeBanner onExitDemo={handleExitDemo} /> : null}
      {(planStorageError || recordStorageError) ? <div role="alert" className="mx-auto mt-4 max-w-7xl rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">保存失败：{planStorageError || recordStorageError}</div> : null}
      {saveFailure && activeTab !== 'settings' ? <div role="alert" className="card p-4">{saveFailure}</div> : null}
      {invalidInitialHoldings ? <p role="alert" className="card p-4">{t('计划结构无效，请从有效备份恢复。')}</p> : null}
      {unassignedIssues.length ? <section className="card p-4" aria-label="数据需要修复"><h2>数据需要修复</h2><ul>{unassignedIssues.map((issue, index) => <li key={index}>{issue.path} · {issue.planId} · {issue.code}</li>)}</ul><button type="button" className="control-button" onClick={rescueRawBackup}>导出原始恢复 JSON</button><p>保留原始数据，不保证可直接导入。无关健康计划仍可使用。</p></section> : null}
      {needsRepair ? <section className="card p-4" aria-label="数据需要修复"><h2>数据需要修复</h2><p>此计划暂不能保存、新增操作或自动重建。请从校验通过的备份恢复。</p><ul>{planIntegrity.issues.map((issue, index) => <li key={index}>{issue.path} · {issue.ticker} · {issue.code}</li>)}</ul><button type="button" className="control-button" onClick={rescueRawBackup}>导出原始恢复 JSON</button><p>保留原始数据，不保证可直接导入。</p></section> : null}
      {records.length >= BACKUP_LIMITS.maxRecords ? <p className="card p-4">已达到 5000 条记录上限，请先导出并整理记录。已有计划仍可编辑。</p> : null}
      <Suspense fallback={<ScreenFallback />}>
        {needsRepair && activeTab !== 'settings' && activeTab !== 'faq' ? <div className="card p-5">此计划的数据需要修复，暂不执行依赖资产身份的操作。</div> : <Screen
          plan={plan}
          assetIntegrity={planIntegrity}
          persistenceError={saveFailure}
          plans={plans}
          records={records}
          onSavePlan={handleSavePlan}
          onSaveRecord={handleSaveRecord}
          onDeleteRecord={handleDeleteRecord}
          onDeletePlan={handleDeletePlan}
          onEndPlanEarly={handleEndPlanEarly}
          onResumePlan={handleResumePlan}
          onEditRecord={handleEditRecord}
          onImportBackup={handleImportBackup}
          onClearAllData={handleClearAllData}
          onExportBackup={handleExportBackup}
          onLoadDemo={handleLoadDemo}
          onStartNewRound={handleStartNewRound}
          pendingPlanDraft={pendingPlanDraft}
          onConsumePendingDraft={consumePendingDraft}
          onNavigate={navigateTo}
          asOfDate={asOfDate}
        />}
      </Suspense>
      {celebrationPlan ? (
        <Suspense fallback={null}>
          <CompletionCelebrationHost
            plan={celebrationPlan}
            records={records}
            asOfDate={asOfDate}
            onClose={() => setCelebrationPlanId(null)}
            onStartNewRound={handleStartNewRound}
          />
        </Suspense>
      ) : null}
      <ReleaseAnnouncementModal
        isOpen={showReleaseAnnouncementModal}
        onClose={handleDismissReleaseModal}
      />
    </Layout>
  )
}
