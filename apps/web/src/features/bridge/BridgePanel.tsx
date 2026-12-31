import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudioStore } from '../../store/use-studio-store.js'
import { RemotePairingPanel } from './RemotePairingPanel.js'

export function BridgePanel() {
  const { t } = useTranslation()
  const idle = useStudioStore((s) => s.remote.status === 'idle')
  return (
    <div className="space-y-3">
      <RemotePairingPanel />
      {idle && (
        <details className="text-xs text-[#655F54]">
          <summary className="cursor-pointer py-2">{t('bridgePanel.local')}</summary>
          <LocalBridgePanel />
        </details>
      )}
    </div>
  )
}

function LocalBridgePanel() {
  const { t } = useTranslation()
  const { bridgeUrl, bridgeStatus, bridgeError, setBridgeUrl, connectBridge, disconnectBridge } =
    useStudioStore()
  const [copiedMcp, setCopiedMcp] = useState(false)
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        traceroom: {
          command: 'node',
          args: ['/path/to/TraceRoom/packages/mcp/dist/cli.js', '--bridge-port', '4789'],
        },
      },
    },
    null,
    2,
  )

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-[#E2DACB] bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#2A2723]">{t('bridgePanel.title')}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              bridgeStatus === 'connected'
                ? 'bg-[#EAF6F0] text-[#2B6E57]'
                : bridgeStatus === 'error'
                  ? 'bg-[#FDEFEF] text-[#A83838]'
                  : 'bg-[#EFEAE0] text-[#766F64]'
            }`}
          >
            {bridgeStatus === 'connected'
              ? t('bridgePanel.connected')
              : bridgeStatus === 'connecting'
                ? t('bridgePanel.connecting')
                : bridgeStatus === 'error'
                  ? t('bridgePanel.failed')
                  : t('bridgePanel.offline')}
          </span>
        </div>

        <p className="text-[11px] text-[#7D756A] leading-relaxed">
          {t('bridgePanel.run')} <code className="rounded bg-[#F2EDE3] px-1">pnpm dev:mcp</code>{' '}
          {t('bridgePanel.paste')} <code className="rounded bg-[#F2EDE3] px-1">token</code>{' '}
          {t('bridgePanel.instructions')}
        </p>

        <input
          type="text"
          value={bridgeUrl}
          onChange={(e) => setBridgeUrl(e.target.value)}
          placeholder="ws://127.0.0.1:4789?token=..."
          className="w-full rounded border border-[#DAD2C2] bg-[#FAF8F3] px-2 py-1.5 font-mono text-[11px] focus:border-[#3D7A68] focus:bg-white focus:outline-none"
        />

        {bridgeError && <div className="text-[11px] text-[#A83838]">{bridgeError}</div>}

        {bridgeStatus === 'connected' ? (
          <button
            type="button"
            onClick={disconnectBridge}
            className="w-full rounded-md border border-[#E0BABA] bg-[#FDF2F2] py-1.5 text-xs font-medium text-[#A83838]"
          >
            {t('bridgePanel.disconnect')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => connectBridge()}
            className="w-full rounded-md bg-[#3D7A68] py-1.5 text-xs font-medium text-white hover:bg-[#326757]"
          >
            {t('bridgePanel.connect')}
          </button>
        )}
      </div>

      <div className="rounded-lg border border-[#E2DACB] bg-white p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#2A2723]">{t('bridgePanel.example')}</span>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(mcpSnippet)
              setCopiedMcp(true)
              setTimeout(() => setCopiedMcp(false), 1500)
            }}
            className="flex items-center gap-1 text-[11px] text-[#3D7A68]"
          >
            {copiedMcp ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copiedMcp ? t('bridgePanel.copied') : t('bridgePanel.copy')}
          </button>
        </div>
        <pre className="overflow-x-auto rounded bg-[#F5F1E9] p-2 font-mono text-[10px] text-[#454038] leading-relaxed">
          {mcpSnippet}
        </pre>
        <p className="text-[10px] text-[#837B70] leading-relaxed">
          {t('bridgePanel.build')} <code className="rounded bg-[#F2EDE3] px-1">pnpm build</code>
          {t('bridgePanel.replace')}{' '}
          <code className="rounded bg-[#F2EDE3] px-1">/path/to/TraceRoom</code>{' '}
          {t('bridgePanel.path')}
        </p>
      </div>
    </div>
  )
}
