// The few shaders the whole scene uses. Every core shares one uniforms object between its materials, so greying
// out, pulsing or brightening a core is a handful of uniform writes per frame, not per object.
import * as THREE from 'three';

const DESAT = /* glsl */ `
  vec3 desat(vec3 c, float s) { float l = dot(c, vec3(0.299, 0.587, 0.114)); return mix(vec3(l) * 0.75, c, s); }
`;

export function coreUniforms() {
  return {
    uTime: { value: 0 },
    uSat: { value: 1 },
    uBright: { value: 1 },
    uOpacity: { value: 1 },
    uPulse: { value: 0 },
    uSize: { value: 1 },
    uPixelRatio: { value: 1 },
    uFlow: { value: 1 },
    uWobble: { value: 0.05 },
  };
}

/** Soft additive points: position, aColor, aSize, aSeed. */
export function pointsMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor; attribute float aSize; attribute float aSeed;
      uniform float uTime, uPulse, uSize, uPixelRatio, uWobble, uFlow;
      varying vec3 vColor; varying float vTw;
      void main() {
        vec3 p = position * (1.0 + uPulse);
        float w = sin(uTime * (1.2 + aSeed * 1.7) * uFlow + aSeed * 40.0);
        p += normalize(position + 1e-4) * w * uWobble;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uSize * uPixelRatio * (650.0 / max(1.0, -mv.z));
        vColor = aColor; vTw = 0.65 + 0.35 * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uSat, uBright, uOpacity; varying vec3 vColor; varying float vTw;
      ${DESAT}
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d); a *= a;
        gl_FragColor = vec4(desat(vColor, uSat) * uBright * vTw, a * uOpacity);
      }`,
  });
}

/** Additive lines with a light running along them: position, aColor, aAlong (0..1 along the stroke). */
export function linesMaterial(uniforms, { dash = 0, opacity = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uDash: { value: dash }, uAlpha: { value: opacity } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor; attribute float aAlong;
      uniform float uPulse; varying vec3 vColor; varying float vAlong;
      void main() {
        vColor = aColor; vAlong = aAlong;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * (1.0 + uPulse), 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSat, uBright, uOpacity, uFlow, uDash, uAlpha; varying vec3 vColor; varying float vAlong;
      ${DESAT}
      void main() {
        float run = uDash > 0.0 ? 0.45 + 0.55 * pow(0.5 + 0.5 * sin(vAlong * uDash - uTime * 2.0 * uFlow), 3.0) : 1.0;
        gl_FragColor = vec4(desat(vColor, uSat) * uBright * run, uOpacity * uAlpha);
      }`,
  });
}

let glowTexture = null;
/** A radial gradient for sprites (nucleus glow, halos, packets), made once. */
export function glowMap() {
  if (glowTexture) return glowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  glowTexture = new THREE.CanvasTexture(canvas);
  return glowTexture;
}

let ringTexture = null;
/** A thin glowing ring for the status halo. */
export function ringMap() {
  if (ringTexture) return ringTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.28, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  ringTexture = new THREE.CanvasTexture(canvas);
  return ringTexture;
}

export function sprite(map, color, scale, opacity = 1) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  s.scale.setScalar(scale);
  return s;
}

/** Builds a Points object from flat arrays. */
export function makePoints(material, positions, colors, sizes, seeds) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  return new THREE.Points(geo, material);
}

/** Builds LineSegments (pairs of points) from flat arrays. */
export function makeSegments(material, positions, colors, along) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  return new THREE.LineSegments(geo, material);
}
