import { BoxGeometry, BufferGeometry, EdgesGeometry, ExtrudeGeometry, Shape } from 'three'

/** Massing model of the photographed building, written by tools/calibrate.py (metres, Y up, Z towards the camera). */
export interface BoxVolume { id: string; kind: 'box'; x: [number, number]; y: [number, number]; z: [number, number]; levels: [number, number]; label: string }
export interface PrismVolume {
  id: string; kind: 'prism'; z: [number, number]; y0: number; profile: [number, number][]; label: string
  /** top of the parapet in front of the penthouse: on the hero only the part above it belongs to level 5 */
  yclip?: number
}
export type Volume = BoxVolume | PrismVolume
export interface FloorBand { level: number; y0: number; y1: number; floor_y: number }
export interface Probe { id: string; pt: [number, number]; a: [number, number, number]; b: [number, number, number] }
export interface MassingData {
  FH: number
  ground_y: number
  roof_y: number
  volumes: Volume[]
  floors: FloorBand[]
  probes: Probe[]
}

function boxGeo(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BufferGeometry {
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0)
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  return g
}

function prismGeo(v: PrismVolume, clip = false): BufferGeometry {
  const s = new Shape()
  const yMin = clip && v.yclip !== undefined ? v.yclip : -Infinity
  v.profile.forEach(([x, y], i) => (i ? s.lineTo(x, Math.max(y, yMin)) : s.moveTo(x, Math.max(y, yMin))))
  s.closePath()
  const g = new ExtrudeGeometry(s, { depth: v.z[1] - v.z[0], bevelEnabled: false })
  g.translate(0, 0, v.z[0])
  return g
}

/** Whole volume. `hero` clips penthouses to the part above the parapet (what the photo shows as level 5). */
export function volumeGeometry(v: Volume, hero = false): BufferGeometry {
  return v.kind === 'box' ? boxGeo(v.x[0], v.x[1], v.y[0], v.y[1], v.z[0], v.z[1]) : prismGeo(v, hero)
}

/** The part of a volume that belongs to one floor band (null if the volume has nothing on that floor). */
export function sliceGeometry(v: Volume, band: FloorBand): BufferGeometry | null {
  if (v.kind === 'prism') return band.level === 5 ? prismGeo(v, true) : null
  const lastBoxLevel = v.levels[1]
  if (band.level > lastBoxLevel) return null
  const y0 = Math.max(v.y[0], band.y0)
  const y1 = band.level === lastBoxLevel ? v.y[1] : Math.min(v.y[1], band.y1)   // top band runs up to the parapet
  if (y1 - y0 < 0.05) return null
  return boxGeo(v.x[0], v.x[1], y0, y1, v.z[0], v.z[1])
}

export function edgesOf(g: BufferGeometry): EdgesGeometry {
  return new EdgesGeometry(g, 20)
}
