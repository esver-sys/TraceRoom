import { Bot, Send, Wand2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { AiToolExecutionLog } from '../lib/ai-client.js'
import { useStudioStore } from '../store/use-studio-store.js'

export function AiPanel() {
  const {
    rightTab,
    engine,
    showToast,
    highlightedAddedIds,
    setHighlightedAddedIds,
    runPresetLayout,
    undo,
  } = useStudioStore()
  // Built-in AI state
  const [prompt, setPrompt] = useState('')
  const [apiBaseUrl, setApiBaseUrl] = useState('https://api.openai.com/v1')
  const [apiKey, setApiKey] = useState('')
  const [apiModel, setApiModel] = useState('gpt-4o-mini')
  const [showApiConfig, setShowApiConfig] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [request, setRequest] = useState<AbortController | null>(null)
  const [aiReply, setAiReply] = useState<string | null>(null)
  const [aiLogs, setAiLogs] = useState<AiToolExecutionLog[]>([])
  const handleRunPreset = (preset: 'cozy_living' | 'minimal_study_bedroom' | 'nordic_refresh') => {
    const logs = runPresetLayout(preset)
    setAiLogs(logs)
    setAiReply('已通过 TraceRoom 语义指令完成布局更新，画布中以绿色虚线框标出了本次新增项。')
  }

  const handleSendPrompt = async () => {
    const text = prompt.trim()
    if (!text) return
    if (!apiKey.trim()) {
      setShowApiConfig(true)
      showToast('请先填写兼容 OpenAI 协议的 API Key，或直接点击上方免 Key 示例规划')
      return
    }
    if (!dialog.current || dialog.current.open) return
    const controller = new AbortController()
    dialog.current.showModal()
    setRequest(controller)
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
      setHighlightedAddedIds(res.addedItemIds)
      setPrompt('')
    } catch (err) {
      if (controller.signal.aborted) setAiReply('已取消，未应用 AI 草稿')
      else setAiReply(`执行遇到错误：${err instanceof Error ? err.message : String(err)}`)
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
        aria-label="AI 正在规划"
        className="m-auto rounded-xl bg-[#FAF7F0] p-5 text-sm shadow-xl backdrop:bg-black/25"
        onCancel={(event) => {
          event.preventDefault()
          request?.abort()
        }}
      >
        <p className="font-medium">AI 正在规划，暂时无法编辑场景</p>
        <button
          type="button"
          className="mt-4 rounded bg-[#3D7A68] px-3 py-1.5 text-white"
          onClick={() => request?.abort()}
        >
          取消规划
        </button>
      </dialog>
      {/* Diff Banner when AI recently added items */}
      {highlightedAddedIds.length > 0 && (
        <div className="rounded-lg border border-[#A6D3BF] bg-[#EEF7F3] p-2.5 space-y-2 text-xs">
          <div className="font-medium text-[#28634E]">
            AI 变更预览：本次新增 {highlightedAddedIds.length} 件家具
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                setHighlightedAddedIds([])
                showToast('已确认采纳本次 AI 布局')
              }}
              className="flex-1 rounded bg-[#3D7A68] py-1 text-white font-medium hover:bg-[#326757]"
            >
              采纳方案
            </button>
            <button
              type="button"
              onClick={() => undo()}
              className="flex-1 rounded border border-[#C6BEB0] bg-white py-1 text-[#4E4840] hover:bg-[#F5F0E6]"
            >
              整批回滚
            </button>
          </div>
        </div>
      )}

      {/* Zero-key Instant Semantic Presets */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#2E2B26]">
          <Wand2 className="h-3.5 w-3.5 text-[#3D7A68]" />
          <span>免 Key 语义布局体验</span>
        </div>
        <p className="text-[11px] text-[#837B70]">
          直接调用无头内核语义指令 + 确定性空间体检，一键验证 AI 闭环：
        </p>
        <div className="grid grid-cols-1 gap-1.5">
          <button
            type="button"
            onClick={() => handleRunPreset('cozy_living')}
            className="rounded-md border border-[#DCD4C4] bg-[#FAF8F3] px-2.5 py-1.5 text-left text-xs hover:border-[#3D7A68]"
          >
            重排起居客厅（靠墙沙发 + 地毯 + 电视墙）
          </button>
          <button
            type="button"
            onClick={() => handleRunPreset('minimal_study_bedroom')}
            className="rounded-md border border-[#DCD4C4] bg-[#FAF8F3] px-2.5 py-1.5 text-left text-xs hover:border-[#3D7A68]"
          >
            精简主卧与靠窗办公区（含台面台灯与显示器）
          </button>
          <button
            type="button"
            onClick={() => handleRunPreset('nordic_refresh')}
            className="rounded-md border border-[#DCD4C4] bg-[#FAF8F3] px-2.5 py-1.5 text-left text-xs hover:border-[#3D7A68]"
          >
            素纸原木淡彩焕新
          </button>
        </div>
      </div>

      {/* Real LLM Chat Section */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#2E2B26]">
            <Bot className="h-3.5 w-3.5 text-[#3D7A68]" />
            <span>自然语言对话规划</span>
          </div>
          <button
            type="button"
            onClick={() => setShowApiConfig((v) => !v)}
            className="text-[11px] text-[#3D7A68] hover:underline"
          >
            {showApiConfig ? '收起配置' : '配置 API'}
          </button>
        </div>

        {showApiConfig && (
          <div className="space-y-1.5 rounded bg-[#F7F4ED] p-2 text-[11px]">
            <input
              type="text"
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              placeholder="OpenAI 兼容 Base URL"
              className="w-full rounded border border-[#DAD2C2] bg-white px-2 py-1"
            />
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="API Key（仅存当前内存，不上传）"
              className="w-full rounded border border-[#DAD2C2] bg-white px-2 py-1"
            />
            <input
              type="text"
              value={apiModel}
              onChange={(e) => setApiModel(e.target.value)}
              placeholder="Model 名称 (如 gpt-4o-mini)"
              className="w-full rounded border border-[#DAD2C2] bg-white px-2 py-1"
            />
          </div>
        )}

        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="例如：帮我在客厅窗边加一把单人休闲椅和落地绿植，并检查有没有挡住采光..."
          className="w-full resize-none rounded-md border border-[#DCD4C4] bg-[#FAF8F3] p-2 text-xs focus:border-[#3D7A68] focus:bg-white focus:outline-none"
        />
        <button
          type="button"
          disabled={!!request}
          onClick={() => void handleSendPrompt()}
          className="w-full flex items-center justify-center gap-1.5 rounded-md bg-[#2E2B26] py-1.5 text-xs font-medium text-white hover:bg-[#3F3B34] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {request ? 'AI 正在调用空间工具...' : '发送语义指令'}
        </button>
      </div>

      {aiReply && (
        <div className="rounded-lg border border-[#DDD5C5] bg-white p-2.5 text-xs text-[#37332D] leading-relaxed">
          {aiReply}
        </div>
      )}

      {aiLogs.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[#7B746A]">
            Tool Calling 执行轨迹 ({aiLogs.length})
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
