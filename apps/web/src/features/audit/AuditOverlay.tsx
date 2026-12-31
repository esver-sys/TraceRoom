import {
  type RepairResult,
  type Vec2,
  dist,
  findRoomContainingPoint,
  formatLength,
  getDoorSwingPolygons,
  getOrientedBoxCorners,
  getRoomPolygon,
  getWallGeometry,
  issueKey,
  itemFootprint,
  radToDeg,
  validateLayout,
} from '@traceroom/core'
import type { AuditFrame, TraceRoomViewport } from '@traceroom/renderer'
import type { SceneDocument, ValidationIssue } from '@traceroom/schema'
import { X } from 'lucide-react'
import { type RefObject, useEffect, useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { itemName } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'

interface Props {
  viewport: RefObject<TraceRoomViewport | null>
  frame: AuditFrame | null
  audit: { issue: ValidationIssue; repair?: RepairResult }
  doc: SceneDocument
}

function shapes(doc: SceneDocument, issue: ValidationIssue) {
  const boxes = issue.itemIds.flatMap((id) => {
    const item = doc.items.find((i) => i.id === id)
    return item ? [itemFootprint(item)] : []
  })
  const zones: Vec2[][] = []
  const opening = doc.openings.find((op) => op.id === issue.openingId)
  if (issue.code === 'ERR_OVERLAP' && boxes[1]) zones.push(boxes[1])
  if (issue.clearance) zones.push(issue.clearance.zone)
  if (opening) {
    const wall = getWallGeometry(doc, opening.wallId)
    if (issue.code === 'ERR_DOOR_BLOCKED') zones.push(...getDoorSwingPolygons(doc, opening))
    else if (wall) {
      const { start, tangent } = wall
      const center = {
        x: start.x + tangent.x * opening.offsetCm,
        y: start.y + tangent.y * opening.offsetCm,
      }
      zones.push(
        getOrientedBoxCorners(
          center,
          opening.width,
          wall.wall.thickness,
          radToDeg(Math.atan2(tangent.y, tangent.x)),
        ),
      )
    }
  }
  // A sampled warning without a measured bottleneck belongs to the whole room.
  if (issue.code === 'WARN_PASSAGE_NARROW' && !opening && !issue.passage) {
    const room = doc.floorplan.rooms.find((r) => r.id === issue.roomId)
    if (room) zones.push(getRoomPolygon(doc, room))
  }
  const points = issue.passage
    ? [issue.passage.start, issue.passage.end]
    : [...boxes.flat(), ...zones.flat()]
  return { boxes, zones, points }
}

const points = (polygon: Vec2[]) => polygon.map((p) => `${p.x},${p.y}`).join(' ')

export function AuditOverlay({ viewport, frame, audit, doc }: Props) {
  const { t } = useTranslation()
  const inspect = useStudioStore((s) => s.inspectIssue)
  const accept = useStudioStore((s) => s.acceptRepair)
  const clipId = useId()
  const arrowId = useId()
  const { issue, repair } = audit
  const move = repair && 'move' in repair ? repair.move : null
  const item = move && doc.items.find((i) => i.id === move.itemId)
  const initial = useMemo(() => shapes(doc, issue), [doc, issue])
  useEffect(() => {
    const vp = viewport.current
    const target = item && move ? [...initial.points, ...itemFootprint(item, move)] : initial.points
    vp?.focusAudit(target)
    return () => vp?.focusAudit(null)
  }, [viewport, initial, item, move])

  if (!frame) return null
  const { origin, scale, previews } = frame
  const dragging = previews.some((p) => issue.itemIds.includes(p.id))
  let current: ValidationIssue | undefined = issue
  let layout = initial
  if (dragging) {
    const live = {
      ...doc,
      items: doc.items.map((original) => {
        const preview = previews.find((p) => p.id === original.id)
        if (!preview) return original
        const room = findRoomContainingPoint(doc, preview.transform)
        return { ...preview, roomId: room?.id ?? original.roomId }
      }),
    }
    // Avoid sampling every room's walking grid on each pointer move.
    const passage = issue.code === 'WARN_PASSAGE_NARROW'
    const issues = validateLayout(live, passage ? issue.roomId : undefined, {
      skipPassage: !passage,
    })
    current = issues.find((i) =>
      passage ? i.code === issue.code : issueKey(i) === issueKey(issue),
    )
    // A cabinet clearance warning disappears when the two solids actually collide.
    current ??= issues.find(
      (i) => i.severity === 'error' && previews.some((p) => i.itemIds.includes(p.id)),
    )
    layout = shapes(live, current ?? issue)
  }
  const { boxes, zones } = layout
  const color = !current ? '#246c55' : current.severity === 'error' ? '#ba3d32' : '#a05b09'
  const { unit } = doc.meta
  const gap = current?.passage
  const label =
    gap &&
    t('audit.gap', {
      gap: formatLength(gap.gapCm, unit),
      missing: formatLength(gap.requiredCm - gap.gapCm, unit),
    })
  const preview = item && move && !dragging
  const overlap =
    current?.code === 'ERR_OVERLAP' || current?.code === 'ERR_DOOR_BLOCKED' || !!current?.clearance
  return (
    <>
      <svg
        role="img"
        aria-label={t('audit.overlay')}
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <title>{t(`audit.${issue.code}`)}</title>
        <g
          transform={`translate(${origin.x} ${origin.y}) scale(${scale})`}
          stroke={color}
          strokeWidth={2 / scale}
          fill={color}
        >
          {boxes.map((box, index) => (
            <polygon
              key={(current ?? issue).itemIds[index]}
              points={points(box)}
              fillOpacity={current?.code === 'ERR_OUT_OF_BOUNDS' ? 0.32 : 0.09}
            />
          ))}
          {current &&
            zones.map((zone) => (
              <polygon
                key={points(zone)}
                points={points(zone)}
                strokeDasharray={`${6 / scale} ${3 / scale}`}
                fillOpacity={0.14}
              />
            ))}
          {current && overlap && boxes[0] && (
            <>
              <clipPath id={clipId}>
                <polygon points={points(boxes[0])} />
              </clipPath>
              <g clipPath={`url(#${clipId})`}>
                {zones.map((zone) => (
                  <polygon key={points(zone)} points={points(zone)} fillOpacity={0.52} />
                ))}
              </g>
            </>
          )}
          {gap && (
            <line
              x1={gap.start.x}
              y1={gap.start.y}
              x2={gap.end.x}
              y2={gap.end.y}
              strokeWidth={4 / scale}
            />
          )}
          {preview && (
            <g stroke="#11694f" fill="#20a578">
              <marker id={arrowId} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                <path d="M0 0L6 3L0 6Z" fill="#11694f" stroke="none" />
              </marker>
              <polygon
                points={points(itemFootprint(item, move))}
                fillOpacity={0.29}
                strokeDasharray={`${7 / scale} ${3 / scale}`}
              />
              <line
                x1={item.transform.x}
                y1={item.transform.y}
                x2={move.x}
                y2={move.y}
                markerEnd={`url(#${arrowId})`}
                strokeWidth={2.5 / scale}
              />
            </g>
          )}
        </g>
        {gap && (
          <text
            x={origin.x + (scale * (gap.start.x + gap.end.x)) / 2}
            y={origin.y + (scale * (gap.start.y + gap.end.y)) / 2 - 10}
            fill={color}
            textAnchor="middle"
            stroke="#fffaf2"
            strokeWidth={4}
            paintOrder="stroke"
            fontSize={13}
            fontWeight={600}
          >
            {label}
          </text>
        )}
      </svg>
      <div className="absolute top-4 left-1/2 z-10 flex w-max max-w-[85%] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-lg border border-[#D8D0C0] bg-[#FFFEFA]/95 px-3 py-2 text-xs shadow-sm">
        <output className="font-medium" style={{ color: preview ? '#11694f' : color }}>
          {dragging
            ? t(current ? 'audit.conflict' : 'audit.resolved')
            : preview
              ? t('audit.move', {
                  name: itemName(item),
                  distance: formatLength(dist(item.transform, move), unit),
                })
              : issue.clearance
                ? t('audit.clearance', { size: formatLength(issue.clearance.requiredCm, unit) })
                : t(`audit.${issue.code}`)}
        </output>
        {preview && (
          <>
            <button
              type="button"
              className="rounded bg-[#2F6F5B] px-3 py-1.5 text-white hover:bg-[#20523f]"
              onClick={accept}
            >
              {t('audit.accept')}
            </button>
            <button
              type="button"
              className="rounded px-2 py-1.5 hover:bg-[#EFEAE0]"
              onClick={() => inspect(issue)}
            >
              {t('audit.cancel')}
            </button>
          </>
        )}
        <button
          type="button"
          title={t('audit.close')}
          aria-label={t('audit.close')}
          className="rounded p-1 hover:bg-[#EFEAE0]"
          onClick={() => inspect(null)}
        >
          <X size={14} />
        </button>
      </div>
    </>
  )
}
