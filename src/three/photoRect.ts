// Where the hero photo sits on screen. The same rect drives the CSS <img> and the WebGL projection,
// so the 3D model and the photo always line up.
//  - wide screens: the photo covers the screen
//  - phones (portrait): the photo sits under the header, scaled so the building fills the width (a little of the
//    lawn and trees at the sides is cropped), with a blurred fill behind it; the card takes the rest below
//  - other narrow/tall screens: contain + blurred fill

export interface Rect { x: number; y: number; w: number; h: number }
export interface HeroLayout {
  mode: 'cover' | 'contain' | 'fit'
  area: Rect          // hero area on screen (CSS px)
  img: Rect           // photo rect on screen (CSS px), may extend past the area when covering
  scale: number       // CSS px per image px
}

export const MOBILE_MAX = 760
export const MOBILE_HEADER = 58
/** The photographed building in hero image pixels (from the calibrated massing, with a small margin). */
export const BUILDING_PX = { x0: 40, x1: 2060, y0: 150, y1: 1480 }

export function heroLayout(vw: number, vh: number, iw: number, ih: number): HeroLayout {
  if (vw < MOBILE_MAX && vw / vh < 1) {
    const s = Math.min(vw / (BUILDING_PX.x1 - BUILDING_PX.x0), (vh * 0.48) / ih)
    const w = iw * s, h = ih * s
    let x = vw / 2 - ((BUILDING_PX.x0 + BUILDING_PX.x1) / 2) * s
    if (w >= vw) x = Math.min(0, Math.max(vw - w, x))
    const area: Rect = { x: 0, y: 0, w: vw, h: MOBILE_HEADER + h + 6 }
    return { mode: 'fit', area, img: { x, y: MOBILE_HEADER, w, h }, scale: s }
  }
  const area: Rect = { x: 0, y: 0, w: vw, h: vh }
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
