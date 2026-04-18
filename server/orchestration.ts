import { floorplanToDxf } from '../src/domain/dxfExport.js'
import {
  applyIterationToAnswers,
  examplePrompt,
  generateFloorplan,
  type AnswerMap,
  type Floorplan,
  type PlanningTask,
} from '../src/domain/floorplan.js'
import {
  validationMessagesToIssues,
  type AiGenerateResponse,
  type AiIterateResponse,
  type LayoutConstraint,
  type OrchestrationBrain,
  type PlacementTask,
  type PlanPatch,
  type ValidationIssue,
} from '../src/domain/orchestration.js'
import { callOpenRouterBrain, callOpenRouterPatch } from './openRouterClient.js'

type BrainResult = {
  source: 'openrouter' | 'fallback'
  brain: OrchestrationBrain
  warning?: string
}

export async function generateCadPlan(prompt: string, answers: AnswerMap = {}): Promise<AiGenerateResponse> {
  const brainResult = await collectContext(prompt, answers)
  const plan = solveGeometry(prompt, answers)
  const sceneGraph = buildSceneGraph(plan, brainResult.brain)
  const tasks = planTasks(plan, brainResult.brain)
  const diagnostics = validateAndRepair(plan)
  const dxf = exportCad(plan)

  return {
    source: brainResult.source,
    summary: brainResult.brain.summary,
    assumptions: brainResult.brain.assumptions,
    questions: brainResult.brain.missingQuestions.length > 0 ? brainResult.brain.missingQuestions : plan.intent.missingRequired.map((question) => question.label),
    sceneGraph,
    plan,
    tasks,
    diagnostics,
    dxf,
    warning: brainResult.warning,
  }
}

export async function iterateCadPlan(command: string, currentPlan?: Floorplan): Promise<AiIterateResponse> {
  const patchResult = await callOpenRouterPatch(command, currentPlan ?? null)
  const patch = patchResult.source === 'openrouter' ? patchResult.data : fallbackPatch(command)
  const prompt = currentPlan?.intent.prompt || examplePrompt
  const answers = currentPlan ? answersFromPlan(currentPlan) : {}
  const nextAnswers = applyIterationToAnswers(command, answers)
  const plan = solveGeometry(prompt, nextAnswers)
  const brain = fallbackBrain(prompt, plan)

  return {
    source: patchResult.source,
    summary: patch.summary,
    patch,
    sceneGraph: buildSceneGraph(plan, brain),
    plan,
    tasks: planTasks(plan, brain),
    diagnostics: validateAndRepair(plan),
    dxf: exportCad(plan),
    warning: patchResult.source === 'fallback' ? patchResult.warning : undefined,
  }
}

export async function collectContext(prompt: string, answers: AnswerMap): Promise<BrainResult> {
  const result = await callOpenRouterBrain(prompt, answers)
  const fallbackPlan = generateFloorplan(prompt || examplePrompt, answers)

  if (result.source === 'openrouter') {
    return {
      source: 'openrouter',
      brain: result.data,
    }
  }

  return {
    source: 'fallback',
    brain: fallbackBrain(prompt, fallbackPlan),
    warning: result.warning,
  }
}

export function buildSceneGraph(plan: Floorplan, brain: OrchestrationBrain): AiGenerateResponse['sceneGraph'] {
  return {
    nodes: brain.nodes.length > 0 ? brain.nodes : plan.graph.nodes,
    edges: brain.edges.length > 0 ? brain.edges : plan.graph.edges,
    constraints: brain.constraints.length > 0 ? brain.constraints : constraintsFromPlan(plan),
  }
}

export function planTasks(plan: Floorplan, brain: OrchestrationBrain): Array<PlanningTask | PlacementTask> {
  return brain.tasks.length > 0 ? brain.tasks : plan.tasks
}

export function solveGeometry(prompt: string, answers: AnswerMap): Floorplan {
  return generateFloorplan(prompt || examplePrompt, answers)
}

export function validateAndRepair(plan: Floorplan): ValidationIssue[] {
  return validationMessagesToIssues(plan.validations)
}

export function exportCad(plan: Floorplan): string {
  return floorplanToDxf(plan)
}

function fallbackBrain(prompt: string, plan: Floorplan): OrchestrationBrain {
  return {
    summary: 'Deterministic fallback scene graph generated locally.',
    assumptions: plan.intent.assumptions,
    nodes: plan.graph.nodes,
    edges: plan.graph.edges,
    constraints: constraintsFromPlan(plan),
    tasks: plan.objects.map((object) => ({
      id: `place-${object.id}`,
      objectId: object.id,
      title: `Place ${object.label.replace(/\n/g, ' ')}`,
      status: 'solved',
      rule: object.meta || 'Placed by deterministic solver',
      evidence: prompt || plan.intent.prompt,
    })),
    missingQuestions: plan.intent.missingRequired.map((question) => question.label),
  }
}

function constraintsFromPlan(plan: Floorplan): LayoutConstraint[] {
  return plan.objects
    .filter((object) => object.type !== 'room' && object.type !== 'porch')
    .flatMap((object) => [
      {
        id: `${object.id}-inside`,
        kind: 'inside-room' as const,
        targetId: object.id,
        relatedId: object.roomId || 'house',
        description: `${object.label} must stay inside ${object.roomId || 'the building boundary'}.`,
      },
      {
        id: `${object.id}-avoid-overlap`,
        kind: 'avoid-overlap' as const,
        targetId: object.id,
        description: `${object.label} must not overlap walls or unrelated furniture.`,
      },
    ])
}

function fallbackPatch(command: string): PlanPatch {
  return {
    summary: `Deterministic local patch for: ${command}`,
    operations: [
      {
        type: 'replace',
        targetId: 'context',
        reason: 'Command is applied through deterministic answer updates and full geometry regeneration.',
      },
    ],
  }
}

function answersFromPlan(plan: Floorplan): AnswerMap {
  return {
    planFacing: plan.intent.context.planFacing,
    roomSize: `${plan.intent.context.width} by ${plan.intent.context.depth} ft`,
    roomType: plan.intent.context.roomName,
    entranceSide: plan.intent.context.entranceSide,
    doorSide: plan.intent.context.doorSide,
    windowSide: plan.intent.context.windowSide ?? '',
    wallThickness: String(plan.intent.context.wallThickness),
    clearance: String(plan.intent.context.clearance),
  }
}
