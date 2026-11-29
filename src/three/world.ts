// The 3D building: massing slices per level (photo-projected facades), balconies, parapets and ground.
// Levels above a selected floor lift up and fade away; the selected level's slice hides to reveal the cut.
import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial, Shape } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { facadeMaterial, setFacadeOpacity, type FacadeShared } from './facade'
import type { BoxVolume, MassingData, PrismVolume, Volume } from './massing'

export const COLORS = { mocha: '#9a887e', white: '#f1ece4', copper: '#cf8248', slab: '#ece7df', rail: '#b98b62', ground: '#dcd8cf' }
const PARAPET_T = 0.3
const SLAB = 0.3

export interface Level {
  level: number
  group: Group
  mats: ShaderMaterial[]
  opacity: number
}

export interface Balcony { id: string; level: number; x: [number, number]; z: [number, number]; y: [number, number] }

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BufferGeometry {
  const g = new BoxGeometry(Math.max(1e-3, x1 - x0), Math.max(1e-3, y1 - y0), Math.max(1e-3, z1 - z0))
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  return g
}

/** Top of the structural slab under level `k` (band bottom + slab). */
export function floorTop(m: MassingData, k: number): number {
  return m.floors[k].floor_y
}

/** Solid 3D slice of a volume on level k (its top level stops at the roof slab; parapets are separate). */
export function worldSlice(v: Volume, k: number, m: MassingData): BufferGeometry | null {
  if (v.kind === 'prism') {
    if (k !== 5) return null
    const p = v as PrismVolume
    return prismGeometry(p, p.y0, 0.04)                       // small inset avoids z-fighting with shared walls
  }
  const b = v as BoxVolume
  if (k < b.levels[0] || k > b.levels[1]) return null
  const band = m.floors[k]
  const y0 = k === 0 ? b.y[0] : band.y0
  const roof = band.y0 + m.FH + SLAB
  const y1 = k === b.levels[1] ? Math.min(b.y[1], roof) : m.floors[k + 1].y0
  if (y1 - y0 < 0.05) return null
  return box(b.x[0], b.x[1], y0, y1, b.z[0], b.z[1])
}

/** Parapet ring on top of a box volume (belongs to its top level). */
export function parapet(v: BoxVolume, m: MassingData): BufferGeometry | null {
  const top = v.levels[1]
  const roof = m.floors[top].y0 + m.FH + SLAB
  if (v.y[1] - roof < 0.1 || v.id === 'B') return null
  const [x0, x1] = v.x, [z0, z1] = v.z, y0 = roof, y1 = v.y[1], t = PARAPET_T
  return mergeGeometries([
    box(x0, x1, y0, y1, z1 - t, z1), box(x0, x1, y0, y1, z0, z0 + t),
    box(x0, x0 + t, y0, y1, z0, z1), box(x1 - t, x1, y0, y1, z0, z1),
  ])
}

function prismGeometry(p: PrismVolume, yBottom: number, inset = 0): BufferGeometry {
  const prof = p.profile.map(([x, y]) => [x, Math.max(y, yBottom)] as [number, number])
  const xs = prof.map(q => q[0]), xmin = Math.min(...xs), xmax = Math.max(...xs)
  const shape = new Shape()
  prof.forEach(([x, y], i) => {
    const xx = x === xmin ? x + inset : x === xmax ? x - inset : x
    if (i) shape.lineTo(xx, y); else shape.moveTo(xx, y)
  })
  shape.closePath()
  const z0 = p.z[0] + inset
  const g = new ExtrudeGeometry(shape, { depth: p.z[1] - z0, bevelEnabled: false })
  g.translate(0, 0, z0)
  return g
}

export class World {
  readonly group = new Group()
  readonly levels: Level[] = []
  readonly ground: Mesh
  readonly groundMat: ShaderMaterial

  constructor(readonly m: MassingData, readonly shared: FacadeShared) {
    const mats: Record<string, ShaderMaterial> = {}
    for (let k = 0; k <= 5; k++) {
      const g = new Group(); g.name = `level-${k}`
      const lv: Level = { level: k, group: g, mats: [], opacity: 1 }
      const mat = (key: keyof typeof COLORS) => {
        const id = `${k}-${key}`
        if (!mats[id]) { mats[id] = facadeMaterial(shared, COLORS[key], { windows: key === 'mocha' || key === 'white' || key === 'copper' }); lv.mats.push(mats[id]) }
        return mats[id]
      }
      for (const v of m.volumes) {
        const geo = worldSlice(v, k, m)
        if (geo) {
          const me = new Mesh(geo, mat(v.kind === 'prism' ? 'copper' : v.id === 'B' ? 'white' : 'mocha'))
          me.userData.level = k; me.castShadow = true; g.add(me)
        }
        if (v.kind === 'box' && v.levels[1] === k) {
          const pg = parapet(v, m)
          if (pg) { const me = new Mesh(pg, mat('mocha')); me.userData.level = k; g.add(me) }
        }
      }
      for (const b of (m as MassingData & { balconies: Balcony[] }).balconies.filter(b => b.level === k)) {
        const [x0, x1] = b.x, [, zf] = b.z, [y0, y1] = b.y
        const slab = new Mesh(box(x0, x1, y0, y0 + 0.28, 0, zf), mat('slab'))
        const rail = new Mesh(box(x0, x1, y0 + 0.28, y1, zf - 0.06, zf), mat('rail'))
        const side = new Mesh(box(x0, x0 + 0.06, y0 + 0.28, y1, 0, zf), mat('rail'))
        // sun shadows on the hero: slabs are solid, slatted railings mostly let light through (hedge planters are solid)
        slab.userData.part = 'slab'
        rail.userData.part = side.userData.part = b.id.includes('hedge') ? 'hedge' : 'rail'
        for (const me of [slab, rail, side]) { me.userData.level = k; g.add(me) }
      }
      this.group.add(g)
      this.levels.push(lv)
    }
    // ground: photo-projected lawn and paths, fading out into the page background
    this.groundMat = facadeMaterial(shared, COLORS.ground, { fade: [32, -8, 55, 120], clip: true })
    this.groundMat.transparent = true
    this.ground = new Mesh(new PlaneGeometry(420, 420), this.groundMat)
    this.ground.rotation.x = -Math.PI / 2
    this.ground.position.set(32, m.ground_y - 0.02, -8)
    this.ground.renderOrder = -1
    this.group.add(this.ground)
  }

  setLevelOpacity(k: number, o: number): void {
    const lv = this.levels[k]
    lv.opacity = o
    lv.mats.forEach(mt => setFacadeOpacity(mt, o))
    lv.group.visible = o > 0.003
  }

  setLevelLift(k: number, y: number): void {
    const lv = this.levels[k]
    lv.group.position.y = y
    lv.mats.forEach(mt => (mt.uniforms.uLift.value = y))
  }

  /** Instant state: levels below `sel` solid, `sel` hidden (cut), above lifted away. sel = -1 = whole building. */
  snap(sel: number): void {
    for (const lv of this.levels) {
      const above = sel >= 0 && lv.level > sel
      this.setLevelLift(lv.level, above ? liftOf(lv.level, sel) : 0)
      this.setLevelOpacity(lv.level, sel >= 0 && lv.level >= sel ? 0 : 1)
    }
  }
}

/** How far a level lifts when a lower floor is opened (higher levels lift further, v1-like stagger). */
export function liftOf(level: number, sel: number): number {
  return 7 + (level - sel - 1) * 2.2
}
