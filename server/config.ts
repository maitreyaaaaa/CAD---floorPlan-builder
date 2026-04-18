import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })
dotenv.config()

function parseOrigins(value?: string): string[] {
  if (!value) {
    return ['http://127.0.0.1:5173', 'http://localhost:5173']
  }

  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const appEnv = process.env.CAD_APP_ENV === 'production' ? 'production' : 'development'
const cookieSameSite =
  process.env.CAD_SESSION_SAME_SITE === 'strict'
    ? ('strict' as const)
    : process.env.CAD_SESSION_SAME_SITE === 'none'
      ? ('none' as const)
      : ('lax' as const)

export const config = {
  appEnv,
  isProduction: appEnv === 'production',
  port: positiveInt(process.env.CAD_API_PORT, 5174),
  allowedOrigins: parseOrigins(process.env.CAD_ALLOWED_ORIGINS),
  bodyLimit: process.env.CAD_BODY_LIMIT || '2mb',
  cookieName: process.env.CAD_SESSION_COOKIE_NAME || 'cad_session',
  cookieSecure: appEnv === 'production',
  cookieSameSite,
  sessionTtlDays: positiveInt(process.env.CAD_SESSION_TTL_DAYS, 14),
  openRouterModel: process.env.OPENROUTER_MODEL || 'openai/gpt-5.2',
  databaseFile: process.env.CAD_DB_PATH || path.resolve(process.cwd(), 'server-data', 'cad-app.db'),
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
}

export type AppConfig = typeof config
