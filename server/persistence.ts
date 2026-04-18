import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import type { AnswerMap, Floorplan } from '../src/domain/floorplan.js'
import type { AiGenerateResponse, AiIterateResponse } from '../src/domain/orchestration.js'

export type UserRecord = {
  id: string
  email: string
  passwordHash: string
  createdAt: string
}

export type SessionRecordWithUser = {
  id: string
  userId: string
  email: string
  expiresAt: string
}

export type ProjectSummary = {
  id: string
  title: string
  updatedAt: string
  lastPrompt: string
  lastSummary: string
}

export type SavedPlanVersion = {
  id: string
  projectId: string
  prompt: string
  answers: AnswerMap
  clarifications: Array<{ question: string; answer: string }>
  command?: string
  result: AiGenerateResponse
  createdAt: string
}

export type ExportArtifactRecord = {
  id: string
  planVersionId: string
  kind: string
  filename: string
  contentType: string
  contentText: string
  createdAt: string
}

export type RateLimitDecision = {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

function nowIso(): string {
  return new Date().toISOString()
}

function ensureDir(filePath: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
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

export class AppStore {
  private db: Database.Database

  constructor(databaseFile: string) {
    ensureDir(databaseFile)
    this.db = new Database(databaseFile)
    this.db.pragma('journal_mode = WAL')
    this.db.exec(`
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
        last_seen_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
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
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS export_artifacts (
        id TEXT PRIMARY KEY,
        plan_version_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        filename TEXT NOT NULL,
        content_type TEXT NOT NULL,
        content_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (plan_version_id) REFERENCES plan_versions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS conversation_turns (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS clarification_answers (
        id TEXT PRIMARY KEY,
        plan_version_id TEXT NOT NULL,
        question_text TEXT NOT NULL,
        answer_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (plan_version_id) REFERENCES plan_versions(id) ON DELETE CASCADE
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

  createUser(input: { email: string; passwordHash: string }): UserRecord {
    const record: UserRecord = {
      id: randomUUID(),
      email: input.email,
      passwordHash: input.passwordHash,
      createdAt: nowIso(),
    }

    this.db
      .prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
      .run(record.id, record.email, record.passwordHash, record.createdAt)

    return record
  }

  getUserByEmail(email: string): UserRecord | null {
    const row = this.db
      .prepare('SELECT id, email, password_hash, created_at FROM users WHERE email = ?')
      .get(email) as
      | { id: string; email: string; password_hash: string; created_at: string }
      | undefined

    if (!row) {
      return null
    }

    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      createdAt: row.created_at,
    }
  }

  createSession(input: { userId: string; tokenHash: string; expiresAt: string }) {
    const createdAt = nowIso()
    const id = randomUUID()
    this.db
      .prepare(
        'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(id, input.userId, input.tokenHash, input.expiresAt, createdAt, createdAt)

    return { id, ...input, createdAt }
  }

  getSessionByTokenHash(tokenHash: string): SessionRecordWithUser | null {
    const row = this.db
      .prepare(
        `SELECT sessions.id, sessions.user_id, sessions.expires_at, users.email
         FROM sessions
         JOIN users ON users.id = sessions.user_id
         WHERE sessions.token_hash = ?`,
      )
      .get(tokenHash) as
      | { id: string; user_id: string; expires_at: string; email: string }
      | undefined

    if (!row) {
      return null
    }

    return {
      id: row.id,
      userId: row.user_id,
      email: row.email,
      expiresAt: row.expires_at,
    }
  }

  touchSession(sessionId: string) {
    this.db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(nowIso(), sessionId)
  }

  deleteSessionByTokenHash(tokenHash: string) {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
  }

  listProjectsForUser(userId: string): ProjectSummary[] {
    const rows = this.db
      .prepare(
        `SELECT
            p.id,
            p.title,
            p.updated_at,
            COALESCE((SELECT prompt FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_prompt,
            COALESCE((SELECT summary FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_summary
         FROM projects p
         WHERE p.user_id = ?
         ORDER BY p.updated_at DESC`,
      )
      .all(userId) as Array<{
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
  }

  getProjectSummaryForUser(userId: string, projectId: string): ProjectSummary | null {
    const row = this.db
      .prepare(
        `SELECT
            p.id,
            p.title,
            p.updated_at,
            COALESCE((SELECT prompt FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_prompt,
            COALESCE((SELECT summary FROM plan_versions pv WHERE pv.project_id = p.id ORDER BY pv.created_at DESC LIMIT 1), '') AS last_summary
         FROM projects p
         WHERE p.user_id = ? AND p.id = ?`,
      )
      .get(userId, projectId) as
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
  }

  private createProject(userId: string, title: string) {
    const project = {
      id: randomUUID(),
      userId,
      title,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }

    this.db
      .prepare('INSERT INTO projects (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(project.id, project.userId, project.title, project.createdAt, project.updatedAt)

    return project
  }

  private insertConversationTurn(projectId: string, role: 'user' | 'assistant', content: string) {
    this.db
      .prepare('INSERT INTO conversation_turns (id, project_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(randomUUID(), projectId, role, content, nowIso())
  }

  private insertAuditEvent(userId: string | null, projectId: string | null, eventType: string, details: unknown) {
    this.db
      .prepare(
        'INSERT INTO audit_events (id, user_id, project_id, event_type, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(randomUUID(), userId, projectId, eventType, JSON.stringify(details ?? {}), nowIso())
  }

  recordAuditEvent(userId: string | null, projectId: string | null, eventType: string, details: unknown) {
    this.insertAuditEvent(userId, projectId, eventType, details)
  }

  private persistPlanVersion(input: {
    projectId: string
    prompt: string
    answers: AnswerMap
    clarifications: Array<{ question: string; answer: string }>
    command?: string
    result: AiGenerateResponse
  }) {
    const versionId = randomUUID()
    const createdAt = nowIso()

    this.db
      .prepare(
        `INSERT INTO plan_versions (
          id, project_id, source, prompt, answers_json, clarifications_json, command_text, summary,
          assumptions_json, questions_json, scene_graph_json, plan_json, tasks_json, diagnostics_json,
          dxf_text, warning_text, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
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
      )

    for (const clarification of input.clarifications) {
      this.db
        .prepare(
          'INSERT INTO clarification_answers (id, plan_version_id, question_text, answer_text, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(randomUUID(), versionId, clarification.question, clarification.answer, createdAt)
    }

    const baseName = `${fileSlug(this.getProjectTitle(input.projectId))}-${createdAt.slice(0, 10)}`
    this.db
      .prepare(
        'INSERT INTO export_artifacts (id, plan_version_id, kind, filename, content_type, content_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(randomUUID(), versionId, 'dxf', `${baseName}.dxf`, 'application/dxf', input.result.dxf, createdAt)

    this.db
      .prepare(
        'INSERT INTO export_artifacts (id, plan_version_id, kind, filename, content_type, content_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        randomUUID(),
        versionId,
        'json',
        `${baseName}.json`,
        'application/json',
        JSON.stringify(input.result.plan, null, 2),
        createdAt,
      )

    this.db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(createdAt, input.projectId)
    return { versionId, createdAt }
  }

  private getProjectTitle(projectId: string): string {
    const row = this.db.prepare('SELECT title FROM projects WHERE id = ?').get(projectId) as { title: string } | undefined
    return row?.title || 'plan'
  }

  saveGeneratedPlan(input: {
    userId: string
    prompt: string
    answers: AnswerMap
    clarifications: Array<{ question: string; answer: string }>
    requestedProjectId?: string
    result: AiGenerateResponse
    projectTitle: string
  }): { project: ProjectSummary; versionId: string; createdAt: string } | null {
    let project = input.requestedProjectId
      ? this.getProjectSummaryForUser(input.userId, input.requestedProjectId)
      : null

    if (!project && input.requestedProjectId) {
      return null
    }

    if (!project) {
      const created = this.createProject(input.userId, input.projectTitle)
      project = {
        id: created.id,
        title: created.title,
        updatedAt: created.updatedAt,
        lastPrompt: '',
        lastSummary: '',
      }
    }

    const saved = this.persistPlanVersion({
      projectId: project.id,
      prompt: input.prompt,
      answers: input.answers,
      clarifications: input.clarifications,
      result: input.result,
    })

    this.insertConversationTurn(project.id, 'user', input.prompt)
    this.insertConversationTurn(project.id, 'assistant', input.result.summary ?? 'Plan generated.')
    this.insertAuditEvent(input.userId, project.id, 'plan.generated', {
      source: input.result.source,
      warning: input.result.warning ?? null,
    })

    const latestProject = this.getProjectSummaryForUser(input.userId, project.id)
    if (!latestProject) {
      throw new Error('Failed to reload saved project.')
    }

    return {
      project: latestProject,
      versionId: saved.versionId,
      createdAt: saved.createdAt,
    }
  }

  saveIteratedPlan(input: {
    userId: string
    projectId: string
    command: string
    result: AiIterateResponse
  }): { project: ProjectSummary; versionId: string; createdAt: string } | null {
    const project = this.getProjectSummaryForUser(input.userId, input.projectId)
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

    const saved = this.persistPlanVersion({
      projectId: project.id,
      prompt: input.result.plan.intent.prompt,
      answers: answersFromPlan(input.result.plan),
      clarifications: [],
      command: input.command,
      result: aiResult,
    })

    this.insertConversationTurn(project.id, 'user', input.command)
    this.insertConversationTurn(project.id, 'assistant', input.result.summary ?? `Updated the plan for: ${input.command}`)
    this.insertAuditEvent(input.userId, project.id, 'plan.iterated', {
      source: input.result.source,
      warning: input.result.warning ?? null,
    })

    const latestProject = this.getProjectSummaryForUser(input.userId, project.id)
    if (!latestProject) {
      throw new Error('Failed to reload saved project.')
    }

    return {
      project: latestProject,
      versionId: saved.versionId,
      createdAt: saved.createdAt,
    }
  }

  getLatestProjectSnapshot(userId: string, projectId: string): { project: ProjectSummary; version: SavedPlanVersion | null } | null {
    const project = this.getProjectSummaryForUser(userId, projectId)
    if (!project) {
      return null
    }

    const row = this.db
      .prepare(
        `SELECT
          id, project_id, prompt, answers_json, clarifications_json, command_text, source, summary,
          assumptions_json, questions_json, scene_graph_json, plan_json, tasks_json, diagnostics_json,
          dxf_text, warning_text, created_at
         FROM plan_versions
         WHERE project_id = ?
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get(projectId) as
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
  }

  getLatestExportArtifact(userId: string, projectId: string, kind: string): ExportArtifactRecord | null {
    const project = this.getProjectSummaryForUser(userId, projectId)
    if (!project) {
      return null
    }

    const row = this.db
      .prepare(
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
         WHERE pv.project_id = ? AND ea.kind = ?
         ORDER BY ea.created_at DESC
         LIMIT 1`,
      )
      .get(projectId, kind) as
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
  }

  consumeRateLimit(input: {
    scope: string
    subjectKey: string
    windowMs: number
    max: number
    now?: Date
  }): RateLimitDecision {
    const now = input.now ?? new Date()
    const bucketStart = new Date(Math.floor(now.getTime() / input.windowMs) * input.windowMs).toISOString()
    const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(bucketStart) + input.windowMs - now.getTime()) / 1000))
    const expiresAt = new Date(Date.parse(bucketStart) + input.windowMs * 2).toISOString()

    this.db.prepare('DELETE FROM rate_limit_buckets WHERE expires_at <= ?').run(now.toISOString())
    this.db
      .prepare(
        `INSERT INTO rate_limit_buckets (scope, subject_key, bucket_start, count, expires_at)
         VALUES (?, ?, ?, 1, ?)
         ON CONFLICT (scope, subject_key, bucket_start)
         DO UPDATE SET count = rate_limit_buckets.count + 1, expires_at = excluded.expires_at`,
      )
      .run(input.scope, input.subjectKey, bucketStart, expiresAt)

    const row = this.db
      .prepare(
        `SELECT count
         FROM rate_limit_buckets
         WHERE scope = ? AND subject_key = ? AND bucket_start = ?`,
      )
      .get(input.scope, input.subjectKey, bucketStart) as { count: number } | undefined

    const count = row?.count ?? 0
    return {
      allowed: count <= input.max,
      remaining: Math.max(0, input.max - count),
      retryAfterSeconds,
    }
  }
}
