// Floor hover on the hero photo, rendered from the calibrated massing (not hand-traced outlines).
// An invisible depth pre-pass of the whole building makes only the visible part of a floor light up;
// the hovered floor gets a warm fill and bright slab edges, and the canvas adds a soft CSS glow.
import { BoxGeometry, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, Raycaster, Vector2, type Camera } from 'three'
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
    for (const b of balconies) { const me = new Mesh(box(b.x[0], b.x[1], b.y[0], b.y[1], b.z[0], b.z[1]), occ); me.renderOrder = 0; this.group.add(me) }

    const fillMat = new MeshBasicMaterial({ color: new Color('#ffe2b4'), transparent: true, opacity: 0.42, depthWrite: false })
    this.lineMat = new LineMaterial({ color: 0xfffaf2, linewidth: 1.6, transparent: true, opacity: 0.95, depthWrite: false })
    for (const band of m.floors) {
      const fg = new Group(); fg.visible = false; fg.renderOrder = 1
      const geos: BufferGeometry[] = []
      for (const v of m.volumes) {
        const g = sliceGeometry(v, band)
        if (!g) continue
        geos.push(g)
      }
      for (const b of balconies.filter(b => b.level === band.level)) geos.push(box(b.x[0], b.x[1], b.y[0], b.y[1], b.z[0], b.z[1]))
      const pos: number[] = []
      for (const g of geos) {
        const me = new Mesh(g, fillMat); me.renderOrder = 1; me.userData.level = band.level
        fg.add(me); this.pickables.push(me)
        pos.push(...(edgesOf(g).getAttribute('position').array as Float32Array))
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
