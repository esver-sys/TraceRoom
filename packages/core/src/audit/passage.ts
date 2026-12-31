import type { RoomMeta, SceneDocument, SceneItem, ValidationIssue } from '@traceroom/schema'
import {
  type WallGeometry,
  getRoomPolygon,
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
  isWallDivider,
} from '../floorplan/topology/queries.js'
import {
  EPSILON,
  type Vec2,
  degToRad,
  getOrientedBoxCorners,
  pointInPolygon,
  pointToSegmentDistance,
  polygonBounds,
  quantize,
} from '../geometry/math.js'

const PASSAGE_CM = 60
const RADIUS = PASSAGE_CM / 2
const AXIS_LIMIT = 120

// Sample the entire room even when its span exceeds the regular grid budget.
// Include tangent positions so a 60 cm aisle between parallel edges can be just one point wide.
function axisSamples(min: number, span: number, edges: number[]) {
  const count = Math.min(AXIS_LIMIT, Math.max(1, Math.ceil(span / 10)))
  const samples = Array.from({ length: count }, (_, i) => min + ((i + 0.5) * span) / count)
  const regular = new Set(samples)
  const points = new Set(samples)
  // Bound both axes even when hundreds of items have distinct, non-grid-aligned coordinates.
  const candidates = [...new Set(edges.filter((edge) => edge >= min && edge <= min + span))].sort(
    (a, b) => a - b,
  )
  const stride = Math.max(1, candidates.length / AXIS_LIMIT)
  for (let i = 0; i < candidates.length; i += stride) {
    const edge = candidates[Math.floor(i)]
    if (edge !== undefined) points.add(edge)
  }
  return { values: [...points].sort((a, b) => a - b), regular }
}

function obstacle(item: SceneItem) {
  const {
    transform,
    dimensions: { width, depth },
  } = item
  const angle = degToRad(transform.rotationDeg)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const bounds = polygonBounds(
    getOrientedBoxCorners(transform, width, depth, transform.rotationDeg),
  )
  return {
    item,
    bounds,
    distanceSquared(pt: Vec2) {
      const dx = pt.x - transform.x
      const dy = pt.y - transform.y
      const x = Math.max(0, Math.abs(dx * cos + dy * sin) - width / 2)
      const y = Math.max(0, Math.abs(dy * cos - dx * sin) - depth / 2)
      return x * x + y * y
    },
  }
}

// A cross-section is conclusive only if even its widest gap is too narrow. Measure the
// actual edges, not the number of grid cells. Avoid using bounding boxes for angled objects.
function measureBottleneck(
  walls: WallGeometry[],
  obstacles: ReturnType<typeof obstacle>[],
  xValues: number[],
  yValues: number[],
  walkable: { minX: number; maxX: number; minY: number; maxY: number },
) {
  if (
    walls.length !== 4 ||
    walls.some(({ start, end }) => start.x !== end.x && start.y !== end.y) ||
    obstacles.some(({ item }) => item.transform.rotationDeg % 90 !== 0)
  )
    return
  let best: { gap: number; items: SceneItem[]; start: Vec2; end: Vec2 } | undefined
  for (const horizontal of [true, false]) {
    const axis = horizontal ? 'x' : 'y'
    const min = horizontal ? 'minX' : 'minY'
    const max = horizontal ? 'maxX' : 'maxY'
    const acrossMin = horizontal ? 'minY' : 'minX'
    const acrossMax = horizontal ? 'maxY' : 'maxX'
    const [left, right] = walls
      .filter(({ start, end }) => start[axis] === end[axis])
      .sort((a, b) => a.start[axis] - b.start[axis])
    if (!left || !right) continue
    const start = left.start[axis] + left.wall.thickness / 2
    const end = right.start[axis] - right.wall.thickness / 2
    const sorted = [...obstacles].sort((a, b) => a.bounds[min] - b.bounds[min])
    for (const cross of horizontal ? yValues : xValues) {
      if (cross <= walkable[acrossMin] || cross >= walkable[acrossMax]) continue
      let edge = start
      let previous: SceneItem | undefined
      let gap = 0
      let from = start
      let items: SceneItem[] = []
      for (const { item, bounds } of sorted) {
        if (cross <= bounds[acrossMin] || cross >= bounds[acrossMax] || bounds[max] <= edge)
          continue
        if (bounds[min] >= end) break
        if (bounds[min] - edge > gap) {
          gap = bounds[min] - edge
          from = edge
          items = previous ? [previous, item] : [item]
        }
        edge = bounds[max]
        previous = item
      }
      if (previous && end - edge > gap) {
        gap = end - edge
        from = edge
        items = [previous]
      }
      if (items.length && gap + EPSILON < (best?.gap ?? PASSAGE_CM)) {
        const point = (along: number) =>
          horizontal ? { x: along, y: cross } : { x: cross, y: along }
        best = { gap, items, start: point(from), end: point(from + gap) }
      }
    }
  }
  return best
}

function countRegions(grid: Uint8Array, cols: number, entrances: Set<number>) {
  let regions = 0
  for (const [index, value] of grid.entries()) {
    if (!value) continue
    let size = 0
    let hasEntrance = false
    const queue = [index]
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i]
      if (cell === undefined || !grid[cell]) continue
      if (grid[cell] === 2) size++
      if (entrances.has(cell)) hasEntrance = true
      grid[cell] = 0
      const column = cell % cols
      if (column > 0) queue.push(cell - 1)
      if (column < cols - 1) queue.push(cell + 1)
      if (cell >= cols) queue.push(cell - cols)
      if (cell + cols < grid.length) queue.push(cell + cols)
    }
    // Retain even a tiny landing at a door. Other slivers next to furniture can be ignored.
    if (hasEntrance || size >= 6) regions++
  }
  return regions
}

export function checkPassage(
  doc: SceneDocument,
  room: RoomMeta,
  solids: SceneItem[],
): ValidationIssue | undefined {
  const poly = getRoomPolygon(doc, room)
  if (poly.length < 3) return
  const bounds = polygonBounds(poly)
  const walls = getRoomWalls(doc, room).flatMap((wall) => {
    const geom = getWallGeometry(doc, wall.id)
    return geom ? [geom] : []
  })
  const solidWalls = walls.filter(({ wall }) => !isWallDivider(wall))
  const obstacles = solids.map(obstacle)
  const xs: number[] = []
  const ys: number[] = []
  for (const { bounds: box } of obstacles) {
    xs.push(box.minX - RADIUS, box.maxX + RADIUS)
    ys.push(box.minY - RADIUS, box.maxY + RADIUS)
  }
  for (const { start, end, wall } of solidWalls) {
    const offset = wall.thickness / 2 + RADIUS
    if (start.x === end.x) xs.push(start.x - offset, start.x + offset)
    if (start.y === end.y) ys.push(start.y - offset, start.y + offset)
  }
  // A sliding door or archway can be inaccessible without splitting the remaining floor into two regions.
  const doors = doc.openings.flatMap((op) => {
    if (op.placementType !== 'in_wall_floor') return []
    if (!solidWalls.some(({ wall }) => wall.id === op.wallId)) return []
    const side = getWallRoomSide(doc, op.wallId, room.id)
    if (!side) return []
    const { geom, inwardNormal } = side
    const inset = geom.wall.thickness / 2 + RADIUS
    const x = geom.start.x + geom.tangent.x * op.offsetCm + inwardNormal.x * inset
    const y = geom.start.y + geom.tangent.y * op.offsetCm + inwardNormal.y * inset
    const half = Math.max(0, op.width / 2 - RADIUS)
    xs.push(x, x - half * geom.tangent.x, x + half * geom.tangent.x)
    ys.push(y, y - half * geom.tangent.y, y + half * geom.tangent.y)
    return [{ op, x, y, half, inwardNormal }]
  })
  const xAxis = axisSamples(bounds.minX, bounds.width, xs)
  const yAxis = axisSamples(bounds.minY, bounds.depth, ys)
  const cols = xAxis.values.length
  const grid = new Uint8Array(cols * yAxis.values.length)
  let area = 0
  let empty = 0
  const walkable = {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  }
  for (const [row, y] of yAxis.values.entries()) {
    const nearby = obstacles.filter(
      ({ bounds: box }) => y >= box.minY - RADIUS && y <= box.maxY + RADIUS,
    )
    for (const [col, x] of xAxis.values.entries()) {
      const point = { x, y }
      if (!pointInPolygon(point, poly, 0)) continue
      let clearance = Number.POSITIVE_INFINITY
      for (const { start, end, wall } of solidWalls) {
        clearance = Math.min(
          clearance,
          pointToSegmentDistance(point, start, end).distance - wall.thickness / 2,
        )
      }
      if (clearance < 0) continue
      let nearest = Number.POSITIVE_INFINITY
      for (const item of nearby) {
        if (x < item.bounds.minX - RADIUS || x > item.bounds.maxX + RADIUS) continue
        nearest = Math.min(nearest, item.distanceSquared(point))
        if (nearest === 0) break
      }
      // Extra samples establish connectivity but must not bias area estimates.
      const regular = xAxis.regular.has(x) && yAxis.regular.has(y)
      if (regular) {
        area++
        if (nearest > 0) empty++
      }
      if (clearance + EPSILON < RADIUS || nearest + EPSILON < RADIUS ** 2) continue
      grid[row * cols + col] = regular ? 2 : 1
      walkable.minX = Math.min(walkable.minX, x)
      walkable.maxX = Math.max(walkable.maxX, x)
      walkable.minY = Math.min(walkable.minY, y)
      walkable.maxY = Math.max(walkable.maxY, y)
    }
  }

  const entrances = new Set<number>()
  for (const door of doors) {
    const { op, half, inwardNormal } = door
    const blockers = new Set<string>()
    let tested = false
    let accessible = false
    for (const [row, y] of yAxis.values.entries()) {
      const dy = y - door.y
      if (Math.abs(dy) > half + EPSILON) continue
      for (const [col, x] of xAxis.values.entries()) {
        const dx = x - door.x
        if (Math.abs(dx * inwardNormal.x + dy * inwardNormal.y) > EPSILON) continue
        if (Math.hypot(dx, dy) > half + EPSILON) continue
        tested = true
        const index = row * cols + col
        if (grid[index]) {
          entrances.add(index)
          accessible = true
        } else {
          for (const obstacle of obstacles) {
            if (obstacle.distanceSquared({ x, y }) + EPSILON < RADIUS ** 2)
              blockers.add(obstacle.item.id)
          }
        }
      }
    }
    if (op.width < PASSAGE_CM || (tested && !accessible)) {
      return {
        code: 'WARN_PASSAGE_NARROW',
        severity: 'warning',
        message: `房间「${room.name}」门口（${op.id}）通道不足 ${PASSAGE_CM} cm`,
        suggestion: '请检查门洞宽度和门内侧的家具位置',
        roomId: room.id,
        openingId: op.id,
        itemIds: [...blockers],
      }
    }
  }

  const regions = countRegions(grid, cols, entrances)
  const canStand = walkable.minX <= walkable.maxX
  const ratio = area > 0 ? empty / area : 0
  const narrow = !canStand || regions > 1
  if (!narrow && (solids.length < 2 || ratio >= 0.25)) return
  const bottleneck =
    regions > 1 && solidWalls.length === walls.length
      ? measureBottleneck(solidWalls, obstacles, xAxis.values, yAxis.values, walkable)
      : undefined
  if (bottleneck) {
    const names = bottleneck.items.map((item) => `「${item.name}」(${item.id})`)
    if (names.length === 1) names.push('墙面')
    return {
      code: 'WARN_PASSAGE_NARROW',
      severity: 'warning',
      message: `房间「${room.name}」通道不足 ${PASSAGE_CM} cm，${names.join('与')}之间净距 ${quantize(bottleneck.gap)} cm`,
      suggestion: `请将通道拓宽至少 ${quantize(PASSAGE_CM - bottleneck.gap)} cm，或留出其他通路`,
      roomId: room.id,
      itemIds: bottleneck.items.map((item) => item.id),
      passage: {
        start: bottleneck.start,
        end: bottleneck.end,
        gapCm: quantize(bottleneck.gap),
        requiredCm: PASSAGE_CM,
      },
    }
  }
  return {
    code: 'WARN_PASSAGE_NARROW',
    severity: 'warning',
    message: narrow
      ? `房间「${room.name}」${canStand ? '部分区域之间的通道不足' : '可通行净宽不足'} ${PASSAGE_CM} cm`
      : `房间「${room.name}」有效通行留白偏低（仅 ${quantize(ratio * 100, 1)}%），动线可能过于拥挤`,
    suggestion: `请调整家具位置或尺寸，确保主要动线保持至少 ${PASSAGE_CM} cm 通行宽度`,
    roomId: room.id,
    itemIds: solids.map((i) => i.id),
  }
}
