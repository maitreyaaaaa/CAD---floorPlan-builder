import { config } from './config.js'
import { createExpressApp } from './expressApp.js'
import { createPersistenceStore } from './store.js'

const store = createPersistenceStore(config)
const app = createExpressApp(config, store)

app.listen(config.port, '127.0.0.1', () => {
  console.log(`CAD orchestration API listening on http://127.0.0.1:${config.port}`)
})
