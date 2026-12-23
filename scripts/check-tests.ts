import { readFileSync } from 'node:fs'
import ts from 'typescript'

const errors: string[] = []
const testedPackages = new Set<string>()
const ignored = ['node_modules', 'dist', 'coverage', '.turbo', '.vite'].map((dir) => `**/${dir}`)

for (const root of ['packages', 'apps']) {
  for (const file of ts.sys.readDirectory(root, undefined, ignored, ['*/**/*'])) {
    const [, name, ...parts] = file.split('/')
    const path = parts.join('/')
    if (/^src\/(.*\/)?(__tests__|tests?|__mocks__|mocks|fixtures)\//.test(path)) {
      errors.push(`${file} 应移至包内 tests/ 目录`)
      continue
    }
    if (!/\.(test|spec)\.[cm]?[jt]sx?$/i.test(path)) continue
    if (!/^tests\/(unit|integration|property|security)\/.+\.test\.tsx?$/.test(path)) {
      errors.push(`${file} 应使用 tests/<unit|integration|property|security>/**/*.test.ts(x)`)
      continue
    }
    testedPackages.add(`${root}/${name}`)
  }
}

// Turbo 只调度声明了 test 脚本的包，避免新包的测试在全仓运行时被跳过。
for (const dir of testedPackages) {
  const manifest = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'))
  if (!manifest.scripts?.test) errors.push(`${dir}/package.json 缺少 test 脚本`)
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
}
