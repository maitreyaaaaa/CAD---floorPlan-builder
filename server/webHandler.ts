import type { AppConfig } from './config.js'
import { executeApiRequest } from './apiService.js'
import { AppError } from './http.js'
import { parseCookieHeader } from './session.js'
import type { PersistenceStore } from './store.js'

function securityHeaders(config: AppConfig) {
  return {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'microphone=(self)',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    ...(config.isProduction
      ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains; preload' }
      : {}),
  }
}

function getRequestIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'anonymous'
  }

  return headers.get('x-real-ip') || 'anonymous'
}

async function readJsonBody(request: Request): Promise<unknown> {
  if (request.method === 'GET' || request.method === 'HEAD') {
    return undefined
  }

  const contentType = request.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    return undefined
  }

  const text = await request.text()
  if (!text.trim()) {
    return undefined
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Request body must be valid JSON.')
  }
}

function responseFromService(
  config: AppConfig,
  requestId: string,
  result: Awaited<ReturnType<typeof executeApiRequest>>,
): Response {
  const headers = new Headers({
    ...securityHeaders(config),
    ...(result.headers ?? {}),
  })

  for (const cookie of result.setCookies ?? []) {
    headers.append('set-cookie', cookie)
  }

  const body = result.body
  if (typeof body === 'string') {
    return new Response(body, {
      status: result.status,
      headers,
    })
  }

  if (result.status === 204) {
    return new Response(null, {
      status: 204,
      headers,
    })
  }

  headers.set('content-type', headers.get('content-type') || 'application/json; charset=utf-8')
  return new Response(JSON.stringify(body ?? { ok: true, requestId }), {
    status: result.status,
    headers,
  })
}

function errorResponse(config: AppConfig, requestId: string, error: unknown): Response {
  const headers = new Headers({
    ...securityHeaders(config),
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-request-id': requestId,
  })

  if (error instanceof AppError) {
    const appError = error
    if (appError.code === 'RATE_LIMITED') {
      const retryAfterSeconds =
        typeof appError.details === 'object' && appError.details && 'retryAfterSeconds' in appError.details
          ? Number((appError.details as { retryAfterSeconds?: number }).retryAfterSeconds || 0)
          : 0

      if (retryAfterSeconds > 0) {
        headers.set('retry-after', String(retryAfterSeconds))
      }
    }

    return new Response(
      JSON.stringify({
        error: {
          code: appError.code,
          message: appError.message,
          details: appError.details,
        },
        requestId,
      }),
      {
        status: appError.status,
        headers,
      },
    )
  }

  const message = error instanceof Error ? error.message : 'Unknown server error'
  return new Response(
    JSON.stringify({
      error: {
        code: 'INTERNAL_ERROR',
        message,
      },
      requestId,
    }),
    {
      status: 500,
      headers,
    },
  )
}

export async function handleWebRequest(config: AppConfig, store: PersistenceStore, request: Request): Promise<Response> {
  const requestId = request.headers.get('x-request-id') || globalThis.crypto.randomUUID()
  const url = new URL(request.url)

  try {
    const result = await executeApiRequest(config, store, {
      method: request.method.toUpperCase(),
      path: url.pathname,
      urlOrigin: url.origin,
      origin: request.headers.get('origin'),
      ip: getRequestIp(request.headers),
      requestId,
      cookies: parseCookieHeader(request.headers.get('cookie')),
      jsonBody: await readJsonBody(request),
    })

    return responseFromService(config, requestId, result)
  } catch (error) {
    return errorResponse(config, requestId, error)
  }
}
