// Checks the single-file offline build: `npm run build && node scripts/single-check.mjs [chromium|webkit]`
// Opens dist-single/index.html over file:// (no server), walks hero → floor → apartment → back on desktop and phone,
// opens all 86 apartment cards, and fails on console errors or any request that isn't the file itself, a data: URI
// or Google Fonts. Screenshots + report.json go to shots/single-<browser>/.
import { chromium, webkit } from 'playwright'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FILE = join(ROOT, 'dist-single', 'index.html')
const URL_ = pathToFileURL(FILE).href
const ENGINE = process.argv[2] || 'chromium'
const OUT = join(ROOT, 'shots', `single-${ENGINE}`)
mkdirSync(OUT, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const report = { when: new Date().toISOString(), engine: ENGINE, file: FILE, bytes: statSync(FILE).size, errors: [], requests: [], checks: [] }
const check = (name, ok, value) => { report.checks.push({ name, ok: !!ok, value }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${value !== undefined ? ` (${typeof value === 'string' ? value : JSON.stringify(value)})` : ''}`) }

async function launch() {
  if (ENGINE === 'webkit') return webkit.launch()
  const args = process.env.NV_SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal']
  try { return await chromium.launch({ args }) } catch (e) {
    const cached = join(homedir(), 'Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')
    if (!existsSync(cached)) throw e
    return chromium.launch({ args, executablePath: cached })
  }
}
async function idle(page, timeout = 20000) {
  await page.waitForFunction(() => window.__nv && window.__nv.ready && !window.__nv.state().busy, null, { timeout })
  await sleep(250)
}
/** every <img> in the document (or under `sel`) decoded with a data: source */
const imgsOk = (page, sel = 'body') => page.evaluate(async s => {
  const imgs = [...document.querySelectorAll(`${s} img`)].filter(i => i.getAttribute('src'))
  imgs.forEach(i => { i.loading = 'eager' })
  await Promise.all(imgs.map(i => i.decode().catch(() => {})))
  const bad = imgs.filter(i => !i.complete || !i.naturalWidth || !i.src.startsWith('data:')).map(i => i.src.slice(0, 60))
  return { n: imgs.length, bad }
}, sel)

// Playwright's WebKit build here delivers mouse events at wrong coordinates (canvas clicks miss, buttons report
// "<html> intercepts pointer events"), so under WebKit DOM clicks are dispatched directly; keyboard input stays real.
const tap = (page, sel) => ENGINE === 'webkit' ? page.$eval(sel, e => e.click()) : page.click(sel)

const browser = await launch()
for (const [vp, viewport, mobile] of [['desktop', { width: 1440, height: 860 }, false], ['mobile', { width: 390, height: 820 }, true]]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: mobile && ENGINE !== 'webkit' ? true : undefined, hasTouch: mobile })
  const page = await ctx.newPage()
  page.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && m.text().includes('[single]'))) report.errors.push(`${vp} [${m.type()}] ${m.text()}`) })
  page.on('pageerror', e => report.errors.push(`${vp} [pageerror] ${e.message}`))
  page.on('request', r => { const u = r.url(); if (!u.startsWith('data:') && u !== URL_ && !/fonts\.(googleapis|gstatic)\.com/.test(u)) report.requests.push(`${vp} ${u.slice(0, 120)}`) })
  const shot = n => page.screenshot({ path: join(OUT, `${vp}-${n}.png`) })
  const t0 = Date.now()
  await page.goto(URL_, { waitUntil: 'load', timeout: 120000 })
  await idle(page)
  check(`${vp}: ready over file:// in ${Date.now() - t0} ms`, true)
  const hi = await imgsOk(page); check(`${vp}: hero + logo images decoded from data URIs`, hi.n >= 3 && !hi.bad.length, hi)
  await shot('hero')
  // hover + click floor 2
  const pt = await page.evaluate(() => window.__nv.floorPoint(2))
  await page.mouse.move(pt.x, pt.y); await sleep(500); await shot('hero-hover-2')
  await page.mouse.click(pt.x, pt.y); await idle(page)
  let st = await page.evaluate(() => window.__nv.state())
  if (st.mode === 'hero') { report.notes = [...(report.notes || []), `${vp}: synthetic canvas click not delivered (Playwright WebKit maps mouse coordinates wrongly in this build); opened floor 2 via the test hook`]; console.log('note: click missed, using hook', await page.evaluate(() => document.visibilityState)); await page.evaluate(() => window.__nv.openFloor(2)); await idle(page); st = await page.evaluate(() => window.__nv.state()) }
  check(`${vp}: floor 2 opened`, st.mode === 'floor' && st.floor === 2, st)
  await sleep(800); await shot('floor-2')
  // open an apartment via its 3D label
  const lp = await page.evaluate(() => window.__nv.labelPoint('B-2N-01'))
  if (lp && !mobile && ENGINE !== 'webkit') await page.mouse.click(lp.x, lp.y); else await page.evaluate(() => window.__nv.selectApt('B-2N-01'))
  await idle(page); await sleep(500)
  st = await page.evaluate(() => window.__nv.state())
  check(`${vp}: apartment B-2N-01 opened`, st.mode === 'apt' && st.apt === 'B-2N-01', st)
  const ci = await imgsOk(page, '#panel'); check(`${vp}: card images (render/plan + gallery) decoded`, ci.n >= 2 && !ci.bad.length, ci)
  await shot('apt-B-2N-01')
  // render ↔ plan toggle, plan lightbox, gallery lightbox
  const tab = await page.$('#panel .seg button[data-v=plan]')
  if (tab) { await tap(page, '#panel .seg button[data-v=plan]'); await sleep(300); const pi = await imgsOk(page, '#plan'); check(`${vp}: plan view image decoded`, pi.n === 1 && !pi.bad.length, pi) }
  await tap(page, '#plan'); await sleep(500)
  let li = await imgsOk(page, '#lightbox'); check(`${vp}: plan lightbox image decoded`, li.n >= 1 && !li.bad.length, li); await shot('lightbox-plan')
  await page.keyboard.press('Escape'); await sleep(200)
  const gal = await page.$('.gal button')
  if (gal) { await tap(page, '.gal button'); await sleep(500); li = await imgsOk(page, '#lightbox'); check(`${vp}: gallery lightbox image decoded`, li.n >= 1 && !li.bad.length, li); await shot('lightbox-gallery'); await page.keyboard.press('Escape'); await sleep(200) }
  // dark / dusk theme on the apartment view
  await page.evaluate(() => window.__nv.setTheme('dark')); await sleep(600); await shot('apt-dark')
  await page.evaluate(() => window.__nv.setTheme('light'))
  if (!mobile) {
    // every apartment: open its card (fast-forwarded tweens) and check its plan texture + card images
    await page.evaluate(() => window.__nv.gsap.globalTimeline.timeScale(20))
    const all = []
    for (let f = 0; f <= 5; f++) {
      await page.evaluate(f => window.__nv.openFloor(f), f); await idle(page)
      const list = await page.evaluate(() => [...document.querySelectorAll('#panel .list [data-c]')].map(e => e.getAttribute('data-c')))
      for (const code of [...new Set(list)]) {
        await page.evaluate(c => window.__nv.selectApt(c), code); await idle(page, 30000)
        const s = await page.evaluate(() => window.__nv.state())
        const im = await imgsOk(page, '#panel')
        all.push({ code, ok: s.apt === code && im.n >= 1 && !im.bad.length })
        await page.keyboard.press('Escape'); await idle(page, 30000)
      }
    }
    const bad = all.filter(a => !a.ok).map(a => a.code)
    check(`${vp}: all apartment cards open with images (${all.length} of 86)`, all.length === 86 && !bad.length, bad.length ? bad : undefined)
    const perf = await page.evaluate(() => window.__nv.perf()); check(`${vp}: plan textures resident on the GPU`, perf.textures > 1, perf)
    // back to real time: changing the global timescale mid-session leaves new tweens scheduled on the fast clock
    // (they then wait seconds before starting), so start the rest from a fresh page instead
    await page.evaluate(() => window.__nv.gsap.globalTimeline.timeScale(1))
    await page.reload({ waitUntil: 'load', timeout: 120000 }); await idle(page)
    await page.evaluate(() => window.__nv.openFloor(5))
    await idle(page).catch(async e => {
      console.log('stuck:', await page.evaluate(() => { const g = window.__nv.gsap, tl = g.globalTimeline; return JSON.stringify({ st: window.__nv.state(), ts: tl.timeScale(), t: tl.time(), kids: tl.getChildren(false).map(c => [c.progress(), c.paused(), c.duration(), c.isActive()]) }) }))
      await sleep(1000); console.log('later:', await page.evaluate(() => JSON.stringify({ st: window.__nv.state(), t: window.__nv.gsap.globalTimeline.time(), tick: window.__nv.gsap.ticker.time, frame: window.__nv.gsap.ticker.frame, vis: document.visibilityState })))
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))).then(() => console.log('raf ok'))
      throw e
    })
    await sleep(800); await shot('floor-5')
    await tap(page, '#lang button[data-lang=en]'); await sleep(300); await shot('floor-5-en'); await tap(page, '#lang button[data-lang=sl]')
  }
  // back to the hero
  for (let i = 0; i < 3 && (await page.evaluate(() => window.__nv.state().mode)) !== 'hero'; i++) {
    await page.keyboard.press('Escape')
    await idle(page).catch(async e => { console.log('stuck:', await page.evaluate(() => JSON.stringify(window.__nv.state()))); throw e })
  }
  st = await page.evaluate(() => window.__nv.state()); check(`${vp}: back to hero`, st.mode === 'hero', st)
  await shot('hero-back')
  await ctx.close()
}
await browser.close()
check('no console errors', !report.errors.length, report.errors.length ? report.errors : undefined)
check('no network/file requests besides the file itself and Google Fonts', !report.requests.length, report.requests.length ? report.requests.slice(0, 10) : undefined)
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(`size: ${(report.bytes / 1e6).toFixed(1)} MB  →  ${FILE}`)
process.exit(report.checks.every(c => c.ok) ? 0 : 1)
