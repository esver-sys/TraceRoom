import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  cmToUnit,
  createBlankRoomDoc,
  createEmptyDocument,
  createStarterStudioDoc,
  createStarterTemplateDoc,
  exportBomToCsv,
  exportBomToMarkdown,
  exportSceneToSvg,
  formatDimensionsTriple,
  formatLength,
  formatLengthValue,
  getUnitStep,
  unitToCm,
} from '../../src/index.js'

describe('Unit conversions and engine unit switching', () => {
  it('converts lengths and steps accurately between internal cm and mm/cm/m', () => {
    expect(cmToUnit(156.3, 'cm')).toBe(156.3)
    expect(cmToUnit(156.3, 'mm')).toBe(1563)
    expect(cmToUnit(156.3, 'm')).toBe(1.563)

    expect(unitToCm(1563, 'mm')).toBe(156.3)
    expect(unitToCm(1.563, 'm')).toBe(156.3)
    expect(unitToCm(156.3, 'cm')).toBe(156.3)
    expect(Object.is(unitToCm(-0, 'mm'), 0)).toBe(true)

    expect(getUnitStep('mm', 0.1)).toBe(1)
    expect(getUnitStep('cm', 0.1)).toBe(0.1)
    expect(getUnitStep('m', 0.1)).toBe(0.001)

    expect(formatLength(482, 'cm')).toBe('482 cm')
    expect(formatLength(482, 'mm')).toBe('4820 mm')
    expect(formatLength(482, 'm')).toBe('4.82 m')
    expect(formatLength(200, 'm')).toBe('2.00 m')
    expect(formatLength(156.3, 'm')).toBe('1.563 m')
    expect(formatLengthValue(200, 'm', { trimMeters: true })).toBe('2')
    expect(formatDimensionsTriple({ width: 180, depth: 210, height: 96 }, 'mm')).toBe(
      '1800×2100×960 mm',
    )
  })

  it('switches document unit via TraceRoomEngine with undo/redo support and no-op deduplication', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    expect(engine.getDocument().meta.unit).toBe('cm')

    const rev0 = engine.getRevision()
    engine.setUnit('cm')
    expect(engine.getRevision()).toBe(rev0)
    expect(engine.canUndo()).toBe(false)

    engine.setUnit('mm')
    expect(engine.getDocument().meta.unit).toBe('mm')
    expect(engine.canUndo()).toBe(true)

    engine.setUnit('m')
    expect(engine.getDocument().meta.unit).toBe('m')

    expect(engine.undo()).toBe(true)
    expect(engine.getDocument().meta.unit).toBe('mm')
    expect(engine.undo()).toBe(true)
    expect(engine.getDocument().meta.unit).toBe('cm')
    expect(engine.redo()).toBe(true)
    expect(engine.getDocument().meta.unit).toBe('mm')
  })
})

describe('Architectural SVG blueprint and BOM exports', () => {
  it('renders parametric furniture parts and full blueprint annotations respecting active unit', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    engine.setUnit('mm')
    const svg = engine.toSvg({ preset: 'blueprint' })

    expect(svg).toContain('data-layer="dimensions"')
    expect(svg).toContain('data-layer="north-arrow"')
    expect(svg).toContain('data-layer="scale-bar"')
    expect(svg).toContain('data-layer="title-block"')
    expect(svg).toContain('单位：mm')
    expect(svg).toContain('9000 mm')
    expect(svg).toContain('5200 mm')
    expect(svg).toContain('data-catalog-id="bed_double"')
    expect(svg).toContain('<circle ')
    expect(svg).not.toContain('NaN')

    // Compact preset retains parametric furniture detail while omitting blueprint chrome
    const compact = engine.toSvg({ preset: 'compact' })
    expect(compact).toContain('data-catalog-id="bed_double"')
    expect(compact).not.toContain('data-layer="title-block"')
    expect(compact).not.toContain('data-layer="north-arrow"')
    expect(compact).not.toContain('data-layer="dimensions"')
  })

  it('handles empty documents and L-shaped plans with dividers and bay windows cleanly', () => {
    const emptySvg = exportSceneToSvg(createEmptyDocument('空方案'))
    expect(emptySvg.startsWith('<svg')).toBe(true)
    expect(emptySvg).not.toContain('NaN')
    expect(emptySvg).not.toContain('Infinity')

    const lPlan = createStarterTemplateDoc('open_l_plan')
    const svg = exportSceneToSvg(lPlan, { preset: 'blueprint', unit: 'm' })
    expect(svg).toContain('单位：m')
    expect(svg).toContain('stroke-dasharray="8 5"')
    expect(svg).not.toContain('NaN')
  })

  it('exports UTF-8 BOM Excel CSV and GFM Markdown BOM with rooms, openings and items', () => {
    const engine = new TraceRoomEngine(createStarterTemplateDoc('two_bedroom'))
    engine.setTitle('两居室, "样板"方案')
    engine.setUnit('mm')
    const doc = engine.getDocument()

    const csv = exportBomToCsv(doc)
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('"两居室, ""样板""方案"')
    expect(csv).toContain('[房间面积明细]')
    expect(csv).toContain('[门窗洞口明细]')
    expect(csv).toContain('[家具与构件采购清单 (BOM)]')
    expect(csv).toContain('宽度 (mm)')
    expect(csv).toContain('外挑飘窗')

    const md = exportBomToMarkdown(doc)
    expect(md).toContain('# 两居室, "样板"方案 — 装修算量与采购清单 (BOM)')
    expect(md).toContain('## 房间面积明细')
    expect(md).toContain('## 门窗洞口明细')
    expect(md).toContain('## 家具与构件清单')
    expect(md).toContain('长度单位**：mm')
    expect(md).toContain('window_bay')
  })

  it('toggles sketchy mode via TraceRoomEngine with undo/redo and deterministic SVG strokes', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    expect(engine.getDocument().meta.sketchyMode).toBe(false)
    expect(engine.toSvg()).not.toContain('data-sketchy="true"')

    engine.setSketchyMode(true)
    expect(engine.getDocument().meta.sketchyMode).toBe(true)
    const sketchySvgA = engine.toSvg()
    const sketchySvgB = engine.toSvg()
    expect(sketchySvgA).toContain('data-sketchy="true"')
    expect(sketchySvgA).toContain('<polyline ')
    expect(sketchySvgA).toBe(sketchySvgB)

    expect(engine.undo()).toBe(true)
    expect(engine.getDocument().meta.sketchyMode).toBe(false)
  })
})
