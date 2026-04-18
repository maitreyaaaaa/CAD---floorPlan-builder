import express from 'express'
import type { AppConfig } from './config.js'
import type { PersistenceStore } from './store.js'
import { handleWebRequest } from './webHandler.js'

function copyHeaders(source: express.Request['headers']): Headers {
  const headers = new Headers()

  for (const [key, value] of Object.entries(source)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item)
      }
      continue
    }

    if (typeof value === 'string') {
      headers.set(key, value)
    }
  }

  return headers
}

function bodyFromRequest(request: express.Request): BodyInit | undefined {
  if (request.method === 'GET' || request.method === 'HEAD') {
    return undefined
  }

  if (request.body === undefined || request.body === null) {
    return undefined
  }

  if (typeof request.body === 'string') {
    return request.body
  }

  return JSON.stringify(request.body)
}

export function createExpressApp(config: AppConfig, store: PersistenceStore) {
  const app = express()
  app.set('trust proxy', 1)
  app.use(express.json({ limit: config.bodyLimit }))

  app.use(async (request, response) => {
    const headers = copyHeaders(request.headers)
    const body = bodyFromRequest(request)
    if (body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json')
    }

    const webRequest = new Request(`http://127.0.0.1:${config.port}${request.originalUrl}`, {
      method: request.method,
      headers,
      body,
    })

    const webResponse = await handleWebRequest(config, store, webRequest)

    response.status(webResponse.status)
    for (const [key, value] of webResponse.headers.entries()) {
      if (key === 'set-cookie') {
        response.append(key, value)
        continue
      }

      response.setHeader(key, value)
    }

    const buffer = Buffer.from(await webResponse.arrayBuffer())
    response.send(buffer)
  })

  return app
}
