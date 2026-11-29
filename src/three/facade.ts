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
  uNight: { value: number }
  uSun: { value: number }
  uPhotoTint: { value: Vector3 }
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
    uNight: { value: 0 },       // time-of-day darkness (sun slider); uDusk stays the theme so the photo tint matches the CSS hero
    uSun: { value: 1 },         // direct sunlight strength (0 below the horizon)
    // the dusk theme multiplies the hero photo by rgb(128,140,182) in CSS; same tint here, in linear space
    uPhotoTint: { value: new Vector3((128 / 255) ** 2.2, (140 / 255) ** 2.2, (182 / 255) ** 2.2) },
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
  uniform float uNight;
  uniform float uSun;
  uniform vec4 uFade;        // xy centre, z inner radius, w outer radius (ground falloff); w = 0 disables
  uniform float uClip;       // ground: outside the photo stays transparent while the photo is shown
  uniform vec3 uPhotoTint;
  uniform float uWindows;    // facades: lit windows at dusk
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vPhoto;
  void main() {
    vec3 n = normalize(vNormal);
    float diff = max(dot(n, uLight), 0.0) * uSun;
    float dusk = max(uDusk, uNight);
    float sky = 0.5 + 0.5 * n.y;
    vec3 base = uColor * (0.6 + 0.14 * sky + 0.34 * diff);
    base = mix(base, base * vec3(0.32, 0.36, 0.5), dusk);
    vec3 col = base;
    float inside = 0.0;
    float kPhoto = 0.0;
    if (uUsePhoto > 0.5 && vPhoto.w > 0.0) {
      vec2 uv = vPhoto.xy / vPhoto.w * 0.5 + 0.5;
      inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      float facing = dot(n, normalize(uPhotoPos - vWorld));
      float k = uMix * inside * smoothstep(0.02, 0.12, facing);
      vec3 photo = texture2D(uPhoto, uv).rgb * mix(vec3(1.0), uPhotoTint, uDusk);
      col = mix(base, photo, k);
      kPhoto = k;
    }
    if (uWindows > 0.5 && dusk > 0.001 && abs(n.y) < 0.3) {
      // stylised window grid on the plain facades, about 60 % lit in warm 2700 K at dusk
      vec2 tg = normalize(vec2(-n.z, n.x));
      float u = dot(vWorld.xz, tg);
      float fl = floor((vWorld.y - 0.3) / 3.1);
      float fy = mod(vWorld.y - 0.3, 3.1);
      float bay = floor(u / 2.7);
      float fx = mod(u, 2.7);
      float win = step(0.95, fy) * step(fy, 2.55) * step(0.6, fx) * step(fx, 2.05) * step(0.6, vWorld.y);
      float h = fract(sin(dot(vec3(fl, bay, floor(dot(vWorld.xz, n.xz))), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      vec3 lit = vec3(1.0, 0.62, 0.3) * (0.75 + 0.45 * h);
      vec3 w = mix(vec3(0.03, 0.035, 0.05), lit, step(0.4, h));
      col = mix(col, w, win * dusk * (1.0 - kPhoto));
    }
    float a = uOpacity * mix(1.0, inside, uClip * uMix);
    if (uFade.w > 0.0) a *= 1.0 - smoothstep(uFade.z, uFade.w, distance(vWorld.xz, uFade.xy));
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }`

export function facadeMaterial(shared: FacadeShared, color: string | number, opts: { photo?: boolean; fade?: [number, number, number, number]; clip?: boolean; windows?: boolean } = {}): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...shared,
      uColor: { value: new Color(color) },
      uOpacity: { value: 1 },
      uUsePhoto: { value: opts.photo === false ? 0 : 1 },
      uFade: { value: opts.fade ?? [0, 0, 0, 0] },
      uClip: { value: opts.clip ? 1 : 0 },
      uLift: { value: 0 },
      uWindows: { value: opts.windows ? 1 : 0 },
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
