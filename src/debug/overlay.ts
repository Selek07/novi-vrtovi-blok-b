// Milestone 1 proof page (?debug=overlay): the calibrated Three.js camera draws the massing model over the
// hero photo. Only visible edges are drawn (depth pre-pass). Every measured probe from tools/edges.json is
// re-projected here with Three.js, and the distance to its model edge is reported in photo pixels, which
// checks that the Python calibration and the Three.js camera agree.
import {
  BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, Scene, Vector3, WebGLRenderer,
} from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import cameraData from '../data/camera.json'
import massingData from '../data/massing.json'
import { asset } from '../assets'
import { PhotoCamera, type CameraData } from '../three/photoCamera'
import { heroLayout } from '../three/photoRect'
import { edgesOf, sliceGeometry, volumeGeometry, type MassingData } from '../three/massing'

const CAM = cameraData as unknown as CameraData
const MASS = massingData as unknown as MassingData
const BAND_COLORS = ['#3fb6ff', '#ffb13f', '#3fe08a', '#ff5fa2', '#b48cff', '#ffe14a']

declare global {
  interface Window { __nv?: Record<string, unknown> }
}

export function runOverlay(root: HTMLElement): void {
  const q = new URLSearchParams(location.search)
  const show = { edges: q.get('edges') !== '0', bands: q.get('bands') !== '0', probes: q.get('probes') !== '0' }
  const photoOpacity = Number(q.get('photo') ?? 1)
  document.body.classList.add('debug-overlay')
  root.innerHTML = `
    <div id="hero" class="hero">
      <img class="hero-blur" src="${asset('hero/hero-blur.webp')}" alt="" aria-hidden="true">
      <img class="hero-main" src="${asset('hero/hero.webp')}" alt="Novi vrtovi, Maribor">
    </div>
    <canvas id="gl"></canvas>
    <canvas id="marks"></canvas>
    <aside class="dbg glass" id="dbg">
      <b>M1 · kalibracija kamere</b>
      <div id="stats">…</div>
      <div class="dbg-legend">
        <span><i style="background:#22e6ff"></i>robovi modela</span>
        <span><i style="background:#ff2d2d"></i>izmerjene točke</span>
        <span><i style="background:${BAND_COLORS[1]}"></i>etaže P–5</span>
      </div>
    </aside>`
  const hero = root.querySelector<HTMLDivElement>('#hero')!
  const main = hero.querySelector<HTMLImageElement>('.hero-main')!
  const blur = hero.querySelector<HTMLImageElement>('.hero-blur')!
  main.style.opacity = String(photoOpacity)
  const gl = root.querySelector<HTMLCanvasElement>('#gl')!
  const marks = root.querySelector<HTMLCanvasElement>('#marks')!
  const statsEl = root.querySelector<HTMLDivElement>('#stats')!

  const renderer = new WebGLRenderer({ canvas: gl, antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0)
  const scene = new Scene()
  const camera = new PhotoCamera(CAM)

  // depth pre-pass: the whole massing, invisible, pushed back a little so edges and bands on its faces pass
  const occ = new MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  const solids = new Group()
  MASS.volumes.forEach(v => { const m = new Mesh(volumeGeometry(v), occ); m.renderOrder = 0; solids.add(m) })
  scene.add(solids)

  // floor bands (translucent, alternating colours) + edges
  const bands = new Group()
  const lineMats: LineMaterial[] = []
  const bandEdges: BufferGeometry[] = []
  MASS.floors.forEach(fb => {
    const col = new Color(BAND_COLORS[fb.level % BAND_COLORS.length])
    const mat = new MeshBasicMaterial({ color: col, transparent: true, opacity: 0.2, depthWrite: false })
    MASS.volumes.forEach(v => {
      const g = sliceGeometry(v, fb)
      if (!g) return
      const m = new Mesh(g, mat); m.renderOrder = 1; bands.add(m)
      bandEdges.push(edgesOf(g))
    })
  })
  bands.visible = show.bands
  scene.add(bands)

  const mkLines = (geos: BufferGeometry[], color: number, width: number, order: number) => {
    const pos: number[] = []
    geos.forEach(g => pos.push(...(g.getAttribute('position').array as Float32Array)))
    const lg = new LineSegmentsGeometry(); lg.setPositions(pos)
    const mat = new LineMaterial({ color, linewidth: width, transparent: true, depthTest: true, depthWrite: false })
    lineMats.push(mat)
    const l = new LineSegments2(lg, mat); l.renderOrder = order
    return l
  }
  const floorLines = mkLines(bandEdges, 0xffa23a, 1.6, 2)
  floorLines.visible = show.bands
  scene.add(floorLines)
  const edgeLines = mkLines(MASS.volumes.map(v => edgesOf(volumeGeometry(v, true))), 0x22e6ff, 2.2, 3)
  edgeLines.visible = show.edges
  scene.add(edgeLines)

  const tmpA = new Vector3(), tmpB = new Vector3()
  function residuals() {
    const r: { id: string; d: number; m: [number, number]; foot: [number, number] }[] = []
    for (const p of MASS.probes) {
      const a = camera.toImagePx(tmpA.set(...p.a)).clone(), b = camera.toImagePx(tmpB.set(...p.b)).clone()
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy)
      const nx = -dy / L, ny = dx / L
      const d = (p.pt[0] - a.x) * nx + (p.pt[1] - a.y) * ny
      r.push({ id: p.id, d, m: p.pt, foot: [p.pt[0] - d * nx, p.pt[1] - d * ny] })
    }
    const abs = r.map(x => Math.abs(x.d))
    const rms = Math.sqrt(abs.reduce((s, x) => s + x * x, 0) / abs.length)
    const max = Math.max(...abs)
    return { list: r, rms, max, n: r.length, over5: abs.filter(x => x > 5).length }
  }

  function layout() {
    const vw = innerWidth, vh = innerHeight
    const L = heroLayout(vw, vh, CAM.image.w, CAM.image.h)
    Object.assign(hero.style, { left: L.area.x + 'px', top: L.area.y + 'px', width: L.area.w + 'px', height: L.area.h + 'px' })
    Object.assign(main.style, { left: L.img.x - L.area.x + 'px', top: L.img.y - L.area.y + 'px', width: L.img.w + 'px', height: L.img.h + 'px' })
    blur.style.opacity = L.mode === 'cover' ? '0' : '1'
    const dpr = Math.min(devicePixelRatio, vw < 760 ? 1.75 : 2)
    renderer.setPixelRatio(dpr)
    renderer.setSize(vw, vh, false)
    camera.setFrame(vw, vh, L.img)
    lineMats.forEach(m => m.resolution.set(vw, vh))
    // the hero area clips the photo; clip the GL output the same way
    gl.style.clipPath = `inset(${L.area.y}px ${vw - L.area.x - L.area.w}px ${vh - L.area.y - L.area.h}px ${L.area.x}px)`
    renderer.render(scene, camera)
    const res = residuals()
    drawMarks(res.list, L.img, L.scale, vw, vh, dpr)
    statsEl.innerHTML = `
      <div>f ${CAM.f.toFixed(1)} px · ${(CAM.f / CAM.image.w * 36).toFixed(1)} mm (35 mm ekv.)</div>
      <div>kamera ${CAM.three.position.map(v => v.toFixed(1)).join(' / ')} m</div>
      <div><b>${res.n}</b> točk · RMS <b>${res.rms.toFixed(2)} px</b> · max <b>${res.max.toFixed(2)} px</b></div>
      <div>${res.over5 === 0 ? 'vse točke < 5 px ✓' : res.over5 + ' točk > 5 px'}</div>
      <div class="dim">pogled ${vw}×${vh} · ${L.mode} · 1 px slike = ${L.scale.toFixed(3)} px zaslona</div>`
    window.__nv = { ready: true, residuals: { rms: res.rms, max: res.max, n: res.n, over5: res.over5 }, layout: L }
  }

  function drawMarks(list: { m: [number, number]; foot: [number, number] }[], img: { x: number; y: number }, s: number, vw: number, vh: number, dpr: number) {
    marks.width = Math.round(vw * dpr); marks.height = Math.round(vh * dpr)
    const c = marks.getContext('2d')!
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, vw, vh)
    if (!show.probes) return
    const r = Math.max(2, Math.min(4, s * 4))
    for (const p of list) {
      const mx = img.x + p.m[0] * s, my = img.y + p.m[1] * s
      c.fillStyle = '#ff2d2d'
      c.beginPath(); c.arc(mx, my, r, 0, Math.PI * 2); c.fill()
    }
  }

  let raf = 0
  addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(layout) })
  const start = () => requestAnimationFrame(() => requestAnimationFrame(layout))
  if (main.complete && main.naturalWidth) start(); else main.addEventListener('load', start, { once: true })
}
