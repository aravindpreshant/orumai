import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildColosseum, disposeGroup } from './colosseum.js';
import { buildSurroundings } from './surroundings.js';
import { configureTextures, loadingManager } from './textures.js';
import { createLighting } from './lighting.js';

const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('app').appendChild(renderer.domElement);
configureTextures(renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 1200, 6500);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 12000);
camera.position.set(170, 105, 200);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 12, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.04;
controls.minDistance = 25;
controls.maxDistance = 1500;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.5;

const lighting = createLighting({ renderer, scene, camera });

// Post-processing: multisampled HDR render, ambient occlusion, a touch of bloom, then tone mapping.
const target = new THREE.WebGLRenderTarget(window.innerWidth * pixelRatio, window.innerHeight * pixelRatio, {
  type: THREE.HalfFloatType,
  samples: 4,
});
const composer = new EffectComposer(renderer, target);
composer.setPixelRatio(pixelRatio);
composer.addPass(new RenderPass(scene, camera));
const ao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
// Occlusion is soft, so compute it at half resolution and let the blend upscale it.
const aoSetSize = ao.setSize.bind(ao);
ao.setSize = (width, height) => aoSetSize(Math.ceil(width / 2), Math.ceil(height / 2));
ao.updateGtaoMaterial({ radius: 5, distanceExponent: 2, thickness: 4, scale: 1.2, samples: 8, distanceFallOff: 1 });
ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 8 });
ao.blendIntensity = 1;
composer.addPass(ao);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.12, 0.6, 6));
composer.addPass(new OutputPass());

const params = new URLSearchParams(location.search);
if (params.get('ao') === '0') ao.enabled = false;
const cam = (params.get('cam') || '').split(',').map(Number);
if (cam.length === 3 && cam.every(Number.isFinite)) camera.position.set(...cam);

const surroundingsToggle = document.getElementById('surroundings');
const caption = document.getElementById('caption');
const CAPTIONS = {
  restored: 'The valley around AD 320, when every monument here stood together.',
  ruins: 'The archaeological park and the modern city today.',
};

const forEachMaterial = (group, fn) =>
  group.traverse((o) => {
    if (o.material) [].concat(o.material).forEach(fn);
  });

let model = null;
let surroundings = null;
function setMode(mode) {
  for (const group of [model, surroundings]) {
    if (group) {
      scene.remove(group);
      forEachMaterial(group, lighting.releaseMaterial);
      disposeGroup(group);
    }
  }
  const ruined = mode === 'ruins';
  model = buildColosseum({ ruined });
  surroundings = buildSurroundings({ ruined });
  surroundings.visible = surroundingsToggle.checked;
  for (const group of [model, surroundings]) forEachMaterial(group, lighting.setupMaterial);
  scene.add(model, surroundings);
  caption.textContent = CAPTIONS[mode];
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
}
setMode(params.get('view') === 'today' ? 'ruins' : 'restored');

// The environment map is rebuilt when the time changes, at most once per frame.
const slider = document.getElementById('time');
const clock = document.getElementById('clock');
let pendingTime = null;
const initialTime = Number(params.get('time'));
if (initialTime >= 0 && initialTime <= 100) slider.value = String(initialTime);
clock.textContent = lighting.setTime(Number(slider.value) / 100);
slider.addEventListener('input', () => (pendingTime = Number(slider.value) / 100));

document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
surroundingsToggle.addEventListener('change', () => (surroundings.visible = surroundingsToggle.checked));
document.getElementById('rotate').addEventListener('change', (e) => (controls.autoRotate = e.target.checked));

const loading = document.getElementById('loading');
const hideLoading = (state) => {
  loading.classList.add('done');
  loading.dataset.state ??= state;
};
loadingManager.onLoad = () => hideLoading('loaded');
loadingManager.onError = (url) => console.warn('Texture failed to load:', url);
setTimeout(() => hideLoading('timeout'), 20000);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

if (params.has('debug')) window.__debug = { scene, renderer, camera, lighting, ao };

// On slow GPUs, drop ambient occlusion if frames stay above ~40 ms.
let slowSince = null;
let lastFrame = performance.now();
function adaptQuality(now) {
  const dt = now - lastFrame;
  lastFrame = now;
  if (!ao.enabled || document.hidden || dt > 500) return;
  if (dt > 40) slowSince ??= now;
  else slowSince = null;
  if (slowSince !== null && now - slowSince > 4000) ao.enabled = false;
}

const clockStart = performance.now();
renderer.setAnimationLoop(() => {
  adaptQuality(performance.now());
  if (pendingTime !== null) {
    clock.textContent = lighting.setTime(pendingTime);
    pendingTime = null;
  }
  controls.update();
  lighting.update((performance.now() - clockStart) / 1000);
  composer.render();
});
