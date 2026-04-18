import type { AnswerMap, Floorplan, PlanningTask, SceneGraphEdge, SceneGraphNode, ValidationMessage } from './floorplan.js'

export type LayoutConstraintKind =
  | 'inside-room'
  | 'against-wall'
  | 'clearance'
  | 'adjacent'
  | 'avoid-wall'
  | 'avoid-overlap'
  | 'mark-opening'
  | 'dimensioned'

export type LayoutConstraint = {
  id: string
  kind: LayoutConstraintKind
  targetId: string
  relatedId?: string
  value?: number
  unit?: 'ft' | 'in'
  description: string
}

export type PlacementTask = {
  id: string
  objectId: string
  title: string
  status: 'pending' | 'planned' | 'solved' | 'repaired' | 'blocked'
  rule: string
  evidence: string
}

export type PlanPatchOperation = {
  type: 'move' | 'resize' | 'rotate' | 'replace' | 'repair-wall' | 'mark-opening'
  targetId: string
  x?: number
  y?: number
  width?: number
  height?: number
  rotation?: number
  reason: string
}

export type PlanPatch = {
  summary: string
  operations: PlanPatchOperation[]
}

export type ValidationIssue = {
  id: string
  severity: 'ok' | 'warning' | 'error'
  targetId?: string
  message: string
  repair?: string
}

export type OrchestrationBrain = {
  summary: string
  assumptions: string[]
  nodes: SceneGraphNode[]
  edges: SceneGraphEdge[]
  constraints: LayoutConstraint[]
  tasks: PlacementTask[]
  missingQuestions: string[]
}

export type AiGenerateRequest = {
  prompt: string
  answers?: AnswerMap
}

export type AiGenerateResponse = {
  source: 'openrouter' | 'fallback'
  summary?: string
  assumptions?: string[]
  questions: string[]
  sceneGraph: {
    nodes: SceneGraphNode[]
    edges: SceneGraphEdge[]
    constraints: LayoutConstraint[]
  }
  plan: Floorplan
  tasks: Array<PlanningTask | PlacementTask>
  diagnostics: ValidationIssue[]
  dxf: string
  warning?: string
}

export type AiIterateRequest = {
  command: string
  currentSceneGraph?: AiGenerateResponse['sceneGraph']
  currentPlan?: Floorplan
}

export type AiIterateResponse = {
  source: 'openrouter' | 'fallback'
  summary?: string
  patch: PlanPatch
  sceneGraph: AiGenerateResponse['sceneGraph']
  plan: Floorplan
  tasks: Array<PlanningTask | PlacementTask>
  diagnostics: ValidationIssue[]
  dxf: string
  warning?: string
}

export function validationMessagesToIssues(messages: ValidationMessage[]): ValidationIssue[] {
  return messages.map((message, index) => ({
    id: `validation-${index + 1}`,
    severity: message.level === 'ok' ? 'ok' : 'warning',
    message: message.text,
  }))
}
