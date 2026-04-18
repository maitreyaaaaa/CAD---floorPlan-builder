import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import type { AppConfig } from './config'
import { AppError } from './http'
import type { AppStore, SessionRecordWithUser } from './persistence'

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function cookieOptions(config: AppConfig) {
  return {
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
    path: '/',
    maxAge: config.sessionTtlDays * 24 * 60 * 60 * 1000,
  } as const
}

export function issueSession(response: Response, config: AppConfig, rawToken: string) {
  response.cookie(config.cookieName, rawToken, cookieOptions(config))
}

export function clearSession(response: Response, config: AppConfig) {
  response.clearCookie(config.cookieName, cookieOptions(config))
}

export function createSessionToken() {
  return `${randomUUID()}-${randomBytes(24).toString('hex')}`
}

export function readSessionToken(request: Request, config: AppConfig): string | null {
  const cookies = request.cookies as Record<string, string> | undefined
  const token = cookies?.[config.cookieName]
  return typeof token === 'string' && token.length > 0 ? token : null
}

export function storeSessionTokenHash(store: AppStore, userId: string, rawToken: string, config: AppConfig) {
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000).toISOString()
  return store.createSession({
    userId,
    tokenHash: hashToken(rawToken),
    expiresAt,
  })
}

function attachAuthFromSession(request: Request, session: SessionRecordWithUser) {
  request.auth = {
    userId: session.userId,
    email: session.email,
    sessionId: session.id,
  }
}

export function sessionAuth(store: AppStore, config: AppConfig) {
  return (request: Request, _response: Response, next: NextFunction) => {
    const token = readSessionToken(request, config)
    if (!token) {
      next()
      return
    }

    const session = store.getSessionByTokenHash(hashToken(token))
    if (!session) {
      next()
      return
    }

    if (Date.parse(session.expiresAt) <= Date.now()) {
      store.deleteSessionByTokenHash(hashToken(token))
      next()
      return
    }

    store.touchSession(session.id)
    attachAuthFromSession(request, session)
    next()
  }
}

export function requireAuth(request: Request, _response: Response, next: NextFunction) {
  if (!request.auth) {
    next(new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.'))
    return
  }

  next()
}

export function sessionTokenHash(rawToken: string): string {
  return hashToken(rawToken)
}
