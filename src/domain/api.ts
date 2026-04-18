import type { AnswerMap } from './floorplan.js'
import type { AiGenerateResponse, AiIterateResponse } from './orchestration.js'

export type AuthUser = {
  id: string
  email: string
}

export type ProjectSummary = {
  id: string
  title: string
  updatedAt: string
  lastPrompt: string
  lastSummary: string
}

export type AgentClarification = {
  question: string
  answer: string
}

export type AuthSessionResponse =
  | {
      authenticated: false
    }
  | {
      authenticated: true
      user: AuthUser
    }

export type AuthResponse = {
  user: AuthUser
}

export type ProjectsResponse = {
  projects: ProjectSummary[]
}

export type SavedPlanVersion = {
  id: string
  projectId: string
  prompt: string
  answers: AnswerMap
  clarifications: AgentClarification[]
  command?: string
  result: AiGenerateResponse
  createdAt: string
}

export type ProjectSnapshotResponse = {
  project: ProjectSummary
  version: SavedPlanVersion | null
}

export type GenerateApiResponse = AiGenerateResponse & {
  project: ProjectSummary
  versionId: string
  savedAt: string
  promptWordCount: number
}

export type IterateApiResponse = AiIterateResponse & {
  project: ProjectSummary
  versionId: string
  savedAt: string
}
