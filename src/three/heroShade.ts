// Sun shadows on the hero photo. A second transparent canvas sits over the photo (inside #hero, so it fades
// with it) and draws only darkness: the calibrated massing first writes depth, then a ShadowMaterial pass
// darkens the visible surfaces the sun does not reach (facades turned away, balcony shadows, the building's
// shadow on the lawn). The photo keeps its own baked light, so this is an illustration, not a relight.
import {
  DirectionalLight, Group, Mesh, MeshBasicMaterial, PCFShadowMap, PlaneGeometry, Scene, ShadowMaterial, Vector3,
  WebGLRenderer, type Camera,
} from 'three'
import type { World } from './world'

export class HeroShade {
  readonly canvas: HTMLCanvasElement
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly sun = new DirectionalLight(0xffffff, 1)
  private readonly mat = new ShadowMaterial({ opacity: 0.4, transparent: true, depthWrite: false })
  private readonly uL = { value: new Vector3(0, 1, 0) }
  dirty = true

  constructor(world: World, groundY: number, small: boolean) {
    // faces turned away from the sun are always shaded: the shadow-map test alone misses grazing light
    this.mat.onBeforeCompile = sh => {
      sh.uniforms.uL = this.uL
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', 'varying vec3 vWN;\nvoid main() {')
        .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n\tvWN = normalize(mat3(modelMatrix) * objectNormal);')
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'varying vec3 vWN;\nuniform vec3 uL;\nvoid main() {')
        .replace('opacity * ( 1.0 - getShadowMask() )', 'opacity * max( 1.0 - getShadowMask(), smoothstep( 0.06, -0.12, dot( normalize( vWN ), uL ) ) )')
    }
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'hero-shade'
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    const depth = new MeshBasicMaterial({ colorWrite: false })
    const g = new Group()
    world.group.updateMatrixWorld(true)
    for (const lv of world.levels) {
      lv.group.traverse(o => {
        if (!(o instanceof Mesh)) return
        // railings are see-through in the photo: they neither cast nor take shadow here (the photo already shows them)
        if (o.userData.part === 'rail') return
        const hedge = o.userData.part === 'hedge'
        for (const [m, order] of [[depth, 0], [this.mat, 1]] as const) {
          if (hedge && order === 1) continue        // hedges cast shadow but their own face stays as photographed
          const me = new Mesh(o.geometry, m)
          me.matrixAutoUpdate = false
          me.matrix.copy(o.matrixWorld)
          me.renderOrder = order
          me.castShadow = order === 0
          me.receiveShadow = order === 1
          g.add(me)
        }
      })
    }
    const ground = new Mesh(new PlaneGeometry(150, 110), this.mat)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(32, groundY + 0.01, -10)
    ground.receiveShadow = true
    ground.renderOrder = 1
    g.add(ground)
    this.scene.add(g)
    const s = this.sun
    s.castShadow = true
    s.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
    Object.assign(s.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 340 })
    s.shadow.bias = -0.0004
    s.shadow.normalBias = 0.04
    s.target.position.set(32, 0, -8)
    this.scene.add(s, s.target)
  }

  /** dir: unit vector towards the sun; strength 0..1 (0 below the horizon). */
  setSun(dir: Vector3, strength: number): void {
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 160)
    this.uL.value.copy(dir)
    this.mat.opacity = 0.24 * strength     // soft: open daylight, not a storm
    this.renderer.shadowMap.needsUpdate = true
    this.dirty = true
  }

  /** The canvas covers the whole viewport; it sits inside #hero, so shift it back by the hero area's offset. */
  setSize(vw: number, vh: number, dpr: number, areaX: number, areaY: number, img: { x: number; y: number; w: number; h: number }): void {
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(vw, vh, false)
    Object.assign(this.canvas.style, { left: -areaX + 'px', top: -areaY + 'px', width: vw + 'px', height: vh + 'px' })
    // draw only inside the photo (phones show it contained with a blurred fill around it)
    this.renderer.setScissor(img.x, vh - img.y - img.h, img.w, img.h)
    this.renderer.setScissorTest(true)
    this.dirty = true
  }

  render(camera: Camera): void {
    this.renderer.render(this.scene, camera)
    this.dirty = false
  }
}
