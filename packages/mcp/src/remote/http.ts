import { createHash, randomBytes } from 'node:crypto'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { TraceRoomEngine } from '@traceroom/core'
import {
  REMOTE_PAIRING_MINUTES,
  RemoteCreateSchema,
  RemoteSnapshotSchema,
  type SceneDocument,
} from '@traceroom/schema'
import { z } from 'zod'
import { createTraceRoomMcpServer } from '../server.js'
import { type PairingStore, type Session, redisPairingStore } from './store.js'

const maxSceneBytes = 512 * 1024
const rpcEnvelope = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.object({ name: z.string().optional() }).optional(),
})

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

// The owner can mint a client credential. Only a one-way digest of the
// client credential is used as the Redis key. Neither bearer is persisted.
function clientCredential(owner: string) {
  return digest(`client:${owner}`)
}

function sessionKey(client: string) {
  return `traceroom:pair:${digest(`session:${client}`)}`
}

async function jsonBody(request: Request, limit: number) {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
    throw new HttpError(415, '请求需要 application/json')
  }
  const body = await request.arrayBuffer()
  if (body.byteLength > limit) throw new HttpError(413, '请求过大')
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown
  } catch {
    throw new HttpError(400, '无法解析 JSON')
  }
}

function checkScene(doc: SceneDocument) {
  if (Buffer.byteLength(JSON.stringify(doc)) > maxSceneBytes) {
    throw new HttpError(413, '画布超过 512 KiB，无法同步')
  }
  // Wall splitting compares every wall to every corner. Bound that work
  // separately from the byte budget before an anonymous scene reaches the engine.
  if (doc.floorplan.walls.length * doc.floorplan.corners.length > 250_000) {
    throw new HttpError(413, '墙体和端点数量过多，无法远程同步')
  }
}

async function createSession(store: PairingStore, request: Request) {
  const ip = request.headers.get('x-vercel-forwarded-for') ?? 'local'
  if (!(await store.allow(`traceroom:create:${digest(ip)}`, 10))) {
    throw new HttpError(429, '创建过于频繁，请稍后重试')
  }
  const input = RemoteCreateSchema.safeParse(await jsonBody(request, maxSceneBytes + 1024))
  if (!input.success) throw new HttpError(400, '画布格式不正确')
  checkScene(input.data.doc)
  const ownerToken = randomBytes(32).toString('hex')
  const clientToken = clientCredential(ownerToken)
  const expiresAt = Date.now() + REMOTE_PAIRING_MINUTES * 60_000
  await store.create(sessionKey(clientToken), { doc: input.data.doc, revision: 0, expiresAt })
  return Response.json({ ownerToken, clientToken, expiresAt }, { status: 201 })
}

async function commit(
  store: PairingStore,
  key: string,
  session: Session,
  doc: SceneDocument,
  undo = false,
) {
  checkScene(doc)
  const revision = session.revision + 1
  const saved = await store.replace(key, {
    doc,
    revision,
    expiresAt: session.expiresAt,
    previous: undo ? undefined : session.doc,
  })
  if (!saved) throw new HttpError(409, '画布已更新或配对已结束，请重新读取')
  return revision
}

async function runMcp(request: Request, store: PairingStore, key: string, session: Session) {
  const body = await jsonBody(request, 64 * 1024)
  const rpc = rpcEnvelope.safeParse(body)
  if (!rpc.success) throw new HttpError(400, '每次请求只接受一条 MCP 消息')
  const call = rpc.data.method === 'tools/call'
  if (call && rpc.data.id === undefined) throw new HttpError(400, '工具调用缺少请求 ID')
  const undo = call && rpc.data.params?.name === 'undo_last_action'
  // Each HTTP request has its own engine. Restore the last undo step only
  // when needed, keeping temporary storage bounded to two snapshots.
  const previous = undo && session.previous
  const engine = new TraceRoomEngine(previous || session.doc)
  if (previous) engine.loadDocument(session.doc)
  const before = engine.getRevision()
  const server = createTraceRoomMcpServer(engine)
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  })
  try {
    await server.connect(transport)
    const response = await transport.handleRequest(request, { parsedBody: body })
    if (response.ok && engine.getRevision() !== before) {
      const result = (await response.clone().json()) as {
        error?: unknown
        result?: { isError?: boolean }
      }
      if (!result.error && result.result && !result.result.isError) {
        await commit(store, key, session, engine.getDocument(), undo)
      }
    }
    return response
  } finally {
    await server.close()
  }
}

async function dispatch(request: Request, store: PairingStore) {
  const url = new URL(request.url)
  const mcp = url.pathname === '/api/mcp'
  if (!mcp && url.pathname !== '/api/pairing') throw new HttpError(404, '未知接口')
  const method = request.method
  const allowed = mcp ? ['POST'] : ['POST', 'GET', 'PUT', 'DELETE']
  if (!allowed.includes(method)) {
    return new Response(null, { status: 405, headers: { Allow: allowed.join(', ') } })
  }
  const origin = request.headers.get('origin')
  const requireOrigin = !mcp && method !== 'GET'
  if ((requireOrigin || origin !== null) && origin !== url.origin) {
    throw new HttpError(403, '来源不允许')
  }
  if (!mcp && method === 'POST') return createSession(store, request)
  const token = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) throw new HttpError(401, '需要有效的配对令牌')
  const key = sessionKey(mcp ? token : clientCredential(token))
  if (method === 'DELETE') {
    await store.remove(key)
    return new Response(null, { status: 204 })
  }
  const since = url.searchParams.get('since')
  if (since !== null && !/^\d{1,10}$/.test(since)) throw new HttpError(400, '版本号不正确')
  const session = await store.read(
    key,
    method === 'GET' && since !== null ? Number(since) : undefined,
  )
  if (!session || (session !== 'unchanged' && session.expiresAt <= Date.now())) {
    throw new HttpError(401, '配对已结束或令牌无效，请重新配对')
  }
  if (!(await store.allow(`${key}:${mcp ? 'mcp' : 'web'}`, 120))) {
    throw new HttpError(429, '同步过于频繁，请稍后重试')
  }
  if (session === 'unchanged') return new Response(null, { status: 204 })
  if (mcp) return runMcp(request, store, key, session)
  if (method === 'GET') return Response.json({ revision: session.revision, doc: session.doc })
  const input = RemoteSnapshotSchema.safeParse(await jsonBody(request, maxSceneBytes + 1024))
  if (!input.success || input.data.doc.meta.id !== session.doc.meta.id) {
    throw new HttpError(400, '只允许更新配对时的画布')
  }
  if (input.data.revision !== session.revision) throw new HttpError(409, '画布已更新')
  const revision = await commit(store, key, session, input.data.doc)
  return Response.json({ revision })
}

export function createRemoteHandler(store?: PairingStore) {
  return async (request: Request): Promise<Response> => {
    let response: Response
    try {
      if (!store) throw new HttpError(503, '此站点尚未配置远程 MCP 存储')
      response = await dispatch(request, store)
    } catch (error) {
      if (!(error instanceof HttpError)) {
        // Never log request headers, credentials or scene contents.
        console.error('[remote-mcp]', error instanceof Error ? error.name : 'Unknown error')
      }
      const failure =
        error instanceof HttpError ? error : new HttpError(503, '远程服务暂时不可用，请稍后重试')
      response = Response.json({ error: failure.message }, { status: failure.status })
      if (failure.status === 401)
        response.headers.set('WWW-Authenticate', 'Bearer realm="TraceRoom"')
    }
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
}

export function productionRemoteHandler() {
  const env = process.env
  const useUpstash = Boolean(env.UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_TOKEN)
  const url = useUpstash ? env.UPSTASH_REDIS_REST_URL : env.KV_REST_API_URL
  const token = useUpstash ? env.UPSTASH_REDIS_REST_TOKEN : env.KV_REST_API_TOKEN
  return createRemoteHandler(url && token ? redisPairingStore(url, token) : undefined)
}
