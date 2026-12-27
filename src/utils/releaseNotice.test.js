import { describe, expect, it } from 'vitest'
import {
  compareReleaseVersions,
  CURRENT_RELEASE,
  hasRealUserData,
  RELEASE_HISTORY,
  shouldAutoOpenReleaseModal,
  shouldShowReleaseNotice,
} from './releaseNotice'
import packageMetadata from '../../package.json'
import packageLock from '../../package-lock.json'

describe('release notice visibility', () => {
  it('publishes the 2.8.0 user-facing update summary with 4 highlights and history', () => {
    expect(CURRENT_RELEASE.version).toBe('2.8.0')
    expect(CURRENT_RELEASE.date).toBe('2026-12-27')
    expect(CURRENT_RELEASE.highlights).toHaveLength(4)
    expect(RELEASE_HISTORY.some((entry) => entry.version === '2.7.1')).toBe(true)

    const summary = CURRENT_RELEASE.items.join(' ')
    expect(summary).toContain('XIRR 真实年化收益率')
    expect(summary).toContain('VA vs 同期等额 DCA 对照')
    expect(summary).toContain('定投战报卡片与完成仪式')
    expect(summary).toContain('日历提醒（.ics）与双端体验升级')
  })

  it('keeps package metadata on the same release version', () => {
    expect(packageMetadata.version).toBe(CURRENT_RELEASE.version)
    expect(packageLock.version).toBe(CURRENT_RELEASE.version)
    expect(packageLock.packages[''].version).toBe(CURRENT_RELEASE.version)
  })

  it('shows an unread or older release and hides current or newer versions', () => {
    expect(shouldShowReleaseNotice(null)).toBe(true)
    expect(shouldShowReleaseNotice('2.1.0')).toBe(true)
    expect(shouldShowReleaseNotice('2.7.1')).toBe(true)
    expect(shouldShowReleaseNotice(CURRENT_RELEASE.version)).toBe(false)
    expect(shouldShowReleaseNotice('2.9.0')).toBe(false)
    expect(compareReleaseVersions('2.7.1', '2.8.0')).toBe(-1)
    expect(compareReleaseVersions('2.8.0', '2.8.0')).toBe(0)
    expect(compareReleaseVersions('2.10.0', '2.8.0')).toBe(1)
  })

  it('distinguishes real user data from empty and demo-only portfolios', () => {
    expect(hasRealUserData([], [])).toBe(false)
    expect(
      hasRealUserData(
        [{ id: 'demo-1', isDemo: true }],
        [{ id: 'r1', planId: 'demo-1' }],
      ),
    ).toBe(false)
    expect(hasRealUserData([{ id: 'real-1', isDemo: false }], [])).toBe(true)
    expect(hasRealUserData([], [{ id: 'r-real', planId: 'real-1' }])).toBe(true)
  })

  it('gates auto-open modal strictly to healthy existing real users with older read version', () => {
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
      }),
    ).toBe(true)

    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: null,
      }),
    ).toBe(true)

    // Blank visitor or demo user: never auto-open
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: false,
        lastReadVersion: null,
      }),
    ).toBe(false)

    // Already acknowledged current version: never auto-open
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: CURRENT_RELEASE.version,
      }),
    ).toBe(false)

    // Data corruption / storage failure / overlapping modal: never auto-open
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        hasIntegrityIssue: true,
      }),
    ).toBe(false)
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        hasStorageError: true,
      }),
    ).toBe(false)
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        hasBlockingModal: true,
      }),
    ).toBe(false)
  })
})
