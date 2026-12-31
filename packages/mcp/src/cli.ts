#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { TraceRoomEngine, createStarterStudioDoc } from '@traceroom/core'
import { LocalCanvasBridge } from './local/bridge.js'
import { createTraceRoomMcpServer } from './server.js'

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag)
  return idx !== -1 ? process.argv[idx + 1] : undefined
}

async function main(): Promise<void> {
  const filePath = parseArg('--file')
  const bridgePortRaw = parseArg('--bridge-port')
  const token = parseArg('--token')

  let initialDoc = createStarterStudioDoc()
  if (filePath && existsSync(filePath)) {
    const raw = JSON.parse(readFileSync(filePath, 'utf8'))
    initialDoc = raw
  }

  const engine = new TraceRoomEngine(initialDoc)

  if (filePath) {
    engine.subscribe((doc) => {
      writeFileSync(filePath, JSON.stringify(doc, null, 2), 'utf8')
    })
  }

  let bridge: LocalCanvasBridge | null = null
  if (bridgePortRaw) {
    const port = Number(bridgePortRaw)
    if (Number.isFinite(port) && port > 0) {
      bridge = new LocalCanvasBridge(engine, { port, token })
      const info = await bridge.start()
      console.error(`[traceroom-mcp] Local WebSocket Bridge listening at ${info.url}`)
    }
  }

  const server = createTraceRoomMcpServer(engine)
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('[traceroom-mcp] MCP stdio server ready.')

  const shutdown = async () => {
    await bridge?.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((err) => {
  console.error('[traceroom-mcp] Fatal:', err)
  process.exit(1)
})
