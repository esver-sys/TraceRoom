import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@traceroom/schema': path.resolve(__dirname, '../../packages/schema/src/index.ts'),
      '@traceroom/catalog': path.resolve(__dirname, '../../packages/catalog/src/index.ts'),
      '@traceroom/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@traceroom/renderer': path.resolve(__dirname, '../../packages/renderer/src/index.ts'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
})
