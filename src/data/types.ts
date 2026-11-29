export type Status = 'available' | 'reserved' | 'sold'
export type View = 'park' | 'dvorisce'

/** One Block B apartment (src/data/apartments.json, from tools/build_plans.py). */
export interface Apartment {
  code: string
  floor: number            // 0 = P ... 5 = penthouse
  num: number
  row: 'f' | 'b'           // v1 corridor side: front (park) / back (courtyard)
  k: number                // quarter turns so the entrance faces the corridor
  cw: number               // cropped plan size (m), plan image = this rectangle
  ch: number
  fw: number               // footprint after rotation k (m)
  fd: number
  m2: number               // net area (developer's sales list)
  rooms: number            // may be 1.5 / 2.5
  status: Status           // developer's sales list
  price: number            // EUR, 0 when not published (sold)
  view: View
  outdoor: boolean
  plan: string             // public path of the cropped plan image
  planPx: [number, number]
  gallery: string[]        // gallery type ids
  walls: [number, number, number, number][]   // x, y, w, h in metres inside the cropped plan
  layout: string           // shared plan id (L01..L43)
  render?: string          // AI interior cutaway of this layout, if generated
}

/** Where an apartment sits inside the calibrated massing (src/three/layout.ts). */
export interface Placement {
  x: number                // centre, world metres
  z: number
  s: number                // uniform plan scale of its floor (<= 1)
}

export interface GalleryImage { src: string; w: number; h: number }
export interface GalleryData { types: Record<string, GalleryImage[]>; rule: string }
