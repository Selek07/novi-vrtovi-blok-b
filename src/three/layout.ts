// Where the hero photo sits on screen. The same rect drives the CSS <img> and the WebGL projection,
// so the 3D model and the photo always line up (desktop: cover, phones: contain in the top area).

export interface Rect { x: number; y: number; w: number; h: number }
export interface HeroLayout {
  mode: 'cover' | 'contain'
  area: Rect          // hero area on screen (CSS px)
  img: Rect           // photo rect on screen (CSS px), may extend past the area when covering
  scale: number       // CSS px per image px
}

export const MOBILE_MAX = 760
export const MOBILE_SHEET = 300   // px reserved for the bottom sheet under the photo on phones

export function heroLayout(vw: number, vh: number, iw: number, ih: number): HeroLayout {
  const mobile = vw < MOBILE_MAX
  const area: Rect = { x: 0, y: 0, w: vw, h: mobile ? Math.max(200, vh - MOBILE_SHEET) : vh }
  const contain = area.w / area.h < 1.15
  const s = contain ? Math.min(area.w / iw, area.h / ih) : Math.max(area.w / iw, area.h / ih)
  const w = iw * s, h = ih * s
  return {
    mode: contain ? 'contain' : 'cover',
    area,
    img: { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h },
    scale: s,
  }
}
