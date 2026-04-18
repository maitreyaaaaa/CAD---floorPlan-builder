import './requestContext'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import express from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import type { Floorplan } from '../src/domain/floorplan'
import type { AiGenerateRequest, AiIterateRequest } from '../src/domain/orchestration'
import { clearSession, createSessionToken, issueSession, requireAuth, sessionAuth, sessionTokenHash, storeSessionTokenHash } from './auth'
import { config } from './config'
import { AppError, asyncRoute, errorMiddleware, requestIdMiddleware } from './http'
import { generateCadPlan, iterateCadPlan } from './orchestration'
import { AppStore } from './persistence'
import { combinePromptWithClarifications, countPromptWords, deriveProjectTitle, generateRequestSchema, iterateRequestSchema, loginSchema, parseOrThrow, signUpSchema } from './validation'

const app = express()
const store = new AppStore(config.databaseFile)

function requestKey(request: express.Request) {
  return request.auth?.userId || ipKeyGenerator(request.ip || 'anonymous')
}

function limiter(max: number, windowMs: number) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: requestKey,
    handler: (_request, _response, next) => {
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Try again shortly.'))
    },
  })
}

const authLimiter = limiter(12, 15 * 60 * 1000)
const generateLimiter = limiter(20, 15 * 60 * 1000)
const iterateLimiter = limiter(40, 15 * 60 * 1000)
const generalLimiter = limiter(240, 15 * 60 * 1000)

app.set('trust proxy', 1)
app.use(requestIdMiddleware)
app.use(helmet())
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || config.allowedOrigins.includes(origin)) {
        callback(null, true)
        return
      }

      callback(new AppError(403, 'ORIGIN_DENIED', 'Origin not allowed.'))
    },
    credentials: true,
  }),
)
app.use(cookieParser())
app.use(express.json({ limit: config.bodyLimit }))
app.use(sessionAuth(store, config))
app.use(generalLimiter)

app.get('/api/health', (_request, response) => {
  response.json({
    ok: true,
    environment: config.appEnv,
    openRouter: true,
    model: config.openRouterModel,
  })
})

app.get('/api/auth/session', (request, response) => {
  if (!request.auth) {
    response.json({ authenticated: false })
    return
  }

  response.json({
    authenticated: true,
    user: {
      id: request.auth.userId,
      email: request.auth.email,
    },
  })
})

app.post(
  '/api/auth/signup',
  authLimiter,
  asyncRoute(async (request, response) => {
    const body = parseOrThrow(signUpSchema, request.body)

    if (store.getUserByEmail(body.email)) {
      throw new AppError(409, 'EMAIL_IN_USE', 'That email is already in use.')
    }

    const passwordHash = await bcrypt.hash(body.password, 12)
    const user = store.createUser({
      email: body.email,
      passwordHash,
    })

    const rawToken = createSessionToken()
    storeSessionTokenHash(store, user.id, rawToken, config)
    issueSession(response, config, rawToken)
    store.recordAuditEvent(user.id, null, 'auth.signup', { email: user.email })

    response.status(201).json({
      user: {
        id: user.id,
        email: user.email,
      },
    })
  }),
)

app.post(
  '/api/auth/login',
  authLimiter,
  asyncRoute(async (request, response) => {
    const body = parseOrThrow(loginSchema, request.body)
    const user = store.getUserByEmail(body.email)

    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
    }

    const passwordOk = await bcrypt.compare(body.password, user.passwordHash)
    if (!passwordOk) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
    }

    const rawToken = createSessionToken()
    storeSessionTokenHash(store, user.id, rawToken, config)
    issueSession(response, config, rawToken)
    store.recordAuditEvent(user.id, null, 'auth.login', { email: user.email })

    response.json({
      user: {
        id: user.id,
        email: user.email,
      },
    })
  }),
)

app.post('/api/auth/logout', requireAuth, (request, response) => {
  const token = request.cookies?.[config.cookieName] as string | undefined
  if (token) {
    store.deleteSessionByTokenHash(sessionTokenHash(token))
  }

  clearSession(response, config)
  store.recordAuditEvent(request.auth?.userId ?? null, null, 'auth.logout', {})
  response.status(204).send()
})

app.get('/api/projects', requireAuth, (request, response) => {
  response.json({
    projects: store.listProjectsForUser(request.auth!.userId),
  })
})

app.get('/api/projects/:projectId', requireAuth, (request, response) => {
  const projectId = String(request.params.projectId)
  const snapshot = store.getLatestProjectSnapshot(request.auth!.userId, projectId)
  if (!snapshot) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.')
  }

  response.json(snapshot)
})

app.post(
  '/api/ai/generate',
  requireAuth,
  generateLimiter,
  asyncRoute(async (request, response) => {
    const body = parseOrThrow(generateRequestSchema, request.body) as AiGenerateRequest & {
      clarifications: Array<{ question: string; answer: string }>
      projectId?: string
    }

    const effectivePrompt = combinePromptWithClarifications(body.prompt, body.clarifications)
    const result = await generateCadPlan(effectivePrompt, body.answers ?? {})
    const saved = store.saveGeneratedPlan({
      userId: request.auth!.userId,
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

    response.json({
      ...result,
      project: saved.project,
      versionId: saved.versionId,
      savedAt: saved.createdAt,
      promptWordCount: countPromptWords(body.prompt),
    })
  }),
)

app.post(
  '/api/ai/iterate',
  requireAuth,
  iterateLimiter,
  asyncRoute(async (request, response) => {
    const body = parseOrThrow(iterateRequestSchema, request.body) as AiIterateRequest & {
      projectId: string
    }
    const currentPlan = (body.currentPlan as Floorplan | undefined) ?? undefined
    const result = await iterateCadPlan(body.command, currentPlan)
    const saved = store.saveIteratedPlan({
      userId: request.auth!.userId,
      projectId: body.projectId,
      command: body.command,
      result,
    })

    if (!saved) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.')
    }

    response.json({
      ...result,
      project: saved.project,
      versionId: saved.versionId,
      savedAt: saved.createdAt,
    })
  }),
)

app.use(errorMiddleware)

app.listen(config.port, '127.0.0.1', () => {
  console.log(`CAD orchestration API listening on http://127.0.0.1:${config.port}`)
})
