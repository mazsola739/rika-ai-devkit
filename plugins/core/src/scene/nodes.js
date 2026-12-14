// The few building blocks every style is made of, as WebGPU node materials (TSL; three.js falls back to WebGL 2
// where WebGPU is missing). Each core shares one set of uniforms between its materials, so greying out, pulsing,
// paling or brightening a core is a handful of uniform writes per frame, not per object.
import * as THREE from 'three/webgpu';
import { attribute, exp, float, instancedBufferAttribute, luminance, mix, positionLocal, pow, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';

export function coreUniforms() {
  return {
    time: uniform(0), // the core's own clock, advanced by the motion slider
    sat: uniform(1), // 1 colourful, 0 grey (ended)
    bright: uniform(1),
    opacity: uniform(1),
    pulse: uniform(0), // waiting: the shell swells a little
    pale: uniform(0), // a permission prompt pales the palette behind its yellow glow
    flow: uniform(1), // how fast light runs along lines
    size: uniform(1), // particle size factor (load makes nodes stronger)
    load: uniform(0), // 0..1 what the agent's commands cost the machine
  };
}

/** A palette colour as the core shows it now: greyed when ended, paled when asking for permission. */
export function tone(color, u) {
  const l = luminance(color);
  const coloured = mix(vec3(l).mul(0.75), color, u.sat);
  return mix(coloured, vec3(l.mul(0.35).add(0.6)), u.pale).mul(u.bright);
}

const blend = (light) => (light ? THREE.NormalBlending : THREE.AdditiveBlending);

/**
 * Glowing particles: one instanced sprite each. data: { positions, colors, sizes, seeds } (flat arrays).
 * `move(rest, seed, u)` returns the position node (default: a gentle wobble around the rest position).
 */
export function particles(u, data, { move, twinkle = 1, light = false } = {}) {
  const n = data.sizes.length;
  const attr = (array, size) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from(array), size));
  const rest = attr(data.positions, 3);
  const col = attr(data.colors, 3);
  const size = attr(data.sizes, 1);
  const seed = attr(data.seeds, 1);
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: blend(light) });
  mat.positionNode = move ? move(rest, seed, u) : rest.add(rest.normalize().mul(sin(u.time.mul(seed.mul(1.7).add(1.2)).add(seed.mul(40))).mul(0.04)));
  const s = size.mul(u.size);
  mat.scaleNode = vec2(s, s);
  const tw = twinkle ? sin(u.time.mul(seed.mul(2.1).add(0.8)).add(seed.mul(53))).mul(0.3 * twinkle).add(1 - 0.3 * twinkle) : float(1);
  mat.colorNode = tone(col, u).mul(tw);
  const d = uv().sub(0.5).length();
  const a = smoothstep(0.5, 0.0, d);
  mat.opacityNode = a.mul(a).mul(u.opacity);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, n);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Lines with light running along them. data: { positions, colors, along } (along: 0..1 along the stroke).
 * Returns the object; its `userData.alpha` uniform fades it. `strip` draws one polyline instead of pairs.
 */
export function lines(u, data, { dash = 0, alpha = 1, strip = false, light = false, extra } = {}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(data.colors, 3));
  geo.setAttribute('aAlong', new THREE.Float32BufferAttribute(data.along, 1));
  for (const [name, values, size] of extra ?? []) geo.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  const mat = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, blending: blend(light) });
  const uAlpha = uniform(alpha);
  const along = attribute('aAlong', 'float');
  const run = dash > 0 ? pow(sin(along.mul(dash).sub(u.time.mul(u.flow).mul(2))).mul(0.5).add(0.5), 3).mul(0.55).add(0.45) : float(1);
  mat.colorNode = tone(attribute('aColor', 'vec3'), u).mul(run).mul(light ? 0.7 : 1);
  mat.opacityNode = uAlpha.mul(u.opacity);
  mat.positionNode = positionLocal.mul(u.pulse.add(1));
  const obj = strip ? new THREE.Line(geo, mat) : new THREE.LineSegments(geo, mat);
  obj.frustumCulled = false;
  obj.userData.alpha = uAlpha;
  obj.userData.material = mat;
  return obj;
}

const PROFILES = {
  // a soft round glow
  glow: (d) => pow(smoothstep(1, 0, d), 2.6),
  // a thin bright ring with a faint inner haze
  ring: (d) => {
    const x = d.sub(0.8).div(0.045); // (pow of a negative number is NaN on the GPU)
    return exp(x.mul(x).negate()).add(smoothstep(0.8, 0.3, d).mul(0.03));
  },
  // the dark backing plate behind a core on a light page (like the box behind subtitles)
  plate: (d) => smoothstep(1, 0.45, d),
};

/** A camera-facing sprite: a glow, a ring or a backing plate. Colour and opacity are uniforms to write per frame. */
export function glow(profile = 'glow', { light = false, scale = 1 } = {}) {
  const color = uniform(new THREE.Color(1, 1, 1));
  const opacity = uniform(1);
  const mat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: profile === 'plate' ? THREE.NormalBlending : blend(light),
  });
  const d = uv().sub(0.5).length().mul(2);
  mat.colorNode = color;
  mat.opacityNode = PROFILES[profile](d).mul(opacity);
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(scale);
  sprite.userData.color = color.value;
  sprite.userData.opacity = opacity;
  return sprite;
}

/** Disposes every geometry and material under an object, and takes it out of the scene. */
export function disposeTree(object) {
  object.traverse((o) => {
    o.geometry?.dispose();
    if (o.material) for (const m of [o.material].flat()) m.dispose();
  });
  object.removeFromParent();
}
