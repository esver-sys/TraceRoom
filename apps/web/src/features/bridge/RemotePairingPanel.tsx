import { REMOTE_PAIRING_MINUTES } from '@traceroom/schema'
import { Check, Cloud, Copy, Unplug } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudioStore } from '../../store/use-studio-store.js'

function ClientConfig({ token }: { token: string }) {
  const { t } = useTranslation()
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
        {t('remotePairingPanel.config')}{' '}
        <select
          value={format}
          onChange={(event) => {
            setFormat(event.target.value)
            setCopied(false)
          }}
          className="mt-1 w-full rounded-md border border-[#DAD2C2] bg-[#FBF9F4] px-2 py-2 text-xs"
        >
          <option value="json">{t('remotePairingPanel.json')}</option>
          <option value="toml">Codex · config.toml</option>
        </select>
      </label>
      <button
        type="button"
        onClick={copy}
        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#3D7A68] py-2 text-xs font-medium text-white hover:bg-[#326757]"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? t('remotePairingPanel.copied') : t('remotePairingPanel.copy')}
      </button>
      <p className="text-[11px] leading-relaxed text-[#655F54]">
        {t('remotePairingPanel.security')}
      </p>
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="text-[11px] text-[#3D7A68] hover:underline"
      >
        {show ? t('remotePairingPanel.hide') : t('remotePairingPanel.show')}
      </button>
      {show && (
        <>
          {failed && (
            <p role="alert" className="text-[11px] text-[#A83838]">
              {t('remotePairingPanel.failed')}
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
  const { t, i18n } = useTranslation()
  const { remote, startRemote, stopRemote, resolveRemoteConflict, bridgeStatus } = useStudioStore()
  const paired = remote.status === 'active' || remote.status === 'conflict'
  const local = bridgeStatus === 'connected' || bridgeStatus === 'connecting'
  return (
    <section
      aria-label={t('remotePairingPanel.title')}
      className="space-y-3 rounded-lg border border-[#E2DACB] bg-white p-3"
    >
      <div className="flex items-center gap-1.5">
        <Cloud className="h-4 w-4 text-[#3D7A68]" />
        <h3 className="flex-1 text-xs font-semibold text-[#2A2723]">
          {t('remotePairingPanel.title')}
        </h3>
        <span className="rounded-full bg-[#EDF6F2] px-2 py-0.5 text-[10px] font-medium text-[#2F6C59]">
          {paired
            ? t('remotePairingPanel.expiry', {
                time: new Date(remote.expiresAt).toLocaleTimeString(i18n.language, {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              })
            : t('remotePairingPanel.install')}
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
            {t('remotePairingPanel.description')}
          </p>
          <div className="rounded-md bg-[#F7F4ED] p-2.5 text-[11px] leading-relaxed text-[#655F54]">
            {t('remotePairingPanel.privacy', { REMOTE_PAIRING_MINUTES })}
          </div>
          <button
            type="button"
            onClick={startRemote}
            disabled={local || remote.status === 'creating'}
            className="w-full rounded-md bg-[#3D7A68] py-2 text-xs font-medium text-white hover:bg-[#326757] disabled:opacity-50"
          >
            {local
              ? t('remotePairingPanel.disconnect')
              : remote.status === 'creating'
                ? t('remotePairingPanel.creating')
                : t('remotePairingPanel.create')}
          </button>
        </>
      ) : (
        <>
          {remote.status === 'conflict' && (
            <div
              role="alert"
              className="space-y-2 rounded-md bg-[#FFF4DE] p-2 text-[11px] text-[#765019]"
            >
              <p>{t('remotePairingPanel.conflict')}</p>
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() => resolveRemoteConflict('local')}
                  className="font-medium underline"
                >
                  {t('remotePairingPanel.keep')}
                </button>
                <button
                  type="button"
                  onClick={() => resolveRemoteConflict('remote')}
                  className="font-medium underline"
                >
                  {t('remotePairingPanel.use')}
                </button>
              </div>
            </div>
          )}
          {paired && (
            <>
              <p className="text-[11px] leading-relaxed text-[#655F54]">
                {t('remotePairingPanel.warning')}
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
              ? t('remotePairingPanel.closing')
              : remote.status === 'revokeFailed'
                ? t('remotePairingPanel.retry')
                : t('remotePairingPanel.stop')}
          </button>
        </>
      )}
    </section>
  )
}
