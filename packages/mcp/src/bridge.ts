import { randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { TraceRoomEngine } from '@traceroom/core'
import { type SceneDocument, SceneDocumentSchema } from '@traceroom/schema'
import { type WebSocket, WebSocketServer } from 'ws'

export interface BridgeSyncMessage {
  type: 'sync'
  revision: number
  doc: SceneDocument
  label?: string | undefined
}

export interface BridgePushMessage {
  type: 'push'
  revision: number
  doc: SceneDocument
  label?: string | undefined
}

export interface LocalBridgeOptions {
  port: number
  token?: string | undefined
  allowedOrigins?: readonly string[] | undefined
}

const DEFAULT_ALLOWED_ORIGIN_PATTERNS = [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/]

/**
 * Hardened localhost-only WebSocket bridge enabling real-time sync between
 * external MCP clients and an open TraceRoom browser tab.
 */
export class LocalCanvasBridge {
  private readonly engine: TraceRoomEngine
  private readonly port: number
  public readonly token: string
  private readonly allowedOrigins: readonly string[]
  private wss: WebSocketServer | null = null
  private clients = new Set<WebSocket>()
  private unsubscribeEngine: (() => void) | null = null
  private suppressBroadcast = false

  constructor(engine: TraceRoomEngine, options: LocalBridgeOptions) {
    this.engine = engine
    this.port = options.port
    this.token = options.token ?? randomBytes(16).toString('hex')
    this.allowedOrigins = options.allowedOrigins ?? []
  }

  public start(): Promise<{ url: string; token: string }> {
    return new Promise((resolve, reject) => {
      const wss = new WebSocketServer({
        host: '127.0.0.1',
        port: this.port,
        verifyClient: (info, done) => {
          if (!this.verifyIncomingRequest(info.req)) {
            done(false, 403, 'Forbidden: invalid origin or pairing token')
            return
          }
          done(true)
        },
      })

      wss.once('error', reject)
      wss.once('listening', () => {
        this.wss = wss
        this.unsubscribeEngine = this.engine.subscribe((doc, revision, label) => {
          if (this.suppressBroadcast) return
          this.broadcast({ type: 'sync', revision, doc, label })
        })
        resolve({
          url: `ws://127.0.0.1:${this.port}?token=${this.token}`,
          token: this.token,
        })
      })

      wss.on('connection', (ws) => {
        this.clients.add(ws)
        // Push initial state immediately
        const initMsg: BridgeSyncMessage = {
          type: 'sync',
          revision: this.engine.getRevision(),
          doc: this.engine.getDocument(),
          label: '初始同步',
        }
        ws.send(JSON.stringify(initMsg))

        ws.on('message', (raw) => {
          try {
            const parsed = JSON.parse(String(raw)) as Partial<BridgePushMessage>
            if (parsed.type === 'push' && parsed.doc) {
              const validDoc = SceneDocumentSchema.parse(parsed.doc)
              this.suppressBroadcast = true
              try {
                this.engine.loadDocument(validDoc, parsed.label ?? '浏览器画布同步')
              } finally {
                this.suppressBroadcast = false
              }
              // Echo to other connected tabs
              this.broadcast(
                {
                  type: 'sync',
                  revision: this.engine.getRevision(),
                  doc: this.engine.getDocument(),
                  label: parsed.label,
                },
                ws,
              )
            }
          } catch {
            // Ignore malformed client frames
          }
        })

        ws.on('close', () => {
          this.clients.delete(ws)
        })
      })
    })
  }

  public close(): Promise<void> {
    this.unsubscribeEngine?.()
    this.unsubscribeEngine = null
    for (const c of this.clients) {
      c.close()
    }
    this.clients.clear()
    return new Promise((resolve) => {
      if (!this.wss) {
        resolve()
        return
      }
      this.wss.close(() => {
        this.wss = null
        resolve()
      })
    })
  }

  private verifyIncomingRequest(req: IncomingMessage): boolean {
    const origin = req.headers.origin
    if (origin !== undefined) {
      const originOk =
        this.allowedOrigins.includes(origin) ||
        DEFAULT_ALLOWED_ORIGIN_PATTERNS.some((re) => re.test(origin))
      if (!originOk) return false
    }
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      return url.searchParams.get('token') === this.token
    } catch {
      return false
    }
  }

  private broadcast(msg: BridgeSyncMessage, except?: WebSocket): void {
    const payload = JSON.stringify(msg)
    for (const client of this.clients) {
      if (client !== except && client.readyState === client.OPEN) {
        client.send(payload)
      }
    }
  }
}
