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
  it('publishes the 2.8.1 silent update summary with 2 highlights and archived 2.8.0 history', () => {
    expect(CURRENT_RELEASE.version).toBe('2.8.1')
    expect(CURRENT_RELEASE.date).toBe('2026-12-28')
    expect(CURRENT_RELEASE.autoOpenModal).toBe(false)
    expect(CURRENT_RELEASE.highlights).toHaveLength(2)
    expect(RELEASE_HISTORY.some((entry) => entry.version === '2.8.0')).toBe(true)
    expect(RELEASE_HISTORY.some((entry) => entry.version === '2.7.1')).toBe(true)

    const summary = CURRENT_RELEASE.items.join(' ')
    expect(summary).toContain('提前结束定投 & 一键恢复')
    expect(summary).toContain('全新 3 套战报卡片 & 界面精简')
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

  it('respects autoOpenModal=false for silent patches and gates autoOpenModal=true to healthy existing real users', () => {
    // Silent patch (default for v2.8.1): never auto-opens modal even for existing real users
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.8.0',
      }),
    ).toBe(false)

    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        autoOpenModal: false,
      }),
    ).toBe(false)

    // When a major release enables autoOpenModal=true, original gating holds
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        autoOpenModal: true,
      }),
    ).toBe(true)

    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: null,
        autoOpenModal: true,
      }),
    ).toBe(true)

    // Blank visitor or demo user: never auto-open
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: false,
        lastReadVersion: null,
        autoOpenModal: true,
      }),
    ).toBe(false)

    // Already acknowledged current version: never auto-open
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: CURRENT_RELEASE.version,
        autoOpenModal: true,
      }),
    ).toBe(false)

    // Data corruption / storage failure / overlapping modal: never auto-open
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        autoOpenModal: true,
        hasIntegrityIssue: true,
      }),
    ).toBe(false)
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        autoOpenModal: true,
        hasStorageError: true,
      }),
    ).toBe(false)
    expect(
      shouldAutoOpenReleaseModal({
        hadRealUserDataAtInit: true,
        lastReadVersion: '2.7.1',
        autoOpenModal: true,
        hasBlockingModal: true,
      }),
    ).toBe(false)
  })
})
