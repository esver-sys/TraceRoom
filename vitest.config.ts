import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const packages = fileURLToPath(new URL('./packages/', import.meta.url)).replaceAll('\\', '/')

export default defineConfig({
  resolve: {
    // 同一份配置从仓库根目录或包内启动时，都测试当前源码。
    alias: [
      { find: '@traceroom/mcp/remote', replacement: `${packages}mcp/src/remote-entry.ts` },
      { find: /^@traceroom\/([^/]+)$/, replacement: `${packages}$1/src/index.ts` },
    ],
  },
  test: {
    include: ['**/tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['{packages,apps}/*/src/**/*.{ts,tsx}'],
      exclude: ['**/*.d.ts'],
      reporter: ['text-summary', 'html'],
    },
  },
})
