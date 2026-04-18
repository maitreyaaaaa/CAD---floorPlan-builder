import { DxfWriter, point3d } from '@tarikjabiri/dxf'
import type { DimensionLine, Floorplan, PlanObject } from './floorplan.js'
import { formatFeet, labelFitsObject, textScaleForObject } from './floorplan.js'

const LAYERS = {
  walls: 'A-WALL',
  openings: 'A-OPENING',
  furniture: 'A-FURNITURE',
  fixtures: 'A-FIXTURE',
  power: 'E-POWER',
  roomTags: 'A-ROOM-TAGS',
  dimensions: 'A-DIMS',
  text: 'A-TEXT',
}

const exportedLabelTypes = new Set<PlanObject['type']>(['bed', 'sofa', 'table'])

export function floorplanToDxf(plan: Floorplan): string {
  const dxf = new DxfWriter()

  Object.values(LAYERS).forEach((layerName, index) => {
    dxf.addLayer(layerName, index + 1, 'CONTINUOUS')
  })

  drawWalls(dxf, plan)
  plan.objects.filter((object) => object.type === 'room').forEach((object) => drawRoomTag(dxf, object))
  plan.objects.filter((object) => object.type !== 'room').forEach((object) => drawObject(dxf, object))
  plan.dimensions.forEach((dimension) => drawDimension(dxf, dimension))

  dxf.addText(
    point3d(0, -2.6),
    0.28,
    `Generated from approved context: ${plan.intent.context.roomName}, ${formatFeet(
      plan.intent.context.width,
    )} x ${formatFeet(
      plan.intent.context.depth,
    )}`,
    { layerName: LAYERS.text },
  )

  return dxf.stringify()
}

export function downloadTextFile(filename: string, contents: string, mimeType: string) {
  const blob = new Blob([contents], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function drawWalls(dxf: DxfWriter, plan: Floorplan) {
  const wall = { layerName: LAYERS.walls, colorNumber: 7 }
  plan.wallSegments.forEach((segment) => {
    dxf.addLine(point3d(segment.x1, segment.y1), point3d(segment.x2, segment.y2), wall)
  })
}

function drawObject(dxf: DxfWriter, object: PlanObject) {
  const layerName = layerForObject(object)

  if (object.type === 'door') {
    drawRectangleLines(dxf, object, layerName)
    drawDoorSwing(dxf, object)
  } else if (object.type === 'toilet') {
    dxf.addCircle(point3d(object.x + object.width / 2, object.y + object.height * 0.6), object.width * 0.33, { layerName })
    drawRectangleLines(dxf, { ...object, y: object.y, height: 0.35 }, layerName)
  } else if (object.type === 'sink') {
    drawRectangleLines(dxf, object, layerName)
    dxf.addCircle(point3d(object.x + object.width / 2, object.y + object.height / 2), Math.min(object.width, object.height) * 0.28, { layerName })
  } else if (object.type === 'shower') {
    drawRectangleLines(dxf, object, layerName)
    dxf.addLine(point3d(object.x, object.y), point3d(object.x + object.width, object.y + object.height), { layerName })
  } else if (object.type === 'stove') {
    drawRectangleLines(dxf, object, layerName)
    dxf.addCircle(point3d(object.x + 0.32, object.y + 0.32), 0.16, { layerName })
    dxf.addCircle(point3d(object.x + object.width - 0.32, object.y + 0.32), 0.16, { layerName })
    dxf.addCircle(point3d(object.x + 0.32, object.y + object.height - 0.32), 0.16, { layerName })
    dxf.addCircle(point3d(object.x + object.width - 0.32, object.y + object.height - 0.32), 0.16, { layerName })
  } else if (object.type === 'stairs') {
    drawRectangleLines(dxf, object, layerName)
    for (let step = 0; step < 7; step += 1) {
      const y = object.y + 0.4 + step * 0.7
      dxf.addLine(point3d(object.x, y), point3d(object.x + object.width, y), { layerName })
    }
  } else if (object.shape === 'circle') {
    dxf.addCircle(point3d(object.x + object.width / 2, object.y + object.height / 2), object.width / 2, {
      layerName,
    })
  } else {
    drawRectangleLines(dxf, object, layerName)
  }

  if (object.type === 'socket') {
    dxf.addLine(point3d(object.x, object.y), point3d(object.x + object.width, object.y + object.height), {
      layerName,
    })
    dxf.addLine(point3d(object.x + object.width, object.y), point3d(object.x, object.y + object.height), {
      layerName,
    })
  }

  if (!exportedLabelTypes.has(object.type)) {
    return
  }

  if (labelFitsObject(object)) {
    dxf.addText(
      point3d(object.x + object.width / 2 - object.label.length * 0.06, object.y + object.height / 2),
      textScaleForObject(object),
      object.label,
      {
        layerName: LAYERS.text,
      },
    )
  } else {
    const { x: labelX, y: labelY } = outsideLabelPosition(object)
    dxf.addLine(point3d(object.x + object.width / 2, object.y + object.height / 2), point3d(labelX, labelY), {
      layerName: LAYERS.text,
    })
    dxf.addText(point3d(labelX, labelY), 0.22, object.label, {
      layerName: LAYERS.text,
    })
  }
}

function drawRoomTag(dxf: DxfWriter, object: PlanObject) {
  const lines = object.label.split('\n')
  const x = object.x + object.width / 2 - 1.2
  const y = object.y + object.height / 2 + (lines.length - 1) * 0.2
  lines.forEach((line, index) => {
    dxf.addText(point3d(x, y - index * 0.42), 0.32, line, { layerName: LAYERS.roomTags })
  })
}

function drawRectangleLines(dxf: DxfWriter, object: PlanObject, layerName: string) {
  dxf.addLine(point3d(object.x, object.y), point3d(object.x + object.width, object.y), { layerName })
  dxf.addLine(point3d(object.x + object.width, object.y), point3d(object.x + object.width, object.y + object.height), {
    layerName,
  })
  dxf.addLine(point3d(object.x + object.width, object.y + object.height), point3d(object.x, object.y + object.height), {
    layerName,
  })
  dxf.addLine(point3d(object.x, object.y + object.height), point3d(object.x, object.y), { layerName })
}

function drawDoorSwing(dxf: DxfWriter, object: PlanObject) {
  const layerName = LAYERS.openings
  const horizontal = object.width > object.height
  const radius = horizontal ? object.width : object.height
  const hingeX = object.side === 'east' ? object.x + object.width : object.x
  const hingeY = object.side === 'north' ? object.y + object.height : object.y
  const endX = horizontal ? hingeX + radius : hingeX + (object.side === 'east' ? -radius : radius)
  const endY = horizontal ? hingeY + (object.side === 'north' ? -radius : radius) : hingeY

  dxf.addLine(point3d(hingeX, hingeY), point3d(endX, endY), { layerName })
}

function layerForObject(object: PlanObject): string {
  if (object.type === 'socket') {
    return LAYERS.power
  }

  if (object.type === 'door' || object.type === 'window') {
    return LAYERS.openings
  }

  if (['toilet', 'sink', 'shower', 'stove', 'counter'].includes(object.type)) {
    return LAYERS.fixtures
  }

  return LAYERS.furniture
}

function outsideLabelPosition(object: PlanObject): { x: number; y: number } {
  if (object.type === 'socket') {
    return {
      x: Math.max(0.35, object.x - 1.15),
      y: object.y - 0.28,
    }
  }

  if (object.type === 'door' && object.side === 'east') {
    return {
      x: object.x + object.width + 0.35,
      y: object.y + object.height / 2,
    }
  }

  if (object.type === 'door' && object.side === 'west') {
    return {
      x: Math.max(0.35, object.x - 1.2),
      y: object.y + object.height / 2,
    }
  }

  return {
    x: object.x + object.width + 0.25,
    y: object.y + object.height + 0.32,
  }
}

function drawDimension(dxf: DxfWriter, dimension: DimensionLine) {
  const layer = { layerName: LAYERS.dimensions, colorNumber: 4 }

  if (dimension.axis === 'horizontal') {
    const y = dimension.y1 + dimension.offset
    dxf.addLine(point3d(dimension.x1, y), point3d(dimension.x2, y), layer)
    dxf.addLine(point3d(dimension.x1, dimension.y1), point3d(dimension.x1, y), layer)
    dxf.addLine(point3d(dimension.x2, dimension.y2), point3d(dimension.x2, y), layer)
    dxf.addText(point3d((dimension.x1 + dimension.x2) / 2 - 0.5, y + 0.18), 0.28, dimension.label, layer)
    return
  }

  const x = dimension.x1 + dimension.offset
  dxf.addLine(point3d(x, dimension.y1), point3d(x, dimension.y2), layer)
  dxf.addLine(point3d(dimension.x1, dimension.y1), point3d(x, dimension.y1), layer)
  dxf.addLine(point3d(dimension.x2, dimension.y2), point3d(x, dimension.y2), layer)
  dxf.addText(point3d(x + 0.18, (dimension.y1 + dimension.y2) / 2), 0.28, dimension.label, layer)
}
