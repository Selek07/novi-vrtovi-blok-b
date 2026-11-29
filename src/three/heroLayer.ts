// Floor hover on the hero photo, rendered from the calibrated massing (not hand-traced floor outlines).
// An invisible depth pre-pass of the whole building makes only the visible part of a floor light up;
// the hovered floor gets a warm fill and bright edges, and the canvas adds a soft CSS glow.
// Balconies are the exception: their outlines are traced by hand on the photo (src/data/balcony-traces.json)
// and placed on each balcony's front plane, so from the photo camera they land exactly on the traced pixels.
import {
  BoxGeometry, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Shape, ShapeGeometry,
  Vector2, Vector3, type Camera,
} from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { edgesOf, sliceGeometry, volumeGeometry, type MassingData } from './massing'
import type { CameraData } from './photoCamera'
import type { Balcony } from './world'

export interface BalconyTraces { balconies: Record<string, number[][]> }

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BufferGeometry {
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0)
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  return g
}

/** A traced photo outline (pixels) as a flat polygon on the plane z = zf, seen exactly there from the photo camera. */
function traceOnPlane(px: number[][], zf: number, cam: CameraData): { fill: BufferGeometry; lines: number[] } {
  const C = new Vector3().fromArray(cam.three.position)
  const q = new Quaternion().fromArray(cam.three.quaternion)
  const P = px.map(([u, v]) => {
    const d = new Vector3((u - cam.cx) / cam.f, -(v - cam.cy) / cam.f, -1).applyQuaternion(q)   // three camera looks down −Z
    return C.clone().addScaledVector(d, (zf - C.z) / d.z)
  })
  const fill = new ShapeGeometry(new Shape(P.map(p => new Vector2(p.x, p.y))))
  fill.translate(0, 0, zf)
  const lines: number[] = []
  P.forEach((p, i) => { const n = P[(i + 1) % P.length]; lines.push(p.x, p.y, zf, n.x, n.y, zf) })
  return { fill, lines }
}

/** Balcony outline for the hover: the hand trace if there is one, otherwise the balcony box. */
function balconyShape(b: Balcony, traces: BalconyTraces, cam: CameraData): { fill: BufferGeometry; lines: number[] } {
  const t = traces.balconies[b.id]
  if (t) return traceOnPlane(t, b.z[1], cam)
  const g = box(b.x[0], b.x[1], b.y[0], b.y[1], b.z[0], b.z[1])
  return { fill: g, lines: Array.from(edgesOf(g).getAttribute('position').array as Float32Array) }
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

  constructor(m: MassingData, cam: CameraData, traces: BalconyTraces) {
    const occ = new MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    const balconies = (m as MassingData & { balconies: Balcony[] }).balconies
    for (const v of m.volumes) { const me = new Mesh(volumeGeometry(v, true), occ); me.renderOrder = 0; this.group.add(me) }
    // a balcony hides what is behind it in the photo, so the floor below never lights up through it
    const shapes = new Map(balconies.map(b => [b, balconyShape(b, traces, cam)]))
    for (const b of balconies) { const me = new Mesh(shapes.get(b)!.fill, occ); me.renderOrder = 0; this.group.add(me) }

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
      const pos: number[] = []
      for (const g of geos) {
        const me = new Mesh(g, fillMat); me.renderOrder = 1; me.userData.level = band.level
        fg.add(me); this.pickables.push(me)
        pos.push(...(edgesOf(g).getAttribute('position').array as Float32Array))
      }
      for (const b of balconies.filter(b => b.level === band.level)) {
        const sh = shapes.get(b)!
        const me = new Mesh(sh.fill, fillMat); me.renderOrder = 1; me.userData.level = band.level
        fg.add(me); this.pickables.push(me)
        pos.push(...sh.lines)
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
