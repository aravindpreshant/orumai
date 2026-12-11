// Procedural, tileable surface textures drawn on canvases at startup.
// UVs throughout the model are in metres, so each texture repeats every `tile` metres.
import * as THREE from 'three';

let anisotropy = 8;
let cache = null;

export function configureTextures(maxAnisotropy) {
  anisotropy = Math.min(maxAnisotropy, 16);
}

export function getTextures() {
  if (!cache) {
    cache = { stone: travertine(), brick: brick(), sand: sand(), ground: ground() };
  }
  return cache;
}

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Periodic value noise: cx × cy cells that wrap, so the result tiles.
function valueNoise(rand, cx, cy) {
  const g = new Float32Array(cx * cy).map(() => rand());
  return (u, v) => {
    const x = u * cx;
    const y = v * cy;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const at = (a, b) => g[(((b % cy) + cy) % cy) * cx + (((a % cx) + cx) % cx)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bot - top) * sy;
  };
}

function fbm(rand, cx, cy, octaves) {
  const layers = [];
  for (let o = 0; o < octaves; o++) layers.push(valueNoise(rand, cx << o, cy << o));
  return (u, v) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (const layer of layers) {
      sum += amp * layer(u, v);
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function toTexture(canvas, isColor, tile) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tile, 1 / tile);
  t.anisotropy = anisotropy;
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// pixel(x, y, out) fills out = [r, g, b, height] in 0..1.
function paint(size, tile, pixel, post) {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return c;
  };
  const colorCanvas = make();
  const bumpCanvas = make();
  const cctx = colorCanvas.getContext('2d');
  const bctx = bumpCanvas.getContext('2d');
  const ci = cctx.createImageData(size, size);
  const bi = bctx.createImageData(size, size);
  const out = [0, 0, 0, 0];
  const byte = (v) => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      pixel(x, y, out);
      const i = (y * size + x) * 4;
      ci.data[i] = byte(out[0]);
      ci.data[i + 1] = byte(out[1]);
      ci.data[i + 2] = byte(out[2]);
      ci.data[i + 3] = 255;
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = byte(out[3]);
      bi.data[i + 3] = 255;
    }
  }
  cctx.putImageData(ci, 0, 0);
  bctx.putImageData(bi, 0, 0);
  if (post) post(cctx, bctx, size);
  return { map: toTexture(colorCanvas, true, tile), bump: toTexture(bumpCanvas, false, tile) };
}

// Travertine ashlar: streaky stone, staggered block courses, small pores.
// Near-neutral so the model's per-block tint supplies the hue.
function travertine() {
  const S = 1024;
  const TILE = 4.5;
  const pxPerM = S / TILE;
  const COURSES = 6;
  const courseH = S / COURSES;
  const rand = rng(11);
  const streaks = fbm(rand, 3, 12, 5);
  const mottle = fbm(rand, 6, 6, 4);
  const grain = fbm(rand, 48, 48, 2);

  const joints = [];
  const shades = [];
  for (let c = 0; c < COURSES; c++) {
    const start = rand() * S;
    const list = [];
    let x = start;
    let last = start;
    while (x < start + S) {
      list.push(x % S);
      last = x;
      x += pxPerM * (1.0 + rand() * 1.1);
    }
    // Avoid a sliver of a block where the course wraps around.
    if (list.length > 1 && start + S - last < 140) list.pop();
    list.sort((a, b) => a - b);
    joints.push(list);
    shades.push(list.map(() => 1 + (rand() - 0.5) * 0.1));
  }

  return paint(
    S,
    TILE,
    (x, y, out) => {
      const u = x / S;
      const v = y / S;
      const course = Math.min(COURSES - 1, Math.floor(y / courseH));
      const within = y - course * courseH;
      const list = joints[course];
      let dV = Infinity;
      let block = list.length - 1;
      for (let j = 0; j < list.length; j++) {
        const d = Math.abs(x - list[j]);
        dV = Math.min(dV, d, S - d);
        if (x >= list[j]) block = j;
      }
      const d = Math.min(dV, within, courseH - within);
      let g = 0.86 + 0.26 * (streaks(u, v) - 0.5) + 0.14 * (mottle(u, v) - 0.5) + 0.08 * (grain(u, v) - 0.5);
      g *= shades[course][block];
      let h = 0.6 + 0.3 * (streaks(u, v) - 0.5) + 0.2 * (grain(u, v) - 0.5);
      if (d < 1.8) {
        g *= 0.5;
        h = 0.02;
      } else if (d < 7) {
        const k = (d - 1.8) / 5.2;
        g *= 0.88 + 0.12 * k;
        h *= 0.4 + 0.6 * k;
      }
      out[0] = g;
      out[1] = g * 0.975;
      out[2] = g * 0.93;
      out[3] = h;
    },
    (cctx, bctx, size) => {
      const r = rng(5);
      for (let i = 0; i < 2600; i++) {
        const x = r() * size;
        const y = r() * size;
        const rx = 1 + r() * 5;
        const ry = 0.5 + r() * 1.3;
        cctx.fillStyle = `rgba(70, 58, 44, ${0.18 + r() * 0.25})`;
        cctx.beginPath();
        cctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        cctx.fill();
        bctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        bctx.beginPath();
        bctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        bctx.fill();
      }
    },
  );
}

// Roman brick facing (bipedales): long thin bricks in coloured mortar.
function brick() {
  const S = 512;
  const TILE = 2.4;
  const ROW = 16;
  const MORTAR = 3;
  const LEN = 128;
  const rand = rng(23);
  const noise = fbm(rand, 8, 8, 4);
  const rows = S / ROW;
  const perRow = S / LEN;
  const colors = [];
  for (let i = 0; i < rows * perRow; i++) {
    const k = 0.78 + rand() * 0.38;
    const yellow = rand() < 0.12;
    colors.push(yellow ? [0.78 * k, 0.6 * k, 0.4 * k] : [0.68 * k, 0.4 * k, 0.28 * k]);
  }
  return paint(S, TILE, (x, y, out) => {
    const row = Math.floor(y / ROW);
    const xo = (x + (row % 2) * (LEN / 2)) % S;
    const col = Math.floor(xo / LEN);
    const n = noise(x / S, y / S);
    const inMortar = y % ROW < MORTAR || xo % LEN < MORTAR;
    if (inMortar) {
      const m = 0.68 + 0.2 * (n - 0.5);
      out[0] = m;
      out[1] = m * 0.94;
      out[2] = m * 0.82;
      out[3] = 0.15;
    } else {
      const c = colors[row * perRow + col];
      const w = 0.82 + 0.36 * n;
      out[0] = c[0] * w;
      out[1] = c[1] * w;
      out[2] = c[2] * w;
      out[3] = 0.55 + 0.4 * (n - 0.5);
    }
  });
}

function sand() {
  const S = 512;
  const rand = rng(31);
  const noise = fbm(rand, 4, 4, 5);
  return paint(S, 6, (x, y, out) => {
    const n = noise(x / S, y / S);
    const g = 0.88 + 0.2 * (n - 0.5) + (rand() - 0.5) * 0.1;
    out[0] = out[1] = out[2] = g;
    out[3] = n;
  });
}

function ground() {
  const S = 512;
  const rand = rng(41);
  const noise = fbm(rand, 3, 3, 6);
  const fine = fbm(rand, 32, 32, 2);
  return paint(S, 40, (x, y, out) => {
    const n = noise(x / S, y / S);
    const g = 0.88 + 0.12 * (n - 0.5) + 0.08 * (fine(x / S, y / S) - 0.5) + (rand() - 0.5) * 0.05;
    out[0] = g;
    out[1] = g * 1.01;
    out[2] = g * 0.96;
    out[3] = n;
  });
}
