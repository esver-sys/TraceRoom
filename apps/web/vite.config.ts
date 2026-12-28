import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import rootManifest from '../../package.json' with { type: 'json' }

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'traceroom-version',
      transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { name: 'application-version', content: rootManifest.version } },
        ]
      },
    },
  ],
  resolve: {
    alias: {
      '@traceroom/schema': path.resolve(__dirname, '../../packages/schema/src/index.ts'),
      '@traceroom/catalog': path.resolve(__dirname, '../../packages/catalog/src/index.ts'),
      '@traceroom/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@traceroom/renderer': path.resolve(__dirname, '../../packages/renderer/src/index.ts'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Keep framework and WebGL code cacheable across changes to studio features.
        manualChunks(id) {
          if (id.includes('/node_modules/three/build/three.core.js')) return 'three-core'
          if (id.includes('/node_modules/three/')) return 'three-webgl'
          if (/\/packages\/(core|catalog|schema)\/src\//.test(id)) return 'scene-core'
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Keep the browser's Host for the same-origin pairing check.
    proxy: {
      '^/api/(pairing|mcp)(\\?|$)': { target: 'http://127.0.0.1:4788', changeOrigin: false },
    },
  },
})
