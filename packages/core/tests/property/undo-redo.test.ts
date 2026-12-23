import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { TraceRoomEngine, createBlankRoomDoc } from '../../src/index.js'

describe('Undo and redo', () => {
  it('property test: arbitrary command sequences are byte-reversible via undo/redo', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            x: fc.integer({ min: 80, max: 420 }),
            y: fc.integer({ min: 80, max: 320 }),
            rot: fc.constantFrom(0, 90, 180, 270),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        (steps) => {
          const engine = new TraceRoomEngine(createBlankRoomDoc())
          const before = engine.getDocument()

          for (const s of steps) {
            engine.placeAtPosition({
              catalogId: 'armchair',
              x: s.x,
              y: s.y,
              rotationDeg: s.rot,
            })
          }
          const after = engine.getDocument()
          expect(after.items.length).toBe(steps.length)

          for (let i = 0; i < steps.length; i++) {
            expect(engine.undo()).toBe(true)
          }
          expect(engine.getDocument()).toEqual(before)

          for (let i = 0; i < steps.length; i++) {
            expect(engine.redo()).toBe(true)
          }
          expect(engine.getDocument()).toEqual(after)
        },
      ),
      { numRuns: 25 },
    )
  })
})
