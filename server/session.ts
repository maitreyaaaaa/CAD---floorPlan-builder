import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { AppConfig } from './config.js'
import type { PersistenceStore } from './store.js'

export type AuthContext = {
  userId: string
  email: string
  sessionId: string
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function createSessionToken() {
  return `${randomUUID()}-${randomBytes(24).toString('hex')}`
}

export function sessionTokenHash(rawToken: string): string {
  return hashToken(rawToken)
}

export async function storeSessionTokenHash(
  store: PersistenceStore,
  userId: string,
  rawToken: string,
  config: AppConfig,
) {
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000).toISOString()
  return store.createSession({
    userId,
    tokenHash: hashToken(rawToken),
    expiresAt,
  })
}

export async function resolveAuthFromToken(
  store: PersistenceStore,
  rawToken: string | null,
): Promise<AuthContext | null> {
  if (!rawToken) {
    return null
  }

  const session = await store.getSessionByTokenHash(hashToken(rawToken))
  if (!session) {
    return null
  }

  if (Date.parse(session.expiresAt) <= Date.now()) {
    await store.deleteSessionByTokenHash(hashToken(rawToken))
    return null
  }

  await store.touchSession(session.id)
  return {
    userId: session.userId,
    email: session.email,
    sessionId: session.id,
  }
}

export function buildSessionCookie(config: AppConfig, rawToken: string): string {
  const parts = [
    `${config.cookieName}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${config.sessionTtlDays * 24 * 60 * 60}`,
    `SameSite=${config.cookieSameSite[0].toUpperCase()}${config.cookieSameSite.slice(1)}`,
  ]

  if (config.cookieSecure) {
    parts.push('Secure')
  }

  return parts.join('; ')
}

export function clearSessionCookie(config: AppConfig): string {
  const parts = [
    `${config.cookieName}=`,
    'Path=/',
    'HttpOnly',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'Max-Age=0',
    `SameSite=${config.cookieSameSite[0].toUpperCase()}${config.cookieSameSite.slice(1)}`,
  ]

  if (config.cookieSecure) {
    parts.push('Secure')
  }

  return parts.join('; ')
}

export function readCookie(cookies: Record<string, string>, cookieName: string): string | null {
  const value = cookies[cookieName]
  return typeof value === 'string' && value.length > 0 ? value : null
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  if (!header) {
    return {}
  }

  return header
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce<Record<string, string>>((accumulator, pair) => {
      const separator = pair.indexOf('=')
      if (separator <= 0) {
        return accumulator
      }

      const key = pair.slice(0, separator).trim()
      const value = pair.slice(separator + 1).trim()
      accumulator[key] = decodeURIComponent(value)
      return accumulator
    }, {})
}
