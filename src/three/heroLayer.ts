// Floor hover on the hero photo, rendered from the calibrated massing (not hand-traced outlines).
// An invisible depth pre-pass of the whole building makes only the visible part of a floor light up;
// the hovered floor gets a warm fill and bright slab edges, and the canvas adds a soft CSS glow.
import { BoxGeometry, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector2, type Camera } from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { edgesOf, sliceGeometry, volumeGeometry, type MassingData } from './massing'
import type { Balcony } from './world'

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BufferGeometry {
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0)
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  return g
}

const SLAB = 0.28   // balcony slab thickness (m); the railing stands on it

/** A balcony as the photo shows it: the solid slab and the front railing. The sides are left out on purpose:
 *  most balconies here have no side railing (the white frame wall or the next bay closes them), so lit side panels
 *  and lines running back to the wall would trace things that are not in the photo. */
function balconyParts(b: Balcony): { slab: BufferGeometry; rails: BufferGeometry[]; lines: number[] } {
  const [x0, x1] = b.x, zf = b.z[1], [y0, y1] = b.y, yr = y0 + SLAB
  const front = new PlaneGeometry(x1 - x0, y1 - yr); front.translate((x0 + x1) / 2, (yr + y1) / 2, zf)
  const L = (a: number[], c: number[]) => [...a, ...c]
  const lines = [
    ...L([x0, y0, zf], [x1, y0, zf]),        // slab underside, front edge
    ...L([x0, y0, zf], [x0, y1, zf]),        // front corners
    ...L([x1, y0, zf], [x1, y1, zf]),
    ...L([x0, y1, zf], [x1, y1, zf]),        // handrail
  ]
  return { slab: box(x0, x1, y0, yr, 0, zf), rails: [front], lines }
}

export class HeroLayer {
  readonly group = new Group()
  private readonly fills: Group[] = []
  private readonly edges: LineSegments2[] = []
  private readonly lineMat: LineMaterial
  private readonly pickables: Mesh[] = []
  private readonly ray = new Raycaster()
  private readonly ndc = new Vector2()
  hover = -1

  constructor(m: MassingData) {
    const occ = new MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    const balconies = (m as MassingData & { balconies: Balcony[] }).balconies
    for (const v of m.volumes) { const me = new Mesh(volumeGeometry(v, true), occ); me.renderOrder = 0; this.group.add(me) }
    // only the slabs hide what is behind them: the facade stays visible through the railings, as in the photo
    for (const b of balconies) { const me = new Mesh(balconyParts(b).slab, occ); me.renderOrder = 0; this.group.add(me) }

    const fillMat = new MeshBasicMaterial({ color: new Color('#ffe2b4'), transparent: true, opacity: 0.42, depthWrite: false })
    const railMat = new MeshBasicMaterial({ color: new Color('#ffe2b4'), transparent: true, opacity: 0.2, depthWrite: false, side: DoubleSide })
    this.lineMat = new LineMaterial({ color: 0xfffaf2, linewidth: 1.6, transparent: true, opacity: 0.95, depthWrite: false })
    for (const band of m.floors) {
      const fg = new Group(); fg.visible = false; fg.renderOrder = 1
      const geos: BufferGeometry[] = []
      for (const v of m.volumes) {
        const g = sliceGeometry(v, band)
        if (!g) continue
        geos.push(g)
      }
      const pos: number[] = []
      for (const g of geos) {
        const me = new Mesh(g, fillMat); me.renderOrder = 1; me.userData.level = band.level
        fg.add(me); this.pickables.push(me)
        pos.push(...(edgesOf(g).getAttribute('position').array as Float32Array))
      }
      for (const b of balconies.filter(b => b.level === band.level)) {
        const bp = balconyParts(b)
        const slab = new Mesh(bp.slab, fillMat); slab.renderOrder = 1; slab.userData.level = band.level
        fg.add(slab); this.pickables.push(slab)
        for (const r of bp.rails) {
          const me = new Mesh(r, railMat); me.renderOrder = 1; me.userData.level = band.level
          fg.add(me); this.pickables.push(me)
        }
        pos.push(...bp.lines)
      }
      const lg = new LineSegmentsGeometry(); lg.setPositions(pos)
      const lines = new LineSegments2(lg, this.lineMat); lines.renderOrder = 2; lines.visible = false
      this.fills.push(fg); this.edges.push(lines)
      this.group.add(fg, lines)
    }
  }

  setResolution(w: number, h: number): void { this.lineMat.resolution.set(w, h) }

  setHover(level: number): boolean {
    if (level === this.hover) return false
    this.hover = level
    this.fills.forEach((g, i) => (g.visible = i === level))
    this.edges.forEach((l, i) => (l.visible = i === level))
    return true
  }

  /** Level under a screen point (CSS px), -1 if none. Nearest hit wins, so hidden floors are never picked. */
  pick(x: number, y: number, w: number, h: number, camera: Camera): number {
    this.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1)
    this.ray.setFromCamera(this.ndc, camera)
    const hit = this.ray.intersectObjects(this.pickables, false)[0]
    return hit ? (hit.object.userData.level as number) : -1
  }
}
