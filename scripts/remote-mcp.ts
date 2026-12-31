import { createServer } from 'node:http'
import { createRemoteHandler, localPairingStore } from '@traceroom/mcp/remote'

// Vite proxies the same two paths as Vercel, retaining the browser's Host.
const handle = createRemoteHandler(localPairingStore())
createServer(async (req, res) => {
  const host = req.headers.host
  if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) {
    res.writeHead(403).end()
    return
  }
  try {
    const chunks: Buffer[] = []
    let length = 0
    for await (const chunk of req) {
      length += chunk.length
      if (length > 1024 * 1024) {
        res.writeHead(413).end()
        return
      }
      chunks.push(chunk)
    }
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(name, value)
    }
    const request = new Request(`http://${host}${req.url}`, {
      method: req.method ?? 'GET',
      headers,
      body: length ? Buffer.concat(chunks) : null,
    })
    const response = await handle(request)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (error) {
    console.error(error instanceof Error ? error.name : 'Local HTTP request failed')
    res.writeHead(500).end()
  }
}).listen(4788, '127.0.0.1', () => console.log('本地远程 MCP 接口已启动，端口 4788'))
