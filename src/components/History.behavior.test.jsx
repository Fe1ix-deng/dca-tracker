// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import History from './History'
import { I18nProvider, LANGUAGE_STORAGE_KEY } from '../i18n/index.jsx'
import { healthyPlan, healthyRecord } from '../test/fixtures'

describe('History behavior', () => {
  afterEach(() => {
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  it('navigates to settings when clicking create first plan in empty state', async () => {
    const onNavigate = vi.fn()
    const user = userEvent.setup()

    render(<History plan={null} records={[]} onNavigate={onNavigate} />)

    await user.click(screen.getByRole('button', { name: '创建第一份计划' }))
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(onNavigate).toHaveBeenCalledWith('settings')
  })

  it('translates record decision tag labels in English mode', () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en-US')
    const records = [
      { ...healthyRecord, id: 'rec-normal', periodIndex: 0, tag: 'normal' },
      { ...healthyRecord, id: 'rec-under', periodIndex: 1, tag: 'underweight' },
      { ...healthyRecord, id: 'rec-paused', periodIndex: 2, tag: 'paused' },
    ]

    render(
      <I18nProvider>
        <History plan={healthyPlan} records={records} onNavigate={vi.fn()} />
      </I18nProvider>,
    )

    const cards = screen.getAllByRole('article')
    expect(cards).toHaveLength(3)
    expect(cards[0]).toHaveTextContent('Paused this period')
    expect(cards[1]).toHaveTextContent('Underweight by choice')
    expect(cards[2]).toHaveTextContent('Executed as planned')
    expect(cards[0]).not.toHaveTextContent('本期暂停')
    expect(cards[1]).not.toHaveTextContent('主动低配')
    expect(cards[2]).not.toHaveTextContent('正常执行')
  })
})
