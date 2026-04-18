import './requestContext.js'
import { randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'

export class AppError extends Error {
  status: number
  code: string
  details?: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function requestIdMiddleware(request: Request, response: Response, next: NextFunction) {
  request.requestId = request.header('x-request-id') || randomUUID()
  response.setHeader('x-request-id', request.requestId)
  next()
}

export function asyncRoute(
  handler: (request: Request, response: Response, next: NextFunction) => Promise<void>,
) {
  return (request: Request, response: Response, next: NextFunction) => {
    void handler(request, response, next).catch(next)
  }
}

export function errorMiddleware(
  error: unknown,
  request: Request,
  response: Response,
  next: NextFunction,
) {
  void next

  if (error instanceof AppError) {
    response.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
      requestId: request.requestId,
    })
    return
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: error.flatten(),
      },
      requestId: request.requestId,
    })
    return
  }

  const message = error instanceof Error ? error.message : 'Unknown server error'
  response.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message,
    },
    requestId: request.requestId,
  })
}
