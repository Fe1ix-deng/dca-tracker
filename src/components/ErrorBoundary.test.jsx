// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from './ErrorBoundary'
import { I18nProvider, useI18n } from '../i18n/index.jsx'

function LanguageProbe() {
  const { language, setLanguage, t } = useI18n()
  return (
    <div>
      <p data-testid="lang">{language}</p>
      <p data-testid="label">{t('总览')}</p>
      <button type="button" onClick={() => setLanguage('en-US')}>switch-en</button>
    </div>
  )
}

function AlwaysThrow() {
  throw new Error('render boom')
}

describe('restricted localStorage resilience', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps I18nProvider functional in memory when localStorage throws SecurityError', async () => {
    const securityError = () => { throw new DOMException('Access denied', 'SecurityError') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(securityError)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(securityError)
    const user = userEvent.setup()

    render(
      <I18nProvider>
        <LanguageProbe />
      </I18nProvider>,
    )

    expect(screen.getByTestId('lang')).toHaveTextContent('zh-CN')
    expect(screen.getByTestId('label')).toHaveTextContent('总览')

    await user.click(screen.getByRole('button', { name: 'switch-en' }))
    expect(screen.getByTestId('lang')).toHaveTextContent('en-US')
    expect(screen.getByTestId('label')).toHaveTextContent('Overview')
  })

  it('renders ErrorBoundary fallback without secondary crash when localStorage is inaccessible', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Access denied', 'SecurityError')
      },
    })

    try {
      render(
        <ErrorBoundary>
          <I18nProvider>
            <AlwaysThrow />
          </I18nProvider>
        </ErrorBoundary>,
      )

      expect(screen.getByRole('heading', { name: '界面没有正常加载' })).toBeVisible()
      expect(screen.getByRole('button', { name: '刷新页面' })).toBeVisible()
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'localStorage', originalDescriptor)
      }
      consoleSpy.mockRestore()
    }
  })
})
