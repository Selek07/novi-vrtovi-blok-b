// The opened floor: slab in the building's footprint, real plan images, real walls (1.15 m), status tint,
// hover frame, white veil for filtered-out apartments, and number labels pinned in 3D (port of v1 buildFloor).
import {
  BoxGeometry, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial,
  MultiplyBlending, PlaneGeometry, SRGBColorSpace, Texture, TextureLoader, Vector3, type Camera, type Material,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import gsap from 'gsap'
import type { Apartment, Status } from '../data/types'
import type { FloorLayout } from './layout'

export const WALL_H = 1.15
export const STATUS_COLOR: Record<Status, number> = { available: 0x2f9e66, reserved: 0xe0a526, sold: 0x8d9095 }
/** Hover / selection frame: a step deeper than the tint so it reads on top of it. */
const FRAME_COLOR: Record<Status, number> = { available: 0x1b7a4a, reserved: 0xc98a0c, sold: 0x5e6167 }

const loader = new TextureLoader()
/** Called when a plan texture has loaded (the app renders on demand). */
export const textureHooks = { loaded: () => {} }

export interface CutApt {
  a: Apartment
  g: Group
  plan: Mesh
  tint: Mesh
  veil: Mesh
  frame: Mesh
  label: HTMLButtonElement
  center: Vector3
}

function frameGeo(w: number, h: number, th: number, y: number): BufferGeometry {
  const parts = [[w, th, 0, -h / 2 + th / 2], [w, th, 0, h / 2 - th / 2], [th, h, -w / 2 + th / 2, 0], [th, h, w / 2 - th / 2, 0]]
    .map(([a, b, x, z]) => { const g = new BoxGeometry(a, 0.08, b); g.translate(x, y, z); return g })
  return mergeGeometries(parts)
}

export class FloorCut {
  readonly group = new Group()
  readonly apts: CutApt[] = []
  private readonly own: { geo: BufferGeometry[]; mat: Material[]; tex: Texture[] } = { geo: [], mat: [], tex: [] }
  private readonly fadeMats: Material[] = []

  constructor(
    readonly level: number,
    list: Apartment[],
    readonly L: FloorLayout,
    floorY: number,
    bandY0: number,
    labels: HTMLElement,
    onLabel: (a: Apartment, ev: 'enter' | 'leave' | 'click') => void,
    anisotropy: number,
  ) {
    this.group.name = `cut-${level}`
    const wallMat = new MeshStandardMaterial({ color: 0x7a6d63, roughness: 0.85, transparent: true, opacity: 0 })   // dark walls: the plan reads at a glance
    const slabMat = new MeshStandardMaterial({ color: 0xb8ab9d, roughness: 0.95, transparent: true, opacity: 0 })
    const corridorMat = new MeshStandardMaterial({ color: 0xece6dd, roughness: 1, transparent: true, opacity: 0 })
    this.own.mat.push(wallMat, slabMat, corridorMat)
    this.fadeMats.push(wallMat, slabMat, corridorMat)
    // slab = the floor plate of the building on this level
    for (const p of L.plates) {
      const g = new BoxGeometry(p.x[1] - p.x[0], floorY - bandY0, p.z[1] - p.z[0])
      g.translate((p.x[0] + p.x[1]) / 2, (floorY + bandY0) / 2, (p.z[0] + p.z[1]) / 2)
      const me = new Mesh(g, slabMat); me.receiveShadow = true; this.group.add(me); this.own.geo.push(g)
    }
    // corridor strip
    if (level < 5) {
      const s = L.scale, x0 = L.bounds.x0, x1 = L.bounds.x1
      const g = new PlaneGeometry(x1 - x0, 1.8 * s); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, floorY + 0.004, L.corridorZ)
      const me = new Mesh(g, corridorMat); me.receiveShadow = true; this.group.add(me); this.own.geo.push(g)
    }
    for (const a of list) {
      const p = L.place.get(a.code)!
      const g = new Group()
      g.position.set(p.x, floorY, p.z)
      g.rotation.y = -a.k * Math.PI / 2
      g.scale.set(p.s, 1, p.s)
      const tex = loader.load(a.plan, () => textureHooks.loaded())
      tex.colorSpace = SRGBColorSpace
      tex.anisotropy = anisotropy
      this.own.tex.push(tex)
      const planMat = new MeshLambertMaterial({ map: tex, transparent: true, opacity: 0 })
      const planGeo = new PlaneGeometry(a.cw, a.ch); planGeo.rotateX(-Math.PI / 2); planGeo.translate(0, 0.02, 0)
      const plan = new Mesh(planGeo, planMat); plan.receiveShadow = true; g.add(plan)
      this.fadeMats.push(planMat); this.own.mat.push(planMat)
      if (a.walls.length) {
        const geos = a.walls.map(([x, y, w, h]) => { const b = new BoxGeometry(w, WALL_H, h); b.translate(x + w / 2 - a.cw / 2, WALL_H / 2, y + h / 2 - a.ch / 2); return b })
        const wg = mergeGeometries(geos); geos.forEach(b => b.dispose())
        const wm = new Mesh(wg, wallMat); wm.castShadow = true; wm.receiveShadow = true; g.add(wm)
        this.own.geo.push(wg)
      }
      const flat = (color: number, y: number, order: number) => {
        const geo = new PlaneGeometry(a.cw, a.ch); geo.rotateX(-Math.PI / 2); geo.translate(0, y, 0)
        const mat = new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false })
        const me = new Mesh(geo, mat); me.renderOrder = order; g.add(me)
        this.own.geo.push(geo); this.own.mat.push(mat)
        return me
      }
      // status tint multiplies into the plan (white turns green/amber/grey, the drawing's lines stay dark);
      // with premultiplied alpha, opacity is the tint strength
      const tint = flat(STATUS_COLOR[a.status], WALL_H + 0.02, 3)
      Object.assign(tint.material as MeshBasicMaterial, { blending: MultiplyBlending, premultipliedAlpha: true })
      tint.userData.apt = a
      const veil = flat(0xffffff, WALL_H + 0.03, 4)
      const fg = frameGeo(a.cw, a.ch, 0.32 / p.s, WALL_H + 0.05)
      const fmat = new MeshBasicMaterial({ color: FRAME_COLOR[a.status], transparent: true, opacity: 0 })
      const frame = new Mesh(fg, fmat); frame.renderOrder = 5; g.add(frame)
      this.own.geo.push(fg, planGeo); this.own.mat.push(fmat)
      const label = document.createElement('button')
      label.className = `lab s-${a.status}`
      label.type = 'button'
      label.innerHTML = `<i class="${a.status}"></i>${String(a.num).padStart(2, '0')}`
      label.addEventListener('click', () => onLabel(a, 'click'))
      label.addEventListener('mouseenter', () => onLabel(a, 'enter'))
      label.addEventListener('mouseleave', () => onLabel(a, 'leave'))
      labels.appendChild(label)
      this.group.add(g)
      this.apts.push({ a, g, plan, tint, veil, frame, label, center: new Vector3(p.x, floorY + WALL_H + 0.6, p.z) })
    }
  }

  get hits(): Mesh[] { return this.apts.map(c => c.tint) }

  /** Fade the whole cut (plans, walls, slab) in or out. */
  fade(to: number, duration: number, delay = 0): gsap.core.Tween {
    const mats = this.fadeMats as (Material & { opacity: number })[]
    return gsap.to(mats, {
      opacity: to, duration, delay, ease: 'power1.inOut', overwrite: 'auto',
      onStart: () => mats.forEach(m => { m.transparent = true; m.depthWrite = true }),
      onComplete: () => { if (to >= 1) mats.forEach(m => { m.transparent = false; m.needsUpdate = true }) },
    })
  }

  placeLabels(camera: Camera, w: number, h: number, v = new Vector3()): void {
    for (const c of this.apts) {
      v.copy(c.center).project(camera)
      const off = v.z > 1 || v.z < -1
      c.label.style.transform = `translate(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%,-50%)`
      c.label.style.visibility = off ? 'hidden' : ''
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.own.geo.forEach(g => g.dispose())
    this.own.mat.forEach(m => m.dispose())
    this.own.tex.forEach(t => t.dispose())
    this.apts.forEach(c => c.label.remove())
    gsap.killTweensOf(this.fadeMats)
  }
}

export function colorOf(s: Status): Color { return new Color(STATUS_COLOR[s]) }
