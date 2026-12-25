import { RemoteSnapshotSchema, SceneDocumentSchema } from '@traceroom/schema'
import { z } from 'zod'

const SessionSchema = RemoteSnapshotSchema.extend({
  expiresAt: z.number().int().positive(),
  previous: SceneDocumentSchema.optional(),
})
export type Session = z.infer<typeof SessionSchema>

export interface PairingStore {
  create(key: string, session: Session): Promise<void>
  read(key: string, since?: number): Promise<Session | 'unchanged' | null>
  replace(key: string, session: Session): Promise<boolean>
  remove(key: string): Promise<void>
  allow(key: string, limit: number): Promise<boolean>
}

// Compare and write inside Redis. A late request cannot overwrite a newer edit,
// extend the original expiry or recreate a revoked session on another instance.
const create = `
  redis.call('HSET', KEYS[1], 'revision', 0, 'snapshot', ARGV[1])
  return redis.call('PEXPIREAT', KEYS[1], ARGV[2])`
const read = `
  if redis.call('HGET', KEYS[1], 'revision') == ARGV[1] then return 'unchanged' end
  return redis.call('HGET', KEYS[1], 'snapshot')`
const replace = `
  if redis.call('HGET', KEYS[1], 'revision') ~= ARGV[1] then return 0 end
  redis.call('HSET', KEYS[1], 'revision', ARGV[2], 'snapshot', ARGV[3])
  return 1`
const count = `
  local n = redis.call('INCR', KEYS[1])
  if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
  return n`

export function redisPairingStore(url: string, token: string): PairingStore {
  const endpoint = new URL(url)
  if (endpoint.protocol !== 'https:') throw new Error('Redis REST 需要 HTTPS')
  async function command(...args: (string | number)[]): Promise<unknown> {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error(`Redis REST 请求失败（${response.status}）`)
    const reply = z
      .object({ result: z.union([z.string(), z.number(), z.null()]) })
      .parse(await response.json())
    return reply.result
  }
  return {
    async create(key, session) {
      if (
        (await command('EVAL', create, 1, key, JSON.stringify(session), session.expiresAt)) !== 1
      ) {
        throw new Error('Redis 未设置会话有效期')
      }
    },
    async read(key, since) {
      const result = await command('EVAL', read, 1, key, since ?? -1)
      if (result === null || result === 'unchanged') return result
      return SessionSchema.parse(JSON.parse(z.string().parse(result)))
    },
    async replace(key, session) {
      return (
        (await command(
          'EVAL',
          replace,
          1,
          key,
          session.revision - 1,
          session.revision,
          JSON.stringify(session),
        )) === 1
      )
    },
    async remove(key) {
      await command('DEL', key)
    },
    async allow(key, limit) {
      return z.number().parse(await command('EVAL', count, 1, key)) <= limit
    },
  }
}

// Single-process development server only. Production requires a shared store.
export function localPairingStore(): PairingStore {
  const sessions = new Map<string, Session>()
  const limits = new Map<string, number>()
  return {
    async create(key, session) {
      sessions.set(key, session)
      setTimeout(() => sessions.delete(key), session.expiresAt - Date.now()).unref()
    },
    async read(key, since) {
      const session = sessions.get(key)
      if (!session || session.expiresAt <= Date.now()) return null
      return session.revision === since ? 'unchanged' : session
    },
    async replace(key, session) {
      if (sessions.get(key)?.revision !== session.revision - 1 || session.expiresAt <= Date.now())
        return false
      sessions.set(key, session)
      return true
    },
    async remove(key) {
      sessions.delete(key)
    },
    async allow(key, limit) {
      const n = (limits.get(key) ?? 0) + 1
      if (n === 1) setTimeout(() => limits.delete(key), 60_000).unref()
      limits.set(key, n)
      return n <= limit
    },
  }
}
