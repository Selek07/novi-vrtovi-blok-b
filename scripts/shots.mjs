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
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 2, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, colorScheme: opts.colorScheme ?? 'light' })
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

// ---------------------------------------------------------------- milestones 2+3: hero hover → floor → apartment
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function idle(page, timeout = 30000) {
  await page.waitForFunction(() => window.__nv && window.__nv.ready && !window.__nv.state().busy, null, { timeout })
  await sleep(250)
}
async function m2(browser, base) {
  const only = process.env.NV_ONLY || ''
  for (const [vpName, vp, opts] of [['desktop', DESKTOP, {}], ['mobile', MOBILE, { mobile: true, dpr: 3 }]]) {
    if (only && only !== vpName) continue
    const { ctx, page } = await openPage(browser, `${base}/`, vp, opts)
    const shot = async (name, extra = {}) => {
      await page.screenshot({ path: join(OUT, `${name}-${vpName}.png`) })
      report.pages.push({ name: `${name}-${vpName}`, ...extra })
    }
    await idle(page)
    await shot('hero')
    // hover every floor on the photo (real mouse moves at the model-projected floor centre)
    for (const f of vpName === 'desktop' ? [0, 1, 2, 3, 4, 5] : [2, 5]) {
      const pt = await page.evaluate(f => window.__nv.floorPoint(f), f)
      await page.mouse.move(pt.x, pt.y)
      await sleep(250)
      const st = await page.evaluate(() => document.querySelector('.fl-row.on')?.getAttribute('data-f'))
      report.checks.push({ name: `${vpName}: hover floor ${f} lights card row ${f}`, ok: st === String(f), value: st })
      await shot(`hero-hover-${f}`)
    }
    // click floor 2 with GSAP slowed 5x and capture the dissolve / lift-away / glide
    const pt = await page.evaluate(() => window.__nv.floorPoint(2))
    await page.evaluate(() => { window.__nv.gsap.globalTimeline.timeScale(0.2) })
    await page.mouse.move(pt.x, pt.y); await sleep(150)
    const t0 = Date.now()
    await page.mouse.click(pt.x, pt.y)
    const total = 2.75 / 0.2 * 1000
    for (const pct of [12, 25, 50, 75]) {
      const wait = t0 + total * pct / 100 - Date.now()
      if (wait > 0) await sleep(wait)
      await shot(`transition-${pct}`)
    }
    await page.evaluate(() => { window.__nv.gsap.globalTimeline.timeScale(1) })
    await idle(page)
    const st = await page.evaluate(() => window.__nv.state())
    report.checks.push({ name: `${vpName}: floor 2 opened`, ok: st.mode === 'floor' && st.floor === 2, value: JSON.stringify(st) })
    await shot('floor-2')
    // hover + open an apartment through its 3D label
    const lp = await page.evaluate(() => window.__nv.labelPoint('B-2N-01'))
    if (lp) { await page.mouse.move(lp.x, lp.y); await sleep(400); if (vpName === 'desktop') await shot('floor-2-hover-apt') }
    if (lp) await page.mouse.click(lp.x, lp.y)
    else await page.evaluate(() => { window.__nv.selectApt('B-2N-01') })
    await idle(page)
    const sa = await page.evaluate(() => window.__nv.state())
    report.checks.push({ name: `${vpName}: apartment B-2N-01 opened`, ok: sa.mode === 'apt' && sa.apt === 'B-2N-01', value: JSON.stringify(sa) })
    await shot('apt-B-2N-01')
    if (vpName === 'mobile') { await page.evaluate(() => { const p = document.getElementById('panel'); p.scrollTop = p.scrollHeight }); await sleep(200); await shot('apt-B-2N-01-card-bottom') }
    // plan lightbox and gallery lightbox
    await page.click('#plan'); await sleep(500); await shot('apt-plan-lightbox')
    await page.keyboard.press('Escape'); await sleep(200)
    const gal = await page.$('.gal button')
    if (gal) { await gal.click(); await sleep(600); await shot('apt-gallery-lightbox'); await page.keyboard.press('Escape'); await sleep(200) }
    // enquiry form (demo)
    const ask = await page.$('#ask')
    if (ask) {
      await ask.click(); await page.fill('#fm input[name=n]', 'Test Demo'); await page.fill('#fm input[name=e]', 'demo@example.com')
      await page.click('#fm button[type=submit]'); await sleep(200)
      const ok = await page.evaluate(() => !!document.querySelector('.ok'))
      report.checks.push({ name: `${vpName}: enquiry form shows the demo message`, ok, value: ok })
    }
    // filters on the floor panel
    await page.keyboard.press('Escape'); await idle(page)
    if (vpName === 'mobile') { await page.click('#grab'); await idle(page) }   // open the bottom sheet to reach the filters
    await page.click('#rc button[data-r="2"]'); await sleep(400)
    await shot('floor-2-filter-2rooms')
    await page.click('#rc button[data-r="0"]'); await sleep(200)
    // floor switch up, then the penthouse and the ground floor
    await page.click('#up'); await idle(page); await shot('floor-3')
    await page.evaluate(() => { window.__nv.openFloor(5) }); await idle(page); await shot('floor-5')
    await page.evaluate(() => { window.__nv.openFloor(0) }); await idle(page); await shot('floor-0')
    // EN toggle on the floor panel
    if (vpName === 'desktop') { await page.click('#lang button[data-lang=en]'); await sleep(200); await shot('floor-0-en'); await page.click('#lang button[data-lang=sl]') }
    // back to the photo
    await page.keyboard.press('Escape'); await idle(page)
    const sh = await page.evaluate(() => window.__nv.state())
    report.checks.push({ name: `${vpName}: back to hero`, ok: sh.mode === 'hero', value: JSON.stringify(sh) })
    await shot('hero-back')
    report.layouts = await page.evaluate(() => window.__nv.layouts())
    await ctx.close()
  }
}

// ---------------------------------------------------------------- milestone 5: phone sheet, dusk theme, performance
async function m5(browser, base) {
  const only = process.env.NV_ONLY || ''
  for (const [vpName, vp, opts] of [['desktop', DESKTOP, {}], ['mobile', MOBILE, { mobile: true, dpr: 3 }]]) {
    if (only && only !== vpName) continue
    const { ctx, page } = await openPage(browser, `${base}/`, vp, opts)
    const shot = async name => { await page.screenshot({ path: join(OUT, `${name}-${vpName}.png`) }); report.pages.push({ name: `${name}-${vpName}` }) }
    await idle(page)
    // dusk theme through the header button
    await page.click('#theme'); await sleep(1200)
    const th = await page.evaluate(() => document.documentElement.dataset.theme)
    report.checks.push({ name: `${vpName}: theme button switches to dusk`, ok: th === 'dark', value: th })
    await shot('dusk-hero')
    const pt = await page.evaluate(() => window.__nv.floorPoint(3))
    await page.mouse.move(pt.x, pt.y); await sleep(300); await shot('dusk-hero-hover-3')
    // transition frames + frame rate while it runs
    await page.evaluate(() => { window.__fr = 0; window.__frOn = true; const f = () => { if (!window.__frOn) return; window.__fr++; requestAnimationFrame(f) }; requestAnimationFrame(f) })
    const t0 = Date.now()
    await page.mouse.click(pt.x, pt.y)
    await sleep(1400); await shot('dusk-transition-50')
    await idle(page)
    const fps = await page.evaluate(t0 => { window.__frOn = false; return window.__fr }, t0) / ((Date.now() - t0 - 250) / 1000)
    report.checks.push({ name: `${vpName}: transition frame rate >= 50 fps`, ok: fps >= 50, value: Math.round(fps) })
    await shot('dusk-floor-3')
    const ms = await page.evaluate(() => window.__nv.benchRender(60))
    const perf = await page.evaluate(() => window.__nv.perf())
    report.checks.push({ name: `${vpName}: floor view renders in < 16.7 ms (60 fps)`, ok: ms < 16.7, value: Math.round(ms * 10) / 10 })
    report.pages.push({ name: `perf-floor-3-${vpName}`, perf, msPerFrame: ms })
    if (vpName === 'mobile') {
      const peek = await page.evaluate(() => document.getElementById('panel').classList.contains('peek'))
      report.checks.push({ name: 'mobile: floor sheet starts collapsed', ok: peek, value: peek })
      await page.click('#grab'); await idle(page); await shot('dusk-floor-3-sheet-open')
      await page.click('#grab'); await idle(page)
    }
    const lp = await page.evaluate(() => window.__nv.labelPoint('B-3N-01') || window.__nv.labelPoint('B-3N-02'))
    if (lp) await page.mouse.click(lp.x, lp.y)
    await idle(page); await shot('dusk-apt')
    // back to daylight, open floor again and check the sheet in daylight on phones
    await page.click('#theme'); await sleep(1000); await shot('day-apt')
    await page.keyboard.press('Escape'); await idle(page); await shot('day-floor-3')
    await page.keyboard.press('Escape'); await idle(page); await shot('day-hero-back')
    await ctx.close()
  }
}

async function sun(browser, base) {
  const only = process.env.NV_ONLY || ''
  for (const [vpName, vp, opts] of [['desktop', DESKTOP, {}], ['mobile', MOBILE, { mobile: true, dpr: 3 }]]) {
    if (only && only !== vpName) continue
    const { ctx, page } = await openPage(browser, `${base}/`, vp, opts)
    await idle(page)
    await page.evaluate(() => { window.__nv.setTheme('light') })
    const shot = async name => { await page.screenshot({ path: join(OUT, `${name}-${vpName}.png`) }); report.pages.push({ name: `${name}-${vpName}` }) }
    const shown = await page.evaluate(() => !document.getElementById('sunbar').classList.contains('off'))
    report.checks.push({ name: `${vpName}: sun bar shown on the hero`, ok: shown, value: shown })
    await page.evaluate(() => { window.__nv.setSun(13 * 60, 172) })
    const noon = await page.evaluate(() => window.__nv.sun())
    report.checks.push({ name: `${vpName}: 21 Jun 13:00 sun altitude ~66 deg`, ok: Math.abs(noon.alt - 66.5) < 1.5 && Math.abs(noon.az - 180) < 12, value: `${noon.alt.toFixed(1)} / ${noon.az.toFixed(0)}` })
    for (const [m, day, name] of [[7 * 60, 172, 'jun-0700'], [10 * 60, 172, 'jun-1000'], [13 * 60, 172, 'jun-1300'], [16 * 60 + 30, 172, 'jun-1630'], [19 * 60 + 45, 172, 'jun-1945'], [21 * 60 + 15, 172, 'jun-2115'], [12 * 60, 355, 'dec-1200']]) {
      await page.evaluate(([m, d]) => { window.__nv.setSun(m, d) }, [m, day]); await sleep(350); await shot(`hero-${name}`)
    }
    await page.evaluate(() => { window.__nv.setSun(16 * 60 + 30, 172) })
    const r = await page.locator('#sunbar .sb-range').boundingBox()
    const before = await page.evaluate(() => window.__nv.sun().dir)
    await page.mouse.click(r.x + r.width * 0.25, r.y + r.height / 2); await sleep(300)
    const after = await page.evaluate(() => ({ dir: window.__nv.sun().dir, txt: document.querySelector('#sunbar .sb-time').textContent }))
    report.checks.push({ name: `${vpName}: slider moves the sun`, ok: Math.hypot(after.dir[0] - before[0], after.dir[2] - before[2]) > 0.2, value: after.txt })
    await page.click('#sunbar .sb-play'); await sleep(1500)
    const t1 = await page.evaluate(() => document.querySelector('#sunbar .sb-time').textContent)
    await page.click('#sunbar .sb-play')
    report.checks.push({ name: `${vpName}: play advances the clock`, ok: t1 !== after.txt, value: `${after.txt} -> ${t1}` })
    // hover still lights the floor with the shadows on
    await page.evaluate(() => { window.__nv.setSun(9 * 60, 172) })
    const pt = await page.evaluate(() => window.__nv.floorPoint(2))
    if (vpName === 'desktop') { await page.mouse.move(pt.x, pt.y); await sleep(300); await shot('hero-0900-hover-2') }
    await page.mouse.click(pt.x, pt.y); await sleep(500); await shot('transition'); await idle(page)
    const hidden = await page.evaluate(() => document.getElementById('sunbar').classList.contains('off'))
    report.checks.push({ name: `${vpName}: sun bar hidden in the floor view`, ok: hidden, value: hidden })
    await shot('floor-2')
    await page.keyboard.press('Escape'); await idle(page)
    if (vpName === 'mobile') await page.evaluate(() => { window.__nv.toHero() })
    await idle(page); await sleep(300)
    const back = await page.evaluate(() => !document.getElementById('sunbar').classList.contains('off'))
    report.checks.push({ name: `${vpName}: sun bar back on the hero`, ok: back, value: back })
    await shot('hero-back')
    await ctx.close()
  }
}

async function balc(browser, base) {
  // hero hover traces on the balconies, close up (desktop, 16:30 default sun)
  const { ctx, page } = await openPage(browser, `${base}/`, DESKTOP, { dpr: 2 })
  await idle(page)
  await page.evaluate(() => { window.__nv.setTheme('light') })
  for (const f of [1, 2, 3, 4]) {
    const pt = await page.evaluate(f => window.__nv.floorPoint(f), f)
    await page.mouse.move(pt.x, pt.y); await sleep(400)
    for (const [name, clip] of Object.entries({ left: { x: 180, y: 250, width: 520, height: 520 }, mid: { x: 520, y: 250, width: 520, height: 520 }, right: { x: 900, y: 250, width: 520, height: 520 } }))
      await page.screenshot({ path: join(OUT, `hover-${f}-${name}.png`), clip })
    report.pages.push({ name: `hover-${f}` })
  }
  await ctx.close()
}

async function polish(browser, base) {
  // the views asked for in the pitch polish pass; NV_TAG=before|after picks the output folder
  const tag = process.env.NV_TAG || 'after'
  const out = join(ROOT, 'shots', `polish-${tag}`); mkdirSync(out, { recursive: true })
  const SMALL = { width: 1280, height: 720 }
  for (const [vpName, vp, opts] of [['desktop', DESKTOP, {}], ['laptop', SMALL, {}], ['phone', MOBILE, { mobile: true, dpr: 3 }]]) {
    if (process.env.NV_ONLY && !process.env.NV_ONLY.split(',').includes(vpName)) continue
    const { ctx, page } = await openPage(browser, `${base}/`, vp, { ...opts, colorScheme: 'dark' })
    const shot = async name => { await page.screenshot({ path: join(out, `${name}-${vpName}.png`) }); report.pages.push({ name: `${tag}/${name}-${vpName}` }) }
    await idle(page)
    const th0 = await page.evaluate(() => document.documentElement.dataset.theme)
    report.checks.push({ name: `${tag} ${vpName}: opens in light mode even when the system is dark`, ok: th0 === 'light', value: th0 })
    if (vpName === 'phone') {
      // taps on the building do nothing on phones; the floor buttons still open floors
      const pt = await page.evaluate(() => window.__nv.floorPoint(2))
      await page.touchscreen.tap(pt.x, pt.y); await sleep(600)
      const m1 = await page.evaluate(() => window.__nv.state().mode)
      await page.tap('#panel .fl-row[data-f="2"]'); await idle(page)
      const m2 = await page.evaluate(() => window.__nv.state())
      report.checks.push({ name: `${tag} phone: tap on building ignored, floor button opens the floor`, ok: m1 === 'hero' && m2.mode === 'floor' && m2.floor === 2, value: `${m1} -> ${m2.mode} ${m2.floor}` })
      await page.evaluate(() => { window.__nv.toHero() }); await idle(page)
    }
    await page.evaluate(() => { window.__nv.setTheme('light'); try { localStorage.removeItem('nv-sun-open') } catch {} })
    await sleep(400); await shot('hero')
    // how much of the building is under UI (sampled every 6 px with the hover pick); 0 is the goal
    const cover = await page.evaluate(() => {
      const nv = window.__nv; if (!nv.pickAt) return null
      const els = ['header .brand', 'header .hdr-right', '#panel', '#sunbar', '#sunbtn', '#hint'].map(s => [s, document.querySelector(s)]).filter(([, e]) => e && e.getBoundingClientRect().width && getComputedStyle(e).opacity !== '0' && getComputedStyle(e).display !== 'none')
      const res = {}
      for (const [s, e] of els) { const r = e.getBoundingClientRect(); let n = 0; for (let x = r.left + 3; x < r.right; x += 6) for (let y = r.top + 3; y < r.bottom; y += 6) if (nv.pickAt(x, y) >= 0) n++; res[s] = n }
      return res
    })
    if (cover) { const n = Object.values(cover).reduce((a, b) => a + b, 0); report.checks.push({ name: `${tag} ${vpName}: building samples under hero UI`, ok: vpName === 'phone' || n === 0, value: JSON.stringify(cover) }) }
    if (vpName === 'laptop') { await ctx.close(); continue }
    // smart default filter: on exactly when <20 % are free on the floor or in the building (and the floor has some)
    {
      const res = []
      const count = () => page.evaluate(() => {
        const fl = [...document.querySelectorAll('#panel .list button')]
        return { n: fl.length, a: fl.filter(b => b.querySelector('.dot.available')).length, free: window.__nv.state().free }
      })
      const all = await page.evaluate(() => [...document.querySelectorAll('#panel .fl-row small')].map(e => e.textContent.split('/').map(Number)).reduce((s, [a, n]) => [s[0] + a, s[1] + n], [0, 0]))
      for (const f of [0, 1, 3, 5]) {
        await page.evaluate(f => { window.__nv.openFloor(f) }, f); await idle(page)
        const c = await count(), want = c.a > 0 && (c.a / c.n < 0.2 || all[0] / all[1] < 0.2)
        res.push({ f, ...c, want, ok: c.free === want })
      }
      report.checks.push({ name: `${tag} ${vpName}: smart filter follows the 20 % rule (building ${all[0]}/${all[1]})`, ok: res.every(r => r.ok), value: JSON.stringify(res) })
      await page.reload(); await idle(page); await page.evaluate(() => { window.__nv.setTheme('light') })
    }
    if (await page.$('#sunbtn')) { await page.click('#sunbtn'); await sleep(500) }
    await shot('hero-sun')
    if (await page.$('#sunbtn')) { await page.mouse.click(vp.width / 2, 60); await sleep(400) }
    for (const f of [1, 3]) {
      await page.evaluate(f => { window.__nv.openFloor(f) }, f); await idle(page); await sleep(500)
      await shot(`floor-${f}N`)
      await page.evaluate(() => { window.__nv.toHero() }); await idle(page)
    }
    await page.evaluate(() => { window.__nv.openFloor(1) }); await idle(page)
    for (const code of ['B-1N-01', 'B-1N-03']) {
      await page.evaluate(c => { window.__nv.selectApt(c) }, code); await idle(page); await sleep(500)
      await shot(`apt-${code}`)
      if (vpName === 'desktop') {
        await page.evaluate(() => { const p = document.getElementById('panel'); p.scrollTop = p.scrollHeight }); await sleep(300)
        await shot(`apt-${code}-bottom`)
        if (await page.$('#book')) { await page.click('#book'); await sleep(300); await page.evaluate(() => { const p = document.getElementById('panel'); p.scrollTop = p.scrollHeight }); await sleep(200); await shot(`apt-${code}-form`) }
        await page.evaluate(() => { document.getElementById('panel').scrollTop = 0 })
      }
    }
    // sold → "similar available": on 1N (has one) and on 3N (has none)
    for (const fl of [1, 3]) {
      await page.evaluate(f => { window.__nv.openFloor(f) }, fl); await idle(page)
      await page.evaluate(() => { const b = document.querySelector('#showall'); if (b) b.click() }); await sleep(200)
      const code = await page.evaluate(() => [...document.querySelectorAll('#panel .list button')].find(b => b.querySelector('.dot.sold'))?.dataset.c)
      await page.evaluate(c => { window.__nv.selectApt(c) }, code); await idle(page)
      if (await page.$('#similar')) { await page.click('#similar'); await idle(page); await sleep(400); await shot(`similar-${code}`) }
      report.checks.push({ name: `${tag} ${vpName}: sold ${code} card offers similar available`, ok: (await page.evaluate(() => window.__nv.state().mode)) === 'floor', value: await page.evaluate(() => JSON.stringify(window.__nv.state())) })
    }
    await page.evaluate(() => { window.__nv.openFloor(1) }); await idle(page)
    await page.evaluate(() => { window.__nv.selectApt('B-1N-03') }); await idle(page); await sleep(400); await shot('apt-B-1N-03-again')
    await page.evaluate(() => { window.__nv.setTheme('dark') }); await sleep(900); await shot('dusk-apt')
    await page.keyboard.press('Escape'); await idle(page); await sleep(400); await shot('dusk-floor-1N')
    await page.evaluate(() => { window.__nv.setTheme('light') }); await sleep(700)
    await page.click('#lang button[data-lang=en]'); await sleep(400); await shot('en-floor-1N')
    await page.evaluate(() => { window.__nv.selectApt('B-1N-01') }); await idle(page); await sleep(400); await shot('en-apt')
    await page.click('#lang button[data-lang=sl]')
    await ctx.close()
  }
}

const server = await createServer({ root: ROOT, server: { port: 5199, strictPort: true, host: '127.0.0.1' }, logLevel: 'warn' })
await server.listen()
const base = 'http://127.0.0.1:5199'
const browser = await launch()
try {
  if (MS === 'm1') await m1(browser, base)
  else if (MS === 'm2') await m2(browser, base)
  else if (MS === 'm5') await m5(browser, base)
  else if (MS === 'sun') await sun(browser, base)
  else if (MS === 'balc') await balc(browser, base)
  else if (MS === 'polish') await polish(browser, base)
  else throw new Error(`unknown milestone ${MS}`)
} finally {
  await browser.close()
  await server.close()
}
report.checks.push({ name: 'zero console errors', ok: report.errors.length === 0, value: report.errors.length })
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 1))
for (const c of report.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  (${c.value})`)
for (const p of report.pages) if (p.residuals) console.log(`  ${p.name}: ${p.mode}, rms ${p.residuals.rms.toFixed(2)} px, max ${p.residuals.max.toFixed(2)} px, n ${p.residuals.n}, gl ${p.gl}`)
report.errors.forEach(e => console.log('  ERR ' + e))
process.exit(report.checks.every(c => c.ok) ? 0 : 1)
