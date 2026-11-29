// Sun position for Maribor (NOAA-style approximation, about ±1° — plenty for a shadow study).
// World frame: X along the front facade, Y up, Z out of the front facade towards the photo camera.
// FACADE_AZ comes from two points the owner picked on Google Maps at the ends of the front facade
// (46.547700, 15.624222 → 46.548348, 15.624536; 76 m, bearing 18.5°), so the front faces 108.5° (ESE).
// The first point is taken as the left end seen from the photo; if that is reversed, use 288.5.
import { Vector3 } from 'three'

export const LAT = 46.548, LON = 15.6244
export const FACADE_AZ = 108.5                     // degrees from north, clockwise: where +Z points
const R = Math.PI / 180

/** Days of the year offered as presets: equinox, summer and winter solstice. */
export const SEASONS = [80, 172, 355] as const

/** Central European time: CEST (UTC+2) from the last Sunday of March to the last Sunday of October (approx. by day). */
export const tzOffset = (n: number) => (n >= 87 && n < 300 ? 2 : 1)

export interface SunPos { alt: number; az: number }   // degrees; az from north, clockwise

/** Sun altitude and azimuth for day-of-year n and local clock time in minutes after midnight. */
export function sunPosition(n: number, minutes: number): SunPos {
  const decl = 23.44 * Math.sin((2 * Math.PI * (284 + n)) / 365) * R
  const B = (2 * Math.PI * (n - 81)) / 364
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B)   // minutes
  const solar = minutes / 60 - tzOffset(n) + LON / 15 + eot / 60
  const H = (solar - 12) * 15 * R
  const phi = LAT * R
  const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H)
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)))
  let az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / R + 180
  az = ((az % 360) + 360) % 360
  return { alt: alt / R, az }
}

/** Unit vector from the scene towards the sun, in world space. */
export function sunDirection(p: SunPos, out = new Vector3()): Vector3 {
  const a = (p.az - FACADE_AZ) * R, e = p.alt * R
  return out.set(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).normalize()
}

/** Sunrise and sunset (minutes, local clock) for day n, found by scanning: used for the arc chart. */
export function dayLength(n: number): { rise: number; set: number } {
  let rise = 0, set = 0
  for (let m = 0; m < 1440; m += 2) {
    const a = sunPosition(n, m).alt, b = sunPosition(n, m + 2).alt
    if (a < -0.83 && b >= -0.83) rise = m + 1
    if (a >= -0.83 && b < -0.83) set = m + 1
  }
  return { rise, set }
}

export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
