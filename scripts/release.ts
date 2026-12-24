import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

export const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function nextVersion(current: string, level: string) {
  const match = versionPattern.exec(current)
  if (!match?.[1] || !match[2] || !match[3]) throw new Error(`无效的产品版本 ${current}`)
  const [, major, minor, patch] = match
  switch (level) {
    case 'release:patch':
      return `${major}.${minor}.${BigInt(patch) + 1n}`
    case 'release:minor':
      return `${major}.${BigInt(minor) + 1n}.0`
    case 'release:major':
      return `${BigInt(major) + 1n}.0.0`
    default:
      throw new Error(`无效的发布类型 ${level}`)
  }
}

export function assertManualRelease(env: NodeJS.ProcessEnv) {
  if (
    env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    !env.GITHUB_REPOSITORY_OWNER ||
    env.GITHUB_ACTOR !== env.GITHUB_REPOSITORY_OWNER ||
    env.GITHUB_TRIGGERING_ACTOR !== env.GITHUB_REPOSITORY_OWNER
  ) {
    throw new Error('只允许仓库所有者在 main 手动发起或重跑发布')
  }
}

if (import.meta.main) {
  assertManualRelease(process.env)
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  if (head !== process.env.GITHUB_SHA) throw new Error('检出提交与手动选择的提交不一致')
  // Always start at the dispatch commit, even when retrying in the same workspace.
  const manifest = JSON.parse(
    execFileSync('git', ['show', 'HEAD:package.json'], { encoding: 'utf8' }),
  )
  manifest.version = nextVersion(manifest.version, process.env.RELEASE_LEVEL ?? '')
  writeFileSync('package.json', `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(manifest.version)
}
