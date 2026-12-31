import type { SceneDocument } from '@traceroom/schema'
import { i18n } from '../../i18n/index.js'
import type { StudioContext, StudioState } from '../../store/studio-state.js'

export function createLocalBridge({ set, get, engine }: StudioContext) {
  let bridgeSocket: WebSocket | null = null
  let suppressBridgePush = false
  const pushToBridgeIfConnected = (doc: SceneDocument, revision: number, label?: string) => {
    if (suppressBridgePush) return
    if (bridgeSocket && bridgeSocket.readyState === WebSocket.OPEN) {
      bridgeSocket.send(JSON.stringify({ type: 'push', revision, doc, label }))
    }
  }

  const actions = {
    setBridgeUrl: (bridgeUrl) => set({ bridgeUrl }),

    connectBridge: (overrideUrl) => {
      if (get().remote.status !== 'idle') return
      const url = (overrideUrl ?? get().bridgeUrl).trim()
      if (!url) return
      get().disconnectBridge()
      set({ bridgeUrl: url, bridgeStatus: 'connecting', bridgeError: null })
      try {
        const ws = new WebSocket(url)
        bridgeSocket = ws
        ws.onopen = () => {
          set({ bridgeStatus: 'connected', bridgeError: null })
          get().showToast(i18n.t('useStudioStore.connected'))
        }
        ws.onmessage = (evt) => {
          if (bridgeSocket !== ws) return
          try {
            const msg = JSON.parse(String(evt.data)) as {
              type?: string
              doc?: SceneDocument
              label?: string
            }
            if (msg.type === 'sync' && msg.doc) {
              suppressBridgePush = true
              try {
                engine.loadDocument(msg.doc, msg.label ?? i18n.t('useStudioStore.sync'))
              } finally {
                suppressBridgePush = false
              }
            }
          } catch {
            // ignore bad message
          }
        }
        ws.onerror = () => {
          set({
            bridgeStatus: 'error',
            bridgeError: i18n.t('useStudioStore.failed'),
          })
        }
        ws.onclose = () => {
          if (bridgeSocket === ws) {
            bridgeSocket = null
            set((s) => ({
              bridgeStatus: s.bridgeStatus === 'error' ? 'error' : 'disconnected',
            }))
          }
        }
      } catch (err) {
        set({
          bridgeStatus: 'error',
          bridgeError: err instanceof Error ? err.message : String(err),
        })
      }
    },

    disconnectBridge: () => {
      if (bridgeSocket) {
        bridgeSocket.close()
        bridgeSocket = null
      }
      set({ bridgeStatus: 'disconnected', bridgeError: null })
    },
  } satisfies Partial<StudioState>
  return { actions, hasSocket: () => bridgeSocket !== null, pushToBridgeIfConnected }
}
