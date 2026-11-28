import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import type { Rect } from './photoRect'

/** Calibrated hero camera, written by tools/calibrate.py (OpenCV pinhole: u = f·x/z + cx, v = f·y/z + cy). */
export interface CameraData {
  image: { w: number; h: number; file: string }
  f: number
  cx: number
  cy: number
  fov_y_full: number
  three: { position: number[]; quaternion: number[] }
  residual_px: { rms: number; max: number; n: number }
}

/**
 * A PerspectiveCamera whose projection reproduces the photo's intrinsics inside an on-screen image rect.
 * `photo` = 1 uses the photo projection (principal point and focal length from the calibration, mapped into
 * `rect`); `photo` = 0 is an ordinary centred frustum with `fov`. Values in between blend the two, which is
 * what lets the camera leave the photo pose smoothly in the hero → floor transition.
 */
export class PhotoCamera extends PerspectiveCamera {
  photo = 1
  rect: Rect = { x: 0, y: 0, w: 1, h: 1 }
  screenSize = { w: 1, h: 1 }
  readonly data: CameraData
  private readonly tmp = new Matrix4()

  constructor(data: CameraData, near = 0.5, far = 2000) {
    super(data.fov_y_full, data.image.w / data.image.h, near, far)
    this.data = data
    this.resetToPhoto()
  }

  /** Put the camera exactly where the photo was taken. */
  resetToPhoto(): void {
    const p = this.data.three.position, q = this.data.three.quaternion
    this.position.set(p[0], p[1], p[2])
    this.quaternion.copy(new Quaternion(q[0], q[1], q[2], q[3]))
    this.updateMatrixWorld(true)
  }

  /** Viewport size (CSS px) and where the photo sits in it. */
  setFrame(viewW: number, viewH: number, rect: Rect): void {
    this.screenSize = { w: viewW, h: viewH }
    this.rect = rect
    this.aspect = viewW / viewH
    this.updateProjectionMatrix()
  }

  override updateProjectionMatrix(): void {
    super.updateProjectionMatrix()                       // centred frustum from fov/aspect (also handles setViewOffset)
    if (!this.data || this.photo <= 0) return
    const { w: vw, h: vh } = this.screenSize
    const s = this.rect.w / this.data.image.w
    const n = this.near, fa = this.far
    const fx = (2 * s * this.data.f) / vw
    const fy = (2 * s * this.data.f) / vh
    const A = (2 * (this.rect.x + s * this.data.cx)) / vw - 1
    const B = 1 - (2 * (this.rect.y + s * this.data.cy)) / vh
    const m = this.tmp.set(
      fx, 0, -A, 0,
      0, fy, -B, 0,
      0, 0, -(fa + n) / (fa - n), (-2 * fa * n) / (fa - n),
      0, 0, -1, 0,
    )
    if (this.photo >= 1) this.projectionMatrix.copy(m)
    else {
      const a = this.projectionMatrix.elements, b = m.elements, t = this.photo
      for (let i = 0; i < 16; i++) a[i] = a[i] * (1 - t) + b[i] * t
    }
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert()
  }

  /** World point → image pixel coordinates of the hero photo (for residual checks). */
  toImagePx(p: Vector3, out = new Vector3()): Vector3 {
    out.copy(p).project(this)
    const sx = (out.x * 0.5 + 0.5) * this.screenSize.w, sy = (-out.y * 0.5 + 0.5) * this.screenSize.h
    const s = this.rect.w / this.data.image.w
    return out.set((sx - this.rect.x) / s, (sy - this.rect.y) / s, out.z)
  }
}
