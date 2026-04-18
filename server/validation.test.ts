import { describe, expect, it } from 'vitest'
import { AppError } from './http.js'
import { combinePromptWithClarifications, countPromptWords, deriveProjectTitle, generateRequestSchema, parseOrThrow, promptWordLimit } from './validation.js'

describe('validation helpers', () => {
  it('counts prompt words', () => {
    expect(countPromptWords('Design a three bedroom home')).toBe(5)
  })

  it('rejects prompts over the configured word limit', () => {
    const veryLongPrompt = Array.from({ length: promptWordLimit + 1 }, () => 'room').join(' ')

    expect(() =>
      parseOrThrow(generateRequestSchema, {
        prompt: veryLongPrompt,
        answers: {},
        clarifications: [],
      }),
    ).toThrow(AppError)
  })

  it('combines prompt clarifications into a stable format', () => {
    const result = combinePromptWithClarifications('Design a house', [
      { question: 'Which side is north?', answer: 'Top' },
    ])

    expect(result).toContain('Planning clarifications:')
    expect(result).toContain('Which side is north?')
    expect(result).toContain('Answer: Top')
  })

  it('derives a short project title from the prompt', () => {
    const title = deriveProjectTitle('Design a detailed 42 by 30 foot 3 bedroom house floorplan. North is on top.')
    expect(title).toBe('Design a detailed 42 by 30 foot 3 bedroom house floorplan')
  })
})
