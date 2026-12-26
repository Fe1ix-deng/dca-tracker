import { FlaskConical, LogOut } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'

export default function DemoModeBanner({ onExitDemo }) {
  const { t } = useI18n()

  return (
    <div
      role="status"
      aria-label={t('示例模式提示')}
      className="card demo-mode-banner mb-4"
    >
      <div className="demo-mode-banner-inner">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <FlaskConical size={16} className="shrink-0 text-accent" aria-hidden="true" />
          <p className="text-xs font-medium text-white sm:text-sm">
            {t('当前为示例演示数据，不代表真实资产')}
          </p>
        </div>
        <button
          type="button"
          onClick={onExitDemo}
          className="control-button-primary demo-mode-exit-btn shrink-0"
        >
          <LogOut size={14} aria-hidden="true" />
          <span>{t('退出并清空示例，创建我的计划')}</span>
        </button>
      </div>
    </div>
  )
}
