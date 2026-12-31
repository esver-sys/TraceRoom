import { expect, it } from 'vitest'
import { semanticTools } from '../../src/index.js'

it('keeps the original defaults and accepts room style fields', () => {
  const room = semanticTools.create_rect_room.input
  const base = { name: 'Office', widthCm: 120, depthCm: 2000 }
  expect(room.parse(base)).toMatchObject({ x: 0, y: 0, role: 'living_room', clearExisting: false })
  const styled = { ...base, role: 'study', floorColor: '#eee', floorPattern: 'tile' }
  expect(room.parse(styled)).toMatchObject(styled)
  expect(room.safeParse({ ...base, widthCm: 119 }).success).toBe(false)
  expect(room.safeParse({ ...base, depthCm: 2001 }).success).toBe(false)
})
it('enforces cross-field validation in addition to the advertised shape', () => {
  const args = { wallId: 'w1', lengthCm: 300, shiftCm: 20 }
  expect(semanticTools.modify_wall.input.safeParse(args).success).toBe(true)
  expect(semanticTools.modify_wall.validate.safeParse(args).success).toBe(false)
})
it('rejects invalid catalog filters', () => {
  for (const args of [{ category: 'other' }, { maxWidth: -1 }, { maxDepth: 0 }])
    expect(semanticTools.list_catalog.input.safeParse(args).success).toBe(false)
})
