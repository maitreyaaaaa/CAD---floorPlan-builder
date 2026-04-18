import { config } from './config.js'
import { createPersistenceStore } from './store.js'
import { handleWebRequest } from './webHandler.js'

const store = createPersistenceStore(config)

export default {
  fetch(request: Request) {
    return handleWebRequest(config, store, request)
  },
}
