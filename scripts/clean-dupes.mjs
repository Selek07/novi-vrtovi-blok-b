// Removes sync/Finder duplicate copies ("name 2.webp", "folder 2") from the build outputs and public/.
// Why: this project lives in ~/Documents, which iCloud "Desktop & Documents" syncs. A build empties dist/ and writes
// the same file names again; when that happens while iCloud is still uploading, it keeps a "<name> 2" copy.
// Only copies that are byte-identical to the original next to them (or empty folders) are deleted; anything that
// differs is listed and kept. Run: `node scripts/clean-dupes.mjs` (also the last step of `npm run build`).
import { readdirSync, readFileSync, rmSync, rmdirSync, statSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIRS = ['dist', 'dist-single', 'public'].map(d => join(ROOT, d)).filter(existsSync)
const DUP = /^(.*) (\d+)(\.[^.]+)?$/
let removed = 0
const kept = []

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    const m = DUP.exec(name)
    if (m) {
      const orig = join(dir, m[1] + (m[3] ?? ''))
      if (st.isDirectory()) {
        if (!readdirSync(p).length) { rmdirSync(p); removed++; continue }
        if (existsSync(orig) && sameTree(p, orig)) { rmSync(p, { recursive: true }); removed++; continue }
        kept.push(p); continue
      }
      if (existsSync(orig) && statSync(orig).isFile() && readFileSync(orig).equals(readFileSync(p))) { rmSync(p); removed++; continue }
      kept.push(p); continue
    }
    if (st.isDirectory()) walk(p)
  }
}
function sameTree(a, b) {
  return readdirSync(a).every(n => {
    const pa = join(a, n), pb = join(b, n)
    if (!existsSync(pb)) return false
    return statSync(pa).isDirectory() ? sameTree(pa, pb) : readFileSync(pa).equals(readFileSync(pb))
  })
}

for (const d of DIRS) walk(d)
console.log(`clean-dupes: removed ${removed} duplicate cop${removed === 1 ? 'y' : 'ies'}${kept.length ? `, kept ${kept.length} that differ from their original:` : ''}`)
kept.forEach(k => console.log('  ' + k.replace(ROOT + '/', '')))
