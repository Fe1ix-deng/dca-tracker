import { useEffect, useRef, useState } from 'react'
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  History as HistoryIcon,
  MessageCircleQuestion,
  Moon,
  Settings as SettingsIcon,
  SlidersHorizontal,
  SunMedium,
  TriangleAlert,
  WalletCards,
} from 'lucide-react'
import ReleaseNotice from './ReleaseNotice'
import { useI18n } from '../i18n/index.jsx'

const navItems = [
  { key: 'dashboard', label: '总览', title: '总览', icon: BarChart3 },
  { key: 'operation', label: '本期操作', title: '本期操作', icon: WalletCards },
  { key: 'history', label: '历史', title: '历史', icon: HistoryIcon },
  { key: 'settings', label: '设置', title: '设置', icon: SettingsIcon },
  { key: 'faq', label: 'FAQ', title: 'FAQ', icon: MessageCircleQuestion },
]

const accentOptions = [
  { id: 'indigo', label: '经典靛蓝', color: '#5e6ad2' },
  { id: 'amber', label: '暖橙', color: '#d97757' },
  { id: 'green', label: '松针绿', color: '#3ca374' },
  { id: 'mono', label: '黑白灰', color: '#a5a8b2' },
]

function PlanSelector({ plans, activePlanId, onChangeActivePlan, onCreatePlan, compact = false, t }) {
  const hasPlans = Array.isArray(plans) && plans.length > 0

  if (!hasPlans) {
    return (
      <div className={compact ? 'shell-plan-empty shell-plan-empty-compact' : 'shell-plan-empty'}>
        <span>{t('暂无计划')}</span>
        <button type="button" className="shell-plan-create" onClick={onCreatePlan}>
          {t('创建第一份计划')}
        </button>
      </div>
    )
  }

  return (
    <label className={compact ? 'shell-plan shell-plan-compact' : 'shell-plan'}>
      <span>{t('当前计划')}</span>
      <div className="shell-plan-select-wrap">
        <select
          aria-label={t('切换当前计划')}
          className="appearance-none"
          value={activePlanId}
          onChange={(event) => onChangeActivePlan?.(event.target.value)}
        >
          {plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name || t('未命名计划')}
            </option>
          ))}
        </select>
        <ChevronDown className="shell-plan-select-arrow" size={18} aria-hidden="true" />
      </div>
    </label>
  )
}

function ThemeControl({ theme, accent = 'indigo', onToggleTheme, onChangeAccent, compact = false, t }) {
  const isDark = theme === 'dark'
  const Icon = isDark ? Moon : SunMedium
  const nextThemeLabel = isDark ? t('切换到日间主题') : t('切换到夜间主题')
  const [isAccentMenuOpen, setIsAccentMenuOpen] = useState(false)
  const wrapperRef = useRef(null)
  const arrowRef = useRef(null)
  const firstAccentOptionRef = useRef(null)
  const focusFirstOnOpenRef = useRef(false)

  const closeAccentMenu = () => setIsAccentMenuOpen(false)

  const handleAccentKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeAccentMenu()
      arrowRef.current?.focus()
      return
    }

    if (event.key === 'ArrowDown' && !isAccentMenuOpen) {
      event.preventDefault()
      focusFirstOnOpenRef.current = true
      setIsAccentMenuOpen(true)
    }
  }

  useEffect(() => {
    if (!isAccentMenuOpen) return undefined

    const handleDocumentPointerDown = (event) => {
      if (!wrapperRef.current?.contains(event.target)) {
        setIsAccentMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', handleDocumentPointerDown)
    return () => document.removeEventListener('pointerdown', handleDocumentPointerDown)
  }, [isAccentMenuOpen])

  useEffect(() => {
    if (isAccentMenuOpen && focusFirstOnOpenRef.current) {
      focusFirstOnOpenRef.current = false
      firstAccentOptionRef.current?.focus()
    }
  }, [isAccentMenuOpen])

  return (
    <div
      ref={wrapperRef}
      className="theme-control relative min-w-0"
      onKeyDown={handleAccentKeyDown}
    >
      <div className="theme-control-actions min-h-11 items-stretch gap-1">
        <button
          type="button"
          aria-label={nextThemeLabel}
          title={nextThemeLabel}
          onClick={onToggleTheme}
          className={compact ? 'theme-toggle theme-toggle-compact' : 'theme-toggle'}
        >
          <Icon size={17} aria-hidden="true" />
          <span>{isDark ? t('夜间') : t('日间')}</span>
        </button>
        <button
          ref={arrowRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={isAccentMenuOpen}
          aria-label={t('选择强调色')}
          title={t('选择强调色')}
          onClick={() => setIsAccentMenuOpen((isOpen) => !isOpen)}
          className={compact
            ? 'theme-arrow theme-arrow-compact'
            : 'theme-arrow'}
        >
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      </div>
      {isAccentMenuOpen && (
        <div
          className="theme-accent-menu"
          role="menu"
          aria-label={t('强调色')}
        >
          {accentOptions.map((option, index) => (
            <button
              key={option.id}
              ref={index === 0 ? firstAccentOptionRef : undefined}
              type="button"
              role="menuitemradio"
              aria-checked={accent === option.id}
              onClick={() => {
                onChangeAccent?.(option.id)
                closeAccentMenu()
              }}
              className="theme-accent-option"
            >
              <span
                className="theme-accent-swatch"
                aria-hidden="true"
                style={{ backgroundColor: option.color }}
              />
              <span>{t(option.label)}</span>
              {accent === option.id && <Check size={15} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function NavButton({ item, active, onChangeTab, mobile = false, t }) {
  const Icon = item.icon

  return (
    <button
      type="button"
      onClick={() => onChangeTab(item.key)}
      aria-current={active ? 'page' : undefined}
      className={mobile ? `mobile-nav-button ${active ? 'mobile-nav-button-active' : ''}` : `sidebar-nav-button ${active ? 'sidebar-nav-button-active' : ''}`}
    >
      <Icon size={mobile ? 18 : 17} aria-hidden="true" />
      <span>{t(item.label)}</span>
    </button>
  )
}

function LanguageControl({ language, onChangeLanguage, compact = false, t }) {
  return (
    <div className={compact ? 'language-control language-control-compact' : 'language-control'} role="group" aria-label={t('语言')}>
      <button
        type="button"
        aria-pressed={language === 'zh-CN'}
        className={language === 'zh-CN' ? 'language-option language-option-active' : 'language-option'}
        onClick={() => onChangeLanguage('zh-CN')}
        title={t('中文')}
      >
        中
      </button>
      <button
        type="button"
        aria-label={t('English')}
        aria-pressed={language === 'en-US'}
        className={language === 'en-US' ? 'language-option language-option-active' : 'language-option'}
        onClick={() => onChangeLanguage('en-US')}
        title={t('English')}
      >
        EN
      </button>
    </div>
  )
}

function MobilePreferencesMenu({
  theme,
  accent = 'indigo',
  onToggleTheme,
  onChangeAccent,
  language,
  onChangeLanguage,
  t,
}) {
  const isDark = theme === 'dark'
  const [isOpen, setIsOpen] = useState(false)
  const wrapperRef = useRef(null)
  const triggerRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return undefined

    const handlePointerDown = (event) => {
      if (!wrapperRef.current?.contains(event.target)) {
        setIsOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const selectTheme = (nextTheme) => {
    if (nextTheme !== theme) {
      onToggleTheme?.()
    }
  }

  return (
    <div ref={wrapperRef} className="mobile-prefs">
      <button
        ref={triggerRef}
        type="button"
        aria-label={t('显示与偏好')}
        title={t('显示与偏好')}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="mobile-prefs-trigger"
      >
        <SlidersHorizontal size={17} aria-hidden="true" />
      </button>

      {isOpen ? (
        <section
          role="dialog"
          aria-label={t('显示与偏好')}
          className="mobile-prefs-popover"
        >
          <div className="mobile-prefs-section">
            <p className="mobile-prefs-label">{t('外观主题')}</p>
            <div className="mobile-prefs-theme-group" role="group" aria-label={t('外观主题')}>
              <button
                type="button"
                aria-pressed={!isDark}
                onClick={() => selectTheme('light')}
                className={!isDark ? 'mobile-prefs-segment mobile-prefs-segment-active' : 'mobile-prefs-segment'}
              >
                <SunMedium size={15} aria-hidden="true" />
                <span>{t('日间')}</span>
              </button>
              <button
                type="button"
                aria-pressed={isDark}
                onClick={() => selectTheme('dark')}
                className={isDark ? 'mobile-prefs-segment mobile-prefs-segment-active' : 'mobile-prefs-segment'}
              >
                <Moon size={15} aria-hidden="true" />
                <span>{t('夜间')}</span>
              </button>
            </div>
          </div>

          <div className="mobile-prefs-section">
            <p className="mobile-prefs-label">{t('强调色')}</p>
            <div className="mobile-prefs-accent-grid" role="radiogroup" aria-label={t('强调色')}>
              {accentOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={accent === option.id}
                  onClick={() => onChangeAccent?.(option.id)}
                  className="theme-accent-option"
                >
                  <span
                    className="theme-accent-swatch"
                    aria-hidden="true"
                    style={{ backgroundColor: option.color }}
                  />
                  <span>{t(option.label)}</span>
                  {accent === option.id ? <Check size={14} aria-hidden="true" /> : null}
                </button>
              ))}
            </div>
          </div>

          <div className="mobile-prefs-section">
            <p className="mobile-prefs-label">{t('语言')}</p>
            <LanguageControl language={language} onChangeLanguage={onChangeLanguage} t={t} />
          </div>
        </section>
      ) : null}
    </div>
  )
}

function BackupReminderBanner({ onExportBackup, onDismiss, t }) {
  const [detailsOpen, setDetailsOpen] = useState(false)

  return (
    <div
      role="status"
      className="card backup-banner mb-4 border-warning/25 bg-warningSoft/30"
    >
      <div className="backup-banner-main">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:items-start sm:gap-3">
          <TriangleAlert size={16} className="shrink-0 text-warning sm:mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <p className="truncate text-xs font-semibold text-white sm:text-sm">{t('你有尚未备份的数据')}</p>
              <button
                type="button"
                onClick={() => setDetailsOpen((open) => !open)}
                aria-expanded={detailsOpen}
                aria-label={detailsOpen ? t('收起备份说明') : t('展开备份说明')}
                className="backup-banner-toggle sm:hidden"
              >
                {detailsOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
              </button>
            </div>
            <p className={`body-copy mt-1 ${detailsOpen ? 'block text-xs leading-5' : 'hidden sm:block'}`}>
              {t('数据目前只保存在这台设备的浏览器里，换设备、清缓存或重装浏览器都可能导致丢失，建议导出一份 JSON 备份。')}
            </p>
          </div>
        </div>
        <div className="backup-banner-actions">
          <button type="button" onClick={onDismiss} className="control-button backup-banner-btn">
            {t('稍后再说')}
          </button>
          <button type="button" onClick={onExportBackup} className="control-button-primary backup-banner-btn">
            <Download size={14} className="hidden sm:inline" aria-hidden="true" />
            {t('立即备份')}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Layout({
  activeTab,
  onChangeTab,
  children,
  plans = [],
  activePlanId = '',
  onChangeActivePlan,
  theme = 'dark',
  onToggleTheme,
  accent = 'indigo',
  onChangeAccent,
  backupStatus = null,
  onExportBackup,
  suppressBackupBanner = false,
}) {
  const { t, language, setLanguage } = useI18n()
  const activeItem = navItems.find((item) => item.key === activeTab) || navItems[0]
  // Remembers which change-timestamp the user already dismissed, so the
  // banner comes back if new data changes after a dismissal, but not before.
  const [dismissedChangeAt, setDismissedChangeAt] = useState(null)

  const showBackupBanner = Boolean(
    !suppressBackupBanner && backupStatus?.hasUnbackedChanges && backupStatus.lastDataChangeAt !== dismissedChangeAt,
  )

  return (
    <div id="root-layout" className="app-shell bg-radial text-white" data-theme={theme}>
      <aside className="desktop-sidebar" aria-label={t('主导航')}>
        <div className="sidebar-brand">
          <div className="brand-mark">DC</div>
          <div className="min-w-0">
            <h1 className="sidebar-brand-title">DCA Tracker</h1>
            <p className="sidebar-brand-subtitle">{t('VA定投计算器')}</p>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label={t('页面')}>
          {navItems.map((item) => (
            <NavButton
              key={item.key}
              item={item}
              active={item.key === activeTab}
              onChangeTab={onChangeTab}
              t={t}
            />
          ))}
        </nav>

        <div className="sidebar-footer">
          <PlanSelector
            plans={plans}
            activePlanId={activePlanId}
            onChangeActivePlan={onChangeActivePlan}
            onCreatePlan={() => onChangeTab('settings')}
            t={t}
          />
          <ThemeControl
            theme={theme}
            accent={accent}
            onToggleTheme={onToggleTheme}
            onChangeAccent={onChangeAccent}
            t={t}
          />
          <LanguageControl language={language} onChangeLanguage={setLanguage} t={t} />
        </div>
      </aside>

      <div className="mobile-topbar">
        <div className="min-w-0 shrink-0">
          <h1 className="mobile-page-title">{t(activeItem.label)}</h1>
        </div>
        <div className="mobile-topbar-actions">
          <PlanSelector
            plans={plans}
            activePlanId={activePlanId}
            onChangeActivePlan={onChangeActivePlan}
            onCreatePlan={() => onChangeTab('settings')}
            compact
            t={t}
          />
          <MobilePreferencesMenu
            theme={theme}
            accent={accent}
            onToggleTheme={onToggleTheme}
            onChangeAccent={onChangeAccent}
            language={language}
            onChangeLanguage={setLanguage}
            t={t}
          />
          <div className="mobile-release-notice">
            <ReleaseNotice />
          </div>
        </div>
      </div>

      <div className="app-scroll-area">
        <main className="app-content">
          <div className="app-toolbar desktop-release-notice">
            <ReleaseNotice />
          </div>
          {showBackupBanner && (
            <BackupReminderBanner
              onExportBackup={onExportBackup}
              onDismiss={() => setDismissedChangeAt(backupStatus.lastDataChangeAt)}
              t={t}
            />
          )}
          {children}
        </main>
      </div>

      <nav className="mobile-tabbar" aria-label={t('底部导航')}>
        <div className="mobile-tabbar-grid">
          {navItems.map((item) => (
            <NavButton
              key={item.key}
              item={item}
              active={item.key === activeTab}
              onChangeTab={onChangeTab}
              mobile
              t={t}
            />
          ))}
        </div>
      </nav>
    </div>
  )
}
