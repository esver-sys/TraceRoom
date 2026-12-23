import { getCatalogItem } from '@traceroom/catalog'
import {
  Bot,
  Check,
  Copy,
  Lock,
  Plug,
  RotateCw,
  Send,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Wand2,
} from 'lucide-react'
import { useState } from 'react'
import { type AiToolExecutionLog, runBuiltInAiPrompt } from '../lib/ai-client.js'
import { useStudioStore } from '../store/use-studio-store.js'

const ITEM_SWATCHES = [
  '#DCE2D7',
  '#E8D7C3',
  '#EFEAE1',
  '#E5CFAF',
  '#D4DCE0',
  '#B8CEB4',
  '#F5E7C6',
  '#5A6066',
]

export function RightPanel() {
  const {
    engine,
    doc,
    rightTab,
    selectedItemId,
    highlightedAddedIds,
    bridgeUrl,
    bridgeStatus,
    bridgeError,
    setRightTab,
    setSelectedItemId,
    setHighlightedAddedIds,
    runPresetLayout,
    setBridgeUrl,
    connectBridge,
    disconnectBridge,
    undo,
    showToast,
  } = useStudioStore()

  const selectedItem = doc.items.find((i) => i.id === selectedItemId) ?? null
  const catalogDef = selectedItem ? getCatalogItem(selectedItem.catalogId) : undefined

  // Built-in AI state
  const [prompt, setPrompt] = useState('')
  const [apiBaseUrl, setApiBaseUrl] = useState('https://api.openai.com/v1')
  const [apiKey, setApiKey] = useState('')
  const [apiModel, setApiModel] = useState('gpt-4o-mini')
  const [showApiConfig, setShowApiConfig] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiReply, setAiReply] = useState<string | null>(null)
  const [aiLogs, setAiLogs] = useState<AiToolExecutionLog[]>([])
  const [copiedMcp, setCopiedMcp] = useState(false)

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
    setAiBusy(true)
    setAiReply(null)
    try {
      const res = await runBuiltInAiPrompt(
        engine,
        { baseUrl: apiBaseUrl, apiKey: apiKey.trim(), model: apiModel },
        text,
      )
      setAiLogs(res.logs)
      setAiReply(res.reply)
      setHighlightedAddedIds(res.addedItemIds)
      setPrompt('')
    } catch (err) {
      setAiReply(`执行遇到错误：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setAiBusy(false)
    }
  }

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        traceroom: {
          command: 'pnpm',
          args: ['--dir', 'D:/Tool/TraceRoom', 'dev:mcp'],
        },
      },
    },
    null,
    2,
  )

  return (
    <aside className="w-80 shrink-0 border-l border-[#DED7C8] bg-[#FBF9F4] flex flex-col overflow-hidden select-none">
      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-[#E6DFD1] bg-[#F4EFE6] text-[11px] font-medium">
        {[
          { id: 'inspector' as const, label: '属性参数', icon: Sliders },
          { id: 'ai' as const, label: '内置 AI', icon: Sparkles },
          { id: 'mcp' as const, label: 'MCP 桥接', icon: Plug },
        ].map((tab) => {
          const Icon = tab.icon
          const active = rightTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRightTab(tab.id)}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 transition ${
                active
                  ? 'border-[#3D7A68] bg-[#FBF9F4] text-[#2A2723]'
                  : 'border-transparent text-[#787066] hover:text-[#2A2723]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Tab 1: Inspector */}
        {rightTab === 'inspector' &&
          (!selectedItem ? (
            <div className="rounded-lg border border-dashed border-[#D6CEBE] bg-white/60 p-4 text-center space-y-1.5">
              <div className="text-xs font-medium text-[#524C44]">未选中家具</div>
              <p className="text-[11px] text-[#8B8377] leading-relaxed">
                在 3D
                白描画布中点击任意家具，即可在此精确调节参数化尺寸（cm）、标高、旋转角度与淡彩配色；也可按快捷键{' '}
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">R</kbd> 旋转
                90°。
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <input
                    type="text"
                    value={selectedItem.name}
                    onChange={(e) =>
                      engine.modifyItem({ itemId: selectedItem.id, name: e.target.value })
                    }
                    className="w-full rounded px-1 py-0.5 text-sm font-semibold text-[#2A2723] bg-transparent hover:bg-[#EFEAE0] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3D7A68]"
                  />
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#827A6F]">
                    <span className="font-mono">{selectedItem.id}</span>
                    <span>·</span>
                    <span className="rounded bg-[#EFEAE0] px-1.5 py-0.5">
                      {selectedItem.placementType}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      engine.modifyItem({
                        itemId: selectedItem.id,
                        locked: !selectedItem.locked,
                      })
                    }
                    title={selectedItem.locked ? '解锁' : '锁定位置'}
                    className="rounded border border-[#DCD4C4] bg-white p-1.5 text-[#58524A] hover:bg-[#F3EEE4]"
                  >
                    {selectedItem.locked ? (
                      <Lock className="h-3.5 w-3.5 text-[#B57A1D]" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      engine.removeItem(selectedItem.id)
                      setSelectedItemId(null)
                    }}
                    title="删除家具 (Delete)"
                    className="rounded border border-[#E6C5C5] bg-white p-1.5 text-[#A83838] hover:bg-[#FDF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Parametric Dimensions */}
              <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2.5">
                <div className="text-[11px] font-medium text-[#524C44]">参数化尺寸（cm）</div>
                {(
                  [
                    {
                      key: 'width' as const,
                      label: '宽度 W',
                      min: catalogDef?.constraints.minWidth ?? 20,
                      max: catalogDef?.constraints.maxWidth ?? 400,
                    },
                    {
                      key: 'depth' as const,
                      label: '进深 D',
                      min: catalogDef?.constraints.minDepth ?? 15,
                      max: catalogDef?.constraints.maxDepth ?? 300,
                    },
                    {
                      key: 'height' as const,
                      label: '高度 H',
                      min: catalogDef?.constraints.minHeight ?? 1,
                      max: catalogDef?.constraints.maxHeight ?? 260,
                    },
                  ] as const
                ).map((axis) => (
                  <div key={axis.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#787066]">{axis.label}</span>
                      <span className="font-mono text-[#2A2723]">
                        {Math.round(selectedItem.dimensions[axis.key])} cm
                      </span>
                    </div>
                    <input
                      type="range"
                      disabled={selectedItem.locked}
                      min={axis.min}
                      max={axis.max}
                      step={1}
                      value={selectedItem.dimensions[axis.key]}
                      onChange={(e) =>
                        engine.modifyItem({
                          itemId: selectedItem.id,
                          dimensions: { [axis.key]: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[#3D7A68] cursor-pointer"
                    />
                  </div>
                ))}
              </div>

              {/* Transform & Rotation */}
              <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#524C44]">朝向与标高</span>
                  <button
                    type="button"
                    disabled={selectedItem.locked}
                    onClick={() =>
                      engine.modifyItem({
                        itemId: selectedItem.id,
                        rotationDeg: (selectedItem.transform.rotationDeg + 90) % 360,
                      })
                    }
                    className="flex items-center gap-1 rounded border border-[#DCD4C4] px-2 py-0.5 text-[11px] text-[#3D7A68] hover:bg-[#EDF6F2]"
                  >
                    <RotateCw className="h-3 w-3" />
                    +90°
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#837B70]">X (cm)</span>
                    <input
                      type="number"
                      disabled={selectedItem.locked}
                      value={Math.round(selectedItem.transform.x)}
                      onChange={(e) =>
                        engine.modifyItem({ itemId: selectedItem.id, x: Number(e.target.value) })
                      }
                      className="w-full rounded border border-[#DFD7C8] px-1.5 py-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#837B70]">Y (cm)</span>
                    <input
                      type="number"
                      disabled={selectedItem.locked}
                      value={Math.round(selectedItem.transform.y)}
                      onChange={(e) =>
                        engine.modifyItem({ itemId: selectedItem.id, y: Number(e.target.value) })
                      }
                      className="w-full rounded border border-[#DFD7C8] px-1.5 py-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#837B70]">离地 Z</span>
                    <input
                      type="number"
                      disabled={selectedItem.locked}
                      value={Math.round(selectedItem.transform.z)}
                      onChange={(e) =>
                        engine.modifyItem({ itemId: selectedItem.id, z: Number(e.target.value) })
                      }
                      className="w-full rounded border border-[#DFD7C8] px-1.5 py-1 font-mono"
                    />
                  </label>
                </div>
              </div>

              {/* Color Slots */}
              <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
                <div className="text-[11px] font-medium text-[#524C44]">淡彩主色槽位</div>
                <div className="flex flex-wrap gap-1.5">
                  {ITEM_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={selectedItem.locked}
                      onClick={() =>
                        engine.modifyItem({
                          itemId: selectedItem.id,
                          colors: { primary: hex },
                        })
                      }
                      className={`h-6 w-6 rounded border transition ${
                        selectedItem.colors.primary === hex
                          ? 'border-[#3D7A68] ring-2 ring-[#3D7A68]/30 scale-105'
                          : 'border-[#C9C1B2]'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {catalogDef?.aiHint && (
                <div className="rounded-md bg-[#F4EFE6] p-2 text-[11px] text-[#6B645A]">
                  <span className="font-medium text-[#4A443C]">摆放建议：</span>
                  {catalogDef.aiHint}
                </div>
              )}
            </div>
          ))}

        {/* Tab 2: Built-in AI */}
        {rightTab === 'ai' && (
          <div className="space-y-3">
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
                disabled={aiBusy}
                onClick={() => void handleSendPrompt()}
                className="w-full flex items-center justify-center gap-1.5 rounded-md bg-[#2E2B26] py-1.5 text-xs font-medium text-white hover:bg-[#3F3B34] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {aiBusy ? 'AI 正在调用空间工具...' : '发送语义指令'}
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
        )}

        {/* Tab 3: External MCP Local Bridge */}
        {rightTab === 'mcp' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#E2DACB] bg-white p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#2A2723]">本地 MCP 实时画布桥接</span>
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
                    ? '已连接'
                    : bridgeStatus === 'connecting'
                      ? '连接中...'
                      : bridgeStatus === 'error'
                        ? '连接失败'
                        : '未连接'}
                </span>
              </div>

              <p className="text-[11px] text-[#7D756A] leading-relaxed">
                在终端运行 <code className="rounded bg-[#F2EDE3] px-1">pnpm dev:mcp</code>{' '}
                后，将控制台打印的带 <code className="rounded bg-[#F2EDE3] px-1">token</code>{' '}
                地址粘贴到下方，即可实时观看外部 Agent 在当前白描画布上自动装修。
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
                  断开桥接
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => connectBridge()}
                  className="w-full rounded-md bg-[#3D7A68] py-1.5 text-xs font-medium text-white hover:bg-[#326757]"
                >
                  连接本地 MCP Bridge
                </button>
              )}
            </div>

            <div className="rounded-lg border border-[#E2DACB] bg-white p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#2A2723]">外部客户端配置示例</span>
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
                  {copiedMcp ? '已复制' : '复制'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded bg-[#F5F1E9] p-2 font-mono text-[10px] text-[#454038] leading-relaxed">
                {mcpSnippet}
              </pre>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
