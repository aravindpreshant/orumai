// The Colosseum valley: neighbouring monuments, hills, roads, city and trees.
// "Restored" shows the valley around AD 320, when all these monuments coexisted.
// "Today" shows the archaeological park, churches, modern city and roads.
import * as THREE from 'three';
import { getTextures, materialProps } from './textures.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Collector, archedWall, box, cylinder, gable, placement, rng } from './geometry.js';
import { TERRAIN_HALF, heightAt, siteLevel, smooth, terrainGeometry } from './terrain.js';

const UP = new THREE.Vector3(0, 1, 0);

// Site plan in metres, relative to the Colosseum's centre.
const ARCH = { x: -115, z: 140 };
const META = { x: -78, z: 80 };
const COLOSSUS = { x: -122, z: -42 };
const VENUS_ROMA = { x: -215, z: -25, w: 145, d: 100 };
const LUDUS = { x: 170, z: 20, w: 110, d: 80 };
const BATHS_TITUS = { x: -40, z: -265, w: 120, d: 75 };
const CLAUDIUS = { x: 200, z: 430, w: 140, d: 150 };
const PALACE = { x: -440, z: 330, rot: 0.3 };
const PALACE_BLOCKS = [
  [-75, -45, 110, 90, 24],
  [55, -55, 100, 80, 28],
  [-60, 70, 120, 60, 20],
  [70, 55, 90, 70, 22],
];
const AQUEDUCT = { from: [600, 600], to: [272, 420] };

const ROADS = {
  today: [
    { name: 'Via dei Fori Imperiali', pts: [[-100, -70], [-1100, -690]], w: 24 },
    { name: 'Via Labicana', pts: [[100, -55], [1100, -300]], w: 16 },
    { name: 'Via di San Giovanni in Laterano', pts: [[90, 70], [1100, 330]], w: 14 },
    { name: 'Via di San Gregorio', pts: [[-110, 95], [-115, 140], [-150, 450], [-200, 1100]], w: 16, trees: true },
  ],
  restored: [
    { name: 'Via Sacra', pts: [[-90, 60], [-300, 40], [-1100, -60]], w: 9 },
    { name: 'Via Triumphalis', pts: [[-110, 95], [-115, 140], [-150, 450], [-200, 1100]], w: 10 },
    { name: 'Via Labicana', pts: [[100, -55], [1100, -300]], w: 8 },
    { name: 'Road to the Lateran', pts: [[90, 70], [1100, 330]], w: 8 },
  ],
};

const inForum = (x, z) => x < -300 && z > -420 && z < 170;

export function buildSurroundings({ ruined = false } = {}) {
  const today = ruined;
  const r = rng(today ? 101 : 202);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const C = new Collector();
  const tex = getTextures();

  // --- Footprint bookkeeping, so the city and trees keep clear of monuments ---
  const claims = [];
  const claim = (x, z, w, d, rot = 0) => claims.push({ x, z, hw: w / 2, hd: d / 2, rot });
  const corridors = [];
  const roads = ROADS[today ? 'today' : 'restored'];
  for (const road of roads) {
    for (let i = 0; i < road.pts.length - 1; i++) corridors.push({ a: road.pts[i], b: road.pts[i + 1], hw: road.w / 2 + 3 });
  }
  corridors.push({ a: AQUEDUCT.from, b: AQUEDUCT.to, hw: 6 });
  const blocked = (x, z, rad) => {
    for (const c of claims) {
      const dx = x - c.x;
      const dz = z - c.z;
      const cs = Math.cos(c.rot);
      const sn = Math.sin(c.rot);
      const lx = dx * cs - dz * sn;
      const lz = dx * sn + dz * cs;
      if (Math.abs(lx) < c.hw + rad && Math.abs(lz) < c.hd + rad) return true;
    }
    for (const { a, b, hw } of corridors) {
      const vx = b[0] - a[0];
      const vz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz)));
      if (Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t) < hw + rad) return true;
    }
    return false;
  };

  claim(0, 0, 225, 195); // the Colosseum and its paving
  const marble = today ? '#f6eae4' : '#fff6f2';
  const travertine = today ? '#f2e2d8' : '#fff0e6';
  const brickTone = () => new THREE.Color(today ? '#f0e6e0' : '#ffffff').multiplyScalar(0.85 + r() * 0.25);
  const terracotta = () => pick(['#ffffff', '#f6e6dc', '#ffeee4', '#ead6ca', '#f9dccd']);

  // --- Building blocks ---
  const column = (put, x, y, z, h, rad, color) => put('stone', cylinder(rad * 0.86, rad, h, 12).translate(x, y + h / 2, z), color);

  // Rectangle of wings around a courtyard (or a solid block), with tiled gable roofs.
  function courtyardBuilding({ x, z, w, d, rot = 0, base, height, facade, wall, roofH = 2.6, wing = 12 }) {
    const M = placement(x, 0, z, rot);
    const roofColor = terracotta();
    const wings =
      w > wing * 2.8 && d > wing * 2.8
        ? [
            [0, -(d / 2 - wing / 2), w, wing],
            [0, d / 2 - wing / 2, w, wing],
            [-(w / 2 - wing / 2), 0, wing, d - wing * 2],
            [w / 2 - wing / 2, 0, wing, d - wing * 2],
          ]
        : [[0, 0, w, d]];
    for (const [lx, lz, ww, dd] of wings) {
      C.add(facade, box(ww, height, dd).translate(lx, base + height / 2, lz), wall, M);
      const roof = ww >= dd ? gable(ww + 0.8, dd + 0.8, roofH).rotateY(Math.PI / 2) : gable(dd + 0.8, ww + 0.8, roofH);
      C.add('roof', roof.translate(lx, base + height, lz), roofColor, M);
    }
  }

  // Classical temple on a stylobate, long axis along local z, entrance at -z.
  function temple({ x, z, y, w, l, rot = 0, cols, colsL, colH, colR, roofKey = 'roof', roofColor, stubs = false }) {
    const M = placement(x, y, z, rot);
    const put = (key, g, color) => C.add(key, g, color, M);
    put('stone', box(w, 2, l).translate(0, 1, 0), travertine);
    const fx = w / 2 - colR - 0.8;
    const fz = l / 2 - colR - 0.8;
    const spots = [];
    for (let i = 0; i < cols; i++) {
      const cx = -fx + (2 * fx * i) / (cols - 1);
      spots.push([cx, -fz], [cx, fz]);
    }
    for (let i = 1; i < colsL - 1; i++) {
      const cz = -fz + (2 * fz * i) / (colsL - 1);
      spots.push([-fx, cz], [fx, cz]);
    }
    for (const [cx, cz] of spots) {
      const h = stubs ? (r() < 0.1 ? colH : r() < 0.4 ? 0 : r() * colH * 0.25) : colH;
      if (h > 0.2) column(put, cx, 2, cz, h, colR, marble);
    }
    if (stubs) return;
    put('stone', box(w - colR * 6 - 4, colH, l - colR * 6 - 8).translate(0, 2 + colH / 2, 2), marble);
    const ent = colH * 0.18;
    put('stone', box(w + 0.6, ent, l + 0.6).translate(0, 2 + colH + ent / 2, 0), marble);
    put(roofKey, gable(l + 1.2, w + 1.2, w * 0.2).translate(0, 2 + colH + ent, 0), roofColor);
  }

  // Thick wall following a circular arc, built from short straight segments.
  function curvedWall({ cx, cz, y, radius, a0, a1, height, thick, n, key = 'brick', color }) {
    for (let i = 0; i < n; i++) {
      const a = a0 + ((a1 - a0) * (i + 0.5)) / n;
      const len = (Math.abs(a1 - a0) * radius) / n + 0.3;
      const h = typeof height === 'function' ? height(i) : height;
      if (h <= 0.1) continue;
      const M = placement(cx + Math.cos(a) * radius, y, cz + Math.sin(a) * radius, -a);
      C.add(key, box(thick, h, len).translate(0, h / 2, 0), color ?? brickTone(), M);
    }
  }

  // Broken-down perimeter walls of a vanished building.
  function ruinWalls({ x, z, w, d, rot = 0, base, maxH }) {
    const M = placement(x, 0, z, rot);
    const edges = [
      [[-w / 2, -d / 2], [w / 2, -d / 2]],
      [[-w / 2, d / 2], [w / 2, d / 2]],
      [[-w / 2, -d / 2], [-w / 2, d / 2]],
      [[w / 2, -d / 2], [w / 2, d / 2]],
      [[-w / 6, -d / 2], [-w / 6, d / 2]],
      [[-w / 2, 0], [w / 2, 0]],
    ];
    for (const [[x0, z0], [x1, z1]] of edges) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      let t = 0;
      while (t < len) {
        const seg = 5 + r() * 10;
        const end = Math.min(len, t + seg);
        if (r() > 0.28) {
          const h = 1.5 + r() * r() * maxH;
          const mid = (t + end) / 2 / len;
          const px = x0 + (x1 - x0) * mid;
          const pz = z0 + (z1 - z0) * mid;
          const g = x0 === x1 ? box(2.2, h, end - t) : box(end - t, h, 2.2);
          C.add('brick', g.translate(px, base + h / 2, pz), brickTone(), M);
        }
        t = end + r() * 3;
      }
    }
  }

  // Small church with a Romanesque bell tower.
  function church({ x, z, rot = 0, nave = [16, 14, 38], tower = [6.5, 36, 6.5], towerAt = [10, -16] }) {
    const { max } = siteLevel(x, z, nave[0], nave[2], rot);
    const M = placement(x, max, z, rot);
    const [w, h, l] = nave;
    C.add('plaster', box(w, h + 2, l).translate(0, h / 2 - 1, 0), '#eadfc8', M);
    C.add('roof', gable(l + 1, w + 1, w * 0.3).translate(0, h, 0), terracotta(), M);
    const [tw, th, td] = tower;
    C.add('plaster', box(tw, th + 2, td).translate(towerAt[0], th / 2 - 1, towerAt[1]), '#c99877', M);
    C.add('roof', new THREE.ConeGeometry(tw * 0.75, 4.5, 4).rotateY(Math.PI / 4).translate(towerAt[0], th + 2.25, towerAt[1]), terracotta(), M);
    claim(x, z, w + 14, l + 14, rot);
  }

  // --- Arch of Constantine (AD 315): standing in both views ---
  {
    const M = placement(ARCH.x, 0, ARCH.z, 0.05);
    const put = (key, g, color) => C.add(key, g, color, M);
    const openings = [
      { x: -8.6, w: 3.4, spring: 5.7 },
      { x: 0, w: 6.5, spring: 8.25 },
      { x: 8.6, w: 3.4, spring: 5.7 },
    ];
    put('stone', archedWall(25.9, 21, 7.4, openings), marble);
    put('stone', box(27.4, 0.9, 8.8).translate(0, 15.2, 0), marble);
    put('stone', box(27, 0.8, 8.4).translate(0, 21.2, 0), marble);
    for (const side of [-1, 1]) {
      for (const cx of [-12, -5.05, 5.05, 12]) {
        const cz = side * 4.65;
        put('stone', box(1.9, 3.8, 1.9).translate(cx, 1.9, cz), marble);
        column(put, cx, 3.8, cz, 10.4, 0.48, '#e6dccb');
        put('stone', box(1.9, 0.9, 1.9).translate(cx, 14.65, cz), marble);
        put('stone', box(1.1, 3.1, 0.9).translate(cx, 15.65 + 1.55, side * 4.3), '#d8ccb8');
      }
    }
    claim(ARCH.x, ARCH.z, 32, 16, 0.05);
  }

  // --- Meta Sudans: monumental cone fountain (only foundations survive) ---
  if (!today) {
    C.add('stone', cylinder(8, 8.2, 1.1, 40).translate(META.x, 0.55, META.z), travertine);
    C.add('water', new THREE.CylinderGeometry(7.3, 7.3, 0.2, 40).translate(META.x, 0.95, META.z), '#7d9fb0');
    C.add('stone', cylinder(1.3, 3.7, 17, 24).translate(META.x, 1.1 + 8.5, META.z), '#e2d4bb');
    C.add('stone', new THREE.SphereGeometry(1.4, 16, 10).translate(META.x, 18.6, META.z), '#e2d4bb');
  } else {
    curvedWall({ cx: META.x, cz: META.z, y: 0, radius: 7.5, a0: 0, a1: Math.PI * 2, height: (i) => 0.4 + (i % 3) * 0.25, thick: 1.6, n: 20 });
  }
  claim(META.x, META.z, 20, 20);

  // --- Colossus of Nero, re-dedicated to Sol: 30 m bronze on its pedestal ---
  if (!today) {
    const M = placement(COLOSSUS.x, 0, COLOSSUS.z, Math.PI / 2);
    const put = (key, g, color) => C.add(key, g, color, M);
    const bronze = '#b48a52';
    put('stone', box(17.6, 8, 14.5).translate(0, 4, 0), '#ddd0b8');
    for (const lx of [-1.9, 1.9]) put('bronze', cylinder(1.1, 1.45, 13, 12).translate(lx, 8 + 6.5, 0), bronze);
    put('bronze', cylinder(2.9, 2.6, 11, 16).translate(0, 8 + 13 + 5.5, 0), bronze);
    put('bronze', box(8.4, 1.8, 3.4).translate(0, 8 + 24, 0), bronze);
    put('bronze', new THREE.SphereGeometry(2.3, 18, 12).translate(0, 8 + 27.2, 0), bronze);
    const limb = (from, dir, len, rad) => {
      const d = new THREE.Vector3(...dir).normalize();
      const g = cylinder(rad, rad * 1.1, len, 10);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d));
      g.translate(from[0] + d.x * len / 2, from[1] + d.y * len / 2, from[2] + d.z * len / 2);
      put('bronze', g, bronze);
    };
    limb([4, 32, 0], [0.45, 0.9, 0.1], 9.5, 0.85);
    limb([-4, 32, 0], [-0.25, -0.97, 0.1], 10, 0.85);
    for (let k = -3; k <= 3; k++) {
      const a = (k * Math.PI) / 9;
      limb([Math.sin(a) * 2, 35.2 + Math.cos(a) * 2, 0], [Math.sin(a), Math.cos(a), 0], 3.8, 0.35);
    }
  }
  claim(COLOSSUS.x, COLOSSUS.z, 22, 22);

  // --- Temple of Venus and Roma (AD 135) on its platform ---
  {
    const V = VENUS_ROMA;
    const { min, max } = siteLevel(V.x, V.z, V.w, V.d);
    const top = max + 5;
    C.add('stone', box(V.w, top - min + 1, V.d).translate(V.x, (top + min - 1) / 2, V.z), travertine);
    // Porticoes of grey granite columns along both long sides.
    for (const side of [-1, 1]) {
      const cz = V.z + side * (V.d / 2 - 5);
      for (let cx = V.x - 68; cx <= V.x + 68; cx += 5.2) {
        const h = today ? (r() < 0.55 ? r() * 1.8 : 0) : 9;
        if (h > 0.25) column((k, g, c) => C.add(k, g, c), cx, top, cz, h, 0.55, '#9a948f');
      }
      if (!today) {
        C.add('stone', box(V.w, 10.5, 1.6).translate(V.x, top + 5.25, V.z + side * (V.d / 2 - 0.8)), marble);
        C.add('roof', box(V.w, 0.8, 6.4).translate(V.x, top + 9.4, V.z + side * (V.d / 2 - 3.3)), terracotta());
      }
    }
    if (today) {
      // A few re-erected granite columns on the north portico.
      for (let i = 0; i < 6; i++) column((k, g, c) => C.add(k, g, c), V.x - 30 + i * 5.2, top, V.z - V.d / 2 + 5, 9, 0.55, '#9a948f');
    }
    temple({ x: V.x, z: V.z, y: top, w: 30, l: 66, rot: Math.PI / 2, cols: 10, colsL: 20, colH: 17, colR: 0.9, roofKey: 'bronze', roofColor: '#cfa55a', stubs: today });
    if (today) {
      // The surviving back-to-back apses of the twin cellae, in brick.
      const y = top + 2;
      curvedWall({ cx: V.x + 3, cz: V.z, y, radius: 8, a0: Math.PI / 2, a1: (Math.PI * 3) / 2, height: 19, thick: 3, n: 12 });
      for (const sz of [-10.5, 10.5]) {
        C.add('brick', box(22, 17 - Math.abs(sz) * 0.3, 3).translate(V.x + 14, y + 8, V.z + sz), brickTone());
      }
      church({ x: V.x - 42, z: V.z + 4, rot: Math.PI / 2, nave: [15, 15, 34], tower: [6.5, 38, 6.5], towerAt: [-11, 10] });
    }
    claim(V.x, V.z, V.w + 6, V.d + 6);
  }

  // --- Ludus Magnus: the main gladiator school, with its own small arena ---
  {
    const L = LUDUS;
    const ellipse = (t, off) => [L.x + (31 + off) * Math.cos(t), L.z + (20 + off) * Math.sin(t)];
    const sand = new THREE.Shape();
    sand.absellipse(0, 0, 31, 20, 0, Math.PI * 2, false, 0);
    C.add('sand', new THREE.ShapeGeometry(sand, 48).rotateX(-Math.PI / 2).translate(L.x, today ? 0.12 : 0.12, L.z), today ? '#b8a07c' : '#ead3a3');
    const n = 44;
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Math.PI * 2;
      const t1 = ((i + 1) / n) * Math.PI * 2;
      const [x0, z0] = ellipse(t0, 2);
      const [x1, z1] = ellipse(t1, 2);
      if (today && Math.sin((t0 + t1) / 2) > -0.05) continue; // only the north half is excavated
      const h = today ? 1 + r() * 1.8 : 4;
      const M = placement((x0 + x1) / 2, 0, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0));
      C.add(today ? 'brick' : 'stone', box(Math.hypot(x1 - x0, z1 - z0) + 0.4, h, 4).translate(0, h / 2, 0), today ? brickTone() : travertine, M);
    }
    if (!today) {
      courtyardBuilding({ x: L.x, z: L.z, w: L.w, d: L.d, base: -1, height: 15, facade: 'plaster', wall: '#d6ad84', wing: 14 });
    } else {
      ruinWalls({ x: L.x, z: L.z - 25, w: L.w, d: 30, base: -0.5, maxH: 3 });
    }
    claim(L.x, L.z, L.w + 6, L.d + 6);
  }

  // --- Baths of Titus, opened with the Colosseum in AD 80 (gone today) ---
  if (!today) {
    const B = BATHS_TITUS;
    const { min, max } = siteLevel(B.x, B.z, B.w, B.d);
    const base = max + 1.5;
    C.add('brick', box(B.w + 6, base - min + 1, B.d + 6).translate(B.x, (base + min - 1) / 2, B.z), brickTone());
    C.add('plaster', box(B.w, 15, B.d).translate(B.x, base + 7.5, B.z), '#dcb991');
    C.add('roof', gable(B.d, B.w, 4).rotateY(Math.PI / 2).translate(B.x, base + 15, B.z), terracotta());
    C.add('plaster', box(46, 27, 34).translate(B.x, base + 13.5, B.z), '#e3c49c');
    const vault = new THREE.CylinderGeometry(17.5, 17.5, 46, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
    C.add('roof', vault.translate(B.x, base + 27, B.z), '#b06a4a');
    for (let i = 0; i < 3; i++) {
      C.add('stone', box(44, base - min - i * ((base - min) / 3), 5).translate(B.x, min + (base - min - i * ((base - min) / 3)) / 2, B.z + B.d / 2 + 5.5 + i * 5), travertine);
    }
    claim(B.x, B.z, B.w + 10, B.d + 30);
  }

  // --- Palatine: imperial palace in AD 320, brick ruins and pines today ---
  for (const [lx, lz, w, d, h] of PALACE_BLOCKS) {
    const c = Math.cos(PALACE.rot);
    const s = Math.sin(PALACE.rot);
    const x = PALACE.x + lx * c + lz * s;
    const z = PALACE.z - lx * s + lz * c;
    const { min, max } = siteLevel(x, z, w, d, PALACE.rot);
    if (!today) {
      C.add('brick', box(w, max - min + 2, d).translate(0, (max + min) / 2 - 1, 0), brickTone(), placement(x, 0, z, PALACE.rot));
      courtyardBuilding({ x, z, w, d, rot: PALACE.rot, base: max, height: h, facade: 'plaster', wall: '#e2c7a0', wing: 16, roofH: 3.5 });
    } else {
      ruinWalls({ x, z, w, d, rot: PALACE.rot, base: min - 1, maxH: 14 + (max - min) });
    }
    claim(x, z, w + 8, d + 8, PALACE.rot);
  }

  // --- Temple of the Deified Claudius on the Caelian ---
  {
    const T = CLAUDIUS;
    const { min, max } = siteLevel(T.x, T.z, T.w, T.d);
    const top = max + 2;
    if (!today) {
      const podiumH = top - min + 1;
      C.add('brick', box(T.w, podiumH, T.d).translate(T.x, min - 1 + podiumH / 2, T.z), brickTone());
      temple({ x: T.x, z: T.z + 15, y: top, w: 26, l: 44, cols: 6, colsL: 10, colH: 14, colR: 0.75, roofColor: terracotta() });
      for (let cx = T.x - 64; cx <= T.x + 64; cx += 6.4) {
        column((k, g, c) => C.add(k, g, c), cx, top, T.z - T.d / 2 + 4, 9, 0.5, marble);
      }
      C.add('roof', box(T.w, 0.8, 7).translate(T.x, top + 9.4, T.z - T.d / 2 + 3.5), terracotta());
      claim(T.x, T.z, T.w + 6, T.d + 6);
    } else {
      // Santi Giovanni e Paolo sits on the old temple precinct, among the trees.
      church({ x: T.x - 60, z: T.z - 45, rot: 0, nave: [16, 16, 42], tower: [7, 40, 7], towerAt: [14, -12] });
    }
  }

  // --- Arcus Neroniani: aqueduct arches crossing the Caelian ---
  {
    const [x0, z0] = AQUEDUCT.from;
    const [x1, z1] = AQUEDUCT.to;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const BW = 7.6;
    const n = Math.floor(len / BW);
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const rot = Math.atan2(-dz, dx);
    const ground = [];
    for (let i = 0; i <= n; i++) ground.push(heightAt(x0 + dx * BW * i, z0 + dz * BW * i));
    const topAt = (i) => Math.max(ground[i] + 9, ground[0] + 18 + ((ground[n] + 12 - ground[0] - 18) * i) / n);
    const standing = (i) => !today || (i > 6 && i < 19) || (i > 34 && i < 42);
    for (let i = 0; i < n; i++) {
      if (!standing(i)) continue;
      const top = (topAt(i) + topAt(i + 1)) / 2;
      const mx = x0 + dx * BW * (i + 0.5);
      const mz = z0 + dz * BW * (i + 0.5);
      const M = placement(mx, 0, mz, rot);
      const color = brickTone();
      C.add('brick', archedWall(BW, 4, 2.4, [{ x: 0, w: BW - 2.4, spring: 0 }]).translate(0, top - 4, 0), color, M);
      C.add('brick', box(BW, 1.6, 2.4).translate(0, top + 0.8, 0), color, M);
      const pierH = top - 4 - ground[i] + 1;
      C.add('brick', box(2.4, pierH, 2.4).translate(-BW / 2, ground[i] - 1 + pierH / 2, 0), color, M);
      if (standing(i + 1) || i === n - 1) {
        const pierH2 = top - 4 - ground[i + 1] + 1;
        C.add('brick', box(2.4, pierH2, 2.4).translate(BW / 2, ground[i + 1] - 1 + pierH2 / 2, 0), color, M);
      }
    }
  }

  // --- Ruins in the Forum valley today; temples there in antiquity ---
  for (let k = 0; k < 9; k++) {
    const x = -340 - r() * 650;
    const z = -380 + r() * 520;
    if (blocked(x, z, 22)) continue;
    const y = siteLevel(x, z, 30, 40).max;
    if (today) {
      C.add('stone', box(16 + r() * 10, 3 + r() * 3, 22 + r() * 12).translate(x, y + 1, z), travertine);
      const count = 2 + Math.floor(r() * 4);
      for (let i = 0; i < count; i++) column((key, g, c) => C.add(key, g, c), x - 6 + i * 4, y + 4, z - 8, 12 + r() * 3, 0.7, marble);
    } else {
      temple({ x, z, y, w: 18 + r() * 8, l: 30 + r() * 10, rot: r() < 0.5 ? 0 : Math.PI / 2, cols: 6, colsL: 9, colH: 11 + r() * 4, colR: 0.65, roofColor: terracotta() });
    }
    claim(x, z, 40, 50);
  }

  // --- Roads ---
  for (const road of roads) {
    const pos = [];
    const uv = [];
    let along = 0;
    for (let i = 0; i < road.pts.length - 1; i++) {
      const [ax, az] = road.pts[i];
      const [bx, bz] = road.pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      const tx = (bx - ax) / segLen;
      const tz = (bz - az) / segLen;
      const nx = -tz * (road.w / 2);
      const nz = tx * (road.w / 2);
      const steps = Math.ceil(segLen / 6);
      for (let s = 0; s < steps; s++) {
        const p0 = [ax + tx * segLen * (s / steps), az + tz * segLen * (s / steps)];
        const p1 = [ax + tx * segLen * ((s + 1) / steps), az + tz * segLen * ((s + 1) / steps)];
        const y0 = heightAt(...p0) + 0.15;
        const y1 = heightAt(...p1) + 0.15;
        const v0 = along + (segLen * s) / steps;
        const v1 = along + (segLen * (s + 1)) / steps;
        const L0 = [p0[0] + nx, y0, p0[1] + nz];
        const R0 = [p0[0] - nx, y0, p0[1] - nz];
        const L1 = [p1[0] + nx, y1, p1[1] + nz];
        const R1 = [p1[0] - nx, y1, p1[1] - nz];
        pos.push(...L0, ...R0, ...R1, ...L0, ...R1, ...L1);
        uv.push(0, v0, road.w, v0, road.w, v1, 0, v0, road.w, v1, 0, v1);
      }
      along += segLen;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    C.add(today ? 'asphalt' : 'basalt', g, '#ffffff');
  }

  // --- The city: apartment blocks today, insulae and domus in antiquity ---
  {
    const STEP = 72;
    const walls = today
      ? ['#d9a35f', '#e0b77a', '#c97b4a', '#e8d2a8', '#d38f5d', '#b9684a', '#efe0c0', '#cfa26b']
      : ['#c9a27a', '#b88560', '#d6b48a', '#a8714f', '#ccb59a', '#dcc3a0'];
    for (let gx = -1044; gx <= 1044; gx += STEP) {
      for (let gz = -1044; gz <= 1044; gz += STEP) {
        const w = STEP - 14 - r() * 12;
        const d = STEP - 14 - r() * 12;
        const x = gx + (r() - 0.5) * 6;
        const z = gz + (r() - 0.5) * 6;
        if (Math.hypot(x, z) < (today ? 320 : 270)) continue;
        if (blocked(x, z, Math.hypot(w, d) * 0.4)) continue;
        if (today && inForum(x, z)) continue;
        const { min, max } = siteLevel(x, z, w, d);
        if (today && max > 2.5) continue; // the hills are parkland and excavations today
        const height = today ? 15 + r() * 11 : r() < 0.3 ? 6 + r() * 3 : 10 + r() * 8;
        courtyardBuilding({
          x,
          z,
          w,
          d,
          base: min - 2,
          height: height + (max - min) + 2,
          facade: today ? 'modern' : 'plaster',
          wall: new THREE.Color(pick(walls)).multiplyScalar(0.92 + r() * 0.16),
          roofH: today ? 2.2 : 2.8,
          wing: today ? 13 : 11,
        });
        claim(x, z, w, d);
      }
    }
  }

  const pbrMat = (set, extra = {}) =>
    new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, ...materialProps(set), ...extra });
  const materials = {
    stone: pbrMat(tex.stone),
    brick: pbrMat(tex.brick, { normalScale: new THREE.Vector2(1.3, 1.3) }),
    plaster: pbrMat(tex.plaster),
    modern: pbrMat(tex.modern),
    roof: pbrMat(tex.roof, { normalScale: new THREE.Vector2(1.5, 1.5) }),
    asphalt: pbrMat(tex.asphalt, { side: THREE.DoubleSide }),
    basalt: pbrMat(tex.basalt, { side: THREE.DoubleSide }),
    sand: pbrMat(tex.sand, { side: THREE.DoubleSide }),
    bronze: pbrMat(null, { metalness: 0.85, roughness: 0.35 }),
    water: pbrMat(null, { roughness: 0.05, metalness: 0.0 }),
  };
  const group = C.build(materials);

  // --- Terrain: dirt in the valley, grass on the hills, paved streets in the city ---
  {
    const terrain = terrainGeometry((x, z, h, out) => {
      const hill = smooth(1.5, 8, h);
      const park = today && inForum(x, z) ? 0.7 : 0;
      const grass = Math.max(hill * (today ? 0.95 : 0.55), park);
      const city = smooth(240, 330, Math.hypot(x, z)) * (1 - grass) * (today ? 0.85 : 0.35);
      out.setRGB(Math.max(0, 1 - grass - city), grass, city);
    });
    const mesh = new THREE.Mesh(terrain, terrainMaterial(tex, today));
    mesh.receiveShadow = true;
    group.add(mesh);

    const G = 7000;
    const outer = new THREE.Shape();
    outer.moveTo(-G, -G);
    outer.lineTo(G, -G);
    outer.lineTo(G, G);
    outer.lineTo(-G, G);
    outer.lineTo(-G, -G);
    const T = TERRAIN_HALF;
    const hole = new THREE.Path();
    hole.moveTo(-T, -T);
    hole.lineTo(-T, T);
    hole.lineTo(T, T);
    hole.lineTo(T, -T);
    hole.lineTo(-T, -T);
    outer.holes.push(hole);
    const farGeometry = new THREE.ShapeGeometry(outer).rotateX(-Math.PI / 2);
    const weights = new Float32Array(farGeometry.attributes.position.count * 3);
    for (let i = 0; i < weights.length; i += 3) weights.set(today ? [0.25, 0.1, 0.65] : [0.6, 0.15, 0.25], i);
    farGeometry.setAttribute('color', new THREE.BufferAttribute(weights, 3));
    const far = new THREE.Mesh(farGeometry, terrainMaterial(tex, today));
    far.receiveShadow = true;
    group.add(far);
  }

  group.add(plantTrees({ today, r, blocked, roads }));
  return group;
}

// Ground shader: per-vertex weights (stored in the colour attribute) blend
// dirt, grass and asphalt photo textures, sampled in world space at two scales
// so the repetition does not show from a distance.
function terrainMaterial(tex, today) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, normalMap: tex.dirt.normalMap });
  material.userData.extendShader = (shader) => {
    shader.uniforms.dirtMap = { value: tex.dirt.map };
    shader.uniforms.grassMap = { value: tex.grass.map };
    shader.uniforms.cityMap = { value: tex.asphalt.map };
    shader.uniforms.tint = { value: new THREE.Color(today ? '#ffffff' : '#fff2dc').multiplyScalar(1.25) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 color;\nvarying vec3 vBlend;\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlend = color;\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D dirtMap;
        uniform sampler2D grassMap;
        uniform sampler2D cityMap;
        uniform vec3 tint;
        varying vec3 vBlend;
        varying vec2 vGround;`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 dirt = mix(texture2D(dirtMap, vGround / 15.0).rgb, texture2D(dirtMap, vGround / 61.0).rgb, 0.5);
        vec3 grass = mix(texture2D(grassMap, vGround / 2.3).rgb, texture2D(grassMap, vGround / 11.7).rgb, 0.5);
        vec3 city = texture2D(cityMap, vGround / 3.0).rgb;
        float macro = 0.82 + 0.36 * texture2D(dirtMap, vGround / 173.0).g;
        vec3 w = vBlend / max(vBlend.x + vBlend.y + vBlend.z, 0.001);
        diffuseColor.rgb *= (dirt * w.x * tint + grass * w.y * vec3(0.9, 1.0, 0.85) + city * w.z) * macro;`,
      );
  };
  material.normalMap.repeat.set(1 / 15, 1 / 15);
  return material;
}

// Umbrella pines, holm oaks and cypresses as instanced meshes with leafy canopies.
function plantTrees({ today, r, blocked, roads }) {
  const trees = [];
  for (let i = 0; i < 12000; i++) {
    const x = (r() * 2 - 1) * (TERRAIN_HALF - 40);
    const z = (r() * 2 - 1) * (TERRAIN_HALF - 40);
    const h = heightAt(x, z);
    const dist = Math.hypot(x, z);
    let p = 0;
    if (today) {
      if (h > 2) p = 0.5;
      else if (inForum(x, z)) p = 0.3;
      else if (dist < 320) p = 0.1;
    } else if (h > 2) p = 0.05;
    else if (dist < 300) p = 0.03;
    if (r() > p || blocked(x, z, 4)) continue;
    const roll = r();
    const type = today ? (roll < 0.6 ? 'pine' : roll < 0.85 ? 'oak' : 'cypress') : roll < 0.5 ? 'cypress' : roll < 0.8 ? 'pine' : 'oak';
    trees.push({ x, z, type, s: 0.8 + r() * 0.45 });
  }
  if (today) {
    // Rows of umbrella pines along Via di San Gregorio.
    for (const road of roads.filter((rd) => rd.trees)) {
      for (let i = 0; i < road.pts.length - 1; i++) {
        const [ax, az] = road.pts[i];
        const [bx, bz] = road.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        for (let t = 10; t < len; t += 14) {
          for (const side of [-1, 1]) {
            const off = side * (road.w / 2 + 4);
            const x = ax + ((bx - ax) * t) / len - ((bz - az) / len) * off;
            const z = az + ((bz - az) * t) / len + ((bx - ax) / len) * off;
            if (Math.hypot(x - ARCH.x, z - ARCH.z) > 30) trees.push({ x, z, type: 'pine', s: 0.95 + r() * 0.2 });
          }
        }
      }
    }
  }

  const trunks = [];
  const canopies = { pine: [], oak: [], cypress: [] };
  const m = (x, y, z, sx, sy, sz, rot = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, rot), new THREE.Vector3(sx, sy, sz));
  const greens = { pine: '#5b7a3f', oak: '#627a44', cypress: '#46633a' };
  for (const { x, z, type, s } of trees) {
    const y = heightAt(x, z) - 0.3;
    const rot = r() * Math.PI * 2;
    const color = new THREE.Color(greens[type]).multiplyScalar(0.8 + r() * 0.35);
    if (type === 'pine') {
      trunks.push(m(x, y, z, s, 12 * s, s));
      canopies.pine.push([m(x, y + 12.5 * s, z, 7 * s, 6 * s, 7 * s, rot), color]);
    } else if (type === 'oak') {
      trunks.push(m(x, y, z, s * 1.2, 4 * s, s * 1.2));
      canopies.oak.push([m(x, y + 6.5 * s, z, 5.2 * s, 5 * s, 5.2 * s, rot), color]);
    } else {
      trunks.push(m(x, y, z, s, 2 * s, s));
      canopies.cypress.push([m(x, y + 1.2, z, 2.6 * s, 15 * s, 2.6 * s, rot), color]);
    }
  }

  const group = new THREE.Group();
  const leaves = getTextures().foliage;
  const foliage = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, ...materialProps(leaves) });
  const instanced = (geometry, material, items) => {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((item, i) => {
      if (item.isMatrix4) mesh.setMatrixAt(i, item);
      else {
        mesh.setMatrixAt(i, item[0]);
        mesh.setColorAt(i, item[1]);
      }
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  instanced(new THREE.CylinderGeometry(0.28, 0.45, 1, 8).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#5e4a3a', roughness: 1 }), trunks);
  instanced(canopy('pine'), foliage, canopies.pine);
  instanced(canopy('oak'), foliage, canopies.oak);
  instanced(canopy('cypress'), foliage, canopies.cypress);
  return group;
}

// Lumpy canopy built from clustered, noise-displaced spheres (unit scale).
function canopy(kind) {
  const r = rng(kind.length * 17);
  const parts = [];
  const blob = (x, y, z, sx, sy, sz) => parts.push(new THREE.IcosahedronGeometry(1, 3).scale(sx, sy, sz).translate(x, y, z));
  if (kind === 'pine') {
    blob(0, 0, 0, 0.75, 0.32, 0.75);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + r() * 0.4;
      blob(Math.cos(a) * 0.6, (r() - 0.5) * 0.12, Math.sin(a) * 0.6, 0.45, 0.24, 0.45);
    }
  } else if (kind === 'oak') {
    blob(0, 0, 0, 0.7, 0.62, 0.7);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r();
      blob(Math.cos(a) * 0.45, (r() - 0.3) * 0.4, Math.sin(a) * 0.45, 0.5, 0.45, 0.5);
    }
  } else {
    const profile = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      profile.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, 0.75)) * 0.55 + 0.02, t));
    }
    parts.push(new THREE.LatheGeometry(profile, 14));
  }
  const g = mergeVertices(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)).map((p) => {
    p.deleteAttribute('normal');
    return p;
  })), 0.02);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * 9.1 + y * 4.3) * Math.sin(z * 8.7 - x * 3.1) * Math.sin(y * 11.3 + z * 2.9);
    const k = 1 + n * 0.12;
    pos.setXYZ(i, x * k, kind === 'cypress' ? y : y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}
