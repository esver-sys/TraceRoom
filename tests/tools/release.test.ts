import { describe, expect, it } from 'vitest'
import { assertManualRelease, nextVersion } from '../../scripts/release.js'

describe('manual release', () => {
  const ownerRun = {
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: 'refs/heads/main',
    GITHUB_REPOSITORY_OWNER: 'owner',
    GITHUB_ACTOR: 'owner',
    GITHUB_TRIGGERING_ACTOR: 'owner',
  }

  it('allows the owner to dispatch on main', () => {
    expect(() => assertManualRelease(ownerRun)).not.toThrow()
  })

  it.each([
    { GITHUB_EVENT_NAME: 'push' },
    { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_EVENT_NAME: 'schedule' },
    { GITHUB_REF: 'refs/heads/feature' },
    { GITHUB_REF: 'refs/tags/main' },
    { GITHUB_ACTOR: 'collaborator' },
    { GITHUB_TRIGGERING_ACTOR: 'collaborator' },
  ])('rejects %j', (override) => {
    expect(() => assertManualRelease({ ...ownerRun, ...override })).toThrow('手动')
  })

  it.each([
    ['release:patch', '1.9.10'],
    ['release:minor', '1.10.0'],
    ['release:major', '2.0.0'],
  ])('applies %s and resets lower components', (level, expected) => {
    expect(nextVersion('1.9.9', level)).toBe(expected)
  })

  it.each(['', 'patch', 'release:other'])('never infers a release for "%s"', (level) => {
    expect(() => nextVersion('1.2.3', level)).toThrow('发布类型')
  })

  it.each(['01.2.3', 'v1.2.3', '1.2', '1.2.3-beta'])('rejects %s', (version) => {
    expect(() => nextVersion(version, 'release:patch')).toThrow('产品版本')
  })
})
