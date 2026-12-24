import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { versionPattern } from '../../scripts/release.js'

it('only the root manifest declares the product version', () => {
  const root = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(root.version).toMatch(versionPattern)

  for (const dir of ['apps', 'packages']) {
    const files = ts.sys.readDirectory(dir, ['.json'], [], ['*/package.json'])
    expect(files.length, dir).toBeGreaterThan(0)
    for (const file of files) {
      const manifest = JSON.parse(readFileSync(file, 'utf8'))
      expect(manifest.private, file).toBe(true)
      expect(manifest, file).not.toHaveProperty('version')
    }
  }
})
