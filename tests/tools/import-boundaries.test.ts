import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

// Check the original specifier. Both a package alias and a relative path can resolve to src/index.ts.
function crossesBoundary(file: string, specifier: string) {
  if (specifier.startsWith('@traceroom/'))
    return !/^@traceroom\/[^/]+$/.test(specifier) && specifier !== '@traceroom/mcp/remote'
  if (!specifier.startsWith('.')) return false
  const target = posix.join(posix.dirname(file), specifier)
  const owner = target.match(/^(?:apps|packages)\/[^/]+\//)?.[0]
  return !!owner && !file.startsWith(owner)
}

it('allows package and local imports but rejects access through another workspace path', () => {
  const web = 'apps/web/src/main.tsx'
  expect(crossesBoundary(web, '@traceroom/core')).toBe(false)
  expect(crossesBoundary(web, './app/App.js')).toBe(false)
  expect(crossesBoundary('api/mcp.ts', '@traceroom/mcp/remote')).toBe(false)
  for (const name of [
    '@traceroom/core/src/engine.js',
    '../../../packages/core/src/index.js',
    '../../../packages/core/src/geometry/math.js',
  ]) {
    expect(crossesBoundary(web, name)).toBe(true)
  }
})

it('uses public entries across workspaces', () => {
  const invalid: string[] = []
  for (const root of ['apps', 'packages', 'api', 'scripts']) {
    const include =
      root === 'apps' || root === 'packages' ? ['*/src/**/*', '*/tests/**/*'] : ['**/*']
    for (const file of ts.sys.readDirectory(root, ['.ts', '.tsx'], [], include)) {
      const { importedFiles } = ts.preProcessFile(readFileSync(file, 'utf8'))
      for (const { fileName } of importedFiles)
        if (crossesBoundary(file, fileName)) invalid.push(`${file} → ${fileName}`)
    }
  }
  expect(invalid).toEqual([])
})
