import { expect, it } from 'vitest'
import { parseSceneDocument } from '../../src/index.js'
const legacy = {
  meta: { id: 'project', title: 'Draft' },
  floorplan: { corners: [], walls: [], rooms: [] },
}
it('keeps scene ids and fills missing settings in older documents', () => {
  expect(parseSceneDocument(legacy)).toMatchObject({
    meta: { id: 'project', unit: 'cm', theme: 'paper_oak', sketchyMode: false },
    items: [],
    openings: [],
  })
})
it('does not accept corrupt dimensions or unknown schema versions', () => {
  expect(() =>
    parseSceneDocument({ ...legacy, meta: { ...legacy.meta, defaultWallHeight: -1 } }),
  ).toThrow()
  expect(() => parseSceneDocument({ ...legacy, schemaVersion: '99' })).toThrow()
})
