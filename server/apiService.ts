import bcrypt from 'bcryptjs'
import type { Floorplan } from '../src/domain/floorplan.js'
import type { AiGenerateRequest, AiIterateRequest } from '../src/domain/orchestration.js'
import type { AppConfig } from './config.js'
import { AppError } from './http.js'
import { generateCadPlan, iterateCadPlan } from './orchestration.js'
import {
  buildSessionCookie,
  clearSessionCookie,
  createSessionToken,
  readCookie,
  resolveAuthFromToken,
  sessionTokenHash,
  storeSessionTokenHash,
  type AuthContext,
} from './session.js'
import type { PersistenceStore } from './store.js'
import {
  combinePromptWithClarifications,
  countPromptWords,
  deriveProjectTitle,
  generateRequestSchema,
  iterateRequestSchema,
  loginSchema,
  parseOrThrow,
  signUpSchema,
} from './validation.js'

export type ServiceRequest = {
  method: string
  path: string
  urlOrigin: string
  origin: string | null
  ip: string
  requestId: string
  cookies: Record<string, string>
  jsonBody?: unknown
}

export type ServiceResponse = {
  status: number
  body?: unknown
  headers?: Record<string, string>
  setCookies?: string[]
}

type RuntimeContext = {
  config: AppConfig
  store: PersistenceStore
  request: ServiceRequest
  auth: AuthContext | null
}

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000

function noStoreHeaders(requestId: string): Record<string, string> {
  return {
    'cache-control': 'no-store',
    'x-request-id': requestId,
  }
}

function subjectKey(context: RuntimeContext): string {
  return context.auth?.userId || context.request.ip || 'anonymous'
}

async function enforceRateLimit(context: RuntimeContext, scope: string, max: number, windowMs = FIFTEEN_MINUTES_MS) {
  const decision = await context.store.consumeRateLimit({
    scope,
    subjectKey: subjectKey(context),
    windowMs,
    max,
  })

  if (!decision.allowed) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Try again shortly.', {
      retryAfterSeconds: decision.retryAfterSeconds,
    })
  }

  return decision
}

function assertAllowedOrigin(context: RuntimeContext) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(context.request.method.toUpperCase())) {
    return
  }

  const { origin, urlOrigin } = context.request
  if (!origin) {
    return
  }

  if (!context.config.isProduction && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    return
  }

  if (origin === urlOrigin || context.config.allowedOrigins.includes(origin)) {
    return
  }

  throw new AppError(403, 'ORIGIN_DENIED', 'Origin not allowed.')
}

function requireAuth(context: RuntimeContext): AuthContext {
  if (!context.auth) {
    throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.')
  }

  return context.auth
}

async function getAuthContext(store: PersistenceStore, config: AppConfig, request: ServiceRequest) {
  return resolveAuthFromToken(store, readCookie(request.cookies, config.cookieName))
}

function fileResponse(
  requestId: string,
  input: { contentType: string; filename: string; content: string },
): ServiceResponse {
  return {
    status: 200,
    body: input.content,
    headers: {
      ...noStoreHeaders(requestId),
      'content-type': input.contentType,
      'content-disposition': `attachment; filename="${input.filename}"`,
    },
  }
}

async function handleHealth(context: RuntimeContext): Promise<ServiceResponse> {
  return {
    status: 200,
    body: {
      ok: true,
      environment: context.config.appEnv,
      openRouter: true,
      model: context.config.openRouterModel,
      persistence: context.config.databaseUrl ? 'postgres' : 'sqlite',
    },
    headers: noStoreHeaders(context.request.requestId),
  }
}

async function handleSession(context: RuntimeContext): Promise<ServiceResponse> {
  return {
    status: 200,
    body: context.auth
      ? {
          authenticated: true,
          user: {
            id: context.auth.userId,
            email: context.auth.email,
          },
        }
      : { authenticated: false },
    headers: noStoreHeaders(context.request.requestId),
  }
}

async function handleSignUp(context: RuntimeContext): Promise<ServiceResponse> {
  assertAllowedOrigin(context)
  await enforceRateLimit(context, 'auth', 12)
  const body = parseOrThrow(signUpSchema, context.request.jsonBody)

  if (await context.store.getUserByEmail(body.email)) {
    throw new AppError(409, 'EMAIL_IN_USE', 'That email is already in use.')
  }

  const passwordHash = await bcrypt.hash(body.password, 12)
  const user = await context.store.createUser({
    email: body.email,
    passwordHash,
  })

  const rawToken = createSessionToken()
  await storeSessionTokenHash(context.store, user.id, rawToken, context.config)
  await context.store.recordAuditEvent(user.id, null, 'auth.signup', { email: user.email })

  return {
    status: 201,
    body: {
      user: {
        id: user.id,
        email: user.email,
      },
    },
    headers: noStoreHeaders(context.request.requestId),
    setCookies: [buildSessionCookie(context.config, rawToken)],
  }
}

async function handleLogin(context: RuntimeContext): Promise<ServiceResponse> {
  assertAllowedOrigin(context)
  await enforceRateLimit(context, 'auth', 12)
  const body = parseOrThrow(loginSchema, context.request.jsonBody)
  const user = await context.store.getUserByEmail(body.email)

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
  }

  const passwordOk = await bcrypt.compare(body.password, user.passwordHash)
  if (!passwordOk) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
  }

  const rawToken = createSessionToken()
  await storeSessionTokenHash(context.store, user.id, rawToken, context.config)
  await context.store.recordAuditEvent(user.id, null, 'auth.login', { email: user.email })

  return {
    status: 200,
    body: {
      user: {
        id: user.id,
        email: user.email,
      },
    },
    headers: noStoreHeaders(context.request.requestId),
    setCookies: [buildSessionCookie(context.config, rawToken)],
  }
}

async function handleLogout(context: RuntimeContext): Promise<ServiceResponse> {
  assertAllowedOrigin(context)
  const auth = requireAuth(context)
  const token = readCookie(context.request.cookies, context.config.cookieName)
  if (token) {
    await context.store.deleteSessionByTokenHash(sessionTokenHash(token))
  }

  await context.store.recordAuditEvent(auth.userId, null, 'auth.logout', {})
  return {
    status: 204,
    headers: noStoreHeaders(context.request.requestId),
    setCookies: [clearSessionCookie(context.config)],
  }
}

async function handleProjects(context: RuntimeContext): Promise<ServiceResponse> {
  const auth = requireAuth(context)
  return {
    status: 200,
    body: {
      projects: await context.store.listProjectsForUser(auth.userId),
    },
    headers: noStoreHeaders(context.request.requestId),
  }
}

async function handleProjectSnapshot(context: RuntimeContext, projectId: string): Promise<ServiceResponse> {
  const auth = requireAuth(context)
  const snapshot = await context.store.getLatestProjectSnapshot(auth.userId, projectId)
  if (!snapshot) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.')
  }

  return {
    status: 200,
    body: snapshot,
    headers: noStoreHeaders(context.request.requestId),
  }
}

async function handleGenerate(context: RuntimeContext): Promise<ServiceResponse> {
  assertAllowedOrigin(context)
  const auth = requireAuth(context)
  await enforceRateLimit(context, 'generate', 20)
  const body = parseOrThrow(generateRequestSchema, context.request.jsonBody) as AiGenerateRequest & {
    clarifications: Array<{ question: string; answer: string }>
    projectId?: string
  }

  const effectivePrompt = combinePromptWithClarifications(body.prompt, body.clarifications)
  const result = await generateCadPlan(effectivePrompt, body.answers ?? {})
  const saved = await context.store.saveGeneratedPlan({
    userId: auth.userId,
    prompt: body.prompt,
    answers: body.answers ?? {},
    clarifications: body.clarifications,
    requestedProjectId: body.projectId,
    result,
    projectTitle: deriveProjectTitle(body.prompt),
  })

  if (!saved) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.')
  }

  return {
    status: 200,
    body: {
      ...result,
      project: saved.project,
      versionId: saved.versionId,
      savedAt: saved.createdAt,
      promptWordCount: countPromptWords(body.prompt),
    },
    headers: noStoreHeaders(context.request.requestId),
  }
}

async function handleIterate(context: RuntimeContext): Promise<ServiceResponse> {
  assertAllowedOrigin(context)
  const auth = requireAuth(context)
  await enforceRateLimit(context, 'iterate', 40)
  const body = parseOrThrow(iterateRequestSchema, context.request.jsonBody) as AiIterateRequest & {
    projectId: string
  }
  const currentPlan = (body.currentPlan as Floorplan | undefined) ?? undefined
  const result = await iterateCadPlan(body.command, currentPlan)
  const saved = await context.store.saveIteratedPlan({
    userId: auth.userId,
    projectId: body.projectId,
    command: body.command,
    result,
  })

  if (!saved) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.')
  }

  return {
    status: 200,
    body: {
      ...result,
      project: saved.project,
      versionId: saved.versionId,
      savedAt: saved.createdAt,
    },
    headers: noStoreHeaders(context.request.requestId),
  }
}

async function handleExport(context: RuntimeContext, projectId: string, kind: string): Promise<ServiceResponse> {
  const auth = requireAuth(context)
  const normalizedKind = kind === 'json' ? 'json' : kind === 'dxf' ? 'dxf' : null
  if (!normalizedKind) {
    throw new AppError(404, 'EXPORT_NOT_FOUND', 'Export not found.')
  }

  const artifact = await context.store.getLatestExportArtifact(auth.userId, projectId, normalizedKind)
  if (!artifact) {
    throw new AppError(404, 'EXPORT_NOT_FOUND', 'Export not found.')
  }

  return fileResponse(context.request.requestId, {
    contentType: artifact.contentType,
    filename: artifact.filename,
    content: artifact.contentText,
  })
}

export async function executeApiRequest(
  config: AppConfig,
  store: PersistenceStore,
  request: ServiceRequest,
): Promise<ServiceResponse> {
  const context: RuntimeContext = {
    config,
    store,
    request,
    auth: await getAuthContext(store, config, request),
  }

  if (request.path !== '/api/health') {
    await enforceRateLimit(context, 'general', 240)
  }

  if (request.method === 'GET' && request.path === '/api/health') {
    return handleHealth(context)
  }

  if (request.method === 'GET' && request.path === '/api/auth/session') {
    return handleSession(context)
  }

  if (request.method === 'POST' && request.path === '/api/auth/signup') {
    return handleSignUp(context)
  }

  if (request.method === 'POST' && request.path === '/api/auth/login') {
    return handleLogin(context)
  }

  if (request.method === 'POST' && request.path === '/api/auth/logout') {
    return handleLogout(context)
  }

  if (request.method === 'GET' && request.path === '/api/projects') {
    return handleProjects(context)
  }

  const snapshotMatch = request.path.match(/^\/api\/projects\/([0-9a-f-]+)$/i)
  if (request.method === 'GET' && snapshotMatch) {
    return handleProjectSnapshot(context, snapshotMatch[1])
  }

  const exportMatch = request.path.match(/^\/api\/projects\/([0-9a-f-]+)\/exports\/(dxf|json)$/i)
  if (request.method === 'GET' && exportMatch) {
    return handleExport(context, exportMatch[1], exportMatch[2].toLowerCase())
  }

  if (request.method === 'POST' && request.path === '/api/ai/generate') {
    return handleGenerate(context)
  }

  if (request.method === 'POST' && request.path === '/api/ai/iterate') {
    return handleIterate(context)
  }

  throw new AppError(404, 'NOT_FOUND', 'Route not found.')
}
