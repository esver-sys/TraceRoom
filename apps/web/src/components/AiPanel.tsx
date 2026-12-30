import { Bot, Maximize2, Send, Wand2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { domainMessage, issueText } from '../i18n/scene.js'
import type { AiToolExecutionLog } from '../lib/ai-client.js'
import { type AiDraft, type LayoutPreset, acceptAiDraft, planPreset } from '../lib/ai-draft.js'
import { useStudioStore } from '../store/use-studio-store.js'

export function AiPanel() {
  const { t } = useTranslation()
  const { rightTab, engine, showToast, revision, setSelectedItemId, setHighlightedAddedIds } =
    useStudioStore()
  // Built-in AI state
  const [prompt, setPrompt] = useState('')
  const [apiBaseUrl, setApiBaseUrl] = useState('https://api.openai.com/v1')
  const [apiKey, setApiKey] = useState('')
  const [apiModel, setApiModel] = useState('gpt-4o-mini')
  const [showApiConfig, setShowApiConfig] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const previewDialog = useRef<HTMLDialogElement>(null)
  const [request, setRequest] = useState<AbortController | null>(null)
  const [aiReply, setAiReply] = useState<string | null>(null)
  const [aiLogs, setAiLogs] = useState<AiToolExecutionLog[]>([])
  const [draft, setDraft] = useState<AiDraft | null>(null)
  const stale = draft !== null && draft.revision !== revision

  const handleRunPreset = (preset: LayoutPreset) => {
    setAiLogs([])
    setDraft(null)
    try {
      const result = planPreset(engine, preset)
      setAiLogs(result.logs)
      setDraft(result.draft)
      setAiReply(result.draft ? null : t('aiPanel.noChanges'))
    } catch (error) {
      setAiReply(
        t('aiPanel.planError', {
          error: error instanceof Error ? domainMessage(error.message) : String(error),
        }),
      )
    }
  }

  const handleAccept = () => {
    if (!draft) return
    try {
      acceptAiDraft(engine, draft)
      setSelectedItemId(null)
      setHighlightedAddedIds(draft.diff.addedItemIds)
      setDraft(null)
      setAiReply(t('aiPanel.acceptedUndo'))
      showToast(t('aiPanel.accepted'))
    } catch (error) {
      showToast(error instanceof Error ? domainMessage(error.message) : String(error))
    }
  }

  const handleSendPrompt = async () => {
    const text = prompt.trim()
    if (!text) return
    if (!apiKey.trim()) {
      setShowApiConfig(true)
      showToast(t('aiPanel.keyRequired'))
      return
    }
    if (!dialog.current || dialog.current.open) return
    const controller = new AbortController()
    dialog.current.showModal()
    setRequest(controller)
    setDraft(null)
    setAiLogs([])
    setAiReply(null)
    try {
      const { runBuiltInAiPrompt } = await import('../lib/ai-client.js')
      const res = await runBuiltInAiPrompt(
        engine,
        { baseUrl: apiBaseUrl, apiKey: apiKey.trim(), model: apiModel },
        text,
        controller.signal,
      )
      setAiLogs(res.logs)
      setAiReply(res.reply)
      setDraft(res.draft)
      setPrompt('')
    } catch (err) {
      if (controller.signal.aborted) setAiReply(t('aiPanel.cancelled'))
      else
        setAiReply(t('aiPanel.failed', { error: err instanceof Error ? err.message : String(err) }))
    } finally {
      dialog.current?.close()
      setRequest(null)
    }
  }

  // Keep unsent prompts and connection settings while inspecting objects.
  if (rightTab !== 'ai' && !request) return null
  return (
    <div className="space-y-3">
      <dialog
        ref={dialog}
        aria-label={t('aiPanel.planning')}
        className="m-auto rounded-xl bg-[#FAF7F0] p-5 text-sm shadow-xl backdrop:bg-black/25"
        onCancel={(event) => {
          event.preventDefault()
          request?.abort()
        }}
      >
        <p className="font-medium">{t('aiPanel.busy')}</p>
        <button
          type="button"
          className="mt-4 rounded bg-[#3D7A68] px-3 py-1.5 text-white"
          onClick={() => request?.abort()}
        >
          {t('aiPanel.cancel')}
        </button>
      </dialog>
      {draft && (
        <section
          aria-label={t('aiPanel.draft')}
          className="rounded-lg border border-[#A6D3BF] bg-[#EEF7F3] p-2.5 space-y-2 text-xs"
        >
          <div className="flex items-center justify-between text-[#28634E]">
            <h3 className="font-semibold">{t('aiPanel.draft')}</h3>
            <span className="text-[11px]">{t('aiPanel.pending')}</span>
          </div>
          <button
            type="button"
            aria-label={t('aiPanel.enlarge')}
            className="relative block w-full cursor-zoom-in"
            onClick={() => previewDialog.current?.showModal()}
          >
            <img
              src={draft.previewUrl}
              alt={t('aiPanel.preview')}
              className="w-full rounded border border-[#D1E4D9] bg-white object-contain max-h-48"
            />
            <Maximize2 className="absolute right-1 bottom-1 size-5 rounded bg-white/90 p-1 text-[#28634E]" />
          </button>
          <dialog
            ref={previewDialog}
            aria-label={t('aiPanel.dialog')}
            className="m-auto w-[90vw] max-w-6xl rounded-lg bg-[#FBF9F4] p-3 shadow-xl backdrop:bg-black/40"
          >
            <div className="flex items-center justify-between pb-2 text-sm">
              <strong>{t('aiPanel.previewTitle')}</strong>
              <button
                type="button"
                className="rounded border border-[#D1E4D9] px-3 py-1"
                onClick={() => previewDialog.current?.close()}
              >
                {t('aiPanel.close')}
              </button>
            </div>
            <img
              src={draft.previewUrl}
              alt={t('aiPanel.enlarged')}
              className="w-full h-[75vh] object-contain"
            />
          </dialog>
          <ul className="space-y-1 leading-relaxed text-[#294A3F]">
            {draft.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
          {draft.issues.length > 0 ? (
            <details className="text-[#8C5415]">
              <summary className="cursor-pointer">
                {t('aiPanel.issues', { total: draft.issues.length })}
              </summary>
              {draft.issues.map((issue) => (
                <p key={JSON.stringify(issue)} className="mt-1">
                  {issueText(issue, draft.doc).message}
                </p>
              ))}
            </details>
          ) : (
            <p className="text-[#28634E]">{t('aiPanel.passed')}</p>
          )}
          {stale && (
            <p role="alert" className="text-[#A83838]">
              {t('aiPanel.stale')}
            </p>
          )}
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={stale}
              onClick={handleAccept}
              className="flex-1 rounded bg-[#3D7A68] py-1.5 text-white font-medium hover:bg-[#326757] disabled:opacity-40"
            >
              {t('aiPanel.apply')}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null)
                setAiReply(t('aiPanel.discarded'))
                setAiLogs([])
              }}
              className="flex-1 rounded border border-[#C6BEB0] bg-white py-1.5 text-[#4E4840] hover:bg-[#F5F0E6]"
            >
              {t('aiPanel.discard')}
            </button>
          </div>
        </section>
      )}

      {/* Zero-key Instant Semantic Presets */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#2E2B26]">
          <Wand2 className="h-3.5 w-3.5 text-[#3D7A68]" />
          <span>{t('aiPanel.presets')}</span>
        </div>
        <p className="text-[11px] text-[#837B70]">{t('aiPanel.review')}</p>
        <div className="grid grid-cols-1 gap-1.5">
          <button
            type="button"
            onClick={() => handleRunPreset('cozy_living')}
            className="rounded-md border border-[#DCD4C4] bg-[#FAF8F3] px-2.5 py-1.5 text-left text-xs hover:border-[#3D7A68]"
          >
            {t('aiPanel.living')}
          </button>
          <button
            type="button"
            onClick={() => handleRunPreset('minimal_study_bedroom')}
            className="rounded-md border border-[#DCD4C4] bg-[#FAF8F3] px-2.5 py-1.5 text-left text-xs hover:border-[#3D7A68]"
          >
            {t('aiPanel.bedroom')}
          </button>
          <button
            type="button"
            onClick={() => handleRunPreset('nordic_refresh')}
            className="rounded-md border border-[#DCD4C4] bg-[#FAF8F3] px-2.5 py-1.5 text-left text-xs hover:border-[#3D7A68]"
          >
            {t('aiPanel.nordic')}
          </button>
        </div>
      </div>

      {/* Real LLM Chat Section */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#2E2B26]">
            <Bot className="h-3.5 w-3.5 text-[#3D7A68]" />
            <span>{t('aiPanel.chat')}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowApiConfig((v) => !v)}
            className="text-[11px] text-[#3D7A68] hover:underline"
          >
            {showApiConfig ? t('aiPanel.hide') : t('aiPanel.configure')}
          </button>
        </div>

        {showApiConfig && (
          <div className="space-y-1.5 rounded bg-[#F7F4ED] p-2 text-[11px]">
            <input
              type="text"
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              placeholder={t('aiPanel.url')}
              className="w-full rounded border border-[#DAD2C2] bg-white px-2 py-1"
            />
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={t('aiPanel.key')}
              className="w-full rounded border border-[#DAD2C2] bg-white px-2 py-1"
            />
            <input
              type="text"
              value={apiModel}
              onChange={(e) => setApiModel(e.target.value)}
              placeholder={t('aiPanel.model')}
              className="w-full rounded border border-[#DAD2C2] bg-white px-2 py-1"
            />
          </div>
        )}

        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t('aiPanel.prompt')}
          className="w-full resize-none rounded-md border border-[#DCD4C4] bg-[#FAF8F3] p-2 text-xs focus:border-[#3D7A68] focus:bg-white focus:outline-none"
        />
        <button
          type="button"
          disabled={!!request}
          onClick={() => void handleSendPrompt()}
          className="w-full flex items-center justify-center gap-1.5 rounded-md bg-[#2E2B26] py-1.5 text-xs font-medium text-white hover:bg-[#3F3B34] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {request ? t('aiPanel.running') : t('aiPanel.send')}
        </button>
      </div>

      {aiReply && (
        <div className="rounded-lg border border-[#DDD5C5] bg-white p-2.5 text-xs text-[#37332D] leading-relaxed">
          {draft && <div className="mb-1 font-medium">{t('aiPanel.description')}</div>}
          {aiReply}
        </div>
      )}

      {aiLogs.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[#7B746A]">
            {t('aiPanel.log', { total: aiLogs.length })}
          </div>
          {aiLogs.map((log, idx) => (
            <div
              key={`${log.tool}-${idx}`}
              className="rounded border border-[#E5DEC9] bg-white px-2 py-1.5 text-[11px]"
            >
              <div className="font-mono text-[10px] text-[#3D7A68]">{log.tool}</div>
              <div className="text-[#4F4941] mt-0.5">{log.result}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
