import { REMOTE_PAIRING_MINUTES } from '@traceroom/schema'
import { Check, Cloud, Copy, Unplug } from 'lucide-react'
import { useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'

function ClientConfig({ token }: { token: string }) {
  const [format, setFormat] = useState('json')
  const [copied, setCopied] = useState(false)
  const [show, setShow] = useState(false)
  const [failed, setFailed] = useState(false)
  const url = new URL('/api/mcp', window.location.origin).href
  const authorization = `Bearer ${token}`
  const snippet =
    format === 'toml'
      ? `[mcp_servers.traceroom]\nurl = "${url}"\nhttp_headers = { Authorization = "${authorization}" }`
      : JSON.stringify(
          { mcpServers: { traceroom: { url, headers: { Authorization: authorization } } } },
          null,
          2,
        )

  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet)
      setFailed(false)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setFailed(true)
      setShow(true)
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-medium text-[#514C43]">
        客户端配置
        <select
          value={format}
          onChange={(event) => {
            setFormat(event.target.value)
            setCopied(false)
          }}
          className="mt-1 w-full rounded-md border border-[#DAD2C2] bg-[#FBF9F4] px-2 py-2 text-xs"
        >
          <option value="json">Cursor 等 · mcp.json</option>
          <option value="toml">Codex · config.toml</option>
        </select>
      </label>
      <button
        type="button"
        onClick={copy}
        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#3D7A68] py-2 text-xs font-medium text-white hover:bg-[#326757]"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? '已复制配置' : '复制远程 MCP 配置'}
      </button>
      <p className="text-[11px] leading-relaxed text-[#655F54]">
        将配置合并到客户端并重新连接。配置含临时令牌，仅粘贴到受信任的客户端，请勿分享。
      </p>
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="text-[11px] text-[#3D7A68] hover:underline"
      >
        {show ? '隐藏配置' : '查看完整配置'}
      </button>
      {show && (
        <>
          {failed && (
            <p role="alert" className="text-[11px] text-[#A83838]">
              自动复制失败，请手动复制下方配置。
            </p>
          )}
          <pre className="select-text whitespace-pre-wrap break-all rounded-md bg-[#F5F1E9] p-2 text-[10px] leading-relaxed text-[#454038]">
            {snippet}
          </pre>
        </>
      )}
    </div>
  )
}

export function RemotePairingPanel() {
  const { remote, startRemote, stopRemote, resolveRemoteConflict, bridgeStatus } = useStudioStore()
  const paired = remote.status === 'active' || remote.status === 'conflict'
  const local = bridgeStatus === 'connected' || bridgeStatus === 'connecting'
  return (
    <section
      aria-label="远程 MCP"
      className="space-y-3 rounded-lg border border-[#E2DACB] bg-white p-3"
    >
      <div className="flex items-center gap-1.5">
        <Cloud className="h-4 w-4 text-[#3D7A68]" />
        <h3 className="flex-1 text-xs font-semibold text-[#2A2723]">远程 MCP</h3>
        <span className="rounded-full bg-[#EDF6F2] px-2 py-0.5 text-[10px] font-medium text-[#2F6C59]">
          {paired
            ? `${new Date(remote.expiresAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 到期`
            : '免安装'}
        </span>
      </div>
      {remote.error && (
        <p role="alert" className="text-[11px] text-[#A83838]">
          {remote.error}
        </p>
      )}
      {remote.status === 'idle' || remote.status === 'creating' ? (
        <>
          <p className="text-[11px] leading-relaxed text-[#655F54]">
            让外部 AI 直接读取和修改当前画布。客户端需支持 Streamable HTTP 和自定义请求头。
          </p>
          <div className="rounded-md bg-[#F7F4ED] p-2.5 text-[11px] leading-relaxed text-[#655F54]">
            配对会将当前项目（含所有方案分支）临时上传至云端。{REMOTE_PAIRING_MINUTES}{' '}
            分钟后自动删除，也可随时结束。
          </div>
          <button
            type="button"
            onClick={startRemote}
            disabled={local || remote.status === 'creating'}
            className="w-full rounded-md bg-[#3D7A68] py-2 text-xs font-medium text-white hover:bg-[#326757] disabled:opacity-50"
          >
            {local
              ? '请先断开本地桥接'
              : remote.status === 'creating'
                ? '正在创建配对…'
                : '创建临时配对'}
          </button>
        </>
      ) : (
        <>
          {remote.status === 'conflict' && (
            <div
              role="alert"
              className="space-y-2 rounded-md bg-[#FFF4DE] p-2 text-[11px] text-[#765019]"
            >
              <p>两边都修改了画布，同步已暂停。所选版本将覆盖另一边的修改。</p>
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() => resolveRemoteConflict('local')}
                  className="font-medium underline"
                >
                  保留本地画布
                </button>
                <button
                  type="button"
                  onClick={() => resolveRemoteConflict('remote')}
                  className="font-medium underline"
                >
                  采用远程画布
                </button>
              </div>
            </div>
          )}
          {paired && (
            <>
              <p className="text-[11px] leading-relaxed text-[#655F54]">
                请保持页面打开，离开前主动结束配对。若网络中断，令牌最迟在到期时失效。
              </p>
              <ClientConfig token={remote.clientToken} />
            </>
          )}
          <button
            type="button"
            onClick={stopRemote}
            disabled={remote.status === 'closing'}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#E0BABA] bg-[#FDF2F2] py-1.5 text-xs font-medium text-[#A83838]"
          >
            <Unplug className="h-3.5 w-3.5" />
            {remote.status === 'closing'
              ? '正在结束…'
              : remote.status === 'revokeFailed'
                ? '重试撤销'
                : '结束配对并删除云端副本'}
          </button>
        </>
      )}
    </section>
  )
}
