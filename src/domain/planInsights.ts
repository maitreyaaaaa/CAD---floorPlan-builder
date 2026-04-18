import {
  cadLayerGuide,
  formatFeet,
  getRoomSchedule,
  type Direction,
  type Floorplan,
  type PlanObject,
  type PlanObjectType,
  type RoomScheduleItem,
  type WallSegment,
} from './floorplan'

export type DrawingView = 'complete' | 'furniture' | 'electrical' | 'plumbing' | 'ceiling' | 'dimensions'

export type FeatureStatus = 'ready' | 'review'

export type FeatureSummary = {
  name: string
  status: FeatureStatus
  evidence: string
}

export type FeasibilityItem = {
  label: string
  requestedArea: number
  plannedArea: number
  status: FeatureStatus
}

export type FeasibilityReport = {
  status: FeatureStatus
  requestedArea: number
  plannedArea: number
  usableArea: number
  message: string
  items: FeasibilityItem[]
}

export type AdjacencyItem = {
  from: string
  to: string
  relation: 'touching' | 'near' | 'separate'
  reason: string
}

export type OpeningScheduleItem = {
  tag: string
  type: 'door' | 'window'
  label: string
  size: string
  side: Direction | 'interior'
  room: string
}

export type QuantityTakeoff = {
  grossArea: number
  scheduledArea: number
  wallLinearFeet: number
  exteriorWallLinearFeet: number
  doorCount: number
  windowCount: number
  roomCount: number
  fixtureCount: number
}

export type CadBlockDefinition = {
  name: string
  objectType: PlanObjectType
  layer: string
  purpose: string
}

export type LayerPreset = {
  name: string
  layers: string[]
  purpose: string
}

export type WallCleanupReport = {
  exteriorSegments: number
  interiorSegments: number
  openings: number
  repairedSide: Direction
  notes: string[]
}

export type BimSpace = {
  id: string
  name: string
  area: number
  boundaryWallIds: string[]
  openingTags: string[]
  containedObjectIds: string[]
  adjacentSpaceIds: string[]
}

export type ChangeHistoryItem = {
  id: string
  command: string
  result: string
}

export type PlanInsights = {
  features: FeatureSummary[]
  feasibility: FeasibilityReport
  adjacency: AdjacencyItem[]
  openings: OpeningScheduleItem[]
  takeoff: QuantityTakeoff
  blocks: CadBlockDefinition[]
  layerPresets: LayerPreset[]
  wallCleanup: WallCleanupReport
  spaces: BimSpace[]
  history: ChangeHistoryItem[]
}

export const drawingViews: { id: DrawingView; label: string; description: string }[] = [
  { id: 'complete', label: 'Complete', description: 'Clean architectural plan with walls, rooms, main furniture, fixtures, openings, and dimensions.' },
  { id: 'furniture', label: 'Furniture', description: 'Furniture, room tags, walls, doors, and windows.' },
  { id: 'electrical', label: 'Electrical', description: 'Sockets with room tags, walls, doors, and windows.' },
  { id: 'plumbing', label: 'Plumbing', description: 'Toilets, sinks, showers, counters, stove, room tags, and walls.' },
  { id: 'ceiling', label: 'Ceiling', description: 'Clean room layout for reflected ceiling planning.' },
  { id: 'dimensions', label: 'Dimensions', description: 'Walls, room tags, openings, and dimension lines.' },
]

const fixtureTypes = new Set<PlanObjectType>(['toilet', 'sink', 'shower', 'stove', 'counter', 'socket'])
const furnitureTypes = new Set<PlanObjectType>([
  'bed',
  'nightstand',
  'table',
  'chair',
  'sofa',
  'desk',
  'wardrobe',
  'stairs',
  'tv',
])
const plumbingTypes = new Set<PlanObjectType>(['toilet', 'sink', 'shower', 'stove', 'counter'])
const basePlanTypes = new Set<PlanObjectType>(['room', 'porch', 'door', 'window'])

export function buildPlanInsights(plan: Floorplan, iterationHistory: string[] = []): PlanInsights {
  const feasibility = buildFeasibilityReport(plan)
  const adjacency = buildAdjacency(plan)
  const openings = buildOpeningSchedule(plan)
  const takeoff = buildQuantityTakeoff(plan)
  const blocks = buildCadBlockDefinitions(plan)
  const layerPresets = buildLayerPresets()
  const wallCleanup = buildWallCleanupReport(plan)
  const spaces = buildBimSpaces(plan, openings, adjacency)
  const history = buildChangeHistory(iterationHistory, plan)

  return {
    features: [
      feature('Prompt feasibility checker', feasibility.status, feasibility.message),
      feature('Room adjacency planner', adjacency.length > 0 ? 'ready' : 'review', `${adjacency.length} room relationships checked`),
      feature('Door and window schedule', openings.length > 0 ? 'ready' : 'review', `${openings.length} tagged openings`),
      feature('Material and quantity takeoff', 'ready', `${Math.round(takeoff.wallLinearFeet)} linear feet of walls measured`),
      feature('CAD block library', blocks.length > 0 ? 'ready' : 'review', `${blocks.length} reusable symbol blocks mapped`),
      feature('Layer standard presets', 'ready', `${layerPresets.length} drawing presets available`),
      feature('Multiple drawing views', 'ready', `${drawingViews.length} view modes available`),
      feature('Smarter wall cleanup', 'ready', `${wallCleanup.openings} openings regenerate wall gaps`),
      feature('IFC-like space model', spaces.length > 0 ? 'ready' : 'review', `${spaces.length} spaces know boundaries and contents`),
      feature('Change history and compare', 'ready', `${history.length} tracked change entries`),
    ],
    feasibility,
    adjacency,
    openings,
    takeoff,
    blocks,
    layerPresets,
    wallCleanup,
    spaces,
    history,
  }
}

export function objectVisibleInView(object: PlanObject, view: DrawingView): boolean {
  if (view === 'complete') {
    return object.type !== 'socket'
  }

  if (view === 'furniture') {
    return basePlanTypes.has(object.type) || furnitureTypes.has(object.type)
  }

  if (view === 'electrical') {
    return basePlanTypes.has(object.type) || object.type === 'socket'
  }

  if (view === 'plumbing') {
    return basePlanTypes.has(object.type) || plumbingTypes.has(object.type)
  }

  if (view === 'ceiling') {
    return object.type === 'room' || object.type === 'porch' || object.type === 'door' || object.type === 'window'
  }

  return basePlanTypes.has(object.type)
}

export function dimensionsVisibleInView(view: DrawingView): boolean {
  return view === 'complete' || view === 'dimensions'
}

function feature(name: string, status: FeatureStatus, evidence: string): FeatureSummary {
  return { name, status, evidence }
}

function buildFeasibilityReport(plan: Floorplan): FeasibilityReport {
  const requested = requestedRoomsFromPrompt(plan.intent.prompt)
  const plannedRooms = getRoomSchedule(plan).filter((room) => room.id !== 'house')
  const requestedArea = requested.reduce((sum, room) => sum + room.requestedArea, 0)
  const plannedArea = plannedRooms.reduce((sum, room) => sum + room.area, 0)
  const usableArea = plan.intent.context.width * plan.intent.context.depth * 0.9
  const items = requested.map((item) => {
    const plannedAreaForItem = plannedAreaForRequestedItem(item.label, plannedRooms)
    const delta = Math.abs(plannedAreaForItem - item.requestedArea)
    return {
      label: item.label,
      requestedArea: item.requestedArea,
      plannedArea: plannedAreaForItem,
      status: (delta <= Math.max(24, item.requestedArea * 0.2) ? 'ready' : 'review') as FeatureStatus,
    }
  })
  const hasReviewItems = items.some((item) => item.status === 'review')
  const overPacked = requestedArea > usableArea
  const status = overPacked || hasReviewItems ? 'review' : 'ready'
  const message = overPacked
    ? `Prompt asks for about ${Math.round(requestedArea)} sq ft of rooms inside ${Math.round(usableArea)} sq ft usable area. Some sizes must change.`
    : `Prompt fits the usable area with ${Math.round(usableArea - requestedArea)} sq ft left for walls and circulation.`

  return {
    status,
    requestedArea,
    plannedArea,
    usableArea,
    message,
    items,
  }
}

function requestedRoomsFromPrompt(prompt: string): { label: string; requestedArea: number }[] {
  const text = prompt.toLowerCase()
  const matches = Array.from(
    text.matchAll(
      /(?:(one|two|three|four|five|\d+)\s+)?(\d+(?:\.\d+)?)\s*(?:by|x)\s*(\d+(?:\.\d+)?)\s*(?:foot|feet|ft|')?\s+([a-z ]{3,24}?)(?=,|\.| and | with |$)/g,
    ),
  )

  return matches.map((match, index) => {
    const count = wordCount(match[1] ?? '1')
    const width = Number(match[2])
    const depth = Number(match[3])
    const rawLabel = match[4].trim().replace(/\s+/g, ' ')
    const label = `${count > 1 ? `${count} ` : ''}${titleCase(rawLabel)}`
    return {
      label: label || `Requested space ${index + 1}`,
      requestedArea: width * depth * count,
    }
  })
}

function plannedAreaForRequestedItem(label: string, plannedRooms: RoomScheduleItem[]): number {
  const lower = label.toLowerCase()
  const roomMatches = plannedRooms.filter((room) => {
    const roomName = room.name.toLowerCase()
    return (
      (lower.includes('master') && roomName.includes('master')) ||
      (lower.includes('bedroom') && roomName.includes('bedroom')) ||
      (lower.includes('toilet') && roomName.includes('toilet')) ||
      (lower.includes('kitchen') && roomName.includes('kitchen')) ||
      (lower.includes('living') && roomName.includes('living')) ||
      (lower.includes('porch') && roomName.includes('porch')) ||
      (lower.includes('store') && roomName.includes('store'))
    )
  })

  if (roomMatches.length === 0) {
    return 0
  }

  if (lower.includes('master')) {
    return roomMatches.find((room) => room.name.toLowerCase().includes('master'))?.area ?? roomMatches[0].area
  }

  if (/^\d+\s/.test(lower)) {
    const count = Number(lower.match(/^(\d+)/)?.[1] ?? roomMatches.length)
    return roomMatches.slice(0, count).reduce((sum, room) => sum + room.area, 0)
  }

  return roomMatches[0].area
}

function buildAdjacency(plan: Floorplan): AdjacencyItem[] {
  const rooms = plan.objects.filter((object) => object.type === 'room' || object.type === 'porch')
  const relationships: AdjacencyItem[] = []

  rooms.forEach((room, index) => {
    rooms.slice(index + 1).forEach((candidate) => {
      if (room.id === 'house' || candidate.id === 'house') {
        return
      }

      const relation = roomRelation(room, candidate)
      if (relation !== 'separate') {
        relationships.push({
          from: room.label.replace(/\n/g, ' '),
          to: candidate.label.replace(/\n/g, ' '),
          relation,
          reason: relation === 'touching' ? 'Shared wall or boundary edge.' : 'Close enough for circulation or services.',
        })
      }
    })
  })

  return relationships
}

function buildOpeningSchedule(plan: Floorplan): OpeningScheduleItem[] {
  const rooms = plan.objects.filter((object) => (object.type === 'room' || object.type === 'porch') && object.id !== 'house')
  let doorIndex = 0
  let windowIndex = 0

  return plan.objects
    .filter((object) => object.type === 'door' || object.type === 'window')
    .map((opening) => {
      const type = opening.type as 'door' | 'window'
      const index = type === 'door' ? (doorIndex += 1) : (windowIndex += 1)
      return {
        tag: `${type === 'door' ? 'D' : 'W'}${index}`,
        type,
        label: opening.label,
        size: `${formatFeet(opening.width)} x ${formatFeet(opening.height)}`,
        side: opening.side ?? 'interior',
        room:
          opening.id === 'door-main'
            ? `Main entry (${opening.side ?? 'interior'})`
            : nearestRoom(opening, rooms)?.label.replace(/\n/g, ' ') ?? 'Unassigned',
      }
    })
}

function buildQuantityTakeoff(plan: Floorplan): QuantityTakeoff {
  const roomSchedule = getRoomSchedule(plan)
  const scheduledArea = roomSchedule.filter((room) => room.id !== 'house').reduce((sum, room) => sum + room.area, 0)
  const wallLinearFeet = plan.wallSegments.reduce((sum, segment) => sum + segmentLength(segment), 0)
  const exteriorWallLinearFeet = plan.wallSegments
    .filter((segment) => segment.side !== 'interior')
    .reduce((sum, segment) => sum + segmentLength(segment), 0)

  return {
    grossArea: plan.intent.context.width * plan.intent.context.depth,
    scheduledArea,
    wallLinearFeet,
    exteriorWallLinearFeet,
    doorCount: plan.objects.filter((object) => object.type === 'door').length,
    windowCount: plan.objects.filter((object) => object.type === 'window').length,
    roomCount: roomSchedule.length,
    fixtureCount: plan.objects.filter((object) => fixtureTypes.has(object.type)).length,
  }
}

function buildCadBlockDefinitions(plan: Floorplan): CadBlockDefinition[] {
  const objectTypes = Array.from(new Set(plan.objects.map((object) => object.type))).filter(
    (type) => !['room', 'porch'].includes(type),
  )

  return objectTypes.map((type) => ({
    name: `${type.toUpperCase()}_PLAN_SYMBOL`,
    objectType: type,
    layer: layerForType(type),
    purpose: blockPurpose(type),
  }))
}

function buildLayerPresets(): LayerPreset[] {
  return [
    { name: 'Architectural base', layers: ['A-WALL', 'A-OPENING', 'A-ROOM-TAGS', 'A-DIMS'], purpose: 'Clean construction floor plan.' },
    { name: 'Furniture plan', layers: ['A-WALL', 'A-OPENING', 'A-FURNITURE', 'A-ROOM-TAGS'], purpose: 'Layout and furniture coordination.' },
    { name: 'Electrical plan', layers: ['A-WALL', 'A-OPENING', 'E-POWER', 'A-ROOM-TAGS'], purpose: 'Socket and power planning.' },
    { name: 'Plumbing plan', layers: ['A-WALL', 'A-OPENING', 'A-FIXTURE', 'A-ROOM-TAGS'], purpose: 'Wet areas and fixture coordination.' },
    { name: 'Documentation export', layers: cadLayerGuide.map((layer) => layer.name), purpose: 'Full DXF export.' },
  ]
}

function buildWallCleanupReport(plan: Floorplan): WallCleanupReport {
  const exteriorSegments = plan.wallSegments.filter((segment) => segment.side !== 'interior').length
  const interiorSegments = plan.wallSegments.length - exteriorSegments
  const openings = plan.objects.filter((object) => object.type === 'door' || object.type === 'window').length

  return {
    exteriorSegments,
    interiorSegments,
    openings,
    repairedSide: plan.intent.context.doorSide,
    notes: [
      `Main door side is ${plan.intent.context.doorSide}; exterior walls are regenerated around that current opening.`,
      `${openings} openings are treated as wall gaps, not loose symbols.`,
      `${interiorSegments} interior segments preserve room separation.`,
    ],
  }
}

function buildBimSpaces(plan: Floorplan, openings: OpeningScheduleItem[], adjacency: AdjacencyItem[]): BimSpace[] {
  const rooms = plan.objects.filter((object) => (object.type === 'room' || object.type === 'porch') && object.id !== 'house')

  return rooms.map((room) => {
    const containedObjects = plan.objects.filter((object) => object.roomId === room.id)
    const roomOpenings = openings.filter((opening) => opening.room === room.label.replace(/\n/g, ' '))
    const adjacentSpaceIds = adjacency
      .filter((item) => item.from === room.label.replace(/\n/g, ' ') || item.to === room.label.replace(/\n/g, ' '))
      .map((item) => (item.from === room.label.replace(/\n/g, ' ') ? item.to : item.from))

    return {
      id: room.id,
      name: room.label.replace(/\n/g, ' '),
      area: room.width * room.height,
      boundaryWallIds: wallsTouchingRoom(plan.wallSegments, room),
      openingTags: roomOpenings.map((opening) => opening.tag),
      containedObjectIds: containedObjects.map((object) => object.id),
      adjacentSpaceIds,
    }
  })
}

function buildChangeHistory(iterationHistory: string[], plan: Floorplan): ChangeHistoryItem[] {
  const userChanges = iterationHistory.map((command, index) => ({
    id: `change-${index + 1}`,
    command,
    result: command.toLowerCase().includes('door')
      ? `Primary door is now on the ${plan.intent.context.doorSide} side and wall gaps were regenerated.`
      : 'Answers were updated and the plan was regenerated.',
  }))

  return [
    ...userChanges,
    {
      id: 'change-initial',
      command: 'Initial prompt generation',
      result: 'Built deterministic floorplan from answered context, then validated geometry and export readiness.',
    },
  ]
}

function roomRelation(first: PlanObject, second: PlanObject): 'touching' | 'near' | 'separate' {
  const xTouch =
    (almostEqual(first.x + first.width, second.x) || almostEqual(second.x + second.width, first.x)) &&
    rangesOverlap(first.y, first.y + first.height, second.y, second.y + second.height)
  const yTouch =
    (almostEqual(first.y + first.height, second.y) || almostEqual(second.y + second.height, first.y)) &&
    rangesOverlap(first.x, first.x + first.width, second.x, second.x + second.width)

  if (xTouch || yTouch) {
    return 'touching'
  }

  const dx = Math.max(0, Math.max(first.x, second.x) - Math.min(first.x + first.width, second.x + second.width))
  const dy = Math.max(0, Math.max(first.y, second.y) - Math.min(first.y + first.height, second.y + second.height))
  return Math.hypot(dx, dy) <= 2 ? 'near' : 'separate'
}

function nearestRoom(object: PlanObject, rooms: PlanObject[]): PlanObject | undefined {
  const center = objectCenter(object)
  const containing = rooms.find(
    (room) => center.x >= room.x && center.x <= room.x + room.width && center.y >= room.y && center.y <= room.y + room.height,
  )

  if (containing) {
    return containing
  }

  return rooms
    .map((room) => ({ room, distance: distanceBetween(center, objectCenter(room)) }))
    .sort((first, second) => first.distance - second.distance)[0]?.room
}

function wallsTouchingRoom(walls: WallSegment[], room: PlanObject): string[] {
  return walls
    .filter((wall) => {
      const horizontal = almostEqual(wall.y1, wall.y2)
      if (horizontal) {
        return (
          (almostEqual(wall.y1, room.y) || almostEqual(wall.y1, room.y + room.height)) &&
          rangesOverlap(wall.x1, wall.x2, room.x, room.x + room.width)
        )
      }

      return (
        (almostEqual(wall.x1, room.x) || almostEqual(wall.x1, room.x + room.width)) &&
        rangesOverlap(wall.y1, wall.y2, room.y, room.y + room.height)
      )
    })
    .map((wall) => wall.id)
}

function segmentLength(segment: WallSegment): number {
  return Math.hypot(segment.x2 - segment.x1, segment.y2 - segment.y1)
}

function layerForType(type: PlanObjectType): string {
  if (type === 'socket') {
    return 'E-POWER'
  }

  if (type === 'door' || type === 'window') {
    return 'A-OPENING'
  }

  if (plumbingTypes.has(type)) {
    return 'A-FIXTURE'
  }

  return 'A-FURNITURE'
}

function blockPurpose(type: PlanObjectType): string {
  const purposes: Partial<Record<PlanObjectType, string>> = {
    door: 'Door leaf and swing block.',
    window: 'Window opening block.',
    bed: 'Sleeping furniture block with pillows.',
    toilet: 'WC fixture block.',
    sink: 'Sink fixture block.',
    shower: 'Shower fixture block.',
    stove: 'Kitchen stove block.',
    socket: 'Electrical socket symbol.',
    stairs: 'Stair tread block.',
  }

  return purposes[type] ?? `${titleCase(type)} plan block.`
}

function wordCount(value: string): number {
  const counts: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 }
  return counts[value] ?? (Number(value) || 1)
}

function rangesOverlap(firstStart: number, firstEnd: number, secondStart: number, secondEnd: number): boolean {
  const a1 = Math.min(firstStart, firstEnd)
  const a2 = Math.max(firstStart, firstEnd)
  const b1 = Math.min(secondStart, secondEnd)
  const b2 = Math.max(secondStart, secondEnd)
  return Math.max(a1, b1) < Math.min(a2, b2)
}

function almostEqual(first: number, second: number): boolean {
  return Math.abs(first - second) < 0.01
}

function objectCenter(object: PlanObject): { x: number; y: number } {
  return { x: object.x + object.width / 2, y: object.y + object.height / 2 }
}

function distanceBetween(first: { x: number; y: number }, second: { x: number; y: number }): number {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

function titleCase(value: string): string {
  return value
    .split(' ')
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(' ')
}
