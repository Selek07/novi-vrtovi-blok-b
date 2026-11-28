// Camera rig: every camera state is a View (orbit around a target + how much of the photo projection is
// used). Tweening between Views gives one continuous move: photo pose → floor → apartment and back.
import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import type { PhotoCamera } from './photoCamera'

export interface View {
  target: Vector3
  az: number           // around the target, from +Z towards +X (rad)
  el: number           // above the horizon (rad)
  dist: number
  photo: number        // 1 = photo projection, 0 = centred frustum with the panel offset
  offX: number         // view offset (CSS px) that centres the free screen area
  offY: number
}

export interface FreeRect { x: number; y: number; w: number; h: number }

const tmpQ = new Quaternion(), tmpV = new Vector3()

export function posOf(v: View, out = new Vector3()): Vector3 {
  const c = Math.cos(v.el)
  return out.set(v.target.x + v.dist * Math.sin(v.az) * c, v.target.y + v.dist * Math.sin(v.el), v.target.z + v.dist * Math.cos(v.az) * c)
}

export function cloneView(v: View): View { return { ...v, target: v.target.clone() } }

export class Rig {
  readonly photoView: View
  private readonly corrPhoto: Quaternion          // residual pitch/roll of the photo vs. a plain lookAt
  private corr = new Quaternion()
  view: View

  constructor(readonly camera: PhotoCamera, buildingCentre: Vector3) {
    camera.resetToPhoto()
    const p0 = camera.position.clone(), q0 = camera.quaternion.clone()
    const fwd = new Vector3(0, 0, -1).applyQuaternion(q0)
    const d = buildingCentre.clone().sub(p0).dot(fwd)
    const t0 = p0.clone().addScaledVector(fwd, d)
    const off = p0.clone().sub(t0)
    this.photoView = { target: t0, az: Math.atan2(off.x, off.z), el: Math.asin(off.y / d), dist: d, photo: 1, offX: 0, offY: 0 }
    const look = new PerspectiveCamera(); look.position.copy(p0); look.lookAt(t0)
    this.corrPhoto = look.quaternion.clone().invert().multiply(q0)
    this.view = cloneView(this.photoView)
    this.corr.copy(this.corrPhoto)
  }

  /** Put the camera where `view` says (exactly the photo pose for photoView). */
  apply(): void {
    const v = this.view, cam = this.camera
    posOf(v, cam.position)
    cam.up.set(0, 1, 0)
    cam.lookAt(v.target)
    cam.quaternion.multiply(this.corr)
    cam.updateMatrixWorld(true)
    cam.photo = v.photo
    const W = cam.screenSize.w, H = cam.screenSize.h
    if (Math.abs(v.offX) > 0.01 || Math.abs(v.offY) > 0.01) cam.setViewOffset(W, H, v.offX, v.offY, W, H)
    else cam.clearViewOffset()
    cam.updateProjectionMatrix()
  }

  /** Current camera as a View (e.g. after the user orbited). */
  fromCamera(target: Vector3): View {
    const off = tmpV.copy(this.camera.position).sub(target)
    const d = off.length()
    return { target: target.clone(), az: Math.atan2(off.x, off.z), el: Math.asin(MathUtils.clamp(off.y / d, -1, 1)), dist: d, photo: this.view.photo, offX: this.view.offX, offY: this.view.offY }
  }

  /** Interpolated view between a and b at t (0..1). Photo-ness and the roll correction blend too. */
  lerp(a: View, b: View, t: number, corrA: Quaternion, corrB: Quaternion): void {
    let daz = b.az - a.az
    while (daz > Math.PI) daz -= 2 * Math.PI
    while (daz < -Math.PI) daz += 2 * Math.PI
    const v = this.view
    v.target.lerpVectors(a.target, b.target, t)
    v.az = a.az + daz * t
    v.el = a.el + (b.el - a.el) * t
    v.dist = Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * t)
    v.photo = a.photo + (b.photo - a.photo) * t
    v.offX = a.offX + (b.offX - a.offX) * t
    v.offY = a.offY + (b.offY - a.offY) * t
    this.corr.slerpQuaternions(corrA, corrB, t)
  }

  corrFor(v: View): Quaternion { return v.photo >= 1 ? this.corrPhoto : tmpQ.identity().clone() }
  currentCorr(): Quaternion { return this.corr.clone() }
  setCorr(q: Quaternion): void { this.corr.copy(q) }
}

/** Smallest orbit distance at which all `pts` fit inside `free` (CSS px) for the given view direction. */
export function fitDistance(v: View, pts: Vector3[], fovDeg: number, vw: number, vh: number, free: FreeRect, margin = 28): number {
  const cam = new PerspectiveCamera(fovDeg, vw / vh, 0.5, 4000)
  cam.setViewOffset(vw, vh, v.offX, v.offY, vw, vh)
  const test = (d: number) => {
    posOf({ ...v, dist: d }, cam.position); cam.lookAt(v.target); cam.updateMatrixWorld(true)
    for (const p of pts) {
      tmpV.copy(p).project(cam)
      const x = (tmpV.x * 0.5 + 0.5) * vw, y = (-tmpV.y * 0.5 + 0.5) * vh
      if (tmpV.z > 1 || x < free.x + margin || x > free.x + free.w - margin || y < free.y + margin || y > free.y + free.h - margin) return false
    }
    return true
  }
  let lo = 2, hi = 600
  if (!test(hi)) return hi
  for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (test(mid)) hi = mid; else lo = mid }
  return hi
}

/** View offset that centres the free rect on screen. */
export function offsetFor(free: FreeRect, vw: number, vh: number): [number, number] {
  return [vw / 2 - (free.x + free.w / 2), vh / 2 - (free.y + free.h / 2)]
}
