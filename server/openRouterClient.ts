import type { OrchestrationBrain, PlanPatch } from '../src/domain/orchestration.js'

type OpenRouterResult<T> =
  | {
      source: 'openrouter'
      data: T
    }
  | {
      source: 'fallback'
      warning: string
    }

const openRouterUrl = 'https://openrouter.ai/api/v1/chat/completions'
const openRouterTimeoutMs = 12000
const openRouterReferer = process.env.OPENROUTER_HTTP_REFERER || 'http://127.0.0.1:5173'
const openRouterTitle = process.env.OPENROUTER_APP_TITLE || 'Voice floorplan studio'

const brainSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    assumptions: { type: 'array', items: { type: 'string' } },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string' },
          label: { type: 'string' },
        },
        required: ['id', 'type', 'label'],
        additionalProperties: false,
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          relation: { type: 'string' },
        },
        required: ['from', 'to', 'relation'],
        additionalProperties: false,
      },
    },
    constraints: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          kind: {
            type: 'string',
            enum: ['inside-room', 'against-wall', 'clearance', 'adjacent', 'avoid-wall', 'avoid-overlap', 'mark-opening', 'dimensioned'],
          },
          targetId: { type: 'string' },
          relatedId: { type: ['string', 'null'] },
          value: { type: ['number', 'null'] },
          unit: { type: ['string', 'null'], enum: ['ft', 'in', null] },
          description: { type: 'string' },
        },
        required: ['id', 'kind', 'targetId', 'relatedId', 'value', 'unit', 'description'],
        additionalProperties: false,
      },
    },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          objectId: { type: 'string' },
          title: { type: 'string' },
          status: { type: 'string', enum: ['pending', 'planned', 'solved', 'repaired', 'blocked'] },
          rule: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['id', 'objectId', 'title', 'status', 'rule', 'evidence'],
        additionalProperties: false,
      },
    },
    missingQuestions: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'assumptions', 'nodes', 'edges', 'constraints', 'tasks', 'missingQuestions'],
  additionalProperties: false,
} as const

const patchSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    operations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['move', 'resize', 'rotate', 'replace', 'repair-wall', 'mark-opening'] },
          targetId: { type: 'string' },
          x: { type: ['number', 'null'] },
          y: { type: ['number', 'null'] },
          width: { type: ['number', 'null'] },
          height: { type: ['number', 'null'] },
          rotation: { type: ['number', 'null'] },
          reason: { type: 'string' },
        },
        required: ['type', 'targetId', 'x', 'y', 'width', 'height', 'rotation', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'operations'],
  additionalProperties: false,
} as const

export async function callOpenRouterBrain(prompt: string, answers: unknown): Promise<OpenRouterResult<OrchestrationBrain>> {
  return requestOpenRouterJson<OrchestrationBrain>({
    name: 'cad_scene_graph',
    schema: brainSchema,
    messages: [
      {
        role: 'system',
        content:
          'You are a CAD floorplan intent parser. Return only semantic scene-graph data, constraints, missing questions, and task planning. Do not invent final coordinates; a deterministic solver owns geometry.',
      },
      {
        role: 'user',
        content: JSON.stringify({ prompt, answers }, null, 2),
      },
    ],
  })
}

export async function callOpenRouterPatch(command: string, currentPlan: unknown): Promise<OpenRouterResult<PlanPatch>> {
  return requestOpenRouterJson<PlanPatch>({
    name: 'cad_plan_patch',
    schema: patchSchema,
    messages: [
      {
        role: 'system',
        content:
          'You are a CAD edit planner. Return semantic patch operations only. Do not create final coordinates unless they are explicitly present in the user command.',
      },
      {
        role: 'user',
        content: JSON.stringify({ command, currentPlan }, null, 2),
      },
    ],
  })
}

async function requestOpenRouterJson<T>({
  name,
  schema,
  messages,
}: {
  name: string
  schema: object
  messages: Array<{ role: 'system' | 'user'; content: string }>
}): Promise<OpenRouterResult<T>> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    return {
      source: 'fallback',
      warning: 'OPENROUTER_API_KEY is missing. Using deterministic local fallback.',
    }
  }

  try {
    const response = await fetch(openRouterUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': openRouterReferer,
        'X-OpenRouter-Title': openRouterTitle,
      },
      signal: AbortSignal.timeout(openRouterTimeoutMs),
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || 'openai/gpt-5.2',
        messages,
        temperature: 0.1,
        stream: false,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name,
            strict: true,
            schema,
          },
        },
      }),
    })

    if (!response.ok) {
      return {
        source: 'fallback',
        warning: `OpenRouter request failed with ${response.status}. Using deterministic local fallback.`,
      }
    }

    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> }
    const content = payload.choices?.[0]?.message?.content
    const text = typeof content === 'string' ? content : JSON.stringify(content)

    return {
      source: 'openrouter',
      data: JSON.parse(text) as T,
    }
  } catch {
    return {
      source: 'fallback',
      warning: 'OpenRouter request timed out, failed, or returned invalid JSON. Using deterministic local fallback.',
    }
  }
}
