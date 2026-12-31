import type { TraceRoomEngine } from '@traceroom/core'
import {
  type RemotePairing,
  RemotePairingSchema,
  RemoteRevisionSchema,
  type RemoteSnapshot,
  RemoteSnapshotSchema,
} from '@traceroom/schema'
import { i18n } from '../../i18n/index.js'

export type RemoteState =
  | { status: 'idle' | 'creating' | 'closing' | 'revokeFailed'; error?: string }
  | { status: 'active' | 'conflict'; clientToken: string; expiresAt: number; error?: string }

class RemoteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request(method: string, token?: string, payload?: unknown, since?: number) {
  const response = await fetch(`/api/pairing${since === undefined ? '' : `?since=${since}`}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: payload ? JSON.stringify(payload) : null,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
    keepalive: method === 'DELETE',
  })
  if (response.status === 204) return null
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new RemoteError(response.status, i18n.t('remoteCanvas.unavailable'))
  }
  const body: unknown = await response.json()
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : i18n.t('remoteCanvas.failed', { status: response.status })
    throw new RemoteError(response.status, message)
  }
  return body
}

function message(error: unknown) {
  return error instanceof RemoteError ? error.message : i18n.t('remoteCanvas.network')
}

// Lives alongside the studio engine, independent of which inspector tab is mounted.
export function createRemoteCanvas(engine: TraceRoomEngine, publish: (state: RemoteState) => void) {
  let state: RemoteState = { status: 'idle' }
  let session: RemotePairing | undefined
  let projectId: string
  let revision = 0
  let synced = 0
  let pending: RemoteSnapshot | undefined
  let timer: ReturnType<typeof setTimeout>
  let expiry: ReturnType<typeof setTimeout>
  let busy = false
  let readConflict = false

  function update(next: RemoteState) {
    if (state.status === next.status && state.error === next.error) return
    state = next
    publish(next)
  }

  function reset(error?: string) {
    clearTimeout(timer)
    clearTimeout(expiry)
    session = undefined
    pending = undefined
    busy = false
    readConflict = false
    window.removeEventListener('pagehide', closePage)
    update({ status: 'idle', ...(error && { error }) })
  }

  function closePage() {
    void stop()
  }

  async function stop() {
    if (state.status === 'idle' || state.status === 'closing') return
    clearTimeout(timer)
    update({ status: 'closing' })
    // During creation, start() will revoke as soon as it gets the owner credential.
    if (session) await revoke(session)
  }

  async function revoke(pairing: RemotePairing) {
    try {
      await request('DELETE', pairing.ownerToken)
      if (session === pairing) reset()
    } catch (error) {
      if (session === pairing)
        update({
          status: 'revokeFailed',
          error: i18n.t('remoteCanvas.revoke', { error: message(error) }),
        })
    }
  }

  function schedule(ms: number) {
    clearTimeout(timer)
    timer = setTimeout(() => void sync(), ms)
  }

  async function start() {
    if (state.status !== 'idle') return
    const doc = engine.getDocument()
    projectId = doc.meta.id
    synced = engine.getRevision()
    revision = 0
    update({ status: 'creating' })
    window.addEventListener('pagehide', closePage)
    try {
      const pairing = RemotePairingSchema.parse(await request('POST', undefined, { doc }))
      session = pairing
      const { clientToken, expiresAt } = pairing
      expiry = setTimeout(
        () => reset(i18n.t('remoteCanvas.expired')),
        Math.max(0, expiresAt - Date.now()),
      )
      if (isClosing()) return revoke(pairing)
      update({ status: 'active', clientToken, expiresAt })
      schedule(synced === engine.getRevision() ? 2000 : 0)
    } catch (error) {
      reset(message(error))
    }
  }

  function isClosing() {
    return state.status === 'closing' || state.status === 'revokeFailed'
  }

  function changed(id: string) {
    if (state.status !== 'active' && state.status !== 'creating' && state.status !== 'conflict')
      return
    if (id !== projectId) {
      void stop()
    } else if (state.status === 'active' && !busy) {
      schedule(400)
    }
  }

  function apply(snapshot: RemoteSnapshot) {
    engine.loadDocument(snapshot.doc, i18n.t('remoteCanvas.sync'))
    revision = snapshot.revision
    synced = engine.getRevision()
  }

  async function sync() {
    const pairing = session
    if (!pairing || state.status !== 'active' || busy) return
    const { ownerToken, clientToken, expiresAt } = pairing
    const active = () => session === pairing && state.status === 'active'
    busy = true
    const sent = engine.getRevision()
    let next = 2000
    try {
      if (sent !== synced && !readConflict) {
        const saved = await request('PUT', ownerToken, { revision, doc: engine.getDocument() })
        if (!active()) return
        revision = RemoteRevisionSchema.parse(saved).revision
        synced = sent
      } else {
        const data = await request('GET', ownerToken, undefined, revision)
        if (!active()) return
        if (data) {
          const snapshot = RemoteSnapshotSchema.parse(data)
          if (snapshot.doc.meta.id !== projectId)
            throw new RemoteError(400, i18n.t('remoteCanvas.mismatch'))
          readConflict = false
          // A local edit may have landed while the GET was in flight.
          if (engine.getRevision() !== synced) {
            pending = snapshot
            update({ status: 'conflict', clientToken, expiresAt })
            return
          }
          apply(snapshot)
        }
      }
      update({ status: 'active', clientToken, expiresAt })
      if (synced !== engine.getRevision()) next = 400
    } catch (error) {
      if (!active()) return
      if (error instanceof RemoteError && error.status === 401) return reset(error.message)
      if (error instanceof RemoteError && error.status === 409) {
        // Read the competing snapshot before asking the user what to keep.
        readConflict = true
        next = 0
      } else {
        update({
          status: 'active',
          clientToken,
          expiresAt,
          error: i18n.t('remoteCanvas.retry', { error: message(error) }),
        })
        next = 5000
      }
    } finally {
      if (session === pairing) busy = false
      if (active()) schedule(next)
    }
  }

  function resolveConflict(source: 'local' | 'remote') {
    if (!session || state.status !== 'conflict' || !pending) return
    const { clientToken, expiresAt } = session
    if (source === 'remote') apply(pending)
    else revision = pending.revision
    pending = undefined
    update({ status: 'active', clientToken, expiresAt })
    schedule(0)
  }

  return { start, stop, changed, resolveConflict }
}
