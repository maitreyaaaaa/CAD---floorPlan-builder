import { z } from 'zod'
import { AppError } from './http.js'

export const promptWordLimit = 4000

export type AgentClarificationInput = {
  question: string
  answer: string
}

function countWords(value: string): number {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean).length
}

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(320)

const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters.')
  .max(128, 'Password is too long.')

const promptSchema = z
  .string()
  .trim()
  .min(1, 'Prompt is required.')
  .max(40000, 'Prompt is too long.')
  .refine((value) => countWords(value) <= promptWordLimit, {
    message: `Prompt must be ${promptWordLimit} words or fewer.`,
  })

const answerValueSchema = z.string().trim().min(1).max(500)

const clarificationSchema = z.object({
  question: z.string().trim().min(1).max(240),
  answer: z.string().trim().min(1).max(600),
})

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
})

export const loginSchema = signUpSchema

export const generateRequestSchema = z.object({
  prompt: promptSchema,
  answers: z.record(z.string(), answerValueSchema).default({}),
  clarifications: z.array(clarificationSchema).max(12).default([]),
  projectId: z.string().uuid().optional(),
})

export const iterateRequestSchema = z.object({
  command: z.string().trim().min(1).max(2000),
  projectId: z.string().uuid(),
  currentSceneGraph: z.unknown().optional(),
  currentPlan: z.unknown().optional(),
})

export function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed.', parsed.error.flatten())
  }

  return parsed.data
}

export function combinePromptWithClarifications(
  prompt: string,
  clarifications: AgentClarificationInput[],
): string {
  if (clarifications.length === 0) {
    return prompt
  }

  const lines = clarifications.map((item) => `- ${item.question}\n  Answer: ${item.answer}`)
  return `${prompt}\n\nPlanning clarifications:\n${lines.join('\n')}`
}

export function deriveProjectTitle(prompt: string): string {
  const compact = prompt
    .replace(/\s+/g, ' ')
    .trim()

  if (!compact) {
    return 'Untitled plan'
  }

  const firstSentence = compact.split(/[.!?]/)[0]?.trim() || compact
  const shortened = firstSentence.length > 72 ? `${firstSentence.slice(0, 69).trim()}...` : firstSentence
  return shortened || 'Untitled plan'
}

export function countPromptWords(prompt: string): number {
  return countWords(prompt)
}
