import { createBlankRoomDoc } from '@traceroom/core'
import { OpeningSchema } from '@traceroom/schema'
import { expect, it } from 'vitest'
import { openingMeasurements } from '../../src/features/measurements/opening-measurements.js'
import { i18n } from '../../src/i18n/index.js'

it('keeps labels on the same screen side when a wall is reversed', async () => {
  await i18n.changeLanguage('en')
  const doc = createBlankRoomDoc()
  const wall = doc.floorplan.walls[0]
  if (!wall) throw new Error('Empty room')
  doc.floorplan.corners = [
    { id: wall.startId, x: 0, y: 0 },
    { id: wall.endId, x: 500, y: 0 },
  ]
  const op = OpeningSchema.parse({
    id: 'op',
    catalogId: 'door_single',
    wallId: wall.id,
    placementType: 'in_wall_floor',
    offsetCm: 100,
    width: 80,
    height: 210,
  })
  const before = openingMeasurements(doc, op, 'mm')
  expect(before).toMatchObject({ start: 'Left', end: 'Right' })
  expect(before?.label).toContain('600')
  expect(before?.label).toContain('3600 mm')
  const reversed = { ...wall, startId: wall.endId, endId: wall.startId }
  doc.floorplan.walls = [reversed]
  expect(openingMeasurements(doc, { ...op, offsetCm: 400 }, 'mm')).toEqual({
    ...before,
    start: 'Right',
    end: 'Left',
  })
})
