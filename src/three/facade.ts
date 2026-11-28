// Facade material for the massing: the hero photo is projected onto the model from the calibrated camera
// (projective texturing), so at the photo pose the 3D model looks exactly like the photo, and the
// photo-to-3D dissolve is seamless. `uMix` blends from the photo to plain building colours once the camera
// moves away. Faces the photo never saw (backs, roofs) always use the plain colour.
import { Color, Matrix4, ShaderMaterial, Texture, Vector3, type Camera } from 'three'
import type { CameraData } from './photoCamera'

export interface FacadeShared {
  uPhoto: { value: Texture | null }
  uPhotoVP: { value: Matrix4 }
  uPhotoPos: { value: Vector3 }
  uMix: { value: number }
  uLight: { value: Vector3 }
  uDusk: { value: number }
}

/** Uniforms shared by every facade material (one photo, one camera, one global mix). */
export function facadeShared(cam: CameraData, photoCamera: Camera): FacadeShared {
  const w = cam.image.w, h = cam.image.h, n = 0.5, f = 4000
  const P = new Matrix4().set(
    (2 * cam.f) / w, 0, -((2 * cam.cx) / w - 1), 0,
    0, (2 * cam.f) / h, -(1 - (2 * cam.cy) / h), 0,
    0, 0, -(f + n) / (f - n), (-2 * f * n) / (f - n),
    0, 0, -1, 0,
  )
  photoCamera.updateMatrixWorld(true)
  const V = photoCamera.matrixWorld.clone().invert()
  return {
    uPhoto: { value: null },
    uPhotoVP: { value: P.multiply(V) },
    uPhotoPos: { value: photoCamera.position.clone() },
    uMix: { value: 1 },
    uLight: { value: new Vector3(-0.35, 0.85, 0.55).normalize() },
    uDusk: { value: 0 },
  }
}

const vert = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vPhoto;
  uniform mat4 uPhotoVP;
  uniform float uLift;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vec4 home = w - vec4(0.0, uLift, 0.0, 0.0);   // where this piece sits in the photo (lifted floors keep their texture)
    vWorld = home.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vPhoto = uPhotoVP * home;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

const frag = /* glsl */ `
  uniform sampler2D uPhoto;
  uniform vec3 uPhotoPos;
  uniform vec3 uColor;
  uniform vec3 uLight;
  uniform float uMix;
  uniform float uOpacity;
  uniform float uUsePhoto;
  uniform float uDusk;
  uniform vec4 uFade;        // xy centre, z inner radius, w outer radius (ground falloff); w = 0 disables
  uniform float uClip;       // ground: outside the photo stays transparent while the photo is shown
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vPhoto;
  void main() {
    vec3 n = normalize(vNormal);
    float diff = max(dot(n, uLight), 0.0);
    float sky = 0.5 + 0.5 * n.y;
    vec3 base = uColor * (0.6 + 0.14 * sky + 0.34 * diff);
    base = mix(base, base * vec3(0.32, 0.36, 0.5), uDusk);
    vec3 col = base;
    float inside = 0.0;
    if (uUsePhoto > 0.5 && vPhoto.w > 0.0) {
      vec2 uv = vPhoto.xy / vPhoto.w * 0.5 + 0.5;
      inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      float facing = dot(n, normalize(uPhotoPos - vWorld));
      float k = uMix * inside * smoothstep(0.02, 0.12, facing);
      col = mix(base, texture2D(uPhoto, uv).rgb, k);
    }
    float a = uOpacity * mix(1.0, inside, uClip * uMix);
    if (uFade.w > 0.0) a *= 1.0 - smoothstep(uFade.z, uFade.w, distance(vWorld.xz, uFade.xy));
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }`

export function facadeMaterial(shared: FacadeShared, color: string | number, opts: { photo?: boolean; fade?: [number, number, number, number]; clip?: boolean } = {}): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...shared,
      uColor: { value: new Color(color) },
      uOpacity: { value: 1 },
      uUsePhoto: { value: opts.photo === false ? 0 : 1 },
      uFade: { value: opts.fade ?? [0, 0, 0, 0] },
      uClip: { value: opts.clip ? 1 : 0 },
      uLift: { value: 0 },
    },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: false,
  })
}

/** Set opacity on a facade material, switching transparency on only while it is see-through. */
export function setFacadeOpacity(m: ShaderMaterial, o: number): void {
  m.uniforms.uOpacity.value = o
  const t = o < 0.999
  if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true }
  m.depthWrite = o > 0.6
}
