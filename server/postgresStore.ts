import { randomUUID } from 'node:crypto'
import { attachDatabasePool } from '@vercel/functions'
import { Pool } from 'pg'
import type { AnswerMap, Floorplan } from '../src/domain/floorplan.js'
import type { AiGenerateResponse, AiIterateResponse } from '../src/domain/orchestration.js'
import type {
  ExportArtifactRecord,
  ProjectSummary,
  RateLimitDecision,
  SavedPlanVersion,
  SessionRecordWithUser,
  UserRecord,
} from './persistence.js'

function nowIso(): string {
  return new Date().toISOString()
}

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) {
    return fallback
  }

  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function fileSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'plan'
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

export class PostgresStore {
  private pool: Pool

  private ready: Promise<void>

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      allowExitOnIdle: true,
    })
    attachDatabasePool(this.pool)
    this.ready = this.ensureSchema()
  }

  private async ensureSchema() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plan_versions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        source TEXT NOT NULL,
        prompt TEXT NOT NULL,
        answers_json TEXT NOT NULL,
        clarifications_json TEXT NOT NULL,
        command_text TEXT,
        summary TEXT,
        assumptions_json TEXT NOT NULL,
        questions_json TEXT NOT NULL,
        scene_graph_json TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        tasks_json TEXT NOT NULL,
        diagnostics_json TEXT NOT NULL,
        dxf_text TEXT NOT NULL,
        warning_text TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS export_artifacts (
        id TEXT PRIMARY KEY,
        plan_version_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        filename TEXT NOT NULL,
        content_type TEXT NOT NULL,
        content_text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_turns (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS clarification_answers (
        id TEXT PRIMARY KEY,
        plan_version_id TEXT NOT NULL,
        question_text TEXT NOT NULL,
        answer_text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        project_id TEXT,
        event_type TEXT NOT NULL,
        details_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rate_limit_buckets (
        scope TEXT NOT NULL,
        subject_key TEXT NOT NULL,
        bucket_start TEXT NOT NULL,
        count INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        PRIMARY KEY (scope, subject_key, bucket_start)
      );
    `)
  }

  private async execute<T>(work: () => Promise<T>): Promise<T> {
    await this.ready
    return work()
  }

  async createUser(input: { email: string; passwordHash: string }): Promise<UserRecord> {
    return this.execute(async () => {
      const record: UserRecord = {
        id: randomUUID(),
        email: input.email,
        passwordHash: input.passwordHash,
        createdAt: nowIso(),
      }

      await this.pool.query(
        'INSERT INTO users (id, email, password_hash, created_at) VALUES ($1, $2, $3, $4)',
        [record.id, record.email, record.passwordHash, record.createdAt],
      )

      return record
    })
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    return this.execute(async () => {
      const row = (
        await this.pool.query('SELECT id, email, password_hash, created_at FROM users WHERE email = $1', [email])
      ).rows[0] as { id: string; email: string; password_hash: string; created_at: string } | undefined

      if (!row) {
        return null
      }

      return {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        createdAt: row.created_at,
      }
    })
  }

  async createSession(input: { userId: string; tokenHash: string; expiresAt: string }) {
    return this.execute(async () => {
      const createdAt = nowIso()
      const id = randomUUID()
      await this.pool.query(
        'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES ($1, $2, $3, $4, $5, $6)',
        [id, input.userId, input.tokenHash, input.expiresAt, createdAt, createdAt],
      )

      return { id, ...input, createdAt }
    })
  }

  async getSessionByTokenHash(tokenHash: string): Promise<SessionRecordWithUser | null> {
    return this.execute(async () => {
      const row = (
        await this.pool.query(
          `SELECT sessions.id, sessions.user_id, sessions.expires_at, users.email
           FROM sessions
           JOIN users ON users.id = sessions.user_id
           WHERE sessions.token_hash = $1`,
          [tokenHash],
        )
      ).rows[0] as { id: string; user_id: string; expires_at: string; email: string } | undefined

      if (!row) {
        return null
      }

      return {
        id: row.id,
        userId: row.user_id,
        email: row.email,
        expiresAt: row.expires_at,
      }
    })
  }

  async touchSession(sessionId: string) {
    return this.execute(async () => {
      await this.pool.query('UPDATE sessions SET last_seen_at = $1 WHERE id = $2', [nowIso(), sessionId])
    })
  }

  async deleteSessionByTokenHash(tokenHash: string) {
    return this.execute(async () => {
      await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash])
    })
  }

  async listProjectsForUser(userId: string): Promise<ProjectSummary[]> {
    return this.execute(async () => {
      const rows = (
        await this.pool.query(
          `SELECT
              p.id,
              p.title,
              p.updated_at,
              COALESCE((SELECT prompt FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_prompt,
              COALESCE((SELECT summary FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_summary
           FROM projects p
           WHERE p.user_id = $1
           ORDER BY p.updated_at DESC`,
          [userId],
        )
      ).rows as Array<{
        id: string
        title: string
        updated_at: string
        last_prompt: string
        last_summary: string
      }>

      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        updatedAt: row.updated_at,
        lastPrompt: row.last_prompt,
        lastSummary: row.last_summary,
      }))
    })
  }

  async getProjectSummaryForUser(userId: string, projectId: string): Promise<ProjectSummary | null> {
    return this.execute(async () => {
      const row = (
        await this.pool.query(
          `SELECT
              p.id,
              p.title,
              p.updated_at,
              COALESCE((SELECT prompt FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_prompt,
              COALESCE((SELECT summary FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_summary
           FROM projects p
           WHERE p.user_id = $1 AND p.id = $2`,
          [userId, projectId],
        )
      ).rows[0] as
        | { id: string; title: string; updated_at: string; last_prompt: string; last_summary: string }
        | undefined

      if (!row) {
        return null
      }

      return {
        id: row.id,
        title: row.title,
        updatedAt: row.updated_at,
        lastPrompt: row.last_prompt,
        lastSummary: row.last_summary,
      }
    })
  }

  private async createProject(userId: string, title: string) {
    const project = {
      id: randomUUID(),
      userId,
      title,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }

    await this.pool.query(
      'INSERT INTO projects (id, user_id, title, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)',
      [project.id, project.userId, project.title, project.createdAt, project.updatedAt],
    )

    return project
  }

  private async insertConversationTurn(projectId: string, role: 'user' | 'assistant', content: string) {
    await this.pool.query(
      'INSERT INTO conversation_turns (id, project_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), projectId, role, content, nowIso()],
    )
  }

  private async insertAuditEvent(userId: string | null, projectId: string | null, eventType: string, details: unknown) {
    await this.pool.query(
      'INSERT INTO audit_events (id, user_id, project_id, event_type, details_json, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [randomUUID(), userId, projectId, eventType, JSON.stringify(details ?? {}), nowIso()],
    )
  }

  async recordAuditEvent(userId: string | null, projectId: string | null, eventType: string, details: unknown) {
    return this.execute(async () => {
      await this.insertAuditEvent(userId, projectId, eventType, details)
    })
  }

  private async persistPlanVersion(input: {
    projectId: string
    prompt: string
    answers: AnswerMap
    clarifications: Array<{ question: string; answer: string }>
    command?: string
    result: AiGenerateResponse
  }) {
    const versionId = randomUUID()
    const createdAt = nowIso()

    await this.pool.query(
      `INSERT INTO plan_versions (
        id, project_id, source, prompt, answers_json, clarifications_json, command_text, summary,
        assumptions_json, questions_json, scene_graph_json, plan_json, tasks_json, diagnostics_json,
        dxf_text, warning_text, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        versionId,
        input.projectId,
        input.result.source,
        input.prompt,
        JSON.stringify(input.answers),
        JSON.stringify(input.clarifications),
        input.command ?? null,
        input.result.summary ?? '',
        JSON.stringify(input.result.assumptions ?? []),
        JSON.stringify(input.result.questions),
        JSON.stringify(input.result.sceneGraph),
        JSON.stringify(input.result.plan),
        JSON.stringify(input.result.tasks),
        JSON.stringify(input.result.diagnostics),
        input.result.dxf,
        input.result.warning ?? null,
        createdAt,
      ],
    )

    for (const clarification of input.clarifications) {
      await this.pool.query(
        'INSERT INTO clarification_answers (id, plan_version_id, question_text, answer_text, created_at) VALUES ($1, $2, $3, $4, $5)',
        [randomUUID(), versionId, clarification.question, clarification.answer, createdAt],
      )
    }

    const baseName = `${fileSlug(await this.getProjectTitle(input.projectId))}-${createdAt.slice(0, 10)}`
    await this.pool.query(
      'INSERT INTO export_artifacts (id, plan_version_id, kind, filename, content_type, content_text, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [randomUUID(), versionId, 'dxf', `${baseName}.dxf`, 'application/dxf', input.result.dxf, createdAt],
    )

    await this.pool.query(
      'INSERT INTO export_artifacts (id, plan_version_id, kind, filename, content_type, content_text, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        randomUUID(),
        versionId,
        'json',
        `${baseName}.json`,
        'application/json',
        JSON.stringify(input.result.plan, null, 2),
        createdAt,
      ],
    )

    await this.pool.query('UPDATE projects SET updated_at = $1 WHERE id = $2', [createdAt, input.projectId])
    return { versionId, createdAt }
  }

  private async getProjectTitle(projectId: string): Promise<string> {
    const row = (await this.pool.query('SELECT title FROM projects WHERE id = $1', [projectId])).rows[0] as
      | { title: string }
      | undefined

    return row?.title || 'plan'
  }

  async saveGeneratedPlan(input: {
    userId: string
    prompt: string
    answers: AnswerMap
    clarifications: Array<{ question: string; answer: string }>
    requestedProjectId?: string
    result: AiGenerateResponse
    projectTitle: string
  }): Promise<{ project: ProjectSummary; versionId: string; createdAt: string } | null> {
    return this.execute(async () => {
      let project = input.requestedProjectId ? await this.getProjectSummaryForUser(input.userId, input.requestedProjectId) : null

      if (!project && input.requestedProjectId) {
        return null
      }

      if (!project) {
        const created = await this.createProject(input.userId, input.projectTitle)
        project = {
          id: created.id,
          title: created.title,
          updatedAt: created.updatedAt,
          lastPrompt: '',
          lastSummary: '',
        }
      }

      const saved = await this.persistPlanVersion({
        projectId: project.id,
        prompt: input.prompt,
        answers: input.answers,
        clarifications: input.clarifications,
        result: input.result,
      })

      await this.insertConversationTurn(project.id, 'user', input.prompt)
      await this.insertConversationTurn(project.id, 'assistant', input.result.summary ?? 'Plan generated.')
      await this.insertAuditEvent(input.userId, project.id, 'plan.generated', {
        source: input.result.source,
        warning: input.result.warning ?? null,
      })

      const latestProject = await this.getProjectSummaryForUser(input.userId, project.id)
      if (!latestProject) {
        throw new Error('Failed to reload saved project.')
      }

      return {
        project: latestProject,
        versionId: saved.versionId,
        createdAt: saved.createdAt,
      }
    })
  }

  async saveIteratedPlan(input: {
    userId: string
    projectId: string
    command: string
    result: AiIterateResponse
  }): Promise<{ project: ProjectSummary; versionId: string; createdAt: string } | null> {
    return this.execute(async () => {
      const project = await this.getProjectSummaryForUser(input.userId, input.projectId)
      if (!project) {
        return null
      }

      const aiResult: AiGenerateResponse = {
        source: input.result.source,
        summary: input.result.summary,
        assumptions: [],
        questions: [],
        sceneGraph: input.result.sceneGraph,
        plan: input.result.plan,
        tasks: input.result.tasks,
        diagnostics: input.result.diagnostics,
        dxf: input.result.dxf,
        warning: input.result.warning,
      }

      const saved = await this.persistPlanVersion({
        projectId: project.id,
        prompt: input.result.plan.intent.prompt,
        answers: answersFromPlan(input.result.plan),
        clarifications: [],
        command: input.command,
        result: aiResult,
      })

      await this.insertConversationTurn(project.id, 'user', input.command)
      await this.insertConversationTurn(project.id, 'assistant', input.result.summary ?? `Updated the plan for: ${input.command}`)
      await this.insertAuditEvent(input.userId, project.id, 'plan.iterated', {
        source: input.result.source,
        warning: input.result.warning ?? null,
      })

      const latestProject = await this.getProjectSummaryForUser(input.userId, project.id)
      if (!latestProject) {
        throw new Error('Failed to reload saved project.')
      }

      return {
        project: latestProject,
        versionId: saved.versionId,
        createdAt: saved.createdAt,
      }
    })
  }

  async getLatestProjectSnapshot(
    userId: string,
    projectId: string,
  ): Promise<{ project: ProjectSummary; version: SavedPlanVersion | null } | null> {
    return this.execute(async () => {
      const project = await this.getProjectSummaryForUser(userId, projectId)
      if (!project) {
        return null
      }

      const row = (
        await this.pool.query(
          `SELECT
            id, project_id, prompt, answers_json, clarifications_json, command_text, source, summary,
            assumptions_json, questions_json, scene_graph_json, plan_json, tasks_json, diagnostics_json,
            dxf_text, warning_text, created_at
           FROM plan_versions
           WHERE project_id = $1
           ORDER BY created_at DESC
           LIMIT 1`,
          [projectId],
        )
      ).rows[0] as
        | {
            id: string
            project_id: string
            prompt: string
            answers_json: string
            clarifications_json: string
            command_text: string | null
            source: 'openrouter' | 'fallback'
            summary: string | null
            assumptions_json: string
            questions_json: string
            scene_graph_json: string
            plan_json: string
            tasks_json: string
            diagnostics_json: string
            dxf_text: string
            warning_text: string | null
            created_at: string
          }
        | undefined

      if (!row) {
        return { project, version: null }
      }

      const version: SavedPlanVersion = {
        id: row.id,
        projectId: row.project_id,
        prompt: row.prompt,
        answers: parseJson<AnswerMap>(row.answers_json, {}),
        clarifications: parseJson<Array<{ question: string; answer: string }>>(row.clarifications_json, []),
        command: row.command_text ?? undefined,
        result: {
          source: row.source,
          summary: row.summary ?? undefined,
          assumptions: parseJson<string[]>(row.assumptions_json, []),
          questions: parseJson<string[]>(row.questions_json, []),
          sceneGraph: parseJson<AiGenerateResponse['sceneGraph']>(row.scene_graph_json, {
            nodes: [],
            edges: [],
            constraints: [],
          }),
          plan: parseJson<AiGenerateResponse['plan']>(row.plan_json, {} as AiGenerateResponse['plan']),
          tasks: parseJson<AiGenerateResponse['tasks']>(row.tasks_json, []),
          diagnostics: parseJson<AiGenerateResponse['diagnostics']>(row.diagnostics_json, []),
          dxf: row.dxf_text,
          warning: row.warning_text ?? undefined,
        },
        createdAt: row.created_at,
      }

      return { project, version }
    })
  }

  async getLatestExportArtifact(userId: string, projectId: string, kind: string): Promise<ExportArtifactRecord | null> {
    return this.execute(async () => {
      const project = await this.getProjectSummaryForUser(userId, projectId)
      if (!project) {
        return null
      }

      const row = (
        await this.pool.query(
          `SELECT
            ea.id,
            ea.plan_version_id,
            ea.kind,
            ea.filename,
            ea.content_type,
            ea.content_text,
            ea.created_at
           FROM export_artifacts ea
           JOIN plan_versions pv ON pv.id = ea.plan_version_id
           WHERE pv.project_id = $1 AND ea.kind = $2
           ORDER BY ea.created_at DESC
           LIMIT 1`,
          [projectId, kind],
        )
      ).rows[0] as
        | {
            id: string
            plan_version_id: string
            kind: string
            filename: string
            content_type: string
            content_text: string
            created_at: string
          }
        | undefined

      if (!row) {
        return null
      }

      return {
        id: row.id,
        planVersionId: row.plan_version_id,
        kind: row.kind,
        filename: row.filename,
        contentType: row.content_type,
        contentText: row.content_text,
        createdAt: row.created_at,
      }
    })
  }

  async consumeRateLimit(input: {
    scope: string
    subjectKey: string
    windowMs: number
    max: number
    now?: Date
  }): Promise<RateLimitDecision> {
    return this.execute(async () => {
      const now = input.now ?? new Date()
      const bucketStart = new Date(Math.floor(now.getTime() / input.windowMs) * input.windowMs).toISOString()
      const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(bucketStart) + input.windowMs - now.getTime()) / 1000))
      const expiresAt = new Date(Date.parse(bucketStart) + input.windowMs * 2).toISOString()

      await this.pool.query('DELETE FROM rate_limit_buckets WHERE expires_at <= $1', [now.toISOString()])
      const row = (
        await this.pool.query(
          `INSERT INTO rate_limit_buckets (scope, subject_key, bucket_start, count, expires_at)
           VALUES ($1, $2, $3, 1, $4)
           ON CONFLICT (scope, subject_key, bucket_start)
           DO UPDATE SET count = rate_limit_buckets.count + 1, expires_at = EXCLUDED.expires_at
           RETURNING count`,
          [input.scope, input.subjectKey, bucketStart, expiresAt],
        )
      ).rows[0] as { count: number } | undefined

      const count = row?.count ?? 0
      return {
        allowed: count <= input.max,
        remaining: Math.max(0, input.max - count),
        retryAfterSeconds,
      }
    })
  }
}
