import { describe, expect, it } from 'vitest'
import { examplePrompt, generateFloorplan, type PlanObject, type WallSegment } from './floorplan.js'

const furnitureTypes = new Set(['bed', 'nightstand', 'table', 'chair', 'sofa', 'desk', 'wardrobe', 'stairs', 'tv'])

function detailedPlan() {
  return generateFloorplan(examplePrompt, {})
}

function objectById(objects: PlanObject[], id: string): PlanObject {
  const object = objects.find((item) => item.id === id)
  if (!object) {
    throw new Error(`Missing object ${id}`)
  }

  return object
}

function segmentById(segments: WallSegment[], id: string): WallSegment {
  const segment = segments.find((item) => item.id === id)
  if (!segment) {
    throw new Error(`Missing segment ${id}`)
  }

  return segment
}

function wallIntersectsObject(segment: WallSegment, object: PlanObject): boolean {
  const tolerance = 0.04
  const minX = Math.min(segment.x1, segment.x2)
  const maxX = Math.max(segment.x1, segment.x2)
  const minY = Math.min(segment.y1, segment.y2)
  const maxY = Math.max(segment.y1, segment.y2)

  if (Math.abs(segment.y1 - segment.y2) < tolerance) {
    const y = segment.y1
    return (
      y > object.y + tolerance &&
      y < object.y + object.height - tolerance &&
      Math.max(object.x + tolerance, minX) < Math.min(object.x + object.width - tolerance, maxX)
    )
  }

  if (Math.abs(segment.x1 - segment.x2) < tolerance) {
    const x = segment.x1
    return (
      x > object.x + tolerance &&
      x < object.x + object.width - tolerance &&
      Math.max(object.y + tolerance, minY) < Math.min(object.y + object.height - tolerance, maxY)
    )
  }

  return false
}

describe('detailed house CAD layout', () => {
  it('keeps the dining table clear of the y=18 interior wall', () => {
    const plan = detailedPlan()
    const dining = objectById(plan.objects, 'dining')
    const wall = segmentById(plan.wallSegments, 'w-y18-b')

    expect(wallIntersectsObject(wall, dining)).toBe(false)
    expect(dining.y + dining.height).toBeLessThan(18)
  })

  it('repairs the vertical wall behind the TV instead of leaving an unmarked gap', () => {
    const plan = detailedPlan()
    const tv = objectById(plan.objects, 'tv')
    const repair = segmentById(plan.wallSegments, 'w-x31-tv-repair')

    expect(repair.x1).toBe(31)
    expect(Math.min(repair.y1, repair.y2)).toBeLessThanOrEqual(tv.y + tv.height)
    expect(Math.max(repair.y1, repair.y2)).toBeGreaterThanOrEqual(tv.y)
    expect(plan.validations.some((item) => item.text.includes('unmarked wall opening'))).toBe(false)
  })

  it('uses a vertical rotated coffee table', () => {
    const plan = detailedPlan()
    const coffeeTable = objectById(plan.objects, 'center-table')

    expect(coffeeTable.height).toBeGreaterThan(coffeeTable.width)
    expect(coffeeTable.rotation).toBe(90)
  })

  it('keeps furniture clear of wall segments', () => {
    const plan = detailedPlan()
    const furniture = plan.objects.filter((object) => furnitureTypes.has(object.type))
    const collisions = furniture.flatMap((object) =>
      plan.wallSegments.filter((segment) => wallIntersectsObject(segment, object)).map((segment) => [object.id, segment.id]),
    )

    expect(collisions).toEqual([])
    expect(plan.validations.some((item) => item.text === 'Furniture clears wall segments.')).toBe(true)
  })
})
