import { getCatalogItem } from '@traceroom/catalog'
import {
  type AddOpeningInput,
  AddOpeningInputSchema,
  type ModifyOpeningInput,
  ModifyOpeningInputSchema,
  type Opening,
  type SceneDocument,
} from '@traceroom/schema'
import { createOpeningDraft, resolveOpening } from '../../floorplan/openings.js'
import { type CommandResult, nextShortId } from '../command.js'

export function addOpening(doc: SceneDocument, rawInput: AddOpeningInput): CommandResult<Opening> {
  const input = AddOpeningInputSchema.parse(rawInput)
  const draft = createOpeningDraft(input)
  const { opening, error } = resolveOpening(doc, draft, true)
  if (error) throw new Error(error)
  opening.id = nextShortId(
    'op',
    doc.openings.map((o) => o.id),
  )
  const next = structuredClone(doc)
  next.openings.push(opening)
  return {
    next,
    label: `添加${getCatalogItem(opening.catalogId)?.name}`,
    value: structuredClone(opening),
  }
}

export function modifyOpening(
  doc: SceneDocument,
  rawInput: ModifyOpeningInput,
): CommandResult<Opening> {
  const input = ModifyOpeningInputSchema.parse(rawInput)
  const index = doc.openings.findIndex((op) => op.id === input.openingId)
  const current = doc.openings[index]
  if (!current) throw new Error(`未找到门窗 ${input.openingId}`)
  const { opening, error } = resolveOpening(
    doc,
    {
      ...current,
      offsetCm: input.offsetCm ?? current.offsetCm,
      width: input.width ?? current.width,
      height: input.height ?? current.height,
      sillHeight: input.sillHeight ?? current.sillHeight,
      bayDepthCm: input.bayDepthCm ?? current.bayDepthCm,
      swing: input.swing ?? current.swing,
    },
    false,
  )
  if (error) throw new Error(error)
  if (
    current.offsetCm === opening.offsetCm &&
    current.width === opening.width &&
    current.height === opening.height &&
    current.sillHeight === opening.sillHeight &&
    current.bayDepthCm === opening.bayDepthCm &&
    current.swing?.side === opening.swing?.side &&
    current.swing?.hinge === opening.swing?.hinge
  )
    return { value: structuredClone(current) }
  const next = structuredClone(doc)
  next.openings[index] = opening
  return { next, label: '编辑门窗', value: structuredClone(opening) }
}

export function removeOpening(doc: SceneDocument, openingId: string): CommandResult<boolean> {
  const next = structuredClone(doc)
  const before = next.openings.length
  next.openings = next.openings.filter((o) => o.id !== openingId)
  if (next.openings.length === before) return { value: false }
  return { next, label: '移除门窗', value: true }
}
