// Procedural model of the Colosseum at real-world scale (1 unit = 1 metre).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getTextures } from './textures.js';

const A = 43.5; // arena semi-major axis
const B = 27.5; // arena semi-minor axis
const BAYS = 80; // arches per tier
const OUTER_D = 49.8; // outer wall centreline, offset from the arena edge
const OUTER_DEPTH = 2.4;
const INNER_D = 43.0; // inner ring centreline
const INNER_DEPTH = 2.0;
const LEVELS = [10.5, 11.5, 11.5]; // three arcade storeys
const LEVEL_BASE = [0, 10.5, 22];
const ARCADE_TOP = 33.5;
const ATTIC = 13.5; // solid top storey, total height ~47 m
const SEGS = 320; // smoothness of elliptical surfaces
const RUIN_FROM = 47; // outer-ring bays missing in the "today" view (south side)
const RUIN_TO = 68;
const UP = new THREE.Vector3(0, 1, 0);

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ellipsePoint = (d, t, y = 0) =>
  new THREE.Vector3((A + d) * Math.cos(t), y, (B + d) * Math.sin(t));

// Angles that split the outer ellipse into equal-length bays.
function bayAngles() {
  const N = 8000;
  const a = A + OUTER_D;
  const b = B + OUTER_D;
  const cum = [0];
  let px = a;
  let pz = 0;
  for (let i = 1; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = a * Math.cos(t);
    const z = b * Math.sin(t);
    cum.push(cum[i - 1] + Math.hypot(x - px, z - pz));
    px = x;
    pz = z;
  }
  const angles = [];
  let j = 0;
  for (let k = 0; k <= BAYS; k++) {
    const target = (k / BAYS) * cum[N];
    while (j < N - 1 && cum[j + 1] < target) j++;
    const frac = (target - cum[j]) / (cum[j + 1] - cum[j]);
    angles.push(((j + frac) / N) * Math.PI * 2);
  }
  return angles;
}

// Position and orientation of each bay on a ring.
function bayFrames(d, angles) {
  const frames = [];
  for (let i = 0; i < BAYS; i++) {
    const p0 = ellipsePoint(d, angles[i]);
    const p1 = ellipsePoint(d, angles[i + 1]);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const tangent = p1.clone().sub(p0).normalize();
    const n = new THREE.Vector3(tangent.z, 0, -tangent.x);
    if (n.dot(mid) < 0) n.negate();
    const x = new THREE.Vector3().crossVectors(UP, n);
    frames.push({ p0, mid, n, x, width: p0.distanceTo(p1) });
  }
  return frames;
}

function frameMatrix(f, y, sx = 1, pos = f.mid, outward = 0) {
  const m = new THREE.Matrix4().makeBasis(f.x.clone().multiplyScalar(sx), UP, f.n);
  m.setPosition(pos.x + f.n.x * outward, y, pos.z + f.n.z * outward);
  return m;
}

function archBayGeometry(w, h, depth) {
  const r = (w * 0.6) / 2;
  const spring = Math.min(h * 0.58, h - r - 0.9);
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(-r, 0);
  s.lineTo(-r, spring);
  s.absarc(0, spring, r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function atticGeometry(w, h, depth, withWindow) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.lineTo(-w / 2, 0);
  if (withWindow) {
    const ww = w * 0.22;
    const y0 = h * 0.42;
    const y1 = y0 + h * 0.2;
    const hole = new THREE.Path();
    hole.moveTo(-ww / 2, y0);
    hole.lineTo(-ww / 2, y1);
    hole.lineTo(ww / 2, y1);
    hole.lineTo(ww / 2, y0);
    hole.lineTo(-ww / 2, y0);
    s.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Sweeps a (d, y) profile around the ellipse. skip(t) drops segments.
function profileRing(profile, skip) {
  const pos = [];
  const uv = [];
  // v runs along the profile, u around the ring, both in metres.
  const along = [0];
  for (let j = 1; j < profile.length; j++) {
    const [d0, y0] = profile[j - 1];
    const [d1, y1] = profile[j];
    along.push(along[j - 1] + Math.hypot(d1 - d0, y1 - y0));
  }
  const radius = (d) => (A + B) / 2 + d;
  const push = (d, t, y, j) => {
    const p = ellipsePoint(d, t, y);
    pos.push(p.x, p.y, p.z);
    uv.push(radius(d) * t, along[j]);
  };
  for (let k = 0; k < SEGS; k++) {
    const t0 = (k / SEGS) * Math.PI * 2;
    const t1 = ((k + 1) / SEGS) * Math.PI * 2;
    if (skip && skip((t0 + t1) / 2)) continue;
    for (let j = 0; j < profile.length - 1; j++) {
      const [d0, y0] = profile[j];
      const [d1, y1] = profile[j + 1];
      push(d0, t0, y0, j); push(d1, t0, y1, j + 1); push(d1, t1, y1, j + 1);
      push(d0, t0, y0, j); push(d1, t1, y1, j + 1); push(d0, t1, y0, j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Rescale built-in 0..1 UVs to metres so textures keep a real-world size.
function scaleUV(g, su, sv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

function box(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x, -x, +y, -y, +z, -z
  for (let i = 0; i < uv.count; i++) {
    const [su, sv] = dims[Math.floor(i / 4)];
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  return g;
}

function cylinder(rTop, rBottom, h, segments) {
  return scaleUV(new THREE.CylinderGeometry(rTop, rBottom, h, segments), Math.PI * (rTop + rBottom), h);
}

function ellipseShapeGeometry(a, b, y) {
  const s = new THREE.Shape();
  s.absellipse(0, 0, a, b, 0, Math.PI * 2, false, 0);
  const g = new THREE.ShapeGeometry(s, 96);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

class Batch {
  constructor() {
    this.matrices = [];
    this.colors = [];
  }
  add(m, c) {
    this.matrices.push(m);
    this.colors.push(c);
  }
  mesh(geometry, material) {
    if (!this.matrices.length) {
      geometry.dispose();
      return null;
    }
    const mesh = new THREE.InstancedMesh(geometry, material, this.matrices.length);
    this.matrices.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, this.colors[i]);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  }
}

function mesh(geometry, material) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function buildColosseum({ ruined = false } = {}) {
  const group = new THREE.Group();
  const r = rng(ruined ? 7 : 3);
  const base = new THREE.Color(ruined ? 0xdcc6a4 : 0xf0e2c6);
  const tone = (spread = ruined ? 0.24 : 0.1) => base.clone().multiplyScalar(1 + (r() - 0.5) * spread);

  const tex = getTextures();
  const stone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    map: tex.stone.map,
    bumpMap: tex.stone.bump,
    bumpScale: 2,
  });
  const surface = (color, t, bumpScale = 1.5) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.95,
      side: THREE.DoubleSide,
      map: t.map,
      bumpMap: t.bump,
      bumpScale,
    });
  const caveaMat = ruined ? surface(0xffffff, tex.brick, 2.5) : surface(0xeadcc0, tex.stone);
  const slabMat = ruined ? surface(0xc8b090, tex.stone) : surface(0xdccbab, tex.stone);
  const sandMat = surface(0xe9d2a2, tex.sand, 1);
  const pitMat = surface(0x9a8262, tex.sand, 1);
  const brickMat = surface(0xffffff, tex.brick, 2.5);
  const groundMat = surface(0xc2b698, tex.ground, 0.6);
  const pavingMat = surface(0xe0d4b6, tex.stone);

  const angles = bayAngles();
  const bayAt = (t) => {
    let i = 0;
    while (i < BAYS - 1 && angles[i + 1] <= t) i++;
    return i;
  };
  const outerKept = (i) => {
    if (!ruined || i < RUIN_FROM || i > RUIN_TO) return 4;
    return Math.max(0, 3 - Math.min(i - RUIN_FROM, RUIN_TO - i));
  };

  // Outer ring: three arcades with engaged columns, then the windowed attic.
  {
    const frames = bayFrames(OUTER_D, angles);
    const W0 = frames.reduce((s, f) => s + f.width, 0) / BAYS;
    const arches = LEVELS.map(() => new Batch());
    const columns = LEVELS.map(() => new Batch());
    const cornices = new Batch();
    const atticWin = new Batch();
    const atticPlain = new Batch();
    const pilasters = new Batch();
    const masts = new Batch();
    frames.forEach((f, i) => {
      const kept = outerKept(i);
      const sx = f.width / W0;
      for (let L = 0; L < Math.min(kept, 3); L++) {
        arches[L].add(frameMatrix(f, LEVEL_BASE[L], sx), tone());
        cornices.add(frameMatrix(f, LEVEL_BASE[L] + LEVELS[L] - 0.9, sx * 1.04), tone(0.06));
        columns[L].add(frameMatrix(f, LEVEL_BASE[L], 1, f.p0, OUTER_DEPTH / 2 + 0.3), tone(0.06));
      }
      if (kept >= 4) {
        (i % 2 ? atticPlain : atticWin).add(frameMatrix(f, ARCADE_TOP, sx), tone());
        pilasters.add(frameMatrix(f, ARCADE_TOP, 1, f.p0, OUTER_DEPTH / 2 + 0.2), tone(0.06));
        cornices.add(frameMatrix(f, ARCADE_TOP + ATTIC - 1.2, sx * 1.04), tone(0.06));
        if (!ruined) masts.add(frameMatrix(f, ARCADE_TOP + ATTIC, 1, f.p0, OUTER_DEPTH / 2 + 0.2), tone(0.04));
      }
    });
    const parts = [
      ...arches.map((b, L) => b.mesh(archBayGeometry(W0, LEVELS[L], OUTER_DEPTH), stone)),
      ...columns.map((b, L) => {
        const h = LEVELS[L] - 0.9;
        return b.mesh(cylinder(0.5, 0.58, h, 14).translate(0, h / 2, 0), stone);
      }),
      cornices.mesh(box(W0, 0.9, OUTER_DEPTH + 1.3).translate(0, 0.45, 0), stone),
      atticWin.mesh(atticGeometry(W0, ATTIC, OUTER_DEPTH, true), stone),
      atticPlain.mesh(atticGeometry(W0, ATTIC, OUTER_DEPTH, false), stone),
      pilasters.mesh(box(1.0, ATTIC - 1.2, 0.45).translate(0, (ATTIC - 1.2) / 2, 0), stone),
      masts.mesh(cylinder(0.22, 0.28, 7, 8).translate(0, 3.5, 0), stone),
    ];
    parts.forEach((p) => p && group.add(p));
  }

  // Inner ring: plain arcades that support the top of the seating.
  {
    const frames = bayFrames(INNER_D, angles);
    const W0 = frames.reduce((s, f) => s + f.width, 0) / BAYS;
    LEVELS.forEach((h, L) => {
      const b = new Batch();
      frames.forEach((f) => b.add(frameMatrix(f, LEVEL_BASE[L], f.width / W0), tone()));
      group.add(b.mesh(archBayGeometry(W0, h, INNER_DEPTH), stone));
    });
  }

  // Radial walls between the rings, and the vaulted floors they carry.
  {
    const walls = new Batch();
    for (let i = 0; i < BAYS; i++) {
      const kept = Math.min(3, outerKept(i), outerKept((i + BAYS - 1) % BAYS));
      if (!kept) continue;
      const h = LEVEL_BASE[kept - 1] + LEVELS[kept - 1];
      const pi = ellipsePoint(INNER_D + INNER_DEPTH / 2, angles[i]);
      const po = ellipsePoint(OUTER_D - OUTER_DEPTH / 2, angles[i]);
      const radial = po.clone().sub(pi);
      const len = radial.length();
      radial.normalize();
      const x = new THREE.Vector3().crossVectors(UP, radial);
      const m = new THREE.Matrix4().makeBasis(x, UP.clone().multiplyScalar(h), radial.multiplyScalar(len));
      m.setPosition(pi.clone().add(po).multiplyScalar(0.5));
      walls.add(m, tone());
    }
    const unit = scaleUV(new THREE.BoxGeometry(1.2, 1, 1), 5.5, 22).translate(0, 0.5, 0);
    group.add(walls.mesh(unit, stone));

    const d0 = INNER_D + INNER_DEPTH / 2 - 0.1;
    const d1 = OUTER_D - OUTER_DEPTH / 2 + 0.1;
    LEVELS.forEach((h, L) => {
      const y = LEVEL_BASE[L] + h;
      const profile = [[d0, y - 0.8], [d0, y], [d1, y], [d1, y - 0.8], [d0, y - 0.8]];
      group.add(mesh(profileRing(profile, (t) => outerKept(bayAt(t)) <= L), slabMat));
    });
  }

  // Seating bowl (cavea): podium wall, then stepped tiers up to the inner ring.
  {
    const pit = ruined ? -6 : 0;
    const profile = [[0, pit], [0, 4], [3.2, 4]];
    const STEPS = 34;
    const dStart = 3.2;
    const dEnd = INNER_D - INNER_DEPTH / 2;
    for (let s = 0; s < STEPS; s++) {
      const d = dStart + ((dEnd - dStart) * s) / STEPS;
      const dn = dStart + ((dEnd - dStart) * (s + 1)) / STEPS;
      const y = 4 + ((ARCADE_TOP - 4) * (s + 1)) / STEPS;
      profile.push([d, y], [dn, y]);
    }
    group.add(mesh(profileRing(profile), caveaMat));
  }

  // Arena floor, or the exposed hypogeum in the "today" view.
  if (!ruined) {
    group.add(mesh(ellipseShapeGeometry(A, B, 0.02), sandMat));
  } else {
    group.add(mesh(ellipseShapeGeometry(A, B, -5.98), pitMat));
    const walls = [];
    for (let z = -B + 2.5; z <= B - 2.5; z += 3.4) {
      const half = A * Math.sqrt(1 - (z / B) ** 2) - 1.5;
      walls.push(box(2 * half, 6, 0.7).translate(0, -3, z));
    }
    for (let x = -A + 6; x <= A - 6; x += 7) {
      const half = B * Math.sqrt(1 - (x / A) ** 2) - 1.5;
      walls.push(box(0.7, 6, 2 * half).translate(x, -3, 0));
    }
    group.add(mesh(mergeGeometries(walls), brickMat));
    walls.forEach((g) => g.dispose());
    // Reconstructed stage platform over the east end.
    const tMax = Math.acos(22 / A);
    const s = new THREE.Shape();
    for (let k = 0; k <= 48; k++) {
      const t = -tMax + (2 * tMax * k) / 48;
      const p = [A * Math.cos(t), B * Math.sin(t)];
      k ? s.lineTo(...p) : s.moveTo(...p);
    }
    s.closePath();
    const platform = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
    group.add(mesh(platform, sandMat));
  }

  // Paving around the building and the surrounding ground (open over the arena).
  group.add(mesh(profileRing([[INNER_D - 1, 0.03], [OUTER_D + 14, 0.03]]), pavingMat));
  const ground = new THREE.Shape();
  const G = 6000;
  ground.moveTo(-G, -G);
  ground.lineTo(G, -G);
  ground.lineTo(G, G);
  ground.lineTo(-G, G);
  ground.lineTo(-G, -G);
  const hole = new THREE.Path();
  hole.absellipse(0, 0, A, B, 0, Math.PI * 2, true, 0);
  ground.holes.push(hole);
  const groundMesh = mesh(new THREE.ShapeGeometry(ground, 96).rotateX(-Math.PI / 2), groundMat);
  groundMesh.castShadow = false;
  group.add(groundMesh);

  return group;
}

export function disposeGroup(group) {
  const materials = new Set();
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) materials.add(o.material);
    if (o.isInstancedMesh) o.dispose();
  });
  materials.forEach((m) => m.dispose());
}
