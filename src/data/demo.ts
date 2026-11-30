// Demo status mix (owner's decision 2026-11-30, for the pitch only): the real sales list has 3 of 86 flats free,
// which makes a dull demo. With config.demoStatuses on, each floor gets ~35 % available, ~15 % reserved and the rest
// sold, chosen by a fixed hash of the code (same result on every load). The really free flats stay free.
// No prices are invented: flats that become available or reserved here carry price 0 ("price on request").
import type { Apartment, Status } from './types'

const SHARE_AVAILABLE = 0.35
const SHARE_RESERVED = 0.15

/** Stable pseudo-random 0..1 from a string (FNV-1a). */
function hash01(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0) / 0xffffffff
}

export function withDemoStatuses(list: Apartment[]): Apartment[] {
  const out = list.map(a => ({ ...a }))
  for (const f of new Set(out.map(a => a.floor))) {
    const fl = out.filter(a => a.floor === f)
    const nA = Math.max(1, Math.round(fl.length * SHARE_AVAILABLE))
    const nR = Math.max(1, Math.round(fl.length * SHARE_RESERVED))
    const real = fl.filter(a => a.status === 'available')
    const rest = fl.filter(a => a.status !== 'available').sort((a, b) => hash01('nv' + a.code) - hash01('nv' + b.code))
    const set = (a: Apartment, s: Status) => { a.status = s; if (s === 'sold') a.price = 0 }   // sold flats have no published price
    rest.forEach((a, i) => set(a, i < nA - real.length ? 'available' : i < nA - real.length + nR ? 'reserved' : 'sold'))
  }
  return out
}
