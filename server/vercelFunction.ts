import { config } from './config.js'
import { createPersistenceStore } from './store.js'
import { handleWebRequest } from './webHandler.js'
import type { PersistenceStore } from './store.js'

let store: PersistenceStore | null = null

function getStore(): PersistenceStore {
  if (!store) {
    store = createPersistenceStore(config)
  }

  return store
}

export default {
  async fetch(request: Request) {
    try {
      return await handleWebRequest(config, getStore(), request)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown server error'
      return new Response(
        JSON.stringify({
          error: {
            code: 'BOOTSTRAP_ERROR',
            message,
          },
        }),
        {
          status: 500,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          },
        },
      )
    }
  },
}
