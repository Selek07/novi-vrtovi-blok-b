// Novi vrtovi v2: one continuous scene. Hero photo with model-driven floor hover → the photo dissolves into
// the calibrated 3D model → floors above lift up and fade away → camera glides over the opened floor →
// apartment card. Back always reverses the same motion.
import {
  Color, DirectionalLight, HemisphereLight, Mesh, PCFShadowMap, PlaneGeometry, Raycaster, Scene, ShadowMaterial, SRGBColorSpace, TextureLoader,
  Vector2, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import gsap from 'gsap'
import cameraData from './data/camera.json'
import massingData from './data/massing.json'
import apartmentsData from './data/apartments.json'
import galleryData from './data/gallery.json'
import { asset } from './assets'
import balconyTraces from './data/balcony-traces.json'
import type { Apartment, GalleryData } from './data/types'
import { PhotoCamera, type CameraData } from './three/photoCamera'
import { heroLayout, MOBILE_MAX, type HeroLayout } from './three/photoRect'
import type { MassingData } from './three/massing'
import { facadeShared } from './three/facade'
import { World, liftOf } from './three/world'
import { HeroLayer, type BalconyTraces } from './three/heroLayer'
import { FloorCut, WALL_H, textureHooks } from './three/floorCut'
import { layoutFloor, type FloorLayout } from './three/layout'
import { Rig, cloneView, fitDistance, offsetFor, type FreeRect, type View } from './three/rig'
import { HeroShade } from './three/heroShade'
import { SEASONS, dayLength, smooth, sunDirection, sunPosition, type SunPos } from './three/sun'
import { config } from './config'
import { withDemoStatuses } from './data/demo'
import { esc, getLang, setLang, t, type Lang } from './ui/i18n'
import { counts, passes, priceBounds, renderPanel, type Filters, type Mode, type PanelActions } from './ui/panel'

const CAM = cameraData as unknown as CameraData
const MASS = massingData as unknown as MassingData
const REAL_APTS = (apartmentsData as unknown as { apartments: Apartment[] }).apartments
const APTS = (config.demoStatuses ? withDemoStatuses(REAL_APTS) : REAL_APTS)
  .map(a => ({ ...a, plan: asset(a.plan), render: a.render ? asset(a.render) : a.render }))
const GAL_RAW = galleryData as unknown as GalleryData
const GAL: GalleryData = { ...GAL_RAW, types: Object.fromEntries(Object.entries(GAL_RAW.types).map(([k, list]) => [k, list.map(g => ({ ...g, src: asset(g.src) }))])) }
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const D = (s: number) => (reduce ? 0 : s)

declare global { interface Window { __nv?: Record<string, unknown> } }

export function runApp(root: HTMLElement): void {
  const small = innerWidth < MOBILE_MAX
  const heroSrc = asset(small ? 'hero/hero-1600.webp' : 'hero/hero.webp')
  root.innerHTML = `
    <div id="stagebg"></div>
    <div id="hero" class="hero"><img class="hero-blur" src="${asset('hero/hero-blur.webp')}" alt="" aria-hidden="true"><img class="hero-main" src="${heroSrc}" alt=""><div class="hero-sun"></div><div class="hero-dusk"></div></div>
    <canvas id="gl" class="glow"></canvas>
    <div id="labels" class="off"></div>
    <div id="tip" class="glass"></div>
    <header>
      <div class="brand glass">
        <img class="nm nm-light" src="${asset('brand/nm-mark.png')}" alt="Novogradnje Maribor" width="34" height="36"><img class="nm nm-dark" src="${asset('brand/nm-mark-dark.png')}" alt="" aria-hidden="true" width="34" height="36">
        <div><b>Novi vrtovi</b><nav class="crumbs" id="crumbs" aria-label="Breadcrumb"></nav></div>
      </div>
      <div class="hdr-right"><button class="themebtn glass" id="theme" type="button"></button>
      <div class="lang glass" role="group" id="lang"><button data-lang="sl">SL</button><button data-lang="en">EN</button></div></div>
    </header>
    <aside id="panel" class="glass hcard" aria-live="polite"></aside>
    <div id="hint" class="glass"></div>
    <div id="sky" aria-hidden="true"></div>
    <button id="sunbtn" class="glass" type="button" aria-controls="sunbar" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg></button>
    <section id="sunbar" class="glass off" aria-labelledby="sb-title">
      <button class="sb-x" type="button">×</button>
      <div class="sb-top">
        <svg class="sb-clock" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" class="face"/><g class="ticks"></g><line class="hh" x1="20" y1="20" x2="20" y2="10"/><line class="mh" x1="20" y1="20" x2="20" y2="6"/><circle cx="20" cy="20" r="1.8" class="pin"/></svg>
        <div class="sb-read"><span class="sb-title" id="sb-title"></span><b class="sb-time"></b><span class="sb-info"></span></div>
        <button class="sb-play" type="button"></button>
      </div>
      <svg class="sb-arc" viewBox="0 0 240 64" preserveAspectRatio="none" aria-hidden="true"><path class="night" d="M0 46H240V64H0z"/><path class="curve"/><line class="hz" x1="0" y1="46" x2="240" y2="46"/><circle class="sundot" r="6"/></svg>
      <input class="sb-range" type="range" min="300" max="1290" step="5">
      <div class="sb-foot"><div class="sb-seasons" role="group"></div><button class="sb-day" type="button"></button></div>
      <p class="sb-note"></p>
    </section>
    <div id="lightbox" role="dialog" aria-modal="true"><img alt=""><span class="count"></span>
      <button class="lb-nav lb-prev" aria-label="prev">‹</button><button class="lb-nav lb-next" aria-label="next">›</button><button class="x">×</button></div>`
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  const heroEl = $('#hero'), heroImg = heroEl.querySelector<HTMLImageElement>('.hero-main')!, heroBlur = heroEl.querySelector<HTMLImageElement>('.hero-blur')!
  const canvas = $<HTMLCanvasElement>('#gl'), labelsEl = $('#labels'), tip = $('#tip'), panel = $('#panel'), hint = $('#hint'), lb = $('#lightbox')

  // ---------------------------------------------------------------- data
  const floors: Apartment[][] = [0, 1, 2, 3, 4, 5].map(f => APTS.filter(a => a.floor === f).sort((a, b) => a.num - b.num))
  const layouts: FloorLayout[] = floors.map((L, f) => layoutFloor(f, L, MASS))

  // ---------------------------------------------------------------- three
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  const camera = new PhotoCamera(CAM, 0.5, 2500)
  const shared = facadeShared(CAM, camera)
  const world = new World(MASS, shared)
  world.group.visible = false
  scene.add(world.group)
  const shade = new HeroShade(world, MASS.ground_y, small)
  heroImg.after(shade.canvas)
  const heroSun = heroEl.querySelector<HTMLElement>('.hero-sun')!
  const heroLayer = new HeroLayer(MASS, CAM, balconyTraces as BalconyTraces)
  scene.add(heroLayer.group)
  const hemi = new HemisphereLight(0xffffff, 0xd9d1c6, 2.1)
  scene.add(hemi)
  const sun = new DirectionalLight(0xffffff, 1.5)
  sun.position.set(10, 60, 45); sun.target.position.set(32, 0, -8)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 340 })
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)
  // shadows of the solid floors on the lawn (the photo-projected ground shader itself does not take shadows)
  const shadowMat = new ShadowMaterial({ opacity: 0.3, transparent: true, depthWrite: false })
  const shadowPlane = new Mesh(new PlaneGeometry(240, 240), shadowMat)
  shadowPlane.rotation.x = -Math.PI / 2
  shadowPlane.position.set(32, MASS.ground_y + 0.01, -8)
  shadowPlane.receiveShadow = true
  world.group.add(shadowPlane)
  const photoTex = new TextureLoader().load(heroSrc, () => { needs = 2 })
  photoTex.colorSpace = SRGBColorSpace
  photoTex.anisotropy = 4
  shared.uPhoto.value = photoTex
  const controls = new OrbitControls(camera, canvas)
  Object.assign(controls, { enabled: false, enableDamping: true, dampingFactor: 0.08, minDistance: 8, maxDistance: 260, maxPolarAngle: 1.45, minPolarAngle: 0.1, screenSpacePanning: true })
  const rig = new Rig(camera, new Vector3(32, 8, -8))

  // ---------------------------------------------------------------- state
  let mode: Mode = 'hero', floor = -1, apt: Apartment | null = null, hoverF = -1, hoverA: Apartment | null = null
  let cut: FloorCut | null = null
  let tl: gsap.core.Timeline | null = null
  let busy = false
  let needs = 2
  let lay: HeroLayout
  let free: FreeRect = { x: 0, y: 0, w: 1, h: 1 }
  const filt: Filters = { rooms: 0, free: false, pmin: 0, pmax: Infinity }
  let sheet: 'peek' | 'full' = 'peek'
  const phone = () => innerWidth < MOBILE_MAX
  const resetPrice = (f: number) => { const b = priceBounds(floors[f]); filt.pmin = b ? b[0] : 0; filt.pmax = b ? b[1] : Infinity }
  let cardView: 'render' | 'plan' = 'render'
  // smart default: few free flats (on the floor or in the building) → show only the free ones, until the user decides
  let freeTouched = false
  const nAll = APTS.length, freeAll = APTS.filter(a => a.status === 'available').length
  function smartFree(f: number): boolean {
    const n = floors[f].length, k = counts(floors[f]).available
    return k > 0 && (k / n < config.smartFreeBelow || freeAll / nAll < config.smartFreeBelow)
  }

  // ---------------------------------------------------------------- layout
  const portrait = () => innerWidth / innerHeight < 0.9
  const floorFov = () => (portrait() ? 52 : 36)
  function layoutAll(): void {
    const vw = innerWidth, vh = innerHeight
    lay = heroLayout(vw, vh, CAM.image.w, CAM.image.h)
    Object.assign(heroEl.style, { left: lay.area.x + 'px', top: lay.area.y + 'px', width: lay.area.w + 'px', height: lay.area.h + 'px' })
    Object.assign(heroImg.style, { left: lay.img.x - lay.area.x + 'px', top: lay.img.y - lay.area.y + 'px', width: lay.img.w + 'px', height: lay.img.h + 'px' })
    heroBlur.style.opacity = lay.mode === 'cover' ? '0' : '1'
    document.documentElement.style.setProperty('--hero-h', lay.area.h + 'px')
    renderer.setPixelRatio(Math.min(devicePixelRatio, vw < MOBILE_MAX ? 1.75 : 2))
    renderer.setSize(vw, vh, false)
    camera.fov = floorFov()
    camera.setFrame(vw, vh, lay.img)
    heroLayer.setResolution(vw, vh)
    shade.setSize(vw, vh, renderer.getPixelRatio(), lay.area.x, lay.area.y, lay.img)
    free = freeRect()
    if (!busy) {
      if (mode === 'floor') rig.view = floorView(floor)
      else if (mode === 'apt' && apt) rig.view = aptView(apt)
      if (mode !== 'hero') controls.target.copy(rig.view.target)
    }
    rig.apply()
    needs = 2
  }

  function freeRect(): FreeRect {
    const vw = innerWidth, vh = innerHeight
    if (vw >= MOBILE_MAX) return { x: 0, y: 76, w: vw - 420, h: vh - 76 }
    const sheetH = mode === 'hero' ? 0 : sheet === 'peek' ? 178 : vh * 0.62 + 8
    return { x: 0, y: 64, w: vw, h: vh - sheetH - 64 }
  }
  function toggleSheet(): void {
    sheet = sheet === 'peek' ? 'full' : 'peek'
    render()
    if (!phone() || mode === 'hero') return
    free = freeRect()
    const T = startTl()
    T.add(camTween(mode === 'apt' && apt ? aptView(apt) : floorView(floor), 0.55), 0)
  }
  function corners(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Vector3[] {
    const p: Vector3[] = []
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [y0, y1]) p.push(new Vector3(x, y, z))
    return p
  }
  function baseView(target: Vector3, el: number): View {
    const [offX, offY] = offsetFor(free, innerWidth, innerHeight)
    return { target, az: portrait() ? -Math.PI / 2 : -0.34, el, dist: 50, photo: 0, offX, offY }
  }
  function floorView(f: number): View {
    const L = layouts[f], y = MASS.floors[f].floor_y, b = L.bounds
    const v = baseView(new Vector3((b.x0 + b.x1) / 2, y, (b.z0 + b.z1) / 2), portrait() ? 1.2 : 1.08)   // higher: more plan, less facade
    v.dist = fitDistance(v, corners(b.x0, b.x1, b.z0, b.z1, y, y + WALL_H), floorFov(), innerWidth, innerHeight, free, portrait() ? 16 : 22)
    return v
  }
  function aptView(a: Apartment): View {
    const p = layouts[a.floor].place.get(a.code)!, y = MASS.floors[a.floor].floor_y
    const hw = (a.fw * p.s) / 2, hd = (a.fd * p.s) / 2
    const v = baseView(new Vector3(p.x, y, p.z), 1.12)
    v.dist = fitDistance(v, corners(p.x - hw, p.x + hw, p.z - hd, p.z + hd, y, y + WALL_H), floorFov(), innerWidth, innerHeight, free, 40)
    return v
  }

  // ---------------------------------------------------------------- render loop
  const v3 = new Vector3()
  function frame(): void {
    requestAnimationFrame(frame)
    const moved = controls.enabled && controls.update()
    if (mode === 'hero' && !busy && shade.dirty) shade.render(camera)
    if (!busy && !moved && needs <= 0) return
    needs--
    renderer.render(scene, camera)
    if (cut && mode !== 'hero') cut.placeLabels(camera, innerWidth, innerHeight, v3)
  }

  // ---------------------------------------------------------------- hero hover
  function setHoverF(f: number): void {
    hoverF = f
    if (heroLayer.setHover(mode === 'hero' && !busy ? f : -1)) needs = 2
    panel.querySelectorAll<HTMLElement>('.fl-row').forEach(r => r.classList.toggle('on', +r.dataset.f! === f))
    canvas.classList.toggle('hand', mode === 'hero' && f >= 0)
    if (f < 0) tip.style.opacity = '0'
  }
  function showTip(f: number, x: number, y: number): void {
    const F = floors[f], c = counts(F), L = t()
    tip.innerHTML = `<b>${L.names[f]}</b><span>${L.availOf(c.available, F.length)}</span>`
    tip.style.opacity = '1'
    tip.style.transform = `translate(${x + 18}px,${y + 14}px)`
  }
  const inHeroArea = (x: number, y: number) => x >= lay.area.x && x <= lay.area.x + lay.area.w && y >= lay.area.y && y <= lay.area.y + lay.area.h

  // ---------------------------------------------------------------- floor picking
  const ray = new Raycaster(), ndc = new Vector2()
  function pickApt(x: number, y: number): Apartment | null {
    if (!cut) return null
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const h = ray.intersectObjects(cut.hits, false)[0]
    return h ? (h.object.userData.apt as Apartment) : null
  }
  function setHoverA(a: Apartment | null): void {
    if (a === hoverA) return
    hoverA = a
    refresh3D()
    panel.querySelectorAll<HTMLElement>('.list button').forEach(b => b.classList.toggle('on', !!a && b.dataset.c === a.code))
  }
  const TINT = { available: 0.72, reserved: 0.66, sold: 0.42 }   // multiply strength of the status tint
  function refresh3D(now = false): void {
    if (!cut) return
    needs = now ? 3 : 24                      // tint/veil fades run for 0.3 s
    const d = now ? 0 : 0.3
    const veil = theme === 'dark' ? 0x1b1510 : 0xfaf7f2     // filtered-out / other apartments: white by day, night-blue at dusk
    for (const c of cut.apts) {
      ;(c.veil.material as unknown as { color: Color }).color.setHex(veil)
      const on = passes(c.a, filt), isH = hoverA === c.a, isS = apt === c.a
      const base = TINT[c.a.status]
      const tO = isS ? 0 : !on ? 0 : isH ? Math.min(1, base + 0.22) : base
      const vO = isS ? 0 : apt ? 0.55 : !on ? 0.5 : 0
      const fO = isS || isH ? 1 : 0
      gsap.to((c.tint.material as unknown as { opacity: number }), { opacity: tO, duration: d, overwrite: 'auto' })
      gsap.to((c.veil.material as unknown as { opacity: number }), { opacity: vO, duration: d, overwrite: 'auto' })
      gsap.to((c.frame.material as unknown as { opacity: number }), { opacity: fO, duration: d, overwrite: 'auto' })
      c.label.classList.toggle('dim', !on && !isS)
      c.label.classList.toggle('hide', !!apt && !isS)
      c.label.classList.toggle('on', isH || isS)
    }
    canvas.classList.toggle('hand', !!hoverA)
  }

  // ---------------------------------------------------------------- transitions
  function camTween(to: View, dur: number, delay = 0, mix?: [number, number, number, number]): gsap.core.Tween {
    if (mode !== 'hero' && controls.enabled) rig.view = rig.fromCamera(controls.target)
    const from = cloneView(rig.view), ca = rig.currentCorr(), cb = rig.corrFor(to)
    const p = { t: 0 }
    return gsap.to(p, {
      t: 1, duration: D(dur), delay: D(delay), ease: 'power3.inOut',
      onUpdate: () => {
        rig.lerp(from, to, p.t, ca, cb)
        if (mix) { const [a, b, t0, t1] = mix; const k = Math.min(1, Math.max(0, (p.t - t0) / (t1 - t0))); shared.uMix.value = a + (b - a) * k }
        rig.apply()
      },
    })
  }
  const easeMove = gsap.parseEase('power2.inOut'), easeFade = gsap.parseEase('power2.out')
  function levelTo(k: number, lift: number, opacity: number, dur: number, delay: number): gsap.core.Tween {
    const lv = world.levels[k]
    const y0 = lv.group.position.y, o0 = lv.opacity
    const p = { t: 0 }
    // the lift eases in and out; fading out leads the movement so mid-transition frames stay clean
    const fadeEase = opacity < o0 ? easeFade : easeMove
    return gsap.to(p, {
      t: 1, duration: D(dur), delay: D(delay), ease: 'none',
      onUpdate: () => { world.setLevelLift(k, y0 + (lift - y0) * easeMove(p.t)); world.setLevelOpacity(k, o0 + (opacity - o0) * fadeEase(p.t)) },
    })
  }
  function buildCut(f: number): FloorCut {
    const fl = MASS.floors[f]
    const c = new FloorCut(f, floors[f], layouts[f], fl.floor_y, f === 5 ? fl.floor_y - 0.3 : fl.y0, labelsEl, (a, ev) => {
      if (ev === 'click') selectApt(a)
      else setHoverA(ev === 'enter' ? a : null)
    }, renderer.capabilities.getMaxAnisotropy())
    world.group.add(c.group)
    return c
  }
  function startTl(): gsap.core.Timeline {
    tl?.kill()
    busy = true
    controls.enabled = false
    return (tl = gsap.timeline({ onComplete: () => { busy = false; tl = null; if (mode !== 'hero') { controls.target.copy(rig.view.target); controls.enabled = true; controls.update() } } }))
  }

  function openFloor(f: number): void {
    if (f < 0 || f > 5) return
    const fromHero = mode === 'hero'
    const prev = cut
    resetPrice(f); if (fromHero) { filt.rooms = 0; filt.free = false }
    if (!freeTouched) filt.free = smartFree(f)
    floor = f; apt = null; hoverA = null
    if (fromHero) setPlaying(false)
    setHoverF(-1)
    heroLayer.setHover(-1)
    mode = 'floor'
    sheet = 'peek'
    free = freeRect()
    cut = buildCut(f)
    labelsEl.classList.add('off')
    const target = floorView(f)
    const T = startTl()
    if (fromHero) {
      canvas.classList.remove('glow')
      rig.view = cloneView(rig.photoView); rig.setCorr(rig.corrFor(rig.photoView)); rig.apply()
      shared.uMix.value = 1
      world.snap(-1)
      world.group.visible = true
      heroLayer.group.visible = false
      T.to(heroEl, { opacity: 0, duration: D(0.75), ease: 'power1.inOut' }, D(0.05))
      T.to(shade.canvas, { opacity: 0, duration: D(0.4), ease: 'power1.out' }, 0)   // the shadows stay put; gone before the camera moves
      for (let k = 5; k > f; k--) T.add(levelTo(k, liftOf(k, f), 0, 1.25, 0), D(0.35 + (k - f - 1) * 0.07))
      T.add(levelTo(f, 0, 0, 0.6, 0), D(0.6))
      T.add(cut.fade(1, D(0.7)), D(0.65))
      T.add(camTween(target, 2.1, 0, [1, 0, 0.3, 0.85]), D(0.6))
    } else {
      if (prev) { T.add(prev.fade(0, D(0.35)), 0); T.call(() => prev.dispose(), [], D(0.4)) }
      for (let k = 0; k <= 5; k++) T.add(levelTo(k, k > f ? liftOf(k, f) : 0, k < f ? 1 : 0, 0.8, 0), 0)
      T.add(cut.fade(1, D(0.6)), D(0.25))
      T.add(camTween(target, 1.2, 0, [shared.uMix.value, 0, 0, 0.5]), 0)
    }
    T.call(() => { labelsEl.classList.remove('off'); refresh3D(true) }, [], '>-0.15')
    refresh3D(true)
    render()
  }

  function toHero(): void {
    if (mode === 'hero') return
    const f = floor, old = cut
    mode = 'hero'; apt = null; hoverA = null
    labelsEl.classList.add('off')
    const T = startTl()
    T.add(camTween(rig.photoView, 1.7, 0, [0, 1, 0.25, 0.9]), 0)
    if (old) T.add(old.fade(0, D(0.5)), 0)
    T.add(levelTo(f, 0, 1, 0.55, 0), D(0.25))
    for (let k = f + 1; k <= 5; k++) T.add(levelTo(k, 0, 1, 1.0, 0), D(0.3 + (5 - k) * 0.07))
    T.to(heroEl, { opacity: 1, duration: D(0.5), ease: 'power1.inOut' }, D(1.3))
    T.call(() => {
      old?.dispose(); if (cut === old) cut = null
      world.group.visible = false
      heroLayer.group.visible = true
      canvas.classList.add('glow')
      floor = -1
      shade.dirty = true
      gsap.to(shade.canvas, { opacity: 1, duration: D(0.4), delay: 0.05 })
      rig.view = cloneView(rig.photoView); rig.setCorr(rig.corrFor(rig.photoView)); rig.apply()
      needs = 2
      render()
    })
    render()
  }

  function selectApt(a: Apartment): void {
    if (a.floor !== floor) return
    apt = a; mode = 'apt'; hoverA = null
    sheet = 'full'
    free = freeRect()
    const T = startTl()
    T.add(camTween(aptView(a), 1.3), 0)
    refresh3D()
    render()
  }
  function toFloor(): void {
    if (mode !== 'apt') return
    apt = null; mode = 'floor'
    sheet = 'peek'
    free = freeRect()
    const T = startTl()
    T.add(camTween(floorView(floor), 1.2), 0)
    refresh3D()
    render()
  }
  function stepApt(d: number): void {
    const L = floors[floor], i = apt ? L.indexOf(apt) : 0
    selectApt(L[(i + d + L.length) % L.length])
  }

  // ---------------------------------------------------------------- UI
  const actions: PanelActions = {
    openFloor, toHero, toFloor, selectApt, stepApt, setHoverF: f => setHoverF(f), setHoverA,
    filtersChanged: () => { refresh3D(); render() },
    setView: v => { cardView = v; render() },
    toggleSheet,
    lightbox: (imgs, i) => openLB(imgs, i),
    setFree: on => { freeTouched = true; filt.free = on; refresh3D(); render() },
    similarFree: () => {
      // sold apartment → back to its floor showing only what can still be bought (the floor panel points to other floors if none)
      filt.free = true; filt.rooms = 0; freeTouched = true
      toFloor(); refresh3D(); render()
      if (phone() && !counts(floors[floor]).available && sheet === 'peek') toggleSheet()   // show where the free ones are
    },
  }
  function crumbs(): void {
    const L = t()
    let h = `<button data-go="hero" class="${mode === 'hero' ? 'cur' : ''}">${L.block}</button>`
    if (floor >= 0) h += `›<button data-go="floor" class="${mode === 'floor' ? 'cur' : ''}">${L.names[floor]}</button>`
    if (apt) h += `›<button class="cur">${esc(apt.code)}</button>`
    const el = $('#crumbs'); el.innerHTML = h
    el.querySelectorAll<HTMLButtonElement>('[data-go]').forEach(b => b.addEventListener('click', () => { if (b.dataset.go === 'hero') toHero(); else toFloor() }))
  }
  let lastKey = ''
  function render(): void {
    const L = t()
    document.documentElement.lang = getLang()
    heroImg.alt = L.photoAlt
    $('#lang').setAttribute('aria-label', L.lang)
    $('#lang').querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === getLang())))
    crumbs()
    renderPanel(panel, { mode, floor, apt, floors, filt, hoverF, view: cardView, sheet }, actions, GAL)
    const th = $('#theme')
    th.innerHTML = theme === 'dark'
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
    th.setAttribute('aria-label', theme === 'dark' ? L.themeLight : L.themeDark)
    th.setAttribute('title', theme === 'dark' ? L.themeLight : L.themeDark)
    const key = mode + floor + (apt?.code ?? '')
    if (key !== lastKey) { panel.scrollTop = 0; lastKey = key }
    hint.textContent = mode === 'hero' ? L.hintH : L.hint
    lb.querySelector('.x')!.setAttribute('aria-label', L.close)
    renderSunbar()
    labelsEl.classList.toggle('crowded', phone() && sheet === 'full' && mode === 'floor')   // tiny floor above an open sheet
    skyEl.style.opacity = String(mode === 'hero' ? 0 : shared.uNight.value * (1 - thm.d))
  }

  let lbList: { src: string; plan?: boolean; alt: string }[] = [], lbI = 0
  function openLB(list: typeof lbList, i: number): void { lbList = list; lbI = i; showLB(); lb.classList.add('on'); lb.querySelector<HTMLButtonElement>('.x')!.focus() }
  function showLB(): void {
    const it = lbList[lbI], img = lb.querySelector('img')!
    img.src = it.src; img.alt = it.alt; img.className = it.plan ? 'planimg' : ''
    const many = lbList.length > 1
    lb.querySelectorAll<HTMLElement>('.lb-nav').forEach(b => (b.style.display = many ? '' : 'none'))
    lb.querySelector('.count')!.textContent = many ? t().galleryOf(lbI + 1, lbList.length) : ''
  }
  const stepLB = (d: number) => { lbI = (lbI + d + lbList.length) % lbList.length; showLB() }
  function closeLB(): void { lb.classList.remove('on') }
  lb.addEventListener('click', e => { const el = e.target as HTMLElement; if (el.classList.contains('lb-prev')) stepLB(-1); else if (el.classList.contains('lb-next')) stepLB(1); else if (el.tagName !== 'IMG') closeLB() })
  $('#lang').querySelectorAll<HTMLButtonElement>('button').forEach(b => b.addEventListener('click', () => { setLang(b.dataset.lang as Lang); render() }))

  // ---------------------------------------------------------------- theme (dark = the same scene at dusk)
  // always opens in daylight; the evening theme only when the visitor chose it with the moon button (remembered)
  let theme: 'light' | 'dark' = 'light'
  try { if (localStorage.getItem('nv-theme-choice') === 'dark') theme = 'dark' } catch { /* private mode */ }
  const DAY = { hemi: new Color(0xffffff), hemiG: new Color(0xd9d1c6), hemiI: 2.1, sun: new Color(0xffffff), sunI: 1.5 }
  const DUSK = { hemi: new Color(0x9db0d6), hemiG: new Color(0x2e2a28), hemiI: 1.35, sun: new Color(0xffb47c), sunI: 0.55 }
  const WARM_TINT = new Color(0xffc596), NIGHT_TINT = new Color(0x5f6c96)
  const LOW = new Color(0xff9a52), NIGHT_HEMI = new Color(0x55678f)
  const thm = { d: 0 }                                     // theme mix, tweened: 0 day, 1 dusk
  function applyTheme(animate: boolean): void {
    document.documentElement.dataset.theme = theme
    gsap.to(thm, { d: theme === 'dark' ? 1 : 0, duration: animate ? D(0.7) : 0, ease: 'power1.inOut', overwrite: 'auto', onUpdate: updateLighting })
  }

  // ---------------------------------------------------------------- sun: time of day moves the light and the shadows
  const sunSt = { min: 16 * 60 + 30, day: SEASONS[1] as number, playing: false }
  let sunP: SunPos = sunPosition(sunSt.day, sunSt.min)
  const sunDir = new Vector3(), tmpC = new Color()
  function updateLighting(): void {
    sunP = sunPosition(sunSt.day, sunSt.min)
    sunDirection(sunP, sunDir)
    const td = thm.d
    const sunK = smooth(-1.5, 7, sunP.alt)                  // direct light fades out at the horizon
    const night = 1 - smooth(-7, 9, sunP.alt)              // civil twilight → night
    const dusk = Math.max(td, night)
    shared.uDusk.value = td
    shared.uNight.value = night
    shared.uSun.value = sunK
    shared.uLight.value.copy(sunDir).setY(Math.max(sunDir.y, 0.04)).normalize()
    hemi.color.copy(DAY.hemi).lerp(DUSK.hemi, dusk).lerp(NIGHT_HEMI, night * 0.6)
    hemi.groundColor.copy(DAY.hemiG).lerp(DUSK.hemiG, dusk)
    hemi.intensity = DAY.hemiI + (DUSK.hemiI - DAY.hemiI) * dusk - 0.35 * night
    tmpC.copy(DAY.sun).lerp(LOW, 1 - smooth(4, 28, sunP.alt))
    sun.color.copy(tmpC).lerp(DUSK.sun, td)
    sun.intensity = (DAY.sunI + (DUSK.sunI - DAY.sunI) * td) * sunK
    sun.position.copy(sun.target.position).addScaledVector(shared.uLight.value, 160)
    shadowMat.opacity = 0.12 * sunK * (1 - 0.4 * td)     // a hint of the building's shadow on the lawn, not a grey haze
    shade.setSun(shared.uLight.value, sunK)
    // the photo itself: warm tint at low sun, blue-grey after sunset (multiplied over the photo, like the dusk theme)
    const warm = (1 - smooth(4, 28, sunP.alt)) * sunK
    tmpC.setRGB(1, 1, 1).lerp(WARM_TINT, warm * 0.45).lerp(NIGHT_TINT, night)
    heroSun.style.backgroundColor = `#${tmpC.getHexString()}`
    skyEl.style.opacity = String(mode === 'hero' ? 0 : night * (1 - td))
    needs = 3
    drawSunbar()
  }

  const sunbar = $('#sunbar'), skyEl = $('#sky'), sunBtn = $<HTMLButtonElement>('#sunbtn')
  // the sun & shadow panel folds into a round button (bottom-left, over the trees); open state is remembered
  let sunOpen = false
  try { sunOpen = localStorage.getItem('nv-sun-open') === '1' } catch { /* private mode */ }
  function setSunOpen(on: boolean): void {
    sunOpen = on
    try { localStorage.setItem('nv-sun-open', on ? '1' : '0') } catch { /* ignore */ }
    renderSunbar()
    if (on) sunbar.querySelector<HTMLInputElement>('.sb-range')!.focus({ preventScroll: true })
  }
  const sbRange = sunbar.querySelector<HTMLInputElement>('.sb-range')!, sbPlay = sunbar.querySelector<HTMLButtonElement>('.sb-play')!
  const sbCurve = sunbar.querySelector<SVGPathElement>('.curve')!, sbDot = sunbar.querySelector<SVGCircleElement>('.sundot')!
  sunbar.querySelector('.ticks')!.innerHTML = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2, r0 = i % 3 ? 15.5 : 14
    return `<line x1="${20 + Math.sin(a) * r0}" y1="${20 - Math.cos(a) * r0}" x2="${20 + Math.sin(a) * 17}" y2="${20 - Math.cos(a) * 17}"/>`
  }).join('')
  const MIN0 = 300, MIN1 = 1290
  const arcX = (m: number) => ((m - MIN0) / (MIN1 - MIN0)) * 240
  const arcY = (alt: number) => 46 - Math.max(-24, alt) * 0.62
  let arcDay = -1
  const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`
  function drawSunbar(): void {
    const L = t()
    if (arcDay !== sunSt.day) {
      arcDay = sunSt.day
      let d = ''
      for (let m = MIN0; m <= MIN1; m += 15) d += `${m === MIN0 ? 'M' : 'L'}${arcX(m).toFixed(1)} ${arcY(sunPosition(sunSt.day, m).alt).toFixed(1)}`
      sbCurve.setAttribute('d', d)
    }
    sbDot.setAttribute('cx', arcX(sunSt.min).toFixed(1)); sbDot.setAttribute('cy', arcY(sunP.alt).toFixed(1))
    sbDot.classList.toggle('down', sunP.alt < -0.83)
    const h = (sunSt.min / 60) % 12, mm = sunSt.min % 60
    sunbar.querySelector('.hh')!.setAttribute('transform', `rotate(${h * 30} 20 20)`)
    sunbar.querySelector('.mh')!.setAttribute('transform', `rotate(${mm * 6} 20 20)`)
    sunbar.querySelector('.sb-time')!.textContent = hhmm(sunSt.min)
    const dir = L.compass[Math.round(sunP.az / 45) % 8]
    sunbar.querySelector('.sb-info')!.textContent = sunP.alt < -0.83 ? L.sunDown : L.sunAt(Math.round(sunP.alt), dir)
    if (sbRange.valueAsNumber !== sunSt.min) sbRange.value = String(sunSt.min)
    sbRange.setAttribute('aria-valuetext', `${hhmm(sunSt.min)}, ${sunbar.querySelector('.sb-info')!.textContent}`)
  }
  function renderSunbar(): void {
    const L = t(), dl = dayLength(sunSt.day)
    const show = mode === 'hero' && sunOpen
    sunbar.classList.toggle('off', !show)
    sunbar.setAttribute('aria-hidden', String(!show))
    sunbar.inert = !show
    sunBtn.classList.toggle('off', mode !== 'hero')
    sunBtn.inert = mode !== 'hero'
    sunBtn.setAttribute('aria-expanded', String(show))
    sunBtn.setAttribute('aria-label', L.sunTitle); sunBtn.title = L.sunTitle
    sunBtn.classList.toggle('on', show)
    document.documentElement.classList.toggle('sun-open', show)
    sunBtn.classList.toggle('night', sunP.alt < -0.83)
    sunbar.querySelector('.sb-x')!.setAttribute('aria-label', L.close)
    sunbar.querySelector('.sb-title')!.textContent = L.sunTitle
    sbRange.setAttribute('aria-label', L.sunTime)
    sbPlay.setAttribute('aria-label', sunSt.playing ? L.sunPause : L.sunPlay)
    sbPlay.title = sbPlay.getAttribute('aria-label')!
    sbPlay.innerHTML = sunSt.playing
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>'
    const sg = sunbar.querySelector('.sb-seasons')!
    sg.setAttribute('aria-label', L.sunDay)
    sg.innerHTML = SEASONS.map((n, i) => `<button type="button" data-n="${n}" aria-pressed="${n === sunSt.day}">${L.seasons[i]}</button>`).join('')
    sg.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.addEventListener('click', () => setDay(+b.dataset.n!)))
    const i = SEASONS.indexOf(sunSt.day as never)
    const dayB = sunbar.querySelector<HTMLButtonElement>('.sb-day')!
    dayB.textContent = L.seasons[i]; dayB.setAttribute('aria-label', `${L.sunDay}: ${L.seasons[i]}`)
    sunbar.querySelector('.sb-note')!.textContent = `${L.sunRiseSet(hhmm(dl.rise), hhmm(dl.set))} · ${L.sunNote}`
    drawSunbar()
  }
  function setMin(m: number): void { sunSt.min = Math.min(MIN1, Math.max(MIN0, m)); updateLighting() }
  function setDay(n: number): void { sunSt.day = n; updateLighting(); renderSunbar() }
  let playTw: gsap.core.Tween | null = null
  function setPlaying(on: boolean): void {
    playTw?.kill(); playTw = null
    sunSt.playing = on
    if (on) {
      if (sunSt.min >= MIN1 - 5) setMin(MIN0)
      const p = { m: sunSt.min }
      playTw = gsap.to(p, { m: MIN1, duration: ((MIN1 - sunSt.min) / (MIN1 - MIN0)) * 16, ease: 'none', onUpdate: () => setMin(Math.round(p.m)), onComplete: () => setPlaying(false) })
    }
    renderSunbar()
  }
  sbRange.addEventListener('input', () => { if (sunSt.playing) setPlaying(false); setMin(sbRange.valueAsNumber) })
  sbPlay.addEventListener('click', () => setPlaying(!sunSt.playing))
  sunBtn.addEventListener('click', () => setSunOpen(!sunOpen))
  sunbar.querySelector('.sb-x')!.addEventListener('click', () => { setSunOpen(false); sunBtn.focus() })
  document.addEventListener('pointerdown', e => { if (sunOpen && !(e.target as HTMLElement).closest('#sunbar,#sunbtn')) setSunOpen(false) })
  sunbar.querySelector('.sb-day')!.addEventListener('click', () => { const i = SEASONS.indexOf(sunSt.day as never); setDay(SEASONS[(i + 1) % SEASONS.length]) })
  $('#theme').addEventListener('click', () => { theme = theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('nv-theme-choice', theme) } catch { /* ignore */ }; applyTheme(true); refresh3D(true); render() })

  // ---------------------------------------------------------------- input
  let down: { x: number; y: number } | null = null
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY } })
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons) return
    if (mode === 'hero' && !busy) {
      const f = inHeroArea(e.clientX, e.clientY) ? heroLayer.pick(e.clientX, e.clientY, innerWidth, innerHeight, camera) : -1
      if (f !== hoverF) setHoverF(f)
      if (f >= 0) showTip(f, e.clientX, e.clientY)
    } else if (mode !== 'hero' && !busy) setHoverA(pickApt(e.clientX, e.clientY))
  })
  canvas.addEventListener('pointerleave', () => { if (mode === 'hero') setHoverF(-1); else setHoverA(null) })
  canvas.addEventListener('pointerup', e => {
    if (!down) return
    const mv = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null
    if (mv > 6 || busy) return
    if (mode === 'hero') {
      if (phone()) return            // phones: floors are chosen with the P–5 buttons only, taps on the photo do nothing
      const f = inHeroArea(e.clientX, e.clientY) ? heroLayer.pick(e.clientX, e.clientY, innerWidth, innerHeight, camera) : -1
      if (f >= 0) openFloor(f)
    } else {
      const a = pickApt(e.clientX, e.clientY)
      if (a && a !== apt) selectApt(a)
    }
  })
  addEventListener('keydown', e => {
    if (lb.classList.contains('on')) { if (e.key === 'Escape') closeLB(); if (e.key === 'ArrowRight') stepLB(1); if (e.key === 'ArrowLeft') stepLB(-1); return }
    if (e.key === 'Escape' && sunOpen && mode === 'hero') { setSunOpen(false); sunBtn.focus(); return }
    if ((e.target as HTMLElement).closest('input,textarea')) return
    if (e.key === 'Escape') { if (mode === 'apt') toFloor(); else if (mode === 'floor') toHero() }
    if (mode === 'floor' && e.key === 'ArrowUp' && floor < 5) { e.preventDefault(); openFloor(floor + 1) }
    if (mode === 'floor' && e.key === 'ArrowDown' && floor > 0) { e.preventDefault(); openFloor(floor - 1) }
    if (mode === 'apt' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); stepApt(e.key === 'ArrowRight' ? 1 : -1) }
  })
  let rs = 0
  addEventListener('resize', () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(layoutAll) })

  // ---------------------------------------------------------------- start
  textureHooks.loaded = () => { needs = 3 }
  applyTheme(false)
  layoutAll()
  render()
  frame()
  const ready = () => { needs = 2; requestAnimationFrame(() => requestAnimationFrame(() => (hooks.ready = true))) }
  if (heroImg.complete && heroImg.naturalWidth) ready(); else heroImg.addEventListener('load', ready, { once: true })

  // test hooks for scripts/shots.mjs
  const hooks: Record<string, unknown> = {
    ready: false, gsap,
    state: () => ({ mode, floor, apt: apt?.code ?? null, busy, scale: floor >= 0 ? layouts[floor].scale : null, free: filt.free }),
    floorPoint: (f: number) => {
      const fl = MASS.floors[f]
      const p = f === 5 ? new Vector3(20, (fl.y0 + fl.y1) / 2 + 1, -5) : new Vector3(6, (fl.y0 + Math.min(fl.y1, fl.y0 + 3.1)) / 2, 0.01)
      rig.apply(); p.project(camera)
      return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight }
    },
    labelPoint: (code: string) => {
      const c = cut?.apts.find(x => x.a.code === code)
      if (!c) return null
      const r = c.label.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    pickAt: (x: number, y: number) => (mode === 'hero' && inHeroArea(x, y) ? heroLayer.pick(x, y, innerWidth, innerHeight, camera) : -1),
    openFloor, toHero, selectApt: (code: string) => { const a = APTS.find(x => x.code === code); if (a) selectApt(a) },
    layouts: () => layouts.map(l => ({ level: l.level, scale: l.scale })),
    toggleSheet, setSun: (m: number, n?: number) => { if (n) sunSt.day = n; setMin(m); renderSunbar() }, sun: () => ({ ...sunP, min: sunSt.min, day: sunSt.day, dir: sunDir.toArray() }), setTheme: (t: 'light' | 'dark') => { theme = t; applyTheme(false); render() },
    perf: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, dpr: renderer.getPixelRatio() }),
    benchRender: (n = 60) => {
      const gl = renderer.getContext(), px = new Uint8Array(4)
      renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      const t0 = performance.now()
      for (let i = 0; i < n; i++) renderer.render(scene, camera)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      return (performance.now() - t0) / n
    },
  }
  window.__nv = hooks
  void Mesh
}
