// Sky dome and the midday-to-sunset lighting rig.
import * as THREE from 'three';

const SUN_DISTANCE = 900;

// Keyframes along the slider: 0 = midday, 1 = sunset.
const STOPS = [
  { at: 0, elev: 62, azim: 60, sun: '#fff4e2', sunI: 3.0, sky: '#e4eef8', ground: '#8a7656', hemiI: 1.2, top: '#4f86cc', horizon: '#cfe2f2', exposure: 1.1 },
  { at: 0.55, elev: 30, azim: 75, sun: '#ffdcae', sunI: 2.8, sky: '#efdcc8', ground: '#7a6248', hemiI: 0.95, top: '#5a80c0', horizon: '#f1d7b8', exposure: 1.1 },
  { at: 0.85, elev: 10, azim: 88, sun: '#ffb070', sunI: 2.7, sky: '#e6c2ac', ground: '#6e5644', hemiI: 0.8, top: '#46679f', horizon: '#ffb478', exposure: 1.15 },
  { at: 1, elev: 3, azim: 98, sun: '#ff8a48', sunI: 2.6, sky: '#c9a4a4', ground: '#5a4440', hemiI: 0.75, top: '#34508a', horizon: '#ff9a5c', exposure: 1.3 },
];

export function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false, // fog is applied after tone mapping, so the sky must skip it to match
    uniforms: {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = max(dir.y, 0.0);
        vec3 color = mix(horizon, top, smoothstep(0.0, 0.6, pow(h, 0.8)));
        float s = max(dot(dir, sunDir), 0.0);
        color += sunColor * (pow(s, 900.0) * 4.0 + pow(s, 10.0) * 0.35);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), material);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

const lerp = (a, b, k) => a + (b - a) * k;
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
const mixColor = (target, a, b, k) => target.copy(tmpA.set(a)).lerp(tmpB.set(b), k);

export function timeOfDay(s, { renderer, scene, hemi, sun, sky }) {
  let i = 0;
  while (i < STOPS.length - 2 && s > STOPS[i + 1].at) i++;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  const k = Math.min(1, Math.max(0, (s - a.at) / (b.at - a.at)));

  const elev = THREE.MathUtils.degToRad(lerp(a.elev, b.elev, k));
  const azim = THREE.MathUtils.degToRad(lerp(a.azim, b.azim, k));
  const dir = new THREE.Vector3(Math.cos(elev) * Math.cos(azim), Math.sin(elev), Math.cos(elev) * Math.sin(azim));

  sun.position.copy(dir).multiplyScalar(SUN_DISTANCE);
  mixColor(sun.color, a.sun, b.sun, k);
  sun.intensity = lerp(a.sunI, b.sunI, k);
  mixColor(hemi.color, a.sky, b.sky, k);
  mixColor(hemi.groundColor, a.ground, b.ground, k);
  hemi.intensity = lerp(a.hemiI, b.hemiI, k);

  const u = sky.material.uniforms;
  mixColor(u.top.value, a.top, b.top, k);
  mixColor(u.horizon.value, a.horizon, b.horizon, k);
  u.sunColor.value.copy(sun.color);
  u.sunDir.value.copy(dir);
  scene.fog.color.copy(u.horizon.value);
  renderer.toneMappingExposure = lerp(a.exposure, b.exposure, k);

  // Clock readout: 12:00 at midday through to 19:30 at sunset.
  const minutes = Math.round((12 * 60 + s * 450) / 5) * 5;
  const label = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  return { label };
}
