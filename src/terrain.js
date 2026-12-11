// Terrain around the Colosseum valley. +x points roughly east-southeast,
// -z roughly north-northeast, matching the amphitheatre's long axis.
import * as THREE from 'three';

export const TERRAIN_HALF = 1200;
const ARENA_A = 43.5;
const ARENA_B = 27.5;

// Plateau-shaped hills, heights in metres above the valley floor.
const HILLS = [
  { name: 'Palatine', x: -440, z: 330, rx: 250, rz: 210, rot: 0.3, h: 34, seed: 1.3 },
  { name: 'Caelian', x: 250, z: 470, rx: 330, rz: 210, rot: -0.15, h: 30, seed: 4.1 },
  { name: 'Oppian', x: 60, z: -440, rx: 380, rz: 230, rot: 0.1, h: 26, seed: 2.7 },
];

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function heightAt(x, z) {
  let h = 0;
  for (const hill of HILLS) {
    const dx = x - hill.x;
    const dz = z - hill.z;
    const c = Math.cos(hill.rot);
    const s = Math.sin(hill.rot);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const wobble = 1 + 0.1 * Math.sin(Math.atan2(lz, lx) * 3 + hill.seed) + 0.05 * Math.sin(Math.atan2(lz, lx) * 7);
    const dn = Math.hypot(lx / hill.rx, lz / hill.rz) / wobble;
    h += hill.h * (1 - smooth(0.45, 1, dn));
  }
  return h * (1 - smooth(950, 1180, Math.max(Math.abs(x), Math.abs(z))));
}

// Height and min/max over a (rotated) rectangular footprint.
export function siteLevel(x, z, w, d, rot = 0) {
  let min = Infinity;
  let max = -Infinity;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const lx = (i / 4 - 0.5) * w;
      const lz = (j / 4 - 0.5) * d;
      const h = heightAt(x + lx * c + lz * s, z - lx * s + lz * c);
      min = Math.min(min, h);
      max = Math.max(max, h);
    }
  }
  return { min, max };
}

export function terrainGeometry(colorAt) {
  const N = 240;
  const size = TERRAIN_HALF * 2;
  const g = new THREE.PlaneGeometry(size, size, N, N).rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heightAt(x, z);
    // Drop the ground under the seating so the arena pit is never covered.
    const inside = (x / (ARENA_A + 14)) ** 2 + (z / (ARENA_B + 14)) ** 2 < 1;
    pos.setY(i, inside ? -7 : h);
    uv.setXY(i, uv.getX(i) * size, uv.getY(i) * size);
    colorAt(x, z, h, c);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export { smooth };
