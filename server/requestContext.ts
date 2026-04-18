export type AuthContext = {
  userId: string
  email: string
  sessionId: string
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext
    requestId?: string
  }
}

export {}
