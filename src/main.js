import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildColosseum, disposeGroup } from './colosseum.js';
import { buildSurroundings } from './surroundings.js';
import { configureTextures } from './textures.js';
import { createSky, timeOfDay } from './lighting.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('app').appendChild(renderer.domElement);
configureTextures(renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 600, 3400);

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

const hemi = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -520, right: 520, top: 520, bottom: -520, near: 10, far: 1800 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.08;
const sky = createSky();
scene.add(hemi, sun, sun.target, sky);

const params = new URLSearchParams(location.search);
const cam = (params.get('cam') || '').split(',').map(Number);
if (cam.length === 3 && cam.every(Number.isFinite)) camera.position.set(...cam);

const surroundingsToggle = document.getElementById('surroundings');
const caption = document.getElementById('caption');
const CAPTIONS = {
  restored: 'The valley around AD 320, when every monument here stood together.',
  ruins: 'The archaeological park and the modern city today.',
};

let model = null;
let surroundings = null;
function setMode(mode) {
  for (const group of [model, surroundings]) {
    if (group) {
      scene.remove(group);
      disposeGroup(group);
    }
  }
  const ruined = mode === 'ruins';
  model = buildColosseum({ ruined });
  surroundings = buildSurroundings({ ruined });
  surroundings.visible = surroundingsToggle.checked;
  scene.add(model, surroundings);
  caption.textContent = CAPTIONS[mode];
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
}
setMode(params.get('view') === 'today' ? 'ruins' : 'restored');

const slider = document.getElementById('time');
const clock = document.getElementById('clock');
function setTime(value) {
  const s = value / 100;
  const { label } = timeOfDay(s, { renderer, scene, hemi, sun, sky });
  clock.textContent = label;
}
const initialTime = Number(params.get('time'));
if (initialTime >= 0 && initialTime <= 100) slider.value = String(initialTime);
setTime(Number(slider.value));
slider.addEventListener('input', () => setTime(Number(slider.value)));

document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
surroundingsToggle.addEventListener('change', () => (surroundings.visible = surroundingsToggle.checked));
document.getElementById('rotate').addEventListener('change', (e) => (controls.autoRotate = e.target.checked));

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
});
