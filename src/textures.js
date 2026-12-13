// Photo-scanned PBR texture sets (Poly Haven, CC0) plus a few procedural layers.
// UVs throughout the model are in metres, so each set repeats at its scanned size.
import * as THREE from 'three';

export const loadingManager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(loadingManager);
const imageLoader = new THREE.ImageLoader(loadingManager);

let anisotropy = 8;
let cache = null;

export function configureTextures(maxAnisotropy) {
  anisotropy = Math.min(maxAnisotropy, 16);
}

// Real-world size of each scan in metres.
const SETS = {
  stone: 3,
  brick: 2,
  roof: 2.5,
  asphalt: 3,
  basalt: 1.8,
  sand: 1.8,
  grass: 2,
  dirt: 15,
  piazza: 1,
};

export function getTextures() {
  if (cache) return cache;
  cache = {};
  for (const [key, spec] of Object.entries(SETS)) {
    const [size, folder] = Array.isArray(spec) ? spec : [spec, key];
    cache[key] = pbr(folder, size);
  }
  cache.modern = facade('modern', 2.23, [7, 6.6], modernWindows);
  cache.plaster = facade('plaster', 1.8, [6, 6], ancientWindows);
  cache.foliage = foliage();
  return cache;
}

// Spreads a texture set onto MeshStandardMaterial parameters.
export function materialProps(set, { normalScale = 1 } = {}) {
  if (!set) return {};
  const p = { map: set.map };
  if (set.normalMap) {
    p.normalMap = set.normalMap;
    p.normalScale = new THREE.Vector2(normalScale, normalScale);
  }
  if (set.roughnessMap) p.roughnessMap = set.roughnessMap;
  if (set.bumpMap) {
    p.bumpMap = set.bumpMap;
    p.bumpScale = set.bumpScale ?? 1;
  }
  return p;
}

function prepare(t, tile, isColor) {
  const [tw, th] = Array.isArray(tile) ? tile : [tile, tile];
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tw, 1 / th);
  t.anisotropy = anisotropy;
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// colour + OpenGL normal + ARM (AO, roughness, metalness; three reads roughness from G).
function pbr(folder, size) {
  const load = (file, isColor) => prepare(loader.load(`/textures/${folder}/${file}.jpg`), size, isColor);
  return { map: load('color', true), normalMap: load('normal', false), roughnessMap: load('arm', false) };
}

// Photo plaster tiled under a procedural window layer, drawn into one canvas.
function facade(folder, photoSize, tile, windows) {
  const S = 1024;
  const [tw, th] = tile;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  layer.width = layer.height = S;
  const lctx = layer.getContext('2d');
  const img = lctx.createImageData(S, S);
  const out = [0, 0, 0, 0];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      windows(((x + 0.5) / S) * tw, ((S - y - 0.5) / S) * th, out);
      const i = (y * S + x) * 4;
      img.data[i] = out[0] * 255;
      img.data[i + 1] = out[1] * 255;
      img.data[i + 2] = out[2] * 255;
      img.data[i + 3] = out[3] * 255;
    }
  }
  lctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#d8d2c8';
  ctx.fillRect(0, 0, S, S);
  ctx.drawImage(layer, 0, 0);
  const map = prepare(new THREE.CanvasTexture(canvas), tile, true);
  imageLoader.load(`/textures/${folder}/color.jpg`, (photo) => {
    const pw = (photoSize / tw) * S;
    const ph = (photoSize / th) * S;
    for (let y = S; y > -ph; y -= ph) {
      for (let x = 0; x < S; x += pw) ctx.drawImage(photo, x, y - ph, pw, ph);
    }
    ctx.drawImage(layer, 0, 0);
    map.needsUpdate = true;
  });
  const load = (file) => prepare(loader.load(`/textures/${folder}/${file}.jpg`), photoSize, false);
  return { map, normalMap: load('normal'), roughnessMap: load('arm') };
}

const hash = (a, b) => {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

// Modern Roman apartments: travertine frames, wooden shutters or dark glass.
function modernWindows(mx, my, out) {
  const floor = Math.floor(my / 3.3);
  const f = my - floor * 3.3;
  const col = Math.floor(mx / 3.5);
  const dx = Math.abs(mx - col * 3.5 - 1.75);
  out[3] = 0;
  if (f < 0.14) {
    out[0] = out[1] = out[2] = 0.95;
    out[3] = 0.35;
  }
  if (dx < 0.68 && f > 0.78 && f < 2.62) {
    const edge = Math.min(0.68 - dx, f - 0.78, 2.62 - f);
    out[3] = 1;
    if (edge < 0.11) {
      out[0] = 0.93;
      out[1] = 0.91;
      out[2] = 0.86;
    } else if (hash(col, floor) < 0.45) {
      const slat = (my * 14) % 1 < 0.5 ? 0.05 : 0;
      out[0] = 0.42 + slat;
      out[1] = 0.47 + slat;
      out[2] = 0.38 + slat;
    } else {
      const g = 0.1 + 0.05 * (f - 0.78);
      out[0] = g;
      out[1] = g * 1.05;
      out[2] = g * 1.15;
    }
  }
}

// Ancient insulae: small, irregular dark openings.
function ancientWindows(mx, my, out) {
  const floor = Math.floor(my / 3);
  const f = my - floor * 3;
  const col = Math.floor(mx / 3);
  out[3] = 0;
  if (Math.abs(mx - col * 3 - 1.5) < 0.42 && f > 1.4 && f < 2.45 && hash(col, floor) > 0.25) {
    out[0] = out[1] = out[2] = 0.08;
    out[3] = 1;
  }
}

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Clumps of leaves and needles, used as colour and bump on tree canopies.
function foliage() {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rand = rng(7);
  ctx.fillStyle = '#3a3a3a';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 2 + rand() * 6;
    const g = 120 + rand() * 135;
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, r, r * (0.5 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 3);
  map.anisotropy = anisotropy;
  const bump = new THREE.CanvasTexture(canvas);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(5, 3);
  return { map, bumpMap: bump, bumpScale: 3 };
}
