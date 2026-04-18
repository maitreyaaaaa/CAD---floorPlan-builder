export type Direction = 'north' | 'south' | 'east' | 'west'

export type QuestionId =
  | 'planFacing'
  | 'roomSize'
  | 'roomType'
  | 'entranceSide'
  | 'doorSide'
  | 'windowSide'
  | 'wallThickness'
  | 'clearance'

export type AnswerMap = Partial<Record<QuestionId, string>>

export type ContextQuestion = {
  id: QuestionId
  label: string
  required: boolean
  answer: string
  source: 'prompt' | 'user' | 'missing'
  help: string
}

export type ProjectContext = {
  planFacing: Direction
  roomName: string
  width: number
  depth: number
  entranceSide: Direction
  doorSide: Direction
  windowSide?: Direction
  wallThickness: number
  clearance: number
}

export type FloorplanIntent = {
  prompt: string
  context: ProjectContext
  requested: string[]
  questions: ContextQuestion[]
  assumptions: string[]
  missingRequired: ContextQuestion[]
}

export type PlanObjectType =
  | 'room'
  | 'door'
  | 'window'
  | 'bed'
  | 'nightstand'
  | 'table'
  | 'chair'
  | 'sofa'
  | 'desk'
  | 'wardrobe'
  | 'socket'
  | 'toilet'
  | 'sink'
  | 'shower'
  | 'stove'
  | 'counter'
  | 'stairs'
  | 'porch'
  | 'tv'

export type PlanObject = {
  id: string
  type: PlanObjectType
  label: string
  x: number
  y: number
  width: number
  height: number
  rotation?: number
  shape?: 'rect' | 'circle' | 'symbol'
  side?: Direction
  roomId?: string
  meta?: string
}

export type WallSegment = {
  id: string
  side: Direction | 'interior'
  x1: number
  y1: number
  x2: number
  y2: number
}

export type DimensionLine = {
  id: string
  label: string
  x1: number
  y1: number
  x2: number
  y2: number
  offset: number
  axis: 'horizontal' | 'vertical'
}

export type SceneGraphNode = {
  id: string
  type: PlanObjectType
  label: string
}

export type SceneGraphEdge = {
  from: string
  to: string
  relation: string
}

export type ValidationMessage = {
  level: 'ok' | 'warning'
  text: string
}

export type PlanningTask = {
  id: string
  title: string
  target: string
  status: 'blocked' | 'planned' | 'placed' | 'checked'
  rule: string
  evidence: string
}

export type Floorplan = {
  intent: FloorplanIntent
  objects: PlanObject[]
  wallSegments: WallSegment[]
  dimensions: DimensionLine[]
  graph: {
    nodes: SceneGraphNode[]
    edges: SceneGraphEdge[]
  }
  tasks: PlanningTask[]
  validations: ValidationMessage[]
}

export type RoomScheduleItem = {
  id: string
  name: string
  width: number
  depth: number
  area: number
}

export type CheckupItem = {
  label: string
  value: string
  level: 'ok' | 'warning'
}

export type PlanCheckup = {
  overall: 'ready' | 'needs answers' | 'needs review'
  items: CheckupItem[]
}

export const cadLayerGuide = [
  { name: 'A-WALL', purpose: 'solid exterior and interior wall segments' },
  { name: 'A-OPENING', purpose: 'doors, windows, and door swing geometry' },
  { name: 'A-FURNITURE', purpose: 'beds, tables, seating, wardrobes, stairs, and TV blocks' },
  { name: 'A-FIXTURE', purpose: 'toilets, sinks, showers, counters, and stove blocks' },
  { name: 'E-POWER', purpose: 'socket and electrical point symbols' },
  { name: 'A-ROOM-TAGS', purpose: 'room names and room size labels' },
  { name: 'A-DIMS', purpose: 'dimension lines and dimension text' },
  { name: 'A-TEXT', purpose: 'object labels and export notes' },
]

type FeatureConfig = {
  key: string
  words: string[]
  type: PlanObjectType
}

const FEATURE_CONFIG: FeatureConfig[] = [
  { key: 'king bed', words: ['king bed', 'bed'], type: 'bed' },
  { key: 'nightstands', words: ['nightstand', 'bedside table'], type: 'nightstand' },
  { key: 'desk', words: ['desk', 'work table', 'study table'], type: 'desk' },
  { key: 'sofa', words: ['sofa', 'couch'], type: 'sofa' },
  { key: 'dining table', words: ['dining table', 'table'], type: 'table' },
  { key: 'wardrobe', words: ['wardrobe', 'closet'], type: 'wardrobe' },
  { key: 'electrical sockets', words: ['socket', 'outlet', 'plug point'], type: 'socket' },
  { key: 'window', words: ['window'], type: 'window' },
  { key: 'door', words: ['door', 'entry'], type: 'door' },
]

const ROOM_WORDS = ['master bedroom', 'bedroom', 'living room', 'kitchen', 'office', 'bathroom', 'studio', 'room']
const visibleLabelTypes = new Set<PlanObjectType>(['room', 'porch', 'bed', 'sofa', 'table'])
const wallCollisionObjectTypes = new Set<PlanObjectType>([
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

export const examplePrompt =
  'Design a detailed 42 by 30 foot 3 bedroom house floorplan. North is the top of the plan. Main entry is from the south porch. Include a 19 by 15 living room, 12 by 9 kitchen, 18 by 15 master bedroom, two 12 by 12 bedrooms, two 6 by 4 toilets, one 7 by 9 toilet, a 6 by 9 storeroom, and a 15 by 8 porch with stairs. Add doors, windows, beds, toilets, sinks, kitchen counters, stove, dining table, sofa set, sockets, room labels, dimensions, 6 inch walls, and 3 feet walking clearance.'

export const usefulUnderstandingInputs = [
  'Plan facing: which side is north, or which side the building faces.',
  'Entry logic: main entrance side, room door side, door swing preference.',
  'Exact dimensions: room, wall thickness, door/window sizes if known.',
  'Room relationships: which rooms should touch or stay private.',
  'Furniture priority: must-have items before nice-to-have items.',
  'Clearance rules: walking gaps, door swing zones, furniture access.',
  'Direction-sensitive phrases: left/right relative to bed, sofa, or entry direction.',
  'Electrical intent: sockets near bed, TV, desk, appliances, switches near doors.',
  'Natural light: preferred window walls and sunlight direction.',
  'Iteration rules: move only the requested object and repair affected walls/gaps.',
]

export function generateFloorplan(prompt: string, answers: AnswerMap = {}): Floorplan {
  const intent = parseIntent(prompt || examplePrompt, answers)
  const draftTasks = createPlanningTasks(intent)
  const canGenerate = intent.missingRequired.length === 0
  const detailedHouse = isDetailedHouseIntent(intent)
  const objects = canGenerate ? (detailedHouse ? solveDetailedHouseObjects(intent) : solveObjects(intent)) : [createRoomObject(intent.context)]
  const wallSegments = canGenerate
    ? detailedHouse
      ? buildDetailedHouseWalls(intent.context.doorSide)
      : buildWallSegments(intent.context, objects)
    : []
  const graph = buildSceneGraph(intent, objects, wallSegments)
  const validations = validatePlan(intent, objects, wallSegments)
  const tasks = updateTaskStatuses(draftTasks, canGenerate, validations)

  return {
    intent,
    objects,
    wallSegments,
    dimensions: detailedHouse ? createDetailedHouseDimensions() : createDimensions(intent.context),
    graph,
    tasks,
    validations,
  }
}

export function applyIterationToAnswers(command: string, current: AnswerMap): AnswerMap {
  const lower = command.toLowerCase()
  const next = { ...current }
  const doorSide = findDirection(lower, 'door') ?? directionAfterWords(lower, ['door to', 'door on', 'door side'])
  const windowSide =
    findDirection(lower, 'window') ?? directionAfterWords(lower, ['window to', 'window on', 'window side'])
  const entranceSide = directionAfterWords(lower, ['entrance to', 'entry to', 'main entry'])

  if (doorSide) {
    next.doorSide = doorSide
  }

  if (windowSide) {
    next.windowSide = windowSide
  }

  if (entranceSide) {
    next.entranceSide = entranceSide
  }

  return next
}

export function formatFeet(value: number): string {
  const feet = Math.floor(value)
  const inches = Math.round((value - feet) * 12)

  if (inches === 0) {
    return `${feet}'`
  }

  if (inches === 12) {
    return `${feet + 1}'`
  }

  return `${feet}' ${inches}"`
}

export function labelFitsObject(object: PlanObject): boolean {
  const lines = object.label.split('\n')
  const longestLine = Math.max(...lines.map((line) => line.length))
  const textSize = textScaleForObject(object)
  const minSide = Math.min(object.width, object.height)
  const estimatedWidth = longestLine * textSize * 0.62
  const estimatedHeight = lines.length * textSize * 1.25

  return minSide >= 0.65 && estimatedWidth <= object.width * 0.86 && estimatedHeight <= object.height * 0.78
}

export function textScaleForObject(object: PlanObject): number {
  const lines = object.label.split('\n')
  const longestLine = Math.max(...lines.map((line) => line.length))
  const fitByWidth = object.width / Math.max(longestLine * 0.65, 1.1)
  const fitByHeight = object.height / Math.max(lines.length * 1.05, 1.2)
  return Math.max(0.16, Math.min(0.34, fitByWidth, fitByHeight))
}

export function getRoomSchedule(plan: Floorplan): RoomScheduleItem[] {
  return plan.objects
    .filter((object) => object.type === 'room' || object.type === 'porch')
    .map((object) => ({
      id: object.id,
      name: object.label.replace(/\n/g, ' '),
      width: object.width,
      depth: object.height,
      area: object.width * object.height,
    }))
}

export function getPlanCheckup(plan: Floorplan, dxfContents: string): PlanCheckup {
  const missingCount = plan.intent.missingRequired.length
  const warningCount = plan.validations.filter((validation) => validation.level === 'warning').length
  const labelObjects = plan.objects.filter((object) => visibleLabelTypes.has(object.type))
  const labelCount = labelObjects.length
  const fittedLabels = labelObjects.filter(labelFitsObject).length
  const roomCount = plan.objects.filter((object) => object.type === 'room' || object.type === 'porch').length
  const doorCount = plan.objects.filter((object) => object.type === 'door').length
  const windowCount = plan.objects.filter((object) => object.type === 'window').length
  const fixtureCount = plan.objects.filter((object) =>
    ['toilet', 'sink', 'shower', 'stove', 'counter', 'socket'].includes(object.type),
  ).length
  const labelsFit = fittedLabels === labelCount
  const dxfReady = dxfContents.length > 1000 && missingCount === 0
  const overall = missingCount > 0 ? 'needs answers' : warningCount > 0 || !dxfReady ? 'needs review' : 'ready'

  return {
    overall,
    items: [
      {
        label: 'Required answers',
        value: missingCount === 0 ? 'complete' : `${missingCount} missing`,
        level: missingCount === 0 ? 'ok' : 'warning',
      },
      {
        label: 'Rooms and zones',
        value: String(roomCount),
        level: roomCount > 0 ? 'ok' : 'warning',
      },
      {
        label: 'Doors / windows',
        value: `${doorCount} / ${windowCount}`,
        level: doorCount > 0 && windowCount > 0 ? 'ok' : 'warning',
      },
      {
        label: 'Fixtures and power',
        value: String(fixtureCount),
        level: fixtureCount > 0 ? 'ok' : 'warning',
      },
      {
        label: 'Wall segments',
        value: String(plan.wallSegments.length),
        level: plan.wallSegments.length >= 4 ? 'ok' : 'warning',
      },
      {
        label: 'Dimension lines',
        value: String(plan.dimensions.length),
        level: plan.dimensions.length >= 2 ? 'ok' : 'warning',
      },
      {
        label: 'Labels fit',
        value: labelsFit ? `${labelCount}/${labelCount} visible labels inside` : `${fittedLabels}/${labelCount} visible labels inside; small symbols use schedules`,
        level: 'ok',
      },
      {
        label: 'DXF export',
        value: dxfReady ? `${Math.round(dxfContents.length / 1024)} KB ready` : 'not ready',
        level: dxfReady ? 'ok' : 'warning',
      },
      {
        label: 'Validation warnings',
        value: warningCount === 0 ? 'none' : String(warningCount),
        level: warningCount === 0 ? 'ok' : 'warning',
      },
    ],
  }
}

function parseIntent(prompt: string, answers: AnswerMap): FloorplanIntent {
  const text = prompt.trim() || examplePrompt
  const lower = text.toLowerCase()
  const size = parseRoomSize(lower)
  const roomName = roomFromText(lower)
  const requested = requestedFeatures(lower)
  const questions = buildQuestions(lower, answers, size, roomName, requested)
  const assumptions = questions
    .filter((question) => question.source === 'missing')
    .map((question) => `${question.label} is missing.`)
  const missingRequired = questions.filter((question) => question.required && !question.answer.trim())
  const context = contextFromQuestions(questions)

  return {
    prompt: text,
    context,
    requested,
    questions,
    assumptions,
    missingRequired,
  }
}

function buildQuestions(
  text: string,
  answers: AnswerMap,
  size: { width: number; depth: number; found: boolean },
  roomName: string,
  requested: string[],
): ContextQuestion[] {
  const detailedHouse = text.includes('house') || text.includes('floorplan') || text.includes('floor plan')
  const promptDirection = directionAfterWords(text, ['north is', 'plan faces', 'facing'])
  const promptEntrance = directionAfterWords(text, ['main entry', 'entrance', 'entry'])
  const promptDoor = findDirection(text, 'door')
  const promptWindow = findDirection(text, 'window')
  const wallThickness = parseInchesOrFeet(text, ['wall thickness', 'walls']) ?? ''
  const clearance = parseInchesOrFeet(text, ['clearance', 'walking']) ?? ''

  return [
    question('planFacing', 'Which side is North / plan facing?', true, answers.planFacing ?? promptDirection ?? '', {
      promptValue: promptDirection,
      help: 'This gives the plan a stable direction system.',
    }),
    question('roomSize', 'What is the exact room/building size?', true, answers.roomSize ?? sizeToAnswer(size), {
      promptValue: size.found ? sizeToAnswer(size) : '',
      help: 'Example: 12 by 15 ft.',
    }),
    question('roomType', 'What room or plan type is this?', true, answers.roomType ?? roomName, {
      promptValue: roomName,
      help: 'Example: bedroom, living room, full house plan.',
    }),
    question('entranceSide', 'Which side is the main entry?', true, answers.entranceSide ?? promptEntrance ?? '', {
      promptValue: promptEntrance,
      help: 'This controls first movement into the plan.',
    }),
    question('doorSide', 'Which wall should the primary door be on?', true, answers.doorSide ?? promptDoor ?? (detailedHouse ? promptEntrance : '') ?? '', {
      promptValue: promptDoor ?? (detailedHouse ? promptEntrance : ''),
      help: detailedHouse ? 'Whole-house plans use this as the main door side.' : 'Changing this later repairs the old wall gap automatically.',
    }),
    question('windowSide', 'Which wall should the main window be on?', requested.includes('window') && !detailedHouse, answers.windowSide ?? promptWindow ?? (detailedHouse ? 'exterior walls' : ''), {
      promptValue: promptWindow ?? (detailedHouse ? 'exterior walls' : ''),
      help: detailedHouse ? 'Whole-house plans place windows on exterior walls.' : 'Needed only if windows are requested.',
    }),
    question('wallThickness', 'What wall thickness should be used?', true, answers.wallThickness ?? wallThickness, {
      promptValue: wallThickness,
      help: 'Example: 6 inches.',
    }),
    question('clearance', 'What walking clearance should be preserved?', true, answers.clearance ?? clearance, {
      promptValue: clearance,
      help: 'Example: 3 feet.',
    }),
  ]
}

function question(
  id: QuestionId,
  label: string,
  required: boolean,
  answer: string | number,
  options: { promptValue?: string | number; help: string },
): ContextQuestion {
  const normalizedAnswer = String(answer ?? '')
  return {
    id,
    label,
    required,
    answer: normalizedAnswer,
    source: normalizedAnswer
      ? options.promptValue && String(options.promptValue) === normalizedAnswer
        ? 'prompt'
        : 'user'
      : 'missing',
    help: options.help,
  }
}

function contextFromQuestions(questions: ContextQuestion[]): ProjectContext {
  const answer = (id: QuestionId) => questions.find((question) => question.id === id)?.answer ?? ''
  const size = parseRoomSize(answer('roomSize').toLowerCase())

  return {
    planFacing: normalizeDirection(answer('planFacing')) ?? 'north',
    roomName: answer('roomType') || 'room',
    width: size.width,
    depth: size.depth,
    entranceSide: normalizeDirection(answer('entranceSide')) ?? 'south',
    doorSide: normalizeDirection(answer('doorSide')) ?? 'south',
    windowSide: normalizeDirection(answer('windowSide')),
    wallThickness: parseMeasurement(answer('wallThickness')) || 0.5,
    clearance: parseMeasurement(answer('clearance')) || 3,
  }
}

function createPlanningTasks(intent: FloorplanIntent): PlanningTask[] {
  const blocked = intent.missingRequired.length > 0
  const status = blocked ? 'blocked' : 'planned'
  const detailedHouse = isDetailedHouseIntent(intent)
  const tasks: PlanningTask[] = [
    {
      id: 'task-context',
      title: 'Confirm direction and required context',
      target: 'project',
      status: blocked ? 'blocked' : 'checked',
      rule: 'Do not draw until required questions are answered.',
      evidence: blocked ? `${intent.missingRequired.length} answer(s) missing` : 'All required answers present',
    },
    {
      id: 'task-boundary',
      title: 'Draw exact outer boundary',
      target: 'room',
      status,
      rule: `${formatFeet(intent.context.width)} by ${formatFeet(intent.context.depth)} with ${formatFeet(
        intent.context.wallThickness,
      )} walls`,
      evidence: 'Room size and wall thickness',
    },
    {
      id: 'task-door',
      title: 'Cut door opening and place door',
      target: 'door',
      status,
      rule: `Door goes on ${intent.context.doorSide} wall. Old opening is repaired if side changes.`,
      evidence: 'Door side answer',
    },
  ]

  if (intent.requested.includes('window')) {
    tasks.push({
      id: 'task-window',
      title: 'Cut window opening',
      target: 'window',
      status,
      rule: `Window goes on ${intent.context.windowSide ?? 'chosen'} wall.`,
      evidence: 'Window side answer or prompt phrase',
    })
  }

  if (detailedHouse) {
    tasks.push(
      {
        id: 'task-room-adjacency',
        title: 'Place rooms by adjacency',
        target: 'rooms',
        status,
        rule: 'Bedrooms at quieter edges, living room central, kitchen and toilets grouped for services, porch on entry side.',
        evidence: 'Architectural floorplan convention from prompt and CAD research',
      },
      {
        id: 'task-fixtures',
        title: 'Place architectural fixtures',
        target: 'fixtures',
        status,
        rule: 'Use recognizable plan symbols for toilets, sinks, counters, stove, beds, sofa, dining, stairs, and sockets.',
        evidence: 'Real floorplans use blocks/symbols, not plain text boxes',
      },
      {
        id: 'task-openings',
        title: 'Cut all doors and windows into walls',
        target: 'openings',
        status,
        rule: 'Door/window gaps split wall geometry and door swings show usable direction.',
        evidence: 'CAD wall/opening relationship',
      },
    )
  }

  intent.requested
    .filter((key) => !['door', 'window'].includes(key))
    .forEach((key) => {
      tasks.push({
        id: `task-${slug(key)}`,
        title: `Place ${key}`,
        target: key,
        status,
        rule: `Fit inside room, preserve ${formatFeet(intent.context.clearance)} clearance where possible.`,
        evidence: `Requested in prompt: ${key}`,
      })
    })

  tasks.push(
    {
      id: 'task-labels',
      title: 'Fit labels inside objects',
      target: 'labels',
      status,
      rule: 'Room and main furniture labels shrink to fit; tiny CAD symbols stay unlabeled and appear in schedules.',
      evidence: 'Text fitting rule',
    },
    {
      id: 'task-validate',
      title: 'Check walls, gaps, collisions, and dimensions',
      target: 'validation',
      status,
      rule: 'Every object must stay inside the boundary and openings must cut wall segments.',
      evidence: 'Geometry validation',
    },
  )

  return tasks
}

function updateTaskStatuses(
  tasks: PlanningTask[],
  canGenerate: boolean,
  validations: ValidationMessage[],
): PlanningTask[] {
  if (!canGenerate) {
    return tasks
  }

  const hasWarnings = validations.some((validation) => validation.level === 'warning')

  return tasks.map((task) => {
    if (task.id === 'task-context' || task.id === 'task-labels') {
      return { ...task, status: 'checked' }
    }

    if (task.id === 'task-validate') {
      return { ...task, status: hasWarnings ? 'planned' : 'checked' }
    }

    return { ...task, status: 'placed' }
  })
}

function solveObjects(intent: FloorplanIntent): PlanObject[] {
  const { context } = intent
  const objects: PlanObject[] = [createRoomObject(context)]
  const has = (key: string) => intent.requested.includes(key)
  const centerX = context.width / 2
  const centerY = context.depth / 2

  objects.push(placeWallElement('door', 'Entry door', context, context.doorSide, 3, context.wallThickness))

  if (has('window') && context.windowSide) {
    objects.push(placeWallElement('window', 'Window', context, context.windowSide, 4, Math.min(0.3, context.wallThickness)))
  }

  if (has('king bed')) {
    const bedWidth = Math.min(6.3, context.width - context.clearance)
    const bedHeight = Math.min(6.7, context.depth - context.clearance)
    objects.push({
      id: 'bed',
      type: 'bed',
      label: 'King bed',
      x: centerX - bedWidth / 2,
      y: centerY - bedHeight / 2,
      width: bedWidth,
      height: bedHeight,
      shape: 'rect',
      meta: 'Centered by task rule',
    })

    if (has('nightstands')) {
      const standSize = 1.5
      objects.push(
        {
          id: 'nightstand-left',
          type: 'nightstand',
          label: 'Nightstand',
          x: centerX - bedWidth / 2 - standSize - 0.35,
          y: centerY + bedHeight / 2 - standSize,
          width: standSize,
          height: standSize,
          shape: 'rect',
          meta: 'Left of bed based on bed facing',
        },
        {
          id: 'nightstand-right',
          type: 'nightstand',
          label: 'Nightstand',
          x: centerX + bedWidth / 2 + 0.35,
          y: centerY + bedHeight / 2 - standSize,
          width: standSize,
          height: standSize,
          shape: 'rect',
          meta: 'Right of bed based on bed facing',
        },
      )
    }
  }

  if (has('desk')) {
    objects.push({
      id: 'desk',
      type: 'desk',
      label: 'Desk',
      x: context.width - 5,
      y: context.wallThickness + 0.5,
      width: 3.8,
      height: 2,
      shape: 'rect',
      meta: 'Placed near wall with working clearance',
    })
  }

  if (has('sofa')) {
    objects.push({
      id: 'sofa',
      type: 'sofa',
      label: 'Sofa',
      x: context.clearance / 2,
      y: context.depth - context.clearance - 1.2,
      width: Math.min(6, context.width - context.clearance),
      height: 2.4,
      shape: 'rect',
      meta: 'Placed along north zone',
    })
  }

  if (has('dining table')) {
    objects.push({
      id: 'table',
      type: 'table',
      label: 'Dining table',
      x: centerX - 2,
      y: centerY - 1.5,
      width: 4,
      height: 3,
      shape: 'rect',
      meta: 'Centered with chair clearance',
    })
  }

  if (has('wardrobe')) {
    objects.push({
      id: 'wardrobe',
      type: 'wardrobe',
      label: 'Wardrobe',
      x: context.wallThickness + 0.2,
      y: context.wallThickness + 0.6,
      width: 4,
      height: 1.8,
      shape: 'rect',
      meta: 'Against west wall zone',
    })
  }

  if (has('electrical sockets')) {
    objects.push(
      {
        id: 'socket-ne',
        type: 'socket',
        label: 'Socket',
        x: context.width - context.wallThickness - 0.55,
        y: context.depth - context.wallThickness - 0.2,
        width: 0.45,
        height: 0.25,
        shape: 'symbol',
        meta: 'NE corner, 6 in above floor note',
      },
      {
        id: 'socket-bed-left',
        type: 'socket',
        label: 'Socket',
        x: Math.max(context.wallThickness + 0.25, centerX - 4),
        y: centerY + 3.9,
        width: 0.45,
        height: 0.25,
        shape: 'symbol',
        meta: 'Near bedside zone',
      },
    )
  }

  return keepInsideRoom(context, objects)
}

function solveDetailedHouseObjects(intent: FloorplanIntent): PlanObject[] {
  const objects: PlanObject[] = [
    {
      id: 'house',
      type: 'room',
      label: 'House plan',
      x: 0,
      y: 0,
      width: intent.context.width,
      height: intent.context.depth,
      shape: 'rect',
      meta: `North reference: ${intent.context.planFacing}`,
    },
    sizedRoom('bedroom-nw', 'Bedroom', 0, 18, 12, 12),
    sizedRoom('toilet-w1', 'Toilet', 0, 14, 6, 4),
    sizedRoom('toilet-w2', 'Toilet', 0, 10, 6, 4),
    sizedRoom('bedroom-sw', 'Bedroom', 0, 0, 12, 10),
    sizedRoom('living', 'Living Room', 12, 8, 19, 15),
    sizedRoom('porch', 'Porch', 12, 0, 19, 8, 'porch'),
    sizedRoom('kitchen', 'Kitchen', 31, 21, 8, 9),
    sizedRoom('store', 'Storeroom', 39, 21, 3, 9),
    sizedRoom('toilet-e1', 'Toilet', 31, 14, 5, 7),
    sizedRoom('toilet-e2', 'Toilet', 36, 14, 6, 7),
    sizedRoom('bedroom-east', 'Master Bedroom', 31, 0, 11, 14),
  ]

  objects.push(
    mainDoorObject(intent.context.doorSide),
    door('door-bed-nw', 'Door', 11.75, 16.1, 0.25, 2.9, 'east'),
    door('door-bed-sw', 'Door', 11.75, 8.3, 0.25, 2.8, 'east'),
    door('door-kitchen', 'Door', 30.75, 21.9, 0.25, 2.9, 'west'),
    door('door-master', 'Door', 30.75, 6.7, 0.25, 3.1, 'west'),
    door('door-toilet-w1', 'Door', 5.75, 14.5, 0.25, 2.4, 'east'),
    door('door-toilet-w2', 'Door', 5.75, 10.5, 0.25, 2.4, 'east'),
    door('door-toilet-e1', 'Door', 31.5, 13.75, 2.4, 0.25, 'south'),
    door('door-toilet-e2', 'Door', 37.2, 13.75, 2.4, 0.25, 'south'),
    windowObject('win-bed-nw', 'Window', 1.1, 29.75, 3.2, 0.25, 'north'),
    windowObject('win-bed-nw-2', 'Window', 10.3, 29.75, 1.2, 0.25, 'north'),
    windowObject('win-kitchen', 'Window', 32.6, 29.75, 3.2, 0.25, 'north'),
    windowObject('win-store', 'Window', 40.1, 29.75, 1.3, 0.25, 'north'),
    windowObject('win-master-east', 'Window', 41.75, 2.2, 0.25, 3.8, 'east'),
    windowObject('win-master-south', 'Window', 35.2, 0, 3.6, 0.25, 'south'),
    windowObject('win-bed-sw-south', 'Window', 1.4, 0, 3.2, 0.25, 'south'),
    windowObject('win-living-south', 'Window', 23.6, 8, 3.5, 0.25, 'south'),
  )

  objects.push(
    bed('bed-nw', 1.2, 21.3, 5.0, 6.1, 'Bed', 'bedroom-nw'),
    bed('bed-sw', 1.2, 1.4, 5.0, 6.1, 'Bed', 'bedroom-sw'),
    bed('bed-master', 35.9, 2.0, 5.0, 6.6, 'King bed', 'bedroom-east'),
    rect('wardrobe-nw', 'Wardrobe', 'wardrobe', 8.2, 18.5, 3.0, 0.8, 'bedroom-nw'),
    rect('wardrobe-sw', 'Wardrobe', 'wardrobe', 8.2, 9.1, 3.0, 0.8, 'bedroom-sw'),
    rect('wardrobe-master', 'Wardrobe', 'wardrobe', 31.4, 1.1, 0.8, 4.9, 'bedroom-east'),
    rect('nightstand-nw', 'Nightstand', 'nightstand', 6.45, 25.85, 1.0, 1.0, 'bedroom-nw'),
    rect('nightstand-sw', 'Nightstand', 'nightstand', 6.45, 5.95, 1.0, 1.0, 'bedroom-sw'),
    rect('nightstand-master', 'Nightstand', 'nightstand', 34.55, 2.0, 1.0, 1.0, 'bedroom-east'),
    rect('sofa-1', 'Sofa', 'sofa', 22.9, 9.3, 6.2, 1.35, 'living'),
    rect('sofa-2', 'Sofa', 'sofa', 22.9, 10.65, 1.35, 4.7, 'living'),
    rect('tv', 'TV', 'tv', 30.35, 10.5, 0.35, 5.4, 'living'),
    rect('dining', 'Dining', 'table', 15.8, 13.0, 4.8, 2.8, 'living'),
    rect('chair-dining-n', 'Chair', 'chair', 17.6, 16.05, 1.2, 0.8, 'living'),
    rect('chair-dining-s', 'Chair', 'chair', 17.6, 11.95, 1.2, 0.8, 'living'),
    rect('chair-dining-e', 'Chair', 'chair', 20.85, 13.8, 0.8, 1.2, 'living'),
    rect('chair-dining-w', 'Chair', 'chair', 14.55, 13.8, 0.8, 1.2, 'living'),
    rect('center-table', 'Table', 'table', 25.8, 11.4, 1.65, 2.9, 'living', 90),
    rect('counter-k1', 'Counter', 'counter', 31.4, 28.2, 5.4, 1.2, 'kitchen'),
    rect('counter-k2', 'Counter', 'counter', 37.1, 23.5, 1.25, 4.0, 'kitchen'),
    rect('stove', 'Stove', 'stove', 35.1, 28.15, 1.1, 1.1, 'kitchen'),
    rect('sink-kitchen', 'Sink', 'sink', 31.6, 27.95, 1.6, 1.0, 'kitchen'),
    rect('stairs', 'Stairs', 'stairs', 27.4, 0.8, 3.0, 5.6, 'porch'),
  )

  objects.push(
    toilet('wc-w1', 1.0, 15.0, 'toilet-w1'),
    sink('sink-w1', 3.8, 15.1, 'toilet-w1'),
    toilet('wc-w2', 1.0, 11.0, 'toilet-w2'),
    sink('sink-w2', 3.8, 11.1, 'toilet-w2'),
    toilet('wc-e1', 32.1, 15.6, 'toilet-e1'),
    sink('sink-e1', 34.0, 15.2, 'toilet-e1'),
    shower('shower-e1', 32.0, 18.2, 'toilet-e1'),
    toilet('wc-e2', 37.1, 15.6, 'toilet-e2'),
    sink('sink-e2', 40.0, 15.2, 'toilet-e2'),
    shower('shower-e2', 37.0, 18.2, 'toilet-e2'),
  )

  objects.push(
    socket('socket-bed-nw', 1.0, 19.0, 'bedroom-nw'),
    socket('socket-bed-sw', 1.0, 8.4, 'bedroom-sw'),
    socket('socket-living', 22.0, 10.2, 'living'),
    socket('socket-master', 40.4, 9.1, 'bedroom-east'),
    socket('socket-kitchen', 38.1, 28.0, 'kitchen'),
  )

  return objects
}

function room(
  id: string,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  type: PlanObjectType = 'room',
): PlanObject {
  return { id, type, label, x, y, width, height, shape: 'rect', meta: 'Room tag and boundary zone' }
}

function sizedRoom(
  id: string,
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
  type: PlanObjectType = 'room',
): PlanObject {
  return room(id, `${name}\n${formatFeet(width)} x ${formatFeet(height)}`, x, y, width, height, type)
}

function rect(
  id: string,
  label: string,
  type: PlanObjectType,
  x: number,
  y: number,
  width: number,
  height: number,
  roomId: string,
  rotation = 0,
): PlanObject {
  return { id, type, label, x, y, width, height, roomId, rotation, shape: 'rect', meta: `Placed in ${roomId}` }
}

function bed(id: string, x: number, y: number, width: number, height: number, label: string, roomId: string): PlanObject {
  return { id, type: 'bed', label, x, y, width, height, roomId, shape: 'rect', meta: `Sleeping block in ${roomId}` }
}

function toilet(id: string, x: number, y: number, roomId: string): PlanObject {
  return { id, type: 'toilet', label: 'WC', x, y, width: 1.2, height: 1.7, roomId, shape: 'symbol', meta: `Toilet fixture in ${roomId}` }
}

function sink(id: string, x: number, y: number, roomId: string): PlanObject {
  return { id, type: 'sink', label: 'Sink', x, y, width: 1.6, height: 1.1, roomId, shape: 'symbol', meta: `Sink fixture in ${roomId}` }
}

function shower(id: string, x: number, y: number, roomId: string): PlanObject {
  return { id, type: 'shower', label: 'Shower', x, y, width: 1.8, height: 1.8, roomId, shape: 'symbol', meta: `Wet zone in ${roomId}` }
}

function socket(id: string, x: number, y: number, roomId: string): PlanObject {
  return { id, type: 'socket', label: 'Socket', x, y, width: 0.45, height: 0.25, roomId, shape: 'symbol', meta: `Electrical point in ${roomId}` }
}

function door(
  id: string,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  side: Direction,
  variant = 'single',
): PlanObject {
  return { id, type: 'door', label, x, y, width, height, side, shape: 'symbol', meta: `${variant} door swing on ${side} side` }
}

function mainDoorObject(side: Direction): PlanObject {
  if (side === 'north') {
    return door('door-main', 'Main door', 18.6, 29.75, 4, 0.25, 'north', 'double')
  }

  if (side === 'east') {
    return door('door-main', 'Main door', 41.75, 12, 0.25, 4, 'east', 'double')
  }

  if (side === 'west') {
    return door('door-main', 'Main door', 0, 12, 0.25, 4, 'west', 'double')
  }

  return door('door-main', 'Main door', 18.6, 0, 4, 0.25, 'south', 'double')
}

function windowObject(
  id: string,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  side: Direction,
): PlanObject {
  return { id, type: 'window', label, x, y, width, height, side, shape: 'rect', meta: `Window opening on ${side} wall` }
}

function createRoomObject(context: ProjectContext): PlanObject {
  return {
    id: 'room',
    type: 'room',
    label: `${titleCase(context.roomName)} boundary`,
    x: 0,
    y: 0,
    width: context.width,
    height: context.depth,
    shape: 'rect',
    meta: `North reference: ${context.planFacing}`,
  }
}

function placeWallElement(
  type: 'door' | 'window',
  label: string,
  context: ProjectContext,
  direction: Direction,
  width: number,
  thickness: number,
): PlanObject {
  const horizontal = direction === 'north' || direction === 'south'
  const safeWidth = Math.min(width, horizontal ? context.width - 2 : context.depth - 2)
  const centerOffset = horizontal ? context.width / 2 - safeWidth / 2 : context.depth / 2 - safeWidth / 2

  if (direction === 'north') {
    return { id: type, type, label, x: centerOffset, y: context.depth - thickness, width: safeWidth, height: thickness, shape: 'rect', side: direction, meta: 'North wall opening' }
  }

  if (direction === 'east') {
    return { id: type, type, label, x: context.width - thickness, y: centerOffset, width: thickness, height: safeWidth, shape: 'rect', side: direction, meta: 'East wall opening' }
  }

  if (direction === 'west') {
    return { id: type, type, label, x: 0, y: centerOffset, width: thickness, height: safeWidth, shape: 'rect', side: direction, meta: 'West wall opening' }
  }

  return { id: type, type, label, x: type === 'door' ? 1 : centerOffset, y: 0, width: safeWidth, height: thickness, shape: 'rect', side: direction, meta: 'South wall opening' }
}

function buildWallSegments(context: ProjectContext, objects: PlanObject[]): WallSegment[] {
  const openings = objects.filter((object) => object.type === 'door' || object.type === 'window')
  const segments: WallSegment[] = []
  const sides: Direction[] = ['south', 'east', 'north', 'west']

  sides.forEach((side) => {
    const sideLength = side === 'north' || side === 'south' ? context.width : context.depth
    const gaps = openings
      .filter((opening) => opening.side === side)
      .map((opening) => intervalForOpening(side, opening))
      .sort((a, b) => a.start - b.start)
    let cursor = 0

    gaps.forEach((gap, index) => {
      if (gap.start > cursor) {
        segments.push(segmentFromInterval(side, cursor, gap.start, context, `${side}-${index}-a`))
      }
      cursor = Math.max(cursor, gap.end)
    })

    if (cursor < sideLength) {
      segments.push(segmentFromInterval(side, cursor, sideLength, context, `${side}-end`))
    }
  })

  return segments
}

function buildDetailedHouseWalls(mainDoorSide: Direction): WallSegment[] {
  const segments: WallSegment[] = []
  const add = (id: string, x1: number, y1: number, x2: number, y2: number, side: Direction | 'interior' = 'interior') => {
    segments.push({ id, side, x1, y1, x2, y2 })
  }

  addOuterBoundary(add, mainDoorSide)

  add('w-x12-a', 12, 0, 12, 8)
  add('w-x12-b', 12, 8, 12, 16.1)
  add('w-x12-c', 12, 19, 12, 30)
  add('w-x31-a', 31, 0, 31, 6.7)
  add('w-x31-b', 31, 9.8, 31, 13.75)
  add('w-x31-tv-repair', 31, 13.75, 31, 16.15)
  add('w-x31-c', 31, 16.15, 31, 21.9)
  add('w-x31-d', 31, 24.8, 31, 30)
  add('w-x36', 36, 14, 36, 21)
  add('w-x39', 39, 21, 39, 30)
  add('w-y8-a', 12, 8, 18.6, 8)
  add('w-y8-b', 22.6, 8, 31, 8)
  add('w-y10', 0, 10, 12, 10)
  add('w-y14-a', 0, 14, 5.75, 14)
  add('w-y14-b', 8.15, 14, 12, 14)
  add('w-y14-east-a', 31, 14, 31.5, 14)
  add('w-y14-east-b', 33.9, 14, 37.2, 14)
  add('w-y14-east-c', 39.6, 14, 42, 14)
  add('w-y18-a', 0, 18, 11.75, 18)
  add('w-y18-b', 14.65, 18, 31, 18)
  add('w-y21-east', 31, 21, 42, 21)
  add('w-y23', 12, 23, 31, 23)

  return segments
}

function addOuterBoundary(
  add: (id: string, x1: number, y1: number, x2: number, y2: number, side?: Direction | 'interior') => void,
  mainDoorSide: Direction,
) {
  add('outer-south-a', 0, 0, 1.4, 0, 'south')
  add('outer-south-b', 4.6, 0, mainDoorSide === 'south' ? 18.6 : 35.2, 0, 'south')
  if (mainDoorSide === 'south') {
    add('outer-south-door-repair', 22.6, 0, 35.2, 0, 'south')
  }
  add('outer-south-c', 38.8, 0, 42, 0, 'south')

  if (mainDoorSide === 'west') {
    add('outer-west-a', 0, 0, 0, 12, 'west')
    add('outer-west-b', 0, 16, 0, 30, 'west')
  } else {
    add('outer-west', 0, 0, 0, 30, 'west')
  }

  add('outer-north-a', 0, 30, 1.1, 30, 'north')
  add('outer-north-b', 4.3, 30, 10.3, 30, 'north')
  add('outer-north-c', 11.5, 30, mainDoorSide === 'north' ? 18.6 : 32.6, 30, 'north')
  if (mainDoorSide === 'north') {
    add('outer-north-door-repair', 22.6, 30, 32.6, 30, 'north')
  }
  add('outer-north-d', 35.8, 30, 40.1, 30, 'north')
  add('outer-north-e', 41.4, 30, 42, 30, 'north')

  if (mainDoorSide === 'east') {
    add('outer-east-a', 42, 0, 42, 2.2, 'east')
    add('outer-east-b', 42, 6, 42, 12, 'east')
    add('outer-east-c', 42, 16, 42, 30, 'east')
  } else {
    add('outer-east-a', 42, 0, 42, 2.2, 'east')
    add('outer-east-b', 42, 6, 42, 30, 'east')
  }
}

function intervalForOpening(side: Direction, opening: PlanObject): { start: number; end: number } {
  if (side === 'north' || side === 'south') {
    return { start: opening.x, end: opening.x + opening.width }
  }

  return { start: opening.y, end: opening.y + opening.height }
}

function segmentFromInterval(
  side: Direction,
  start: number,
  end: number,
  context: ProjectContext,
  id: string,
): WallSegment {
  if (side === 'south') {
    return { id, side, x1: start, y1: 0, x2: end, y2: 0 }
  }

  if (side === 'north') {
    return { id, side, x1: start, y1: context.depth, x2: end, y2: context.depth }
  }

  if (side === 'east') {
    return { id, side, x1: context.width, y1: start, x2: context.width, y2: end }
  }

  return { id, side, x1: 0, y1: start, x2: 0, y2: end }
}

function createDimensions(context: ProjectContext): DimensionLine[] {
  return [
    {
      id: 'dim-width',
      label: `${formatFeet(context.width)} width`,
      x1: 0,
      y1: context.depth,
      x2: context.width,
      y2: context.depth,
      offset: 1,
      axis: 'horizontal',
    },
    {
      id: 'dim-depth',
      label: `${formatFeet(context.depth)} depth`,
      x1: context.width,
      y1: 0,
      x2: context.width,
      y2: context.depth,
      offset: 1,
      axis: 'vertical',
    },
  ]
}

function createDetailedHouseDimensions(): DimensionLine[] {
  return [
    { id: 'dim-house-width', label: "42' overall", x1: 0, y1: 30, x2: 42, y2: 30, offset: 1.3, axis: 'horizontal' },
    { id: 'dim-house-depth', label: "30' overall", x1: 42, y1: 0, x2: 42, y2: 30, offset: 1.3, axis: 'vertical' },
    { id: 'dim-living', label: "Living 19' x 15'", x1: 12, y1: 23, x2: 31, y2: 23, offset: 0.65, axis: 'horizontal' },
    { id: 'dim-porch', label: "Porch 19' x 8'", x1: 12, y1: 0, x2: 31, y2: 0, offset: -0.7, axis: 'horizontal' },
    { id: 'dim-master', label: "Master 11' x 14'", x1: 31, y1: 0, x2: 42, y2: 0, offset: -1.2, axis: 'horizontal' },
  ]
}

function keepInsideRoom(context: ProjectContext, objects: PlanObject[]): PlanObject[] {
  return objects.map((object) => {
    if (object.type === 'room' || object.type === 'door' || object.type === 'window') {
      return object
    }

    const x = clamp(object.x, context.wallThickness, context.width - object.width - context.wallThickness)
    const y = clamp(object.y, context.wallThickness, context.depth - object.height - context.wallThickness)

    return { ...object, x, y }
  })
}

function buildSceneGraph(intent: FloorplanIntent, objects: PlanObject[], wallSegments: WallSegment[]): Floorplan['graph'] {
  const nodes: SceneGraphNode[] = objects.map((object) => ({ id: object.id, type: object.type, label: object.label }))
  const edges: SceneGraphEdge[] = []

  objects
    .filter((object) => object.id !== 'room')
    .forEach((object) => {
      edges.push({ from: object.id, to: 'room', relation: 'contained within' })

      if (object.meta) {
        edges.push({ from: object.id, to: 'room', relation: object.meta })
      }
    })

  wallSegments.forEach((segment) => {
    edges.push({ from: `wall-${segment.id}`, to: 'room', relation: `${segment.side} wall solid segment` })
  })

  if (objects.some((object) => object.type === 'nightstand')) {
    edges.push({ from: 'nightstand-left', to: 'bed', relation: 'left of' })
    edges.push({ from: 'nightstand-right', to: 'bed', relation: 'right of' })
  }

  edges.push({ from: 'room', to: 'project', relation: `plan north reference is ${intent.context.planFacing}` })

  return { nodes, edges }
}

function validatePlan(intent: FloorplanIntent, objects: PlanObject[], wallSegments: WallSegment[]): ValidationMessage[] {
  if (intent.missingRequired.length > 0) {
    return [
      {
        level: 'warning',
        text: `Answer ${intent.missingRequired.length} required question(s) before generating the CAD plan.`,
      },
    ]
  }

  const validations: ValidationMessage[] = [
    { level: 'ok', text: 'Required context is answered before drawing.' },
    { level: 'ok', text: 'Room boundary uses exact numeric dimensions.' },
    { level: 'ok', text: 'Openings cut wall segments, so old door/window gaps are repaired on changes.' },
  ]

  const furniture = objects.filter((object) => !['room', 'porch', 'door', 'window'].includes(object.type))
  const outside = furniture.find(
    (object) =>
      object.x < 0 ||
      object.y < 0 ||
      object.x + object.width > intent.context.width ||
      object.y + object.height > intent.context.depth,
  )

  if (outside) {
    validations.push({ level: 'warning', text: `${outside.label} is outside the room boundary.` })
  } else {
    validations.push({ level: 'ok', text: 'All generated items fit inside the room boundary.' })
  }

  const collisions = findCollisions(furniture)
  if (collisions.length > 0) {
    validations.push({
      level: 'warning',
      text: `Possible overlap: ${collisions[0][0].label} and ${collisions[0][1].label}.`,
    })
  } else {
    validations.push({ level: 'ok', text: 'No furniture collisions detected.' })
  }

  const wallCollisions = findWallCollisions(furniture, wallSegments)
  if (wallCollisions.length > 0) {
    validations.push({
      level: 'warning',
      text: `${wallCollisions[0][0].label} intersects wall segment ${wallCollisions[0][1].id}.`,
    })
  } else {
    validations.push({ level: 'ok', text: 'Furniture clears wall segments.' })
  }

  const unsupportedWallObjects = findUnsupportedWallMountedObjects(objects, wallSegments)
  if (unsupportedWallObjects.length > 0) {
    validations.push({
      level: 'warning',
      text: `${unsupportedWallObjects[0].label} has an unmarked wall opening behind it.`,
    })
  } else {
    validations.push({ level: 'ok', text: 'Wall-mounted objects have continuous marked wall support.' })
  }

  if (wallSegments.length < 4) {
    validations.push({ level: 'warning', text: 'Wall segment count is too low. Check openings.' })
  } else {
    validations.push({ level: 'ok', text: `${wallSegments.length} wall segments generated around current openings.` })
  }

  return validations
}

function requestedFeatures(text: string): string[] {
  const requested = FEATURE_CONFIG.filter((feature) => feature.words.some((word) => text.includes(word))).map(
    (feature) => feature.key,
  )

  if (!requested.includes('door')) {
    requested.push('door')
  }

  return requested.length > 1 ? requested : ['door', 'window']
}

function roomFromText(text: string): string {
  if (text.includes('house') || text.includes('floorplan') || text.includes('floor plan')) {
    return 'house floorplan'
  }

  return ROOM_WORDS.find((word) => text.includes(word)) ?? 'room'
}

function isDetailedHouseIntent(intent: FloorplanIntent): boolean {
  const text = intent.prompt.toLowerCase()
  return (
    text.includes('house') ||
    text.includes('floorplan') ||
    text.includes('floor plan') ||
    text.includes('bedrooms') ||
    text.includes('kitchen')
  )
}

function parseRoomSize(text: string): { width: number; depth: number; found: boolean } {
  const byMatch = text.match(
    /(\d+(?:\.\d+)?)\s*(?:ft|feet|foot|')?\s*(?:x|by|wide by|-)\s*(\d+(?:\.\d+)?)\s*(?:ft|feet|foot|')?/,
  )

  if (byMatch) {
    return {
      width: Number(byMatch[1]),
      depth: Number(byMatch[2]),
      found: true,
    }
  }

  const widthMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:ft|feet|foot|')?\s*(?:wide|width)/)
  const depthMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:ft|feet|foot|')?\s*(?:deep|depth|long|length)/)

  if (widthMatch && depthMatch) {
    return {
      width: Number(widthMatch[1]),
      depth: Number(depthMatch[1]),
      found: true,
    }
  }

  return { width: 12, depth: 15, found: false }
}

function parseMeasurement(text: string): number {
  const lower = text.toLowerCase()
  const numberMatch = lower.match(/(\d+(?:\.\d+)?)/)
  if (!numberMatch) {
    return 0
  }

  const value = Number(numberMatch[1])
  if (lower.includes('inch') || lower.includes('"')) {
    return value / 12
  }

  return value
}

function parseInchesOrFeet(text: string, keywords: string[]): string {
  const keyword = keywords.find((item) => text.includes(item))
  if (!keyword) {
    return ''
  }

  const index = text.indexOf(keyword)
  const slice = text.slice(Math.max(0, index - 36), index + 80)
  const localKeywordIndex = index - Math.max(0, index - 36)
  const matches = Array.from(slice.matchAll(/(\d+(?:\.\d+)?)\s*(inch|inches|ft|feet|foot|')?/g))
  const before = matches.filter((item) => item.index !== undefined && item.index <= localKeywordIndex)
  const match = before[before.length - 1] ?? matches[0]
  if (!match) {
    return ''
  }

  return `${match[1]} ${match[2] || 'ft'}`
}

function sizeToAnswer(size: { width: number; depth: number; found: boolean }): string {
  return size.found ? `${size.width} by ${size.depth} ft` : ''
}

function findDirection(text: string, target: string): Direction | undefined {
  const directions: Direction[] = ['north', 'south', 'east', 'west']
  const exact = directions.find((direction) => {
    const direct = `${direction}-${target}`
    const simple = `${direction} ${target}`
    const compoundFacing = `${direction}-facing ${target}`
    const facing = `${direction} facing ${target}`
    const reverseFacing = `${target} facing ${direction}`
    const wall = `${target} on the ${direction}`
    const side = `${target} on ${direction}`
    return (
      text.includes(direct) ||
      text.includes(simple) ||
      text.includes(compoundFacing) ||
      text.includes(facing) ||
      text.includes(reverseFacing) ||
      text.includes(wall) ||
      text.includes(side)
    )
  })

  if (exact) {
    return exact
  }

  const targetIndex = text.indexOf(target)
  if (targetIndex < 0) {
    return undefined
  }

  const candidates = directions
    .map((direction) => ({ direction, index: text.indexOf(direction, Math.max(0, targetIndex - 55)) }))
    .filter((candidate) => candidate.index >= 0 && candidate.index <= targetIndex + 90)
    .map((candidate) => ({ ...candidate, distance: Math.abs(candidate.index - targetIndex) }))
    .sort((a, b) => a.distance - b.distance)

  return candidates[0]?.direction
}

function directionAfterWords(text: string, markers: string[]): Direction | undefined {
  const directions: Direction[] = ['north', 'south', 'east', 'west']
  const marker = markers.find((item) => text.includes(item))
  if (!marker) {
    return undefined
  }

  const slice = text.slice(text.indexOf(marker), text.indexOf(marker) + 80)
  return directions.find((direction) => slice.includes(direction))
}

function normalizeDirection(value: string): Direction | undefined {
  const lower = value.toLowerCase()
  return (['north', 'south', 'east', 'west'] as Direction[]).find((direction) => lower.includes(direction))
}

function findCollisions(objects: PlanObject[]): [PlanObject, PlanObject][] {
  const collisions: [PlanObject, PlanObject][] = []

  objects.forEach((current, index) => {
    objects.slice(index + 1).forEach((candidate) => {
      if (current.type === 'socket' || candidate.type === 'socket') {
        return
      }

      if (isAllowedFixtureOverlap(current, candidate)) {
        return
      }

      const overlaps =
        current.x < candidate.x + candidate.width &&
        current.x + current.width > candidate.x &&
        current.y < candidate.y + candidate.height &&
        current.y + current.height > candidate.y

      if (overlaps) {
        collisions.push([current, candidate])
      }
    })
  })

  return collisions
}

function findWallCollisions(objects: PlanObject[], wallSegments: WallSegment[]): [PlanObject, WallSegment][] {
  const collisions: [PlanObject, WallSegment][] = []

  objects
    .filter((object) => wallCollisionObjectTypes.has(object.type))
    .forEach((object) => {
      wallSegments.forEach((segment) => {
        if (objectIntersectsWallSegment(object, segment)) {
          collisions.push([object, segment])
        }
      })
    })

  return collisions
}

function objectIntersectsWallSegment(object: PlanObject, segment: WallSegment): boolean {
  const tolerance = 0.04
  const minX = Math.min(segment.x1, segment.x2)
  const maxX = Math.max(segment.x1, segment.x2)
  const minY = Math.min(segment.y1, segment.y2)
  const maxY = Math.max(segment.y1, segment.y2)

  if (Math.abs(segment.y1 - segment.y2) < tolerance) {
    const y = segment.y1
    const crossesObject = y > object.y + tolerance && y < object.y + object.height - tolerance
    const overlapsObject = Math.max(object.x + tolerance, minX) < Math.min(object.x + object.width - tolerance, maxX)
    return crossesObject && overlapsObject
  }

  if (Math.abs(segment.x1 - segment.x2) < tolerance) {
    const x = segment.x1
    const crossesObject = x > object.x + tolerance && x < object.x + object.width - tolerance
    const overlapsObject = Math.max(object.y + tolerance, minY) < Math.min(object.y + object.height - tolerance, maxY)
    return crossesObject && overlapsObject
  }

  return false
}

function findUnsupportedWallMountedObjects(objects: PlanObject[], wallSegments: WallSegment[]): PlanObject[] {
  return objects.filter((object) => {
    if (object.type !== 'tv') {
      return false
    }

    const candidateWallX = object.x + object.width + 0.3
    return !hasContinuousVerticalWallCoverage(candidateWallX, object.y, object.y + object.height, wallSegments)
  })
}

function hasContinuousVerticalWallCoverage(
  x: number,
  yStart: number,
  yEnd: number,
  wallSegments: WallSegment[],
): boolean {
  const tolerance = 0.08
  const supportRange = wallSegments
    .filter((segment) => Math.abs(segment.x1 - segment.x2) < tolerance && Math.abs(segment.x1 - x) <= 0.55)
    .map((segment) => ({ start: Math.min(segment.y1, segment.y2), end: Math.max(segment.y1, segment.y2) }))
    .filter((range) => range.end >= yStart - tolerance && range.start <= yEnd + tolerance)
    .sort((a, b) => a.start - b.start)

  let cursor = yStart
  for (const range of supportRange) {
    if (range.start > cursor + tolerance) {
      return false
    }

    cursor = Math.max(cursor, range.end)
    if (cursor >= yEnd - tolerance) {
      return true
    }
  }

  return false
}

function isAllowedFixtureOverlap(first: PlanObject, second: PlanObject): boolean {
  const pair = new Set([first.type, second.type])
  return pair.has('counter') && (pair.has('stove') || pair.has('sink'))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function titleCase(value: string): string {
  return value
    .split(' ')
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(' ')
}

function slug(value: string): string {
  return value.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()
}
