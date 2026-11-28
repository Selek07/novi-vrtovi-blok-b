// Fits Block B's apartments into the photographed building's massing, floor by floor.
//
// Same idea as v1 (tools/layout.py): two rows along a central corridor, front row numbered left→right,
// back row right→left, every entrance facing the corridor (rotation k from v1). New in v2: the rows follow
// the calibrated footprint. The front row skips the recessed connector, rows are packed into the volumes
// present on that floor, and one uniform scale per floor (≤ 1, never stretched) makes everything fit.
// Balconies and ground-floor gardens may reach past the facade by `reach` metres. The placement is
// illustrative until the developer provides real floor plates; the UI says so.
import type { Apartment, Placement } from '../data/types'
import type { BoxVolume, MassingData } from './massing'

export const CORRIDOR = 1.8

export interface Segment { x0: number; x1: number }
export interface FloorLayout {
  level: number
  scale: number
  corridorZ: number
  plates: { x: [number, number]; z: [number, number] }[]    // slab rectangles of this floor
  bounds: { x0: number; x1: number; z0: number; z1: number } // all apartments incl. balconies
  place: Map<string, Placement>
}

const FRONT_Z_TOL = 0.6     // volumes whose front is within this of the main facade form the front row

function boxesOn(level: number, m: MassingData): BoxVolume[] {
  return m.volumes.filter((v): v is BoxVolume => v.kind === 'box' && v.id !== 'B' && level >= v.levels[0] && level <= v.levels[1])
}

/** Merge touching x-intervals into segments. */
function merge(iv: [number, number][]): Segment[] {
  const s = [...iv].sort((a, b) => a[0] - b[0])
  const out: Segment[] = []
  for (const [a, b] of s) {
    const last = out[out.length - 1]
    if (last && a <= last.x1 + 0.05) last.x1 = Math.max(last.x1, b)
    else out.push({ x0: a, x1: b })
  }
  return out
}

/** Greedy packing in order; returns segment index per item or null if it does not fit. */
function pack(widths: number[], segs: Segment[]): number[] | null {
  const res: number[] = []
  let si = 0, used = 0
  for (const w of widths) {
    while (si < segs.length && used + w > segs[si].x1 - segs[si].x0 + 1e-6) { si++; used = 0 }
    if (si >= segs.length) return null
    res.push(si); used += w
  }
  return res
}

export function layoutFloor(level: number, apts: Apartment[], m: MassingData): FloorLayout {
  const penthouse = level === 5
  const main = m.volumes.find(v => v.id === 'M') as BoxVolume
  const zBack = main.z[0], zFront = main.z[1]
  const depth = zFront - zBack
  const zc = (zFront + zBack) / 2
  const reach = level === 0 ? 3.5 : penthouse ? 0.4 : 1.8

  let plates: FloorLayout['plates']
  let frontSegs: Segment[], backSegs: Segment[]
  if (penthouse) {
    // penthouses and their terraces use the roofs of the main body and of block C
    const roofs = m.volumes.filter((v): v is BoxVolume => v.kind === 'box' && (v.id === 'M' || v.id === 'C'))
    plates = roofs.map(v => ({ x: v.x, z: v.z }))
    frontSegs = merge(roofs.map(v => v.x)).map(s => ({ x0: s.x0, x1: s.x1 }))
    backSegs = []
  } else {
    const vols = boxesOn(level, m)
    plates = vols.map(v => ({ x: v.x, z: v.z }))
    frontSegs = merge(vols.filter(v => v.z[1] > zFront - FRONT_Z_TOL).map(v => v.x))
    backSegs = merge(vols.map(v => v.x))
  }

  const byNum = (a: Apartment, b: Apartment) => a.num - b.num
  const front = penthouse ? [...apts].sort(byNum) : apts.filter(a => a.row === 'f').sort(byNum)
  const back = penthouse ? [] : apts.filter(a => a.row === 'b').sort((a, b) => b.num - a.num)

  const fits = (s: number) => {
    const half = penthouse ? depth / 2 + reach : depth / 2 + reach
    const need = (row: Apartment[]) => Math.max(0, ...row.map(a => a.fd * s + (penthouse ? -a.fd * s / 2 : CORRIDOR * s / 2)))
    if (need(front) > half || need(back) > half) return null
    const pf = pack(front.map(a => a.fw * s), frontSegs)
    const pb = pack(back.map(a => a.fw * s), backSegs)
    return pf && pb ? { pf, pb } : null
  }
  let lo = 0.3, hi = 1.0
  if (fits(hi)) lo = hi
  else for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid }
  const s = Math.floor(lo * 1000) / 1000
  const assign = fits(s)!

  const place = new Map<string, Placement>()
  const put = (row: Apartment[], idx: number[], segs: Segment[], side: 1 | -1 | 0) => {
    segs.forEach((seg, si) => {
      const items = row.filter((_, i) => idx[i] === si)
      const total = items.reduce((t, a) => t + a.fw * s, 0)
      let x = seg.x0 + (seg.x1 - seg.x0 - total) / 2
      for (const a of items) {
        const w = a.fw * s, d = a.fd * s
        const z = side === 0 ? zc : zc + side * (CORRIDOR * s / 2 + d / 2)
        place.set(a.code, { x: x + w / 2, z, s })
        x += w
      }
    })
  }
  put(front, assign.pf, frontSegs, penthouse ? 0 : 1)
  put(back, assign.pb, backSegs, -1)

  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const a of apts) {
    const p = place.get(a.code)!
    x0 = Math.min(x0, p.x - a.fw * s / 2); x1 = Math.max(x1, p.x + a.fw * s / 2)
    z0 = Math.min(z0, p.z - a.fd * s / 2); z1 = Math.max(z1, p.z + a.fd * s / 2)
  }
  return { level, scale: s, corridorZ: zc, plates, bounds: { x0, x1, z0, z1 }, place }
}
