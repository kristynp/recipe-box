// Performance budget: fails if the built JavaScript, gzipped, is over the limit.
// Run after `npm run build` (CI does). Keeping the bundle small keeps the first load fast
// on a phone.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 150
const dir = 'dist/assets'
const files = readdirSync(dir).filter((f) => f.endsWith('.js'))
let total = 0
for (const f of files) {
  const kb = gzipSync(readFileSync(join(dir, f))).length / 1024
  total += kb
  console.log(`${f}: ${kb.toFixed(1)} KB gzipped`)
}
console.log(`Total JavaScript: ${total.toFixed(1)} KB gzipped (budget ${BUDGET_KB} KB)`)
if (total > BUDGET_KB) {
  console.error(`Over the ${BUDGET_KB} KB budget.`)
  process.exit(1)
}
