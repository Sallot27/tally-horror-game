import * as THREE from 'three';
import * as TX from './textures';
import { inkMaterial } from './shared';

// ---------------------------------------------------------------------------------
// Map: 1 cell = 1m.  # wall   , room floor (wood)   . hall floor   s stairwell
// A,B,C,X doors.  Room A = bedroom (start), C = sealed room, B = study, X = exit.
// ---------------------------------------------------------------------------------
const rep = (c: string, n: number) => c.repeat(n);
export const MAP: string[] = (() => {
  const r: string[] = [rep('#', 25)];
  for (let i = 0; i < 6; i++) r.push('#' + rep(',', 6) + '#' + rep(',', 5) + '#' + rep(',', 7) + rep('#', 4));
  r.push('####A#####C######B#######');
  for (let i = 0; i < 2; i++) r.push('#' + rep('.', 22) + '##');
  for (let i = 0; i < 3; i++) r.push('#..' + rep('#', 18) + '..##');
  for (let i = 0; i < 4; i++) r.push(rep('#', 21) + '..##');
  r.push(rep('#', 21) + 'X###');
  for (let i = 0; i < 3; i++) r.push(rep('#', 20) + 'sss##');
  r.push(rep('#', 25));
  return r;
})();
export const cellAt = (x: number, z: number) => { const r = MAP[z]; if (!r || x < 0 || x >= r.length) return '#'; return r[x]; };
export const isWall = (x: number, z: number) => cellAt(x, z) === '#';
const wallH = (c: string) => (c === 's' ? 8 : 3);

export type Box2 = [number, number, number, number]; // minX,minZ,maxX,maxZ

export interface TexBank { wall: TX.TexSet; conc: TX.TexSet; hall: TX.TexSet; wood: TX.TexSet; ceil: TX.TexSet; door: TX.TexSet; metal: TX.TexSet; fab: TX.TexSet; }

class GB {
  p: number[] = []; n: number[] = []; uv: number[] = []; i: number[] = [];
  quad(v: number[][], nrm: number[], uvs: number[][]) {
    const b = this.p.length / 3;
    for (let k = 0; k < 4; k++) { this.p.push(...v[k]); this.n.push(...nrm); this.uv.push(...uvs[k]); }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export class Door {
  pivot = new THREE.Group(); panel: THREE.Mesh;
  open = 0; target = 0; jolt = 0; moving = false; locked = false;
  constructor(scene: THREE.Object3D, public x: number, public z: number, public swing: number, mat: THREE.Material, knobMat: THREE.Material, public ox = 0) {
    this.pivot.position.set(x + 0.02, 0, z + 0.5);
    this.panel = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.15, 0.05), mat);
    this.panel.position.set(0.48, 1.075, 0);
    this.panel.castShadow = this.panel.receiveShadow = true;
    this.pivot.add(this.panel);
    for (const s of [-1, 1]) {
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), knobMat);
      k.position.set(0.38, -0.12, s * 0.05); k.castShadow = true; this.panel.add(k);
    }
    scene.add(this.pivot);
  }
  update(dt: number) {
    const prev = this.open;
    this.open += (this.target - this.open) * Math.min(1, dt * 1.8);
    this.jolt *= Math.pow(0.002, dt);
    this.pivot.rotation.y = this.swing * this.open * 1.7 + Math.sin(performance.now() * 0.06) * this.jolt;
    this.moving = Math.abs(this.open - prev) > 1e-4 || this.jolt > 0.001;
  }
  get blocking() { return this.open < 0.45; }
  get collider(): Box2 { return [this.x + this.ox, this.z + 0.3, this.x + this.ox + 1, this.z + 0.7]; }
  get center() { return new THREE.Vector3(this.x + this.ox + 0.5, 1.2, this.z + 0.5); }
}

export interface HallLight { light: THREE.SpotLight; tubeMat: THREE.MeshStandardMaterial; level: number; target: number; broken: boolean; flick: number; pos: THREE.Vector3; buzz?: GainNode; }

export function makeFigure() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x47403a, roughness: 0.45 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x1c1a17, roughness: 0.95, side: THREE.DoubleSide });
  const hair = new THREE.MeshStandardMaterial({ color: 0x070606, roughness: 0.7, side: THREE.DoubleSide });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.set(rx, 0, rz); me.scale.set(sx, sy, sz);
    me.castShadow = true; g.add(me); return me;
  };
  add(new THREE.CapsuleGeometry(0.055, 0.8, 4, 8), skin, -0.09, 0.45, 0);
  add(new THREE.CapsuleGeometry(0.055, 0.8, 4, 8), skin, 0.09, 0.45, 0.02);
  add(new THREE.CylinderGeometry(0.15, 0.27, 1.0, 14, 1, true), cloth, 0, 1.0, 0);
  add(new THREE.CapsuleGeometry(0.14, 0.42, 4, 10), cloth, 0, 1.38, 0, 0.12, 0, 1, 1, 0.62);
  add(new THREE.CapsuleGeometry(0.032, 0.78, 4, 6), skin, -0.22, 1.05, 0.03, 0.05, 0.06);
  add(new THREE.CapsuleGeometry(0.032, 0.78, 4, 6), skin, 0.22, 1.02, 0.05, -0.08, -0.05);
  add(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 8), skin, 0, 1.68, 0.03, 0.3);
  const head = add(new THREE.SphereGeometry(0.105, 16, 12), skin, 0.03, 1.8, 0.07, 0.25, 0.38, 0.9, 1.2, 1);
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.55, 12, 1, true, -Math.PI * 0.95, Math.PI * 1.9), hair);
  h.position.set(0, -0.18, -0.01); h.rotation.y = Math.PI; head.add(h);
  g.userData.head = head;
  return g;
}

export interface RunCfg { code: number[]; pageSpots: number[]; }


export const PAGES: string[][] = [
  ['Mom said the building is hungry,', 'but polite. It only takes', 'what nobody is counting.', '', 'So I count.'],
  ['I count the stairs. I count', 'the doors. I count you while', 'you sleep, E.', '', 'One. Always one.'],
  ['The man in 4C stopped counting', 'his days. Now 4C has no door.', 'Nobody remembers him but me.'],
  ['If something is wrong,', 'go back down.', 'Never argue with the building.', 'It is older than arguing.'],
  ['It looks like whoever', 'looks at it the longest.', '', 'Lately it looks like me.'],
  ['I can keep the floors still', 'if I never stop counting.', '', 'I am so tired, E.'],
  ['When you reach the top,', 'don\'t leave me counting.', 'Say my number.', 'Say ten.'],
];

export function makeMaterials(T: TexBank) {
  const std = (s: TX.TexSet, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, roughness: 1, metalness: 0, ...o });
  const cloneSet = (s: TX.TexSet, rx: number, ry: number): TX.TexSet => {
    const c = (t: THREE.Texture) => { const n = t.clone(); n.repeat.set(rx, ry); n.needsUpdate = true; return n; };
    return { map: c(s.map), normalMap: c(s.normalMap), roughnessMap: c(s.roughnessMap) };
  };
  const M = {
    std,
    wall: std(T.wall, { normalScale: new THREE.Vector2(1.2, 1.2) }),
    conc: std(T.conc),
    hall: std(T.hall, { normalScale: new THREE.Vector2(0.8, 0.8) }),
    wood: std(T.wood),
    ceil: std(T.ceil),
    door: std(T.door),
    metal: std(T.metal, { metalness: 0.35 }),
    fab: std(T.fab),
    furn: std(cloneSet(T.wood, 0.6, 0.6), { color: 0x9a8878 }),
    darkFurn: std(cloneSet(T.wood, 0.5, 0.5), { color: 0x5a4a40 }),
    brass: new THREE.MeshStandardMaterial({ color: 0x8a7040, metalness: 0.85, roughness: 0.42 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x1a1918, roughness: 0.55 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xa8b4b0, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.45 }),
    cardboard: new THREE.MeshStandardMaterial({ color: 0x6e5a40, roughness: 0.95 }),
  };
  return M;
}
export type Mats = ReturnType<typeof makeMaterials>;

export interface ShellCfg { wall: (c: string) => THREE.Material; floor: (c: string) => THREE.Material; floorTile: (c: string) => number; height: (c: string) => number; ceil: (c: string) => 'sky' | 'ceil'; floorY?: (c: string) => number; noFloor?: (c: string) => boolean; }
export function buildShell(scene: THREE.Object3D, map: string[], M: Mats, occluders: THREE.Object3D[], cfg: ShellCfg) {
  const at = (x: number, z: number) => { const r = map[z]; if (!r || x < 0 || x >= r.length) return '#'; return r[x]; };
  const geos = new Map<THREE.Material, GB>(); const floors = new Map<THREE.Material, GB>();
  const gb = (m: Map<THREE.Material, GB>, mat: THREE.Material) => { if (!m.has(mat)) m.set(mat, new GB()); return m.get(mat) as GB; };
  const gCeil = new GB(), gSky = new GB();
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let z = 0; z < map.length; z++) for (let x = 0; x < map[z].length; x++) {
    const c = at(x, z); if (c === '#') continue;
    const H = cfg.height(c), base = cfg.floorY ? cfg.floorY(c) : 0;
    const g = gb(geos, cfg.wall(c));
    for (const [dx, dz] of dirs) {
      const nc = at(x + dx, z + dz);
      let y0 = -99, y1 = -99;
      if (nc === '#') { y0 = base; y1 = H; } else if (cfg.height(nc) < H) { y0 = cfg.height(nc); y1 = H; }
      if (y0 === -99) continue;
      const nx = -dx, nz = -dz, rx = nz, rz = -nx;
      const cx = x + 0.5 + dx * 0.5, cz = z + 0.5 + dz * 0.5;
      const p0 = [cx - rx * 0.5, y0, cz - rz * 0.5], p1 = [cx + rx * 0.5, y0, cz + rz * 0.5];
      const p2 = [cx + rx * 0.5, y1, cz + rz * 0.5], p3 = [cx - rx * 0.5, y1, cz - rz * 0.5];
      const u = (q: number[]) => (q[0] * rx + q[2] * rz) / 3;
      g.quad([p0, p1, p2, p3], [nx, 0, nz], [[u(p0), y0 / 3], [u(p1), y0 / 3], [u(p2), y1 / 3], [u(p3), y1 / 3]]);
    }
    if (!(cfg.noFloor && cfg.noFloor(c))) {
      const fg = gb(floors, cfg.floor(c)), ts = cfg.floorTile(c);
      fg.quad([[x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z], [x, 0, z]], [0, 1, 0],
        [[x / ts, -(z + 1) / ts], [(x + 1) / ts, -(z + 1) / ts], [(x + 1) / ts, -z / ts], [x / ts, -z / ts]]);
    }
    const cg = cfg.ceil(c) === 'sky' ? gSky : gCeil;
    cg.quad([[x, H, z], [x + 1, H, z], [x + 1, H, z + 1], [x, H, z + 1]], [0, -1, 0],
      [[x / 3, z / 3], [(x + 1) / 3, z / 3], [(x + 1) / 3, (z + 1) / 3], [x / 3, (z + 1) / 3]]);
  }
  const mk = (g: GB, m: THREE.Material, cast = true) => {
    if (!g.p.length) return null;
    const me = new THREE.Mesh(g.geo(), m); me.receiveShadow = true; me.castShadow = cast; scene.add(me); occluders.push(me); return me;
  };
  const meshes: Record<string, THREE.Mesh | null> = {};
  for (const [m, g] of geos) meshes['w' + (m as any).uuid] = mk(g, m);
  for (const [m, g] of floors) mk(g, m, false);
  mk(gCeil, M.ceil);
  const skyMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd8b0, emissiveIntensity: 0 });
  mk(gSky, skyMat, false);
  return { skyMat };
}

export function makeKit(scene: THREE.Object3D, M: Mats, ox: number, colliders: Box2[], occluders: THREE.Object3D[]) {
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, collide = true, ry = 0, parent: THREE.Object3D = scene) => {
    const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m as any);
    me.position.set(x, y + h / 2, z); me.rotation.y = ry; me.castShadow = me.receiveShadow = true; parent.add(me);
    if (collide) { const sw = Math.abs(Math.sin(ry)) > 0.7; const hw = (sw ? d : w) / 2, hd = (sw ? w : d) / 2; colliders.push([x + ox - hw, z - hd, x + ox + hw, z + hd]); occluders.push(me); }
    return me;
  };
  const cyl = (rt: number, rb: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 16, parent: THREE.Object3D = scene) => {
    const me = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); me.position.set(x, y + h / 2, z); me.castShadow = me.receiveShadow = true; parent.add(me); return me;
  };
  const decal = (w: number, h: number, mat: THREE.Material, pos: THREE.Vector3, ry: number, parent: THREE.Object3D = scene) => {
    const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); me.position.copy(pos); me.rotation.y = ry; parent.add(me); return me;
  };
  const note = (lines: string[], seed: number, x: number, y: number, z: number, rz: number, parent: THREE.Object3D = scene) => {
    const m = new THREE.MeshStandardMaterial({ map: TX.noteTexture(lines, seed), roughness: 0.9, side: THREE.DoubleSide });
    const me = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), m);
    me.position.set(x, y, z); me.rotation.set(-Math.PI / 2, 0, rz); me.receiveShadow = true; parent.add(me);
    me.userData.inspectRot = new THREE.Euler(0, 0, 0); me.userData.kind = 'note';
    return me;
  };
  const page = (idx: number, x: number, y: number, z: number, rz: number, parent: THREE.Object3D = scene) => {
    const m = new THREE.MeshStandardMaterial({ map: TX.pageTex(PAGES[idx], 700 + idx, idx + 1), roughness: 0.9, side: THREE.DoubleSide });
    const me = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.226), m);
    me.position.set(x, y, z); me.rotation.set(-Math.PI / 2, 0, rz); me.receiveShadow = true; parent.add(me);
    me.userData.inspectRot = new THREE.Euler(0, 0, 0); me.userData.kind = 'page'; me.userData.pageIdx = idx;
    return me;
  };
  const battery = (x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.05, 16), new THREE.MeshStandardMaterial({ color: 0x2f3a2a, roughness: 0.4, metalness: 0.3 }));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 10), M.brass); cap.position.y = 0.027;
    g.add(b, cap); g.rotation.z = Math.PI / 2; g.position.set(x, y + 0.0145, z); g.rotation.y = Math.random() * 3;
    g.traverse((o: any) => (o.castShadow = true)); parent.add(g);
    return g;
  };
  return { box, cyl, decal, note, page, battery };
}

export function buildLevel(scene: THREE.Object3D, T: TexBank, run: RunCfg) {
  const colliders: Box2[] = [];
  const occluders: THREE.Object3D[] = [];
  const M = makeMaterials(T); const std = M.std;

  const { skyMat } = buildShell(scene, MAP, M, occluders, {
    wall: (c) => (c === ',' ? M.wall : M.conc), floor: (c) => (c === ',' ? M.wood : M.hall), floorTile: (c) => (c === ',' ? 2 : 4),
    height: wallH, ceil: (c) => (c === 's' ? 'sky' : 'ceil'),
  });

  // lintels over doors
  const doorCells: Record<string, [number, number]> = {};
  for (let z = 0; z < MAP.length; z++) for (let x = 0; x < MAP[z].length; x++) { const c = cellAt(x, z); if ('ABCX'.includes(c)) doorCells[c] = [x, z]; }
  for (const k of Object.keys(doorCells)) {
    const [x, z] = doorCells[k];
    const room = k !== 'X';
    const mats = [M.conc, M.conc, M.conc, M.conc, M.conc, room ? M.wall : M.conc];
    const l = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 1), mats); l.position.set(x + 0.5, 2.6, z + 0.5);
    l.castShadow = l.receiveShadow = true; scene.add(l); occluders.push(l);
    // casing on the corridor face
    const casing = M.darkFurn;
    const fz = z + 1.012;
    for (const [w, h, px, py] of [[0.08, 2.24, x + 0.04, 1.12], [0.08, 2.24, x + 0.96, 1.12], [1, 0.08, x + 0.5, 2.22]] as const) {
      const cm = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.025), casing); cm.position.set(px, py, k === 'X' ? z - 0.012 : fz); cm.castShadow = true; scene.add(cm);
    }
  }
  const knob = M.brass;
  const doors = {
    A: new Door(scene, doorCells.A[0], doorCells.A[1], 1, M.door, knob),
    B: new Door(scene, doorCells.B[0], doorCells.B[1], 1, M.door, knob),
    C: new Door(scene, doorCells.C[0], doorCells.C[1], 1, M.door, knob),
    X: new Door(scene, doorCells.X[0], doorCells.X[1], -1, std(T.door, { color: 0x8a8f90 }), knob),
  };
  for (const d of Object.values(doors)) occluders.push(d.panel);

  const K = makeKit(scene, M, 0, colliders, occluders); const { box, cyl, decal, note, battery } = K;
  const woodMat = M.furn;

  // ================= ROOM A: bedroom =================
  // bed
  box(1.05, 0.32, 2.05, M.darkFurn, 1.62, 0, 2.2);
  box(1.05, 0.95, 0.07, M.darkFurn, 1.62, 0, 1.16, false);
  const mattress = box(0.98, 0.18, 1.95, M.fab, 1.62, 0.32, 2.22, false);
  mattress.rotation.z = 0.015;
  box(0.6, 0.1, 0.34, std(T.fab, { color: 0xc8c0b0 }), 1.62, 0.5, 1.48, false).rotation.y = 0.12;
  const blanket = box(1.02, 0.05, 1.0, std(T.fab, { color: 0x6a7060 }), 1.66, 0.5, 2.7, false); blanket.rotation.set(0.02, 0.05, -0.04);
  // nightstand with drawer (contains the fuse)
  box(0.5, 0.58, 0.44, woodMat, 2.52, 0, 1.28);
  const drawerA = new THREE.Group(); drawerA.position.set(2.52, 0.43, 1.5); scene.add(drawerA);
  const mkDrawer = (g: THREE.Group, w: number) => {
    const front = box(w, 0.13, 0.02, woodMat, 0, -0.065, 0.01, false, 0, g);
    box(w - 0.04, 0.01, 0.36, woodMat, 0, -0.06, -0.18, false, 0, g);
    box(0.01, 0.08, 0.36, woodMat, -w / 2 + 0.02, -0.06, -0.18, false, 0, g);
    box(0.01, 0.08, 0.36, woodMat, w / 2 - 0.02, -0.06, -0.18, false, 0, g);
    box(w - 0.04, 0.08, 0.01, woodMat, 0, -0.06, -0.36, false, 0, g);
    const pull = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), M.brass); pull.position.set(0, 0, 0.03); g.add(pull);
    return front;
  };
  const drawerAFront = mkDrawer(drawerA, 0.44);
  const fuse = new THREE.Group();
  {
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.05, 12), M.glass);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.05, 4), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 1, roughness: 0.3 }));
    const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 12), M.brass); c1.position.y = 0.03;
    const c2 = c1.clone(); c2.position.y = -0.03;
    fuse.add(gl, w, c1, c2);
    fuse.rotation.set(0, 0.4, Math.PI / 2); fuse.position.set(-0.05, -0.038, -0.14);
    fuse.userData.inspectRot = new THREE.Euler(0.3, 0, Math.PI / 2); fuse.userData.kind = 'item';
    drawerA.add(fuse);
  }
  // cassette on pillow
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.014, 0.064), [M.plastic, M.plastic, new THREE.MeshStandardMaterial({ map: TX.cassetteLabel(), roughness: 0.5 }), M.plastic, M.plastic, M.plastic]);
  tape.position.set(1.72, 0.61, 1.52); tape.rotation.y = 0.5; tape.castShadow = true; scene.add(tape);
  tape.userData.inspectRot = new THREE.Euler(Math.PI / 2, 0, 0); tape.userData.kind = 'item';
  // tally scratches above the nightstand
  const tallyMat = new THREE.MeshStandardMaterial({ map: TX.tallyDecal(run.code[0]), transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  decal(0.66, 0.41, tallyMat, new THREE.Vector3(3.2, 1.05, 1.006), 0);
  // dresser + note + battery
  box(0.5, 0.9, 1.2, woodMat, 6.73, 0, 2.6);
  for (let i = 0; i < 3; i++) box(0.02, 0.22, 1.1, woodMat, 6.47, 0.1 + i * 0.27, 2.6, false);
  const noteA = note(['E —', '', 'If you found this, you came', 'back for me. Don\'t open the', 'room beside mine. Don\'t look in.', '', 'The way out remembers', 'three shapes.', 'The circle I made by my bed.', 'The triangle on the tape.', 'The square it can\'t see.', '', '               — M.'], 101, 6.7, 0.905, 2.35, 0.25);
  const batt1 = battery(6.62, 0.9, 2.95);
  // wardrobe, chair, window
  box(0.62, 2.0, 1.0, M.darkFurn, 1.32, 0, 6.4);
  const chairA = new THREE.Group(); chairA.position.set(4.6, 0, 3.4); chairA.rotation.set(0, 0.8, Math.PI / 2 - 0.12); chairA.position.y = 0.22; scene.add(chairA);
  box(0.42, 0.04, 0.42, woodMat, 0, 0.42, 0, false, 0, chairA);
  for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box(0.035, 0.42, 0.035, woodMat, lx, 0, lz, false, 0, chairA);
  box(0.42, 0.45, 0.03, woodMat, 0, 0.46, -0.2, false, 0, chairA);
  colliders.push([4.3, 3.1, 4.95, 3.75]);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: TX.windowTex(false), emissiveIntensity: 0.55, roughness: 0.3 });
  decal(1.15, 1.2, winMat, new THREE.Vector3(1.004, 1.65, 5.0), Math.PI / 2);
  for (const [y, r] of [[1.4, 0.25], [1.95, -0.3]]) { const b = box(0.03, 0.12, 1.35, M.darkFurn, 1.03, y, 5.0, false); b.rotation.x = r; }

  // ================= ROOM C: sealed room =================
  const tallyC = new THREE.MeshStandardMaterial({ map: TX.tallyWall(5), transparent: true, roughness: 0.9, depthWrite: false });
  decal(4.7, 2.5, tallyC, new THREE.Vector3(10.5, 1.45, 1.006), 0);
  decal(5.6, 2.5, new THREE.MeshStandardMaterial({ map: TX.tallyWall(6, 1200, 540), transparent: true, roughness: 0.9, depthWrite: false }), new THREE.Vector3(8.006, 1.45, 4), Math.PI / 2);
  decal(5.6, 2.5, new THREE.MeshStandardMaterial({ map: TX.tallyWall(7, 1200, 540), transparent: true, roughness: 0.9, depthWrite: false }), new THREE.Vector3(12.994, 1.45, 4), -Math.PI / 2);
  const chairC = new THREE.Group(); chairC.position.set(10.5, 0, 2.7); scene.add(chairC);
  box(0.44, 0.04, 0.44, woodMat, 0, 0.44, 0, false, 0, chairC);
  for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) box(0.035, 0.44, 0.035, woodMat, lx, 0, lz, false, 0, chairC);
  box(0.44, 0.5, 0.03, woodMat, 0, 0.48, 0.2, false, 0, chairC);
  const bulbC = new THREE.PointLight(0xff9a62, 0, 5, 2); bulbC.position.set(10.5, 2.25, 3.7); scene.add(bulbC);
  const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffb070, emissiveIntensity: 0 }));
  bulbMesh.position.copy(bulbC.position); scene.add(bulbMesh);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.75, 4), M.plastic); cord.position.set(10.5, 2.63, 3.7); scene.add(cord);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 32, 20), new THREE.MeshStandardMaterial({ map: TX.eyeTex(), emissive: 0xffffff, emissiveMap: TX.eyeTex(), emissiveIntensity: 0.22, roughness: 0.25 }));
  eye.visible = false; scene.add(eye);
  // keyhole plate on the corridor face of door C
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.012), M.brass);
  plate.position.set(0.38, -0.2, 0.031); doors.C.panel.add(plate);
  const holeM = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.03), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  holeM.position.set(0, -0.025, 0.0065); plate.add(holeM);

  // ================= ROOM B: study =================
  box(1.6, 0.05, 0.75, woodMat, 17.2, 0.71, 1.38, false);
  for (const [lx, lz] of [[16.45, 1.05], [16.45, 1.7]]) box(0.05, 0.71, 0.05, woodMat, lx, 0, lz, false);
  box(0.46, 0.71, 0.72, woodMat, 17.76, 0, 1.38, false);
  colliders.push([16.4, 1.0, 18.0, 1.76]);
  const drawerB = new THREE.Group(); drawerB.position.set(17.76, 0.62, 1.75); scene.add(drawerB);
  const drawerBFront = mkDrawer(drawerB, 0.42);
  const uvBulb = new THREE.Group();
  {
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), new THREE.MeshStandardMaterial({ color: 0x4a2a8a, roughness: 0.1, emissive: 0x3a1a7a, emissiveIntensity: 0.25, transparent: true, opacity: 0.85 }));
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 12), M.brass); base.position.y = -0.03;
    uvBulb.add(gl, base); uvBulb.position.set(0.06, -0.03, -0.16); uvBulb.rotation.z = 1.3;
    uvBulb.userData.inspectRot = new THREE.Euler(0, 0, 0); uvBulb.userData.kind = 'item';
    drawerB.add(uvBulb);
  }
  // cassette deck
  const deck = new THREE.Group(); deck.position.set(16.85, 0.76, 1.3); deck.rotation.y = 0.08; scene.add(deck);
  box(0.32, 0.09, 0.2, M.plastic, 0, 0, 0, false, 0, deck);
  box(0.12, 0.05, 0.005, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.1 }), -0.06, 0.02, 0.101, false, 0, deck);
  for (let i = 0; i < 5; i++) box(0.022, 0.012, 0.03, new THREE.MeshStandardMaterial({ color: 0x777066, metalness: 0.6, roughness: 0.4 }), 0.03 + i * 0.026, 0.09, 0.05, false, 0, deck);
  const deckTape = tape.clone(); deckTape.visible = false; deckTape.position.set(-0.06, 0.045, 0.09); deckTape.rotation.set(Math.PI / 2, 0, 0); deckTape.scale.setScalar(0.9); deck.add(deckTape);
  const deckLed = new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 4), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff3020, emissiveIntensity: 0 }));
  deckLed.position.set(0.13, 0.065, 0.102); deck.add(deckLed);
  // lamp
  cyl(0.07, 0.08, 0.02, M.brass, 16.5, 0.76, 1.22);
  cyl(0.008, 0.008, 0.36, M.brass, 16.5, 0.78, 1.22);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.15, 0.16, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x5a3a28, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffa060, emissiveIntensity: 0 }));
  shade.position.set(16.5, 1.16, 1.22); shade.castShadow = true; scene.add(shade);
  const lampB = new THREE.PointLight(0xffc68a, 0, 5, 2); lampB.position.set(16.5, 1.1, 1.3); scene.add(lampB);
  const noteB = note(['Day 41.', '', 'Feed the box in the corner', 'and the hall lights come back.', 'When they do, don\'t stare at', 'the end of the hall.', '', 'The violet bulb shows what', 'I wrote while it was watching.', 'Find the square.', '', '                — M.'], 202, 17.35, 0.761, 1.5, -0.2);
  // chair
  const chairB = new THREE.Group(); chairB.position.set(17.2, 0, 2.25); chairB.rotation.y = 0.5; scene.add(chairB);
  box(0.44, 0.04, 0.44, woodMat, 0, 0.44, 0, false, 0, chairB);
  for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) box(0.035, 0.44, 0.035, woodMat, lx, 0, lz, false, 0, chairB);
  box(0.44, 0.5, 0.03, woodMat, 0, 0.48, 0.2, false, 0, chairB);
  colliders.push([16.9, 1.95, 17.5, 2.55]);
  // bookshelf + radio
  const shelf = new THREE.Group(); shelf.position.set(20.77, 0, 3.7); scene.add(shelf);
  box(0.45, 1.9, 0.03, M.darkFurn, 0, 0, -0.7, false, 0, shelf);
  box(0.45, 1.9, 0.03, M.darkFurn, 0, 0, 0.7, false, 0, shelf);
  box(0.03, 1.9, 1.4, M.darkFurn, 0.2, 0, 0, false, 0, shelf);
  for (const y of [0.02, 0.36, 1.0, 1.6, 1.88]) box(0.43, 0.025, 1.38, M.darkFurn, 0, y, 0, false, 0, shelf);
  colliders.push([20.5, 3.0, 21, 4.4]);
  {
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    const books = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), 60);
    const R = TX.rng(41); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    let k = 0;
    for (const sy of [0.385, 1.025, 1.625]) {
      let z = 3.05;
      while (z < 4.3 && k < 60) {
        const w = 0.025 + R() * 0.035, h = 0.18 + R() * 0.12, d = 0.15 + R() * 0.08;
        const lean = R() < 0.1 ? 0.25 : 0;
        q.setFromEuler(new THREE.Euler(lean, 0, 0));
        m4.compose(new THREE.Vector3(20.74 + (R() - 0.5) * 0.04, sy, z + w / 2), q, new THREE.Vector3(d, h, w));
        books.setMatrixAt(k, m4);
        col.setHSL(0.02 + R() * 0.12, 0.25 + R() * 0.2, 0.12 + R() * 0.12); books.setColorAt(k, col);
        k++; z += w + 0.004 + (R() < 0.08 ? 0.12 : 0);
      }
    }
    books.count = k; books.castShadow = books.receiveShadow = true; scene.add(books);
  }
  const radio = new THREE.Group(); radio.position.set(20.72, 1.025, 4.05); radio.rotation.y = -Math.PI / 2; scene.add(radio);
  box(0.3, 0.18, 0.12, std(T.wood, { color: 0x6a4a30 }), 0, 0, 0, false, 0, radio);
  box(0.16, 0.12, 0.005, new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 1 }), -0.05, 0.03, 0.061, false, 0, radio);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.015, 14), M.brass); dial.rotation.x = Math.PI / 2; dial.position.set(0.09, 0.09, 0.065); radio.add(dial);
  const batt3 = battery(20.75, 0.38, 3.35);
  // cardboard boxes
  box(0.5, 0.4, 0.45, M.cardboard, 14.5, 0, 6.3, true, 0.1);
  box(0.42, 0.32, 0.4, M.cardboard, 14.55, 0.4, 6.28, false, -0.2);
  box(0.5, 0.36, 0.5, M.cardboard, 15.1, 0, 6.45, true, 0.3);

  // ================= HALLWAY =================
  box(0.9, 1.1, 0.42, M.metal, 7.5, 0, 8.22);
  const batt2 = battery(7.35, 1.1, 8.2);
  const pipeMat = M.metal;
  { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 22, 10), pipeMat); p.rotation.z = Math.PI / 2; p.position.set(12, 2.75, 8.14); p.castShadow = true; scene.add(p); }
  { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 8, 10), pipeMat); p.rotation.x = Math.PI / 2; p.position.set(22.86, 2.8, 13); p.castShadow = true; scene.add(p); }
  // radiator
  for (let i = 0; i < 9; i++) box(0.05, 0.6, 0.12, M.metal, 14.2 + i * 0.08, 0.12, 9.9, false);
  colliders.push([14.1, 9.8, 14.95, 10]);
  // bend junk
  box(0.6, 0.5, 0.5, M.cardboard, 22.6, 0, 15.6, true, 0.2);
  box(0.9, 0.08, 0.5, M.darkFurn, 21.5, 0, 12.1, false, 0.9);
  // wet patch (glossy)
  const wet = new THREE.Mesh(new THREE.CircleGeometry(0.75, 32), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.55, depthWrite: false }));
  wet.rotation.x = -Math.PI / 2; wet.position.set(13, 0.003, 9); wet.scale.set(1.4, 0.8, 1); wet.receiveShadow = true; scene.add(wet);

  // fuse box (south wall of alcove)
  const fuseBox = new THREE.Group(); fuseBox.position.set(2, 1.45, 12.93); scene.add(fuseBox);
  box(0.4, 0.5, 0.14, M.metal, 0, -0.25, 0, false, 0, fuseBox);
  const lidPivot = new THREE.Group(); lidPivot.position.set(0.2, 0, -0.115); fuseBox.add(lidPivot);
  const lid = box(0.4, 0.5, 0.015, M.metal, -0.2, -0.25, 0, false, 0, lidPivot);
  const socket = box(0.12, 0.08, 0.02, new THREE.MeshStandardMaterial({ color: 0x1b1814, roughness: 0.8 }), 0.0, 0.02, -0.078, false, 0, fuseBox);
  const fuseSlot = fuse.clone(); fuseSlot.position.set(0.0, 0.06, -0.094); fuseSlot.rotation.set(0, 0, Math.PI / 2); fuseSlot.visible = false; fuseBox.add(fuseSlot);
  box(0.3, 0.005, 0.01, new THREE.MeshStandardMaterial({ color: 0xc8b890, roughness: 0.9 }), 0, -0.12, -0.075, false, 0, fuseBox);
  const leverPivot = new THREE.Group(); leverPivot.position.set(-0.24, 0, -0.03); fuseBox.add(leverPivot);
  box(0.04, 0.12, 0.06, M.metal, 0, -0.06, 0.02, false, 0, leverPivot);
  const leverArm = new THREE.Group(); leverArm.position.set(-0.03, 0, 0); leverPivot.add(leverArm);
  const lever = box(0.025, 0.2, 0.025, M.metal, 0, 0, 0, false, 0, leverArm);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0x5a1a10, roughness: 0.6 }));
  grip.rotation.z = Math.PI / 2; grip.position.set(-0.01, 0.2, 0); leverArm.add(grip);
  leverArm.rotation.x = 0.5;

  // maglock LED by door B
  const ledB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.03), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 }));
  ledB.position.set(18.25, 1.3, 8.015); scene.add(ledB);
  const ledBMat = new THREE.MeshStandardMaterial({ color: 0x110000, emissive: 0xff2a1a, emissiveIntensity: 0.8 });
  const ledBDot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), ledBMat); ledBDot.position.set(0, 0.02, 0.016); ledB.add(ledBDot);

  // exit lock (on door X corridor face)
  const lockG = new THREE.Group(); lockG.position.set(0.22, 0.15, -0.045); doors.X.panel.add(lockG);
  const plateMats = [M.brass, M.brass, M.brass, M.brass, M.brass, new THREE.MeshStandardMaterial({ map: TX.lockPlate(), metalness: 0.6, roughness: 0.45 })];
  const lockPlate = box(0.24, 0.22, 0.03, plateMats, 0, -0.11, 0, false, 0, lockG);
  const digitTex = TX.dialDigits();
  const dialMat = new THREE.MeshStandardMaterial({ map: digitTex, metalness: 0.5, roughness: 0.5, emissive: 0x000000 });
  const dials: THREE.Mesh[] = [];
  for (const dx of [0.06, 0, -0.06]) {
    const dg = new THREE.CylinderGeometry(0.03, 0.03, 0.045, 30); dg.rotateZ(Math.PI / 2);
    const d = new THREE.Mesh(dg, dialMat.clone()); d.position.set(dx, -0.005, -0.012); d.castShadow = true;
    lockG.add(d); dials.push(d);
  }
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 8, 20, Math.PI), M.brass); shackle.position.set(0, 0.12, 0); lockG.add(shackle);

  // UV ink
  const inkHall = decal(0.9, 0.9, inkMaterial(TX.inkSquare8(run.code[2])), new THREE.Vector3(21.006, 1.45, 14.6), Math.PI / 2);
  decal(0.9, 0.9, inkMaterial(TX.inkText(['it can\'t see', 'this light'], 33)), new THREE.Vector3(14.006, 1.5, 4.0), Math.PI / 2);
  decal(0.8, 0.8, inkMaterial(TX.inkText(['still', 'counting'], 34)), new THREE.Vector3(9.4, 1.6, 9.994), Math.PI);
  decal(0.7, 0.7, inkMaterial(TX.inkText(['under the', 'tape, E'], 35)), new THREE.Vector3(6.994, 1.5, 4.6), -Math.PI / 2);

  // ================= PAGES (3 of 7 hidden in the apartment, spots vary per run) =================
  const PAGE_SPOTS: [number, number, number, number][] = [
    [2.35, 0.004, 3.45, 0.4], [1.8, 0.004, 5.7, -0.6], [20.72, 1.628, 3.5, 1.2], [1.55, 0.004, 11.4, 0.3],
    [22.4, 0.004, 14.1, -1.0], [15.3, 0.004, 5.4, 0.8], [7.75, 1.104, 8.25, 0.2],
  ];
  const pages = run.pageSpots.map((spot, k) => { const [px, py, pz, r] = PAGE_SPOTS[spot]; return K.page(k, px, py, pz, r); });

  // ================= STAIRWELL =================
  for (let i = 0; i < 6; i++) box(3, 0.18 * (i + 1), 0.3, M.conc, 21.5, 0, 19.25 + i * 0.3, false);
  { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.6, 8), M.metal); r.rotation.x = -0.55; r.position.set(20.15, 1.6, 19.9); scene.add(r); }

  // ================= LIGHTS =================
  scene.add(new THREE.HemisphereLight(0x2c333c, 0x0a0908, 0.05));
  const moonCookie = TX.windowTex(true); moonCookie.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.SpotLight(0x9fb2cc, 16, 9, 0.62, 0.45, 2);
  moon.position.set(1.08, 2.0, 5.0); moon.target.position.set(3.9, 0, 4.4); scene.add(moon, moon.target);
  moon.map = moonCookie; moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.bias = -0.0004; moon.shadow.autoUpdate = false; moon.shadow.needsUpdate = true;

  const tubeGeo = new THREE.CylinderGeometry(0.016, 0.016, 1.1, 8); tubeGeo.rotateZ(Math.PI / 2);
  const hall: HallLight[] = [];
  const fixtures: [number, number, boolean, boolean][] = [[4.5, 9, false, false], [11.5, 9, false, true], [18, 9, false, false], [22, 13, true, false]];
  for (const [x, z, alongZ, broken] of fixtures) {
    const g = new THREE.Group(); g.position.set(x, 2.93, z); if (alongZ) g.rotation.y = Math.PI / 2; scene.add(g);
    box(1.2, 0.06, 0.24, M.metal, 0, 0, 0, false, 0, g);
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xdde6ff, emissiveIntensity: 0 });
    for (const off of [-0.05, 0.05]) { const t = new THREE.Mesh(tubeGeo, tubeMat); t.position.set(0, -0.02, off); g.add(t); }
    const l = new THREE.SpotLight(0xdbe4f0, 0, 9, 1.15, 0.65, 2);
    l.position.set(x, 2.84, z); l.target.position.set(x, 0, z); scene.add(l, l.target);
    l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.0006; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true;
    hall.push({ light: l, tubeMat, level: 0, target: 0, broken, flick: 0, pos: new THREE.Vector3(x, 2.85, z) });
  }
  const stair = new THREE.SpotLight(0xffd2a0, 0, 16, 0.95, 0.8, 1.5);
  stair.position.set(21.5, 7.7, 19.6); stair.target.position.set(21.5, 0, 17.8); scene.add(stair, stair.target);

  // ================= DEBRIS (instanced) =================
  {
    const R = TX.rng(1234);
    const floorCells: [number, number][] = [];
    for (let z = 0; z < MAP.length; z++) for (let x = 0; x < MAP[z].length; x++) { const c = cellAt(x, z); if (c === ',' || c === '.') floorCells.push([x, z]); }
    const rub = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x77705f, roughness: 1 }), 320);
    const pap = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.27), new THREE.MeshStandardMaterial({ map: TX.paperPlain(), roughness: 0.95, side: THREE.DoubleSide }), 46);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    for (let i = 0; i < 320; i++) {
      const [cx, cz] = floorCells[Math.floor(R() * floorCells.length)];
      let x = cx + R(), z = cz + R();
      // bias toward walls
      if (isWall(cx - 1, cz) && R() < 0.6) x = cx + R() * 0.25; else if (isWall(cx + 1, cz) && R() < 0.6) x = cx + 1 - R() * 0.25;
      if (isWall(cx, cz - 1) && R() < 0.6) z = cz + R() * 0.25; else if (isWall(cx, cz + 1) && R() < 0.6) z = cz + 1 - R() * 0.25;
      const s = 0.012 + R() * R() * 0.06;
      e.set(R() * 3, R() * 3, R() * 3); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, s * 0.3, z), q, new THREE.Vector3(s * (1 + R()), s * 0.5, s * (1 + R())));
      rub.setMatrixAt(i, m4); col.setHSL(0.1, 0.08, 0.28 + R() * 0.2); rub.setColorAt(i, col);
    }
    for (let i = 0; i < 46; i++) {
      const [cx, cz] = floorCells[Math.floor(R() * floorCells.length)];
      e.set(-Math.PI / 2 + (R() - 0.5) * 0.15, 0, R() * 6.28); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(cx + 0.15 + R() * 0.7, 0.004 + i * 0.00005, cz + 0.15 + R() * 0.7), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.7 + R() * 0.6));
      pap.setMatrixAt(i, m4); col.setHSL(0.1, 0.15, 0.4 + R() * 0.25); pap.setColorAt(i, col);
    }
    rub.receiveShadow = pap.receiveShadow = true; scene.add(rub, pap);
  }

  return {
    colliders, occluders, doors, M,
    lights: { hall, moon, lampB, bulbC, bulbMesh, stair, shade, skyMat },
    obj: {
      drawerA, drawerAFront, fuse, tape, noteA, batt1, batt2, batt3, noteB, drawerB, drawerBFront, uvBulb,
      deck, deckTape, deckLed, radio, lid, lidPivot, socket, fuseSlot, lever, leverArm, grip, ledBMat,
      lockG, lockPlate, dials, plate, chairC, eye, inkHall, fuseBox, pages,
    },
    spawn: { x: 4.3, z: 4.9, yaw: 0.45 },
  };
}
export type Level = ReturnType<typeof buildLevel>;
