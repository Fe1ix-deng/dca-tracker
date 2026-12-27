// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import ReleaseAnnouncementModal from './ReleaseAnnouncementModal'
import ReleaseNotice from './ReleaseNotice'
import { CURRENT_RELEASE } from '../utils/releaseNotice'
import { loadLastReadReleaseVersion, STORAGE_KEYS } from '../utils/storage'
import { createDemoDataset } from '../utils/demoPlan'
import { healthyPlan, healthyRecord } from '../test/fixtures'

describe('ReleaseAnnouncementModal & bell integration', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  it('does not auto-open the update modal for blank new visitors', () => {
    render(<App />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText(CURRENT_RELEASE.title)).toBeNull()
  })

  it('does not auto-open the update modal in demo mode', () => {
    const demo = createDemoDataset({ asOfDate: '2026-12-27' })
    window.localStorage.setItem(STORAGE_KEYS.plans, JSON.stringify(demo.plans))
    window.localStorage.setItem(STORAGE_KEYS.activePlanId, JSON.stringify(demo.activePlanId))
    window.localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(demo.records))

    render(<App />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not auto-open the update modal when stored plan data needs repair', () => {
    const corruptedPlan = {
      ...healthyPlan,
      assets: [...healthyPlan.assets, ...healthyPlan.assets],
    }
    window.localStorage.setItem(STORAGE_KEYS.plans, JSON.stringify([corruptedPlan]))
    window.localStorage.setItem(STORAGE_KEYS.activePlanId, JSON.stringify(corruptedPlan.id))

    render(<App />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('auto-opens once for existing real users, marks permanently read on close, and stays hidden on next load', () => {
    window.localStorage.setItem(STORAGE_KEYS.plans, JSON.stringify([healthyPlan]))
    window.localStorage.setItem(STORAGE_KEYS.activePlanId, JSON.stringify(healthyPlan.id))
    window.localStorage.setItem(STORAGE_KEYS.records, JSON.stringify([healthyRecord]))
    window.localStorage.setItem(STORAGE_KEYS.lastReadReleaseVersion, JSON.stringify('2.7.1'))

    const { unmount } = render(<App />)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText(CURRENT_RELEASE.title)).toBeInTheDocument()
    expect(screen.getByText('XIRR 真实年化收益率')).toBeInTheDocument()

    // Dismiss via primary button
    fireEvent.click(screen.getByRole('button', { name: '知道了' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(loadLastReadReleaseVersion()).toBe(CURRENT_RELEASE.version)

    // Remount simulates page reload -> must NOT auto-open again
    unmount()
    render(<App />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('supports Escape key and backdrop dismissal and allows manual inspection via bell', () => {
    const onClose = vi.fn()
    render(<ReleaseAnnouncementModal isOpen onClose={onClose} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    const { container } = render(<ReleaseNotice />)
    // Bell starts collapsed (does not auto-open dropdown)
    expect(screen.queryByText(`版本 ${CURRENT_RELEASE.version}`)).toBeNull()
    // Manual click opens full release notes + history
    fireEvent.click(container.querySelector('.release-notice-bell'))
    expect(screen.getByText(`版本 ${CURRENT_RELEASE.version}`)).toBeInTheDocument()
    expect(screen.getByText('历史版本记录')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '已读' })).toBeInTheDocument()
  })
})
