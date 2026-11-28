// Playwright verification runner: `node scripts/shots.mjs m1`
// Starts the Vite dev server, opens Chromium, takes the milestone's screenshots into shots/<milestone>/,
// writes shots/<milestone>/report.json and exits non-zero on any console error or failed check.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MS = process.argv[2] || 'm1'
const OUT = join(ROOT, 'shots', MS)
mkdirSync(OUT, { recursive: true })

const DESKTOP = { width: 1440, height: 860 }
const MOBILE = { width: 390, height: 820 }
const NATIVE = { width: 2752, height: 1536 }

async function launch() {
  const args = process.env.NV_SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal']
  try {
    return await chromium.launch({ args })
  } catch (e) {
    // fall back to the Chromium build already in the Playwright cache
    const cached = join(homedir(), 'Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')
    if (!existsSync(cached)) throw e
    console.log('using cached Chromium 1223')
    return await chromium.launch({ args, executablePath: cached })
  }
}

const report = { milestone: MS, when: new Date().toISOString(), pages: [], errors: [], checks: [] }

async function openPage(browser, url, viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 2, isMobile: !!opts.mobile, hasTouch: !!opts.mobile })
  const page = await ctx.newPage()
  page.on('console', m => { if (m.type() === 'error') report.errors.push(`${url} [console] ${m.text()}`) })
  page.on('pageerror', e => report.errors.push(`${url} [pageerror] ${e.message}`))
  page.on('response', r => { if (r.status() >= 400) report.errors.push(`${url} [http ${r.status()}] ${r.url()}`) })
  page.on('requestfailed', r => { if (!r.url().includes('fonts.g')) report.errors.push(`${url} [requestfailed] ${r.url()}`) })
  await page.goto(url, { waitUntil: 'load' })
  return { ctx, page }
}

async function m1(browser, base) {
  const shots = [
    ['overlay-desktop', DESKTOP, {}, ''],
    ['overlay-desktop-edges', DESKTOP, {}, '&bands=0&probes=0'],
    ['overlay-mobile', MOBILE, { mobile: true, dpr: 3 }, ''],
    ['overlay-native', NATIVE, { dpr: 1 }, '&native=1'],
  ]
  for (const [name, vp, opts, extra] of shots) {
    const { ctx, page } = await openPage(browser, `${base}/?debug=overlay${extra}`, vp, opts)
    await page.waitForFunction(() => window.__nv && window.__nv.ready, null, { timeout: 30000 })
    await page.waitForTimeout(300)
    const nv = await page.evaluate(() => window.__nv)
    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('webgl2')
      const i = c && c.getExtension('WEBGL_debug_renderer_info')
      return i ? c.getParameter(i.UNMASKED_RENDERER_WEBGL) : 'n/a'
    })
    await page.screenshot({ path: join(OUT, `${name}.png`) })
    report.pages.push({ name, viewport: vp, residuals: nv.residuals, mode: nv.layout.mode, gl })
    report.checks.push({ name: `${name}: max reprojection error < 5 px`, ok: nv.residuals.max < 5, value: nv.residuals.max })
    await ctx.close()
  }
  // zoomed crops at native scale x3 (image pixels = CSS pixels on a 2752x1536 viewport)
  const { ctx, page } = await openPage(browser, `${base}/?debug=overlay&native=1&bands=0`, NATIVE, { dpr: 3 })
  await page.waitForFunction(() => window.__nv && window.__nv.ready, null, { timeout: 30000 })
  await page.waitForTimeout(300)
  const crops = {
    'zoom-A-corner-penthouse': { x: 330, y: 200, width: 420, height: 260 },
    'zoom-A-balconies': { x: 380, y: 560, width: 560, height: 360 },
    'zoom-B-frame-top': { x: 1020, y: 420, width: 420, height: 260 },
    'zoom-C-penthouse': { x: 2040, y: 360, width: 420, height: 260 },
    'zoom-C-balconies': { x: 2140, y: 640, width: 360, height: 400 },
  }
  for (const [name, clip] of Object.entries(crops)) await page.screenshot({ path: join(OUT, `${name}.png`), clip })
  await ctx.close()
}

const server = await createServer({ root: ROOT, server: { port: 5199, strictPort: true, host: '127.0.0.1' }, logLevel: 'warn' })
await server.listen()
const base = 'http://127.0.0.1:5199'
const browser = await launch()
try {
  if (MS === 'm1') await m1(browser, base)
  else throw new Error(`unknown milestone ${MS}`)
} finally {
  await browser.close()
  await server.close()
}
report.checks.push({ name: 'zero console errors', ok: report.errors.length === 0, value: report.errors.length })
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 1))
for (const c of report.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  (${c.value})`)
for (const p of report.pages) console.log(`  ${p.name}: ${p.mode}, rms ${p.residuals.rms.toFixed(2)} px, max ${p.residuals.max.toFixed(2)} px, n ${p.residuals.n}, gl ${p.gl}`)
report.errors.forEach(e => console.log('  ERR ' + e))
process.exit(report.checks.every(c => c.ok) ? 0 : 1)
