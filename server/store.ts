import type { AppConfig } from './config.js'
import { AppStore, type ExportArtifactRecord, type ProjectSummary, type RateLimitDecision, type SavedPlanVersion, type SessionRecordWithUser, type UserRecord } from './persistence.js'
import { PostgresStore } from './postgresStore.js'

type Awaitable<T> = T | Promise<T>
declare const process: { env: Record<string, string | undefined> }

export interface PersistenceStore {
  createUser(input: { email: string; passwordHash: string }): Awaitable<UserRecord>
  getUserByEmail(email: string): Awaitable<UserRecord | null>
  createSession(input: { userId: string; tokenHash: string; expiresAt: string }): Awaitable<{ id: string; userId: string; tokenHash: string; expiresAt: string; createdAt: string }>
  getSessionByTokenHash(tokenHash: string): Awaitable<SessionRecordWithUser | null>
  touchSession(sessionId: string): Awaitable<void>
  deleteSessionByTokenHash(tokenHash: string): Awaitable<void>
  listProjectsForUser(userId: string): Awaitable<ProjectSummary[]>
  getProjectSummaryForUser(userId: string, projectId: string): Awaitable<ProjectSummary | null>
  saveGeneratedPlan(input: {
    userId: string
    prompt: string
    answers: Record<string, string>
    clarifications: Array<{ question: string; answer: string }>
    requestedProjectId?: string
    result: import('../src/domain/orchestration.js').AiGenerateResponse
    projectTitle: string
  }): Awaitable<{ project: ProjectSummary; versionId: string; createdAt: string } | null>
  saveIteratedPlan(input: {
    userId: string
    projectId: string
    command: string
    result: import('../src/domain/orchestration.js').AiIterateResponse
  }): Awaitable<{ project: ProjectSummary; versionId: string; createdAt: string } | null>
  getLatestProjectSnapshot(userId: string, projectId: string): Awaitable<{ project: ProjectSummary; version: SavedPlanVersion | null } | null>
  getLatestExportArtifact(userId: string, projectId: string, kind: string): Awaitable<ExportArtifactRecord | null>
  recordAuditEvent(userId: string | null, projectId: string | null, eventType: string, details: unknown): Awaitable<void>
  consumeRateLimit(input: { scope: string; subjectKey: string; windowMs: number; max: number; now?: Date }): Awaitable<RateLimitDecision>
}

let storeSingleton: PersistenceStore | null = null

export function createPersistenceStore(config: AppConfig): PersistenceStore {
  if (storeSingleton) {
    return storeSingleton
  }

  if (process.env.VERCEL && !config.databaseUrl) {
    throw new Error('DATABASE_URL is required on Vercel. SQLite is only supported for local development and VPS deployments.')
  }

  storeSingleton = config.databaseUrl ? new PostgresStore(config.databaseUrl) : new AppStore(config.databaseFile)
  return storeSingleton
}
