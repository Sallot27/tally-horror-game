import * as THREE from 'three';
import * as TX from './textures';
import { Door, buildShell, makeKit, makeFigure, type Mats, type Box2, type HallLight } from './level';
import type { GameAudio } from './audio';
import { inkMaterial } from './shared';

// =====================================================================================
//  THE LOOP — one apartment floor that repeats. Spot what is wrong: go DOWN. Nothing wrong: go UP.
//  Local coordinates; the whole module sits at world x + OX.
// =====================================================================================
export const OX = 100;
const rep = (c: string, n: number) => c.repeat(n);
export const LMAP: string[] = (() => {
  const r: string[] = [rep('#', 24)];
  for (let i = 0; i < 3; i++) r.push(rep('#', 12) + rep(',', 5) + rep('#', 7));
  r.push('#v..##a###b###P###c#####');
  for (let i = 0; i < 2; i++) r.push('#v' + rep('.', 20) + '##');
  r.push('########d#######e###..##');
  for (let i = 0; i < 3; i++) r.push(rep('#', 20) + '..##');
  for (let i = 0; i < 2; i++) r.push(rep('#', 20) + 'uu##');
  r.push(rep('#', 24));
  return r;
})();
export const loopCell = (lx: number, lz: number) => { const r = LMAP[lz]; if (!r || lx < 0 || lx >= r.length) return '#'; return r[lx]; };
export const START = { x: 3.0, z: 5.9, yaw: -Math.PI / 2 };

export type IASpec = [THREE.Object3D, () => string | null, () => void];
export interface LoopCtx {
  audio: GameAudio;
  camera: THREE.PerspectiveCamera;
  playerPos: THREE.Vector3; // world
  fig: THREE.Group;
  placeFig: (x: number, z: number, ry: number) => void; // world coords
  hideFig: () => void;
  shock: (s?: number) => void;
  lookDot: (p: THREE.Vector3) => { dot: number; dist: number };
  later: (s: number, fn: () => void) => void;
  danger: (v: number) => void;
  forceDark: (s: number) => void;
  meta: () => { name: string; lookBacks: number; resets: number; sessions: number };
  rng: () => number;
  pageAvailable: () => number | null; // next page index for a reward or null
  inspect: (obj: THREE.Object3D) => void;
}
export interface Anomaly { id: string; apply: () => void; revert: () => void; update?: (dt: number, t: number) => void; }
export interface Puzzle { kind: string; ias: IASpec[]; group: THREE.Group; update?: (dt: number, t: number) => void; dispose?: () => void; solved: boolean; }

const W = (lx: number, y: number, lz: number) => new THREE.Vector3(lx + OX, y, lz);

export function buildLoop(root: THREE.Group, M: Mats) {
  root.position.x = OX;
  const colliders: Box2[] = [], occluders: THREE.Object3D[] = [];
  const isStair = (c: string) => c === 'u' || c === 'v';
  const { skyMat } = buildShell(root, LMAP, M, occluders, {
    wall: (c) => (isStair(c) ? M.conc : M.wall),
    floor: (c) => (c === ',' ? M.wood : M.hall), floorTile: (c) => (c === ',' ? 2 : 4),
    height: (c) => (isStair(c) ? 6 : 3), ceil: (c) => (c === 'u' ? 'sky' : 'ceil'),
    floorY: (c) => (c === 'v' ? -3 : 0), noFloor: (c) => c === 'v',
  });
  const K = makeKit(root, M, OX, colliders, occluders);
  const { box, cyl, decal } = K;
  // the corridor wallpaper gets its own material so an anomaly can tint it
  const corridorWall = (M.wall as THREE.MeshStandardMaterial);

  // ---------- doors ----------
  const doorMat = M.door, knob = M.brass;
  const mkDoor = (x: number, z: number, swing: number) => new Door(root, x, z, swing, doorMat, knob, OX);
  const doors = { a: mkDoor(6, 4, 1), b: mkDoor(10, 4, 1), P: mkDoor(14, 4, 1), c: mkDoor(18, 4, 1), d: mkDoor(8, 7, -1), e: mkDoor(16, 7, -1) };
  for (const d of Object.values(doors)) occluders.push(d.panel);
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  for (const [x, z, ry] of [[6, 4.03, 0], [10, 4.03, 0], [18, 4.03, 0], [8, 7.97, Math.PI], [16, 7.97, Math.PI]] as const) decal(1, 2.2, black, new THREE.Vector3(x + 0.5, 1.1, z), ry);
  for (const [x, z, north] of [[6, 4, 1], [10, 4, 1], [14, 4, 1], [18, 4, 1], [8, 7, 0], [16, 7, 0]] as const) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 1), M.wall); l.position.set(x + 0.5, 2.6, z + 0.5); l.castShadow = l.receiveShadow = true; root.add(l); occluders.push(l);
  }
  // number plates + mats
  const plateIds = ['A', 'B', 'C', 'D', 'E', 'F'];
  const plateList: { mesh: THREE.Mesh; letter: string }[] = [];
  const mats: THREE.Mesh[] = [];
  ([[6, 4, 1], [10, 4, 1], [14, 4, 1], [18, 4, 1], [8, 7, 0], [16, 7, 0]] as const).forEach(([x, z, north], i) => {
    const m = new THREE.MeshStandardMaterial({ map: TX.plateTex('?'), metalness: 0.5, roughness: 0.5 });
    const p = decal(0.2, 0.075, m, north ? new THREE.Vector3(x + 1.2, 1.5, 5.006) : new THREE.Vector3(x - 0.2, 1.5, 6.994), north ? 0 : Math.PI);
    plateList.push({ mesh: p, letter: plateIds[i] });
    const mm = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.45), new THREE.MeshStandardMaterial({ map: TX.matTex('WELCOME'), roughness: 1 }));
    mm.rotation.x = -Math.PI / 2; mm.position.set(x + 0.5, 0.006, north ? 5.32 : 6.68); if (!north) mm.rotation.z = Math.PI; mm.receiveShadow = true; root.add(mm); mats.push(mm);
  });
  const setPlates = (floor: number, wrongIdx = -1, wrongText = '', mirrored = false) => {
    plateList.forEach((p, i) => { const t = i === wrongIdx ? wrongText : `${floor}${p.letter}`; const mat = p.mesh.material as THREE.MeshStandardMaterial; mat.map?.dispose(); mat.map = TX.plateTex(t, mirrored); mat.needsUpdate = true; });
  };

  // ---------- landing: mural, notice, signs, stairs ----------
  const muralMat = new THREE.MeshStandardMaterial({ map: TX.muralTex('0', 0, ''), transparent: true, roughness: 0.95, depthWrite: false });
  decal(1.9, 1.0, muralMat, new THREE.Vector3(3, 1.55, 4.006), 0);
  const setMural = (num: string, tallies: number, msg: string) => { muralMat.map?.dispose(); muralMat.map = TX.muralTex(num, tallies, msg); muralMat.needsUpdate = true; };
  decal(0.5, 0.68, new THREE.MeshStandardMaterial({ map: TX.noticeTex('NOTICE TO RESIDENTS', [
    'If anything on this floor is', 'not as it should be,', 'turn around and go DOWN.', '',
    'If nothing is wrong, go UP.', '', 'Lights fail. Sounds lie.', 'Doors knock. Pages are', 'never wrong.', '',
    'The writing on this wall is', 'hers. It changes. Let it.', '', 'If someone is behind you,', 'do not count them.']), roughness: 0.9 }), new THREE.Vector3(3, 1.45, 6.994), Math.PI);
  decal(0.5, 0.19, new THREE.MeshBasicMaterial({ map: TX.signTex('DOWN', '#b07a6a') }), new THREE.Vector3(1.97, 2.55, 5.5), Math.PI / 2);
  const exitMat = new THREE.MeshBasicMaterial({ map: TX.signTex('UP') });
  decal(0.5, 0.19, exitMat, new THREE.Vector3(21, 2.6, 10.95), Math.PI);
  for (let i = 0; i < 5; i++) box(0.25, 0.18, 3, M.conc, 1.88 - i * 0.25, -0.36 - i * 0.18, 5.5, false);
  for (let i = 0; i < 7; i++) box(2, 0.18 * (i + 1), 0.3, M.conc, 21, 0, 11.15 + i * 0.3, false);

  // ---------- corridor dressing (each piece is an anomaly target) ----------
  const portraitMat = new THREE.MeshStandardMaterial({ map: TX.portraitTex('normal'), roughness: 0.8 });
  const portrait = new THREE.Group(); portrait.position.set(12.5, 1.65, 5.03); root.add(portrait);
  box(0.72, 0.92, 0.04, M.darkFurn, 0, -0.46, 0, false, 0, portrait);
  const pFace = decal(0.6, 0.8, portraitMat, new THREE.Vector3(0, 0, 0.021), 0, portrait);
  const paleRect = decal(0.74, 0.94, new THREE.MeshStandardMaterial({ color: 0xa8a280, roughness: 0.9 }), new THREE.Vector3(12.5, 1.65, 5.004), 0); paleRect.visible = false;
  const clock = new THREE.Group(); clock.position.set(12.5, 2.0, 6.96); clock.rotation.y = Math.PI; root.add(clock);
  cyl(0.25, 0.25, 0.05, M.darkFurn, 0, -0.025, 0, 32, clock).rotation.x = Math.PI / 2;
  const cFace = new THREE.Mesh(new THREE.CircleGeometry(0.22, 32), new THREE.MeshStandardMaterial({ map: TX.clockFaceTex(), roughness: 0.6 })); cFace.position.z = 0.03; clock.add(cFace);
  const handMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
  const mkHand = (len: number, w: number) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.004), handMat); m.position.y = len / 2 - 0.02; g.add(m); g.position.z = 0.035; clock.add(g); return g; };
  const hHand = mkHand(0.12, 0.014), mHand = mkHand(0.18, 0.01), sHand = mkHand(0.19, 0.004);
  const posterMat = new THREE.MeshStandardMaterial({ map: TX.posterTex('MARA'), roughness: 0.9 });
  decal(0.42, 0.59, posterMat, new THREE.Vector3(10.6, 1.45, 6.99), Math.PI);
  const drawingMat = new THREE.MeshStandardMaterial({ map: TX.drawingTex(false), roughness: 0.95 });
  decal(0.4, 0.3, drawingMat, new THREE.Vector3(8.5, 1.25, 5.006), 0);
  const ext = new THREE.Group(); ext.position.set(16.6, 0, 5.22); root.add(ext);
  cyl(0.08, 0.08, 0.5, new THREE.MeshStandardMaterial({ color: 0x8a1810, roughness: 0.4, metalness: 0.2 }), 0, 0.3, 0, 16, ext);
  cyl(0.03, 0.03, 0.08, M.metal, 0, 0.8, 0, 8, ext);
  box(0.24, 0.05, 0.05, M.metal, 0, 0.25, 0.0, false, 0, ext);
  const doll = makeFigure(); doll.scale.setScalar(0.32); doll.position.set(16.6, 0, 5.3); doll.rotation.y = 0; doll.visible = false; root.add(doll);
  const radiator = new THREE.Group(); root.add(radiator);
  for (let i = 0; i < 9; i++) box(0.05, 0.6, 0.12, M.metal, 4.6 + i * 0.09, 0.12, 6.88, false, 0, radiator);
  const phone = new THREE.Group(); phone.position.set(6.6, 0, 6.75); root.add(phone);
  box(0.5, 0.75, 0.35, M.darkFurn, 0, 0, 0, false, 0, phone);
  box(0.2, 0.08, 0.16, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.3 }), 0, 0.75, 0, false, 0, phone);
  const handset = new THREE.Group(); handset.position.set(0, 0.84, 0); phone.add(handset);
  box(0.22, 0.04, 0.05, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.3 }), 0, 0, 0, false, 0, handset);
  colliders.push([6.35 + OX, 6.57, 6.85 + OX, 6.93]);
  const plant = new THREE.Group(); plant.position.set(18.6, 0, 6.72); root.add(plant);
  cyl(0.16, 0.12, 0.32, new THREE.MeshStandardMaterial({ color: 0x6a3a22, roughness: 0.9 }), 0, 0, 0, 14, plant);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3a3424, roughness: 0.9 });
  const leaves: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.5, 5), leafMat); l.position.set(Math.cos(i) * 0.06, 0.55, Math.sin(i) * 0.06); l.rotation.set(Math.sin(i * 2) * 0.5, 0, Math.cos(i * 3) * 0.5); plant.add(l); leaves.push(l); }
  colliders.push([18.4 + OX, 6.5, 18.8 + OX, 6.95]);
  const shoeGeo = new THREE.BoxGeometry(0.1, 0.07, 0.26);
  const shoes = new THREE.InstancedMesh(shoeGeo, new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.6 }), 20);
  const setShoes = (pairs: number, turned: boolean) => {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    let k = 0;
    for (let p = 0; p < pairs; p++) for (let s2 = 0; s2 < 2; s2++) { q.setFromEuler(new THREE.Euler(0, turned ? Math.PI : 0.05 * (s2 - 0.5), 0)); m4.compose(new THREE.Vector3(18.1 + (p % 5) * 0.24 + s2 * 0.11, 0.035, 5.3 + Math.floor(p / 5) * 0.32), q, new THREE.Vector3(1, 1, 1)); shoes.setMatrixAt(k++, m4); }
    shoes.count = k; shoes.instanceMatrix.needsUpdate = true;
  };
  setShoes(1, false); shoes.castShadow = true; root.add(shoes);
  const bags = new THREE.Group(); bags.position.set(20.45, 0, 9.5); root.add(bags);
  const bagMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.25, metalness: 0.1 });
  for (const [bx, bz, r] of [[0, 0, 0.3], [0.1, 0.45, 0.25], [-0.05, -0.4, 0.22]] as const) { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), bagMat); b.position.set(bx, r * 0.8, bz); b.scale.y = 0.85; b.castShadow = true; bags.add(b); }
  colliders.push([20 + OX, 8.95, 20.8 + OX, 10.05]);
  { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 18, 10), M.metal); p.rotation.z = Math.PI / 2; p.position.set(13, 2.78, 5.14); p.castShadow = true; root.add(p); }
  // anomaly-only pieces
  const chair = new THREE.Group(); chair.visible = false; root.add(chair);
  box(0.44, 0.04, 0.44, M.furn, 0, 0.44, 0, false, 0, chair);
  for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) box(0.035, 0.44, 0.035, M.furn, lx, 0, lz, false, 0, chair);
  box(0.44, 0.5, 0.03, M.furn, 0, 0.48, -0.2, false, 0, chair);
  const extraDoor = new THREE.Group(); extraDoor.visible = false; root.add(extraDoor);
  box(0.96, 2.15, 0.04, M.door, 14.1, 0, 6.97, false, 0, extraDoor);
  decal(0.2, 0.075, new THREE.MeshStandardMaterial({ map: TX.plateTex('0'), metalness: 0.5, roughness: 0.5 }), new THREE.Vector3(14.1, 1.6, 6.945), Math.PI, extraDoor);
  const fpMat = new THREE.MeshStandardMaterial({ map: TX.footprintTex(), transparent: true, depthWrite: false, roughness: 0.2 });
  const fpFloor = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 2.0), fpMat); fpFloor.rotation.set(-Math.PI / 2, 0, 0.0); fpFloor.position.set(16.6, 0.007, 6.1); fpFloor.visible = false; root.add(fpFloor);
  const fpWall = decal(0.5, 2.0, fpMat, new THREE.Vector3(16.6, 1.1, 5.007), 0); fpWall.visible = false;
  const hands = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.8), new THREE.MeshStandardMaterial({ map: TX.handprintTex(), transparent: true, depthWrite: false, roughness: 0.9 }));
  hands.rotation.x = Math.PI / 2; hands.position.set(12.5, 2.99, 6); hands.visible = false; root.add(hands);

  // ---------- gate before the stairs up ----------
  const gate = new THREE.Group(); gate.position.set(20.02, 0, 10.6); root.add(gate);
  const barMat = new THREE.MeshStandardMaterial({ color: 0x2a2a28, metalness: 0.8, roughness: 0.5 });
  for (let i = 0; i < 13; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.2, 6), barMat); b.position.set(0.08 + i * 0.15, 1.1, 0); b.castShadow = true; gate.add(b); }
  for (const y of [0.15, 2.1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.04, 0.04), barMat); r.position.set(0.98, y, 0); gate.add(r); }
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14), M.metal); chain.position.set(1.85, 1.1, 0.02); gate.add(chain);
  let gateClosed = false;
  const setGate = (closed: boolean) => { gateClosed = closed; gate.rotation.y = closed ? 0 : -1.45; chain.visible = closed; };
  setGate(false);
  occluders.push(gate);

  // ---------- lights ----------
  const tubeGeo = new THREE.CylinderGeometry(0.016, 0.016, 1.1, 8); tubeGeo.rotateZ(Math.PI / 2);
  const lights: HallLight[] = [];
  const fixtures: THREE.Group[] = [];
  for (const [x, z, alongZ] of [[7, 6, false], [13, 6, false], [19, 6, false], [21, 9, true]] as const) {
    const g = new THREE.Group(); g.position.set(x, 2.93, z); if (alongZ) g.rotation.y = Math.PI / 2; root.add(g); fixtures.push(g);
    box(1.2, 0.06, 0.24, M.metal, 0, 0, 0, false, 0, g);
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xdde6ff, emissiveIntensity: 0 });
    for (const off of [-0.05, 0.05]) { const t = new THREE.Mesh(tubeGeo, tubeMat); t.position.set(0, -0.02, off); g.add(t); }
    const l = new THREE.SpotLight(0xdbe4f0, 0, 9, 1.15, 0.65, 2);
    l.position.set(x, 2.84, z); l.target.position.set(x, 0, z); root.add(l, l.target);
    l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.0006; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true;
    lights.push({ light: l, tubeMat, level: 0, target: 1, broken: false, flick: 0, pos: W(x, 2.85, z) });
  }
  const roomLight = new THREE.PointLight(0xffc890, 0, 3.6, 2); roomLight.position.set(14.5, 2.4, 2.4); root.add(roomLight);
  const dawn = new THREE.SpotLight(0xffd2a0, 0, 14, 0.9, 0.8, 1.5); dawn.position.set(21, 5.6, 12.4); dawn.target.position.set(21, 0, 9.5); root.add(dawn, dawn.target);
  // puzzle room base furniture
  box(1.2, 0.75, 0.6, M.furn, 14.5, 0, 2.0);
  const puzzleRoot = new THREE.Group(); root.add(puzzleRoot);
  // Mara (true ending)
  const mara = makeFigure(); mara.visible = false; root.add(mara);
  mara.traverse((o: any) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(1.6); } });

  // =================================== anomalies ===================================
  const st = { clockDir: 1, flickSync: false, bagsBreath: false, chairActive: false, chairCool: 0, figBend: 0, phoneRing: false, ringT: 0, wallTint: false, red: false };
  let ctxRef: LoopCtx;
  const A = (id: string, apply: () => void, revert: () => void, update?: (dt: number, t: number) => void): Anomaly => ({ id, apply, revert, update });
  const anomalies: Anomaly[] = [
    A('portraitEyes', () => { portraitMat.map = TX.portraitTex('eyes'); portraitMat.needsUpdate = true; }, () => { portraitMat.map = TX.portraitTex('normal'); portraitMat.needsUpdate = true; }),
    A('portraitSmile', () => { portraitMat.map = TX.portraitTex('smile'); portraitMat.needsUpdate = true; }, () => { portraitMat.map = TX.portraitTex('normal'); portraitMat.needsUpdate = true; }),
    A('portraitEmpty', () => { portraitMat.map = TX.portraitTex('empty'); portraitMat.needsUpdate = true; }, () => { portraitMat.map = TX.portraitTex('normal'); portraitMat.needsUpdate = true; }),
    A('portraitGone', () => { portrait.visible = false; paleRect.visible = true; }, () => { portrait.visible = true; paleRect.visible = false; }),
    A('clockBackward', () => (st.clockDir = -6), () => (st.clockDir = 1)),
    A('clockNoHands', () => { hHand.visible = mHand.visible = sHand.visible = false; }, () => { hHand.visible = mHand.visible = sHand.visible = true; }),
    A('doorAjar', () => { doors.c.target = 0.08; doors.c.open = 0.08; }, () => { doors.c.target = 0; doors.c.open = 0; }),
    A('extraDoor', () => (extraDoor.visible = true), () => (extraDoor.visible = false)),
    A('plateWrong', () => {}, () => {}), // handled in setFloor (needs floor number)
    A('platesMirrored', () => {}, () => {}),
    A('extinguisherDoll', () => { ext.visible = false; doll.visible = true; }, () => { ext.visible = true; doll.visible = false; }),
    A('redLights', () => { st.red = true; lights.forEach((l) => { l.light.color.setHex(0xff2a1a); l.tubeMat.emissive.setHex(0xff3020); }); }, () => { st.red = false; lights.forEach((l) => { l.light.color.setHex(0xdbe4f0); l.tubeMat.emissive.setHex(0xdde6ff); }); }),
    A('breathingLights', () => (st.flickSync = true), () => (st.flickSync = false)),
    A('figureBend', () => { st.figBend = 1; ctxRef.placeFig(21.75 + OX, 9.4, Math.PI / 2); }, () => { if (st.figBend) ctxRef.hideFig(); st.figBend = 0; }, (dt) => {
      if (st.figBend !== 1) return;
      const l = ctxRef.lookDot(W(21.75, 1.7, 9.4));
      if (l.dist < 5.2 && l.dot > 0.6) {
        st.figBend = 2; ctxRef.fig.rotation.y = Math.PI * 0.75; ctxRef.forceDark(0.6);
        ctxRef.later(0.15, () => ctxRef.shock(0.9)); ctxRef.later(0.55, () => ctxRef.hideFig());
      }
    }),
    A('footprints', () => { fpFloor.visible = fpWall.visible = true; }, () => { fpFloor.visible = fpWall.visible = false; }),
    A('ceilingHands', () => (hands.visible = true), () => (hands.visible = false)),
    A('posterYou', () => { posterMat.map = TX.posterTex(ctxRef.meta().name, true); posterMat.needsUpdate = true; }, () => { posterMat.map = TX.posterTex('MARA'); posterMat.needsUpdate = true; }),
    A('radiatorGone', () => (radiator.visible = false), () => (radiator.visible = true)),
    A('phoneRinging', () => { st.phoneRing = true; st.ringT = 0; }, () => { st.phoneRing = false; handset.rotation.set(0, 0, 0); handset.position.y = 0.84; }, (dt, t) => {
      if (!st.phoneRing) return;
      st.ringT -= dt; if (st.ringT <= 0) { if (phonePanner) ctxRef.audio.ring(phonePanner, 3); st.ringT = 3; }
      const ringing = (st.ringT % 3) > 2.0; handset.position.y = 0.84 + (ringing ? Math.abs(Math.sin(t * 60)) * 0.006 : 0); handset.rotation.z = ringing ? Math.sin(t * 50) * 0.03 : 0;
    }),
    A('muralWrong', () => {}, () => {}),
    A('shoesMany', () => setShoes(10, false), () => setShoes(1, false)),
    A('shoesTurned', () => setShoes(1, true), () => setShoes(1, false)),
    A('plantAlive', () => { leafMat.color.setHex(0x3a8a2a); leaves.forEach((l) => l.scale.set(1.6, 1.8, 1.6)); }, () => { leafMat.color.setHex(0x3a3424); leaves.forEach((l) => l.scale.set(1, 1, 1)); }),
    A('exitEnter', () => { exitMat.map = TX.signTex('ENTER', '#c04030'); exitMat.needsUpdate = true; }, () => { exitMat.map = TX.signTex('UP'); exitMat.needsUpdate = true; }),
    A('chairMiddle', () => { chair.visible = true; chair.position.set(15.5, 0, 6); chair.rotation.y = -Math.PI / 2; st.chairActive = true; st.chairCool = 0; }, () => { chair.visible = false; st.chairActive = false; }, (dt) => {
      if (!st.chairActive) return;
      st.chairCool -= dt;
      const cp = W(chair.position.x, 0.7, chair.position.z), l = ctxRef.lookDot(cp);
      if (l.dot < 0.2 && st.chairCool <= 0 && l.dist > 2.6) { // it moves when you are not looking
        const px = ctxRef.playerPos.x - OX; const nx = THREE.MathUtils.clamp(chair.position.x + Math.sign(px - chair.position.x) * 1.4, 4.5, 20.5);
        if (Math.abs(nx - px) > 1.6) { chair.position.x = nx; ctxRef.audio.creak(ctxRef.audio.panner(W(nx, 0.3, 6)), 0.3, 0.12, 220); }
        st.chairCool = 2.5;
      }
    }),
    A('drawingFigure', () => { drawingMat.map = TX.drawingTex(true); drawingMat.needsUpdate = true; }, () => { drawingMat.map = TX.drawingTex(false); drawingMat.needsUpdate = true; }),
    A('wallTint', () => { corridorWall.color.setHex(0xd08a80); }, () => { corridorWall.color.setHex(0xffffff); }),
    A('matHome', () => { (mats[2].material as THREE.MeshStandardMaterial).map = TX.matTex(`WELCOME HOME\n${ctxRef.meta().name.toUpperCase()}`); (mats[2].material as THREE.MeshStandardMaterial).needsUpdate = true; }, () => { (mats[2].material as THREE.MeshStandardMaterial).map = TX.matTex('WELCOME'); (mats[2].material as THREE.MeshStandardMaterial).needsUpdate = true; }),
    A('bagsBreathing', () => (st.bagsBreath = true), () => { st.bagsBreath = false; bags.scale.set(1, 1, 1); }, (dt, t) => { if (st.bagsBreath) { const k = 1 + Math.sin(t * 1.6) * 0.06; bags.scale.set(k, 1 + Math.sin(t * 1.6) * 0.09, k); } }),
    A('fixtureGone', () => { fixtures[1].visible = false; lights[1].target = 0; }, () => { fixtures[1].visible = true; lights[1].target = 1; }),
    A('doorRed', () => { const m = (M.door as THREE.MeshStandardMaterial).clone(); m.color.setHex(0xb03020); doors.b.panel.material = m; }, () => { doors.b.panel.material = M.door; }),
  ];
  const phoneP = { x: 6.6 + OX, y: 0.9, z: 6.75 } as any;
  let phonePanner: PannerNode | null = null;

  // =================================== floor state ===================================
  let active: Anomaly | null = null;
  const setFloor = (ctx: LoopCtx, floor: number, anomalyId: string | null, muralMsg: string, mode: 'normal' | 'puzzle' | 'final') => {
    ctxRef = ctx;
    if (!phonePanner) { phonePanner = ctx.audio.panner(phoneP, ctx.audio.sfx, 1, 1.4); (phoneP as any).__p = phonePanner; }
    if (active) active.revert();
    active = anomalyId ? anomalies.find((a) => a.id === anomalyId)! : null;
    const n = String(floor);
    setPlates(floor);
    setMural(n, floor, muralMsg);
    if (active) {
      if (active.id === 'plateWrong') { const R = ctx.rng(); const opts = ['13', `${floor}${String.fromCharCode(65 + 7 + Math.floor(R * 5))}`, `${ctx.meta().resets}`, 'MARA', '0', `${floor + 1}B`]; setPlates(floor, 1, opts[Math.floor(ctx.rng() * opts.length)]); }
      else if (active.id === 'platesMirrored') setPlates(floor, -1, '', true);
      else if (active.id === 'muralWrong') setMural(n, floor + 1 + Math.floor(ctx.rng() * 3), muralMsg);
      else active.apply();
    }
    // mode dressing
    doors.P.locked = mode !== 'puzzle'; doors.P.target = 0; doors.P.open = 0;
    setGate(mode === 'puzzle');
    roomLight.intensity = mode === 'puzzle' ? 1.4 : 0;
    dawn.intensity = mode === 'final' ? 130 : 0; skyMat.emissiveIntensity = mode === 'final' ? 2.0 : 0;
    exitMat.color.setHex(0xffffff);
    lights.forEach((l) => { l.target = active?.id === 'fixtureGone' && l === lights[1] ? 0 : 1; l.flick = Math.random() < 0.3 ? 0.4 : 0; if (mode === 'final') { l.light.color.setHex(0xffd8b0); } else if (!st.red) l.light.color.setHex(0xdbe4f0); l.light.shadow.needsUpdate = true; });
    mara.visible = false;
  };
  const showMara = () => { mara.visible = true; mara.position.set(21.0, 0, 9.0); mara.rotation.y = Math.PI; };

  const update = (dt: number, t: number) => {
    const s = Math.sin(t * 6.0);
    sHand.rotation.z = -((t * st.clockDir) % 60) / 60 * Math.PI * 2;
    mHand.rotation.z = -(((t * st.clockDir) / 60 + 17) % 60) / 60 * Math.PI * 2;
    hHand.rotation.z = -((t * st.clockDir / 3600 + 3.4) % 12) / 12 * Math.PI * 2;
    for (const l of lights) {
      if (l.target > l.level) l.level = Math.min(l.target, l.level + dt * 3); else l.level = l.target;
      let out = l.level;
      if (l.flick > 0) { l.flick -= dt; out *= Math.random() < 0.45 ? 0.04 : 1; }
      if (st.flickSync) out *= 0.55 + 0.45 * Math.sin(t * 1.3);
      l.light.intensity = out * 22; l.tubeMat.emissiveIntensity = out * 2.4;
    }
    if (active?.update) active.update(dt, t);
    for (const d of Object.values(doors)) d.update(dt);
    void s;
  };

  return {
    root, colliders, occluders, doors, lights, anomalies, gate, setGate, get gateClosed() { return gateClosed; }, gateCollider: [20 + OX, 10.5, 22 + OX, 10.7] as Box2,
    setFloor, update, puzzleRoot, roomLight, showMara, mara, phone, handset, get activeId() { return active?.id ?? null; }, phoneP,
  };
}
export type LoopWorld = ReturnType<typeof buildLoop>;

// =====================================================================================
//  PUZZLES — built into the room behind door P, parameters re-rolled every time.
// =====================================================================================
export const PUZZLE_KINDS = ['lights', 'clock', 'radio', 'order', 'melody', 'count'] as const;
export function buildPuzzle(kind: string, LW: LoopWorld, M: Mats, ctx: LoopCtx, onSolved: () => void): Puzzle {
  const g = new THREE.Group(); LW.puzzleRoot.add(g);
  const R = ctx.rng;
  const ias: IASpec[] = [];
  const pz: Puzzle = { kind, ias, group: g, solved: false };
  const colliders: Box2[] = [], occ: THREE.Object3D[] = [];
  const K = makeKit(g, M, OX, colliders, occ);
  const panner = ctx.audio.panner(W(14.5, 1.2, 2.4));
  const solve = () => { if (pz.solved) return; pz.solved = true; ctx.audio.chime(panner); ctx.later(0.6, onSolved); };
  const hb = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); m.visible = false; m.position.set(x, y, z); parent.add(m); return m; };
  const emis = (hex: number) => new THREE.MeshStandardMaterial({ color: 0x222222, emissive: hex, emissiveIntensity: 0 });

  if (kind === 'lights') {
    const N = 5; const on = Array(N).fill(false); let target = Array(N).fill(false);
    while (!target.some(Boolean)) { target = Array(N).fill(false); const k = 2 + Math.floor(R() * 2); const used = new Set<number>(); for (let i = 0; i < k; i++) { const s = Math.floor(R() * N); if (used.has(s)) continue; used.add(s); for (const j of [s - 1, s, s + 1]) if (j >= 0 && j < N) target[j] = !target[j]; } }
    const bulbs = Array.from({ length: N }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), emis(0xffc070)); m.position.set(13 + i * 0.75, 2.15, 2.3); g.add(m); const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.8, 4), M.plastic); cord.position.set(13 + i * 0.75, 2.6, 2.3); g.add(cord); return m; });
    K.decal(0.5, 0.38, new THREE.MeshStandardMaterial({ map: TX.bulbPatternTex(target), roughness: 0.95 }), new THREE.Vector3(12.006, 1.5, 2.5), Math.PI / 2);
    const refresh = () => { bulbs.forEach((b, i) => ((b.material as THREE.MeshStandardMaterial).emissiveIntensity = on[i] ? 3 : 0)); LW.roomLight.intensity = 0.4 + on.filter(Boolean).length * 0.35; if (on.every((v, i) => v === target[i])) solve(); };
    for (let i = 0; i < N; i++) {
      const sw = new THREE.Group(); sw.position.set(13 + i * 0.75, 1.3, 1.03); g.add(sw);
      K.box(0.08, 0.14, 0.03, M.brass, 0, -0.07, 0, false, 0, sw);
      const lever = K.box(0.015, 0.06, 0.02, M.plastic, 0, 0, 0.025, false, 0, sw);
      hb(sw, 0.16, 0.22, 0.12, 0, 0, 0.03);
      ias.push([sw, () => (pz.solved ? null : 'pull switch'), () => { for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < N) on[j] = !on[j]; lever.rotation.x = lever.rotation.x ? 0 : 0.6; ctx.audio.click(panner, 0.4); refresh(); }]);
    }
    refresh();
  } else if (kind === 'clock') {
    const th = 1 + Math.floor(R() * 12), tm = [0, 15, 30, 45][Math.floor(R() * 4)];
    let h = ((th + 3 + Math.floor(R() * 6)) % 12) || 12, m = 0;
    const clock = new THREE.Group(); clock.position.set(14.5, 1.95, 1.04); g.add(clock);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), new THREE.MeshStandardMaterial({ map: TX.clockFaceTex(), roughness: 0.6 })); clock.add(face);
    const hand = (len: number, w: number) => { const p = new THREE.Group(); const me = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.005), new THREE.MeshStandardMaterial({ color: 0x111111 })); me.position.y = len / 2 - 0.02; p.add(me); p.position.z = 0.01; clock.add(p); return p; };
    const hh = hand(0.15, 0.018), mh = hand(0.23, 0.012);
    const set = () => { mh.rotation.z = -(m / 60) * Math.PI * 2; hh.rotation.z = -(((h % 12) + m / 60) / 12) * Math.PI * 2; if (h % 12 === th % 12 && m === tm) solve(); };
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.14), new THREE.MeshStandardMaterial({ map: TX.polaroidClockTex(th, tm), roughness: 0.8 })); photo.rotation.set(-Math.PI / 2, 0, 0.3); photo.position.set(14.2, 0.755, 2.05); g.add(photo);
    photo.userData.inspectRot = new THREE.Euler(0, 0, 0); photo.userData.kind = 'note';
    for (const [lx, label, act] of [[14.25, 'turn hours', () => { h = (h % 12) + 1; }], [14.75, 'turn minutes', () => { m = (m + 15) % 60; if (m === 0) h = (h % 12) + 1; }]] as const) {
      const key = K.box(0.05, 0.05, 0.05, M.brass, lx, 1.45, 1.06, false); hb(key, 0.14, 0.14, 0.12, 0, 0, 0);
      ias.push([key, () => (pz.solved ? null : label), () => { act(); ctx.audio.dialTick(); key.rotation.z += 0.8; set(); }]);
    }
    ias.push([photo, () => 'look at photo', () => ctx.inspect(photo)]);
    set();
  } else if (kind === 'radio') {
    const target = 88 + Math.floor(R() * 41) * 0.5;
    let f = target; while (Math.abs(f - target) < 5) f = 88 + Math.floor(R() * 41) * 0.5;
    const radio = new THREE.Group(); radio.position.set(14.5, 0.75, 2.0); g.add(radio);
    K.box(0.42, 0.24, 0.18, M.darkFurn, 0, 0, 0, false, 0, radio);
    K.box(0.3, 0.06, 0.005, new THREE.MeshStandardMaterial({ color: 0xd8c898, emissive: 0x6a4a20, emissiveIntensity: 0.5 }), 0, 0.15, 0.092, false, 0, radio);
    const needle = K.box(0.004, 0.05, 0.004, new THREE.MeshStandardMaterial({ color: 0xaa1010 }), 0, 0.155, 0.096, false, 0, radio);
    const fx = () => (needle.position.x = -0.14 + ((f - 88) / 20) * 0.28);
    const station = ctx.audio.radioStation(ctx.audio.panner(W(14.5, 0.9, 2.0)));
    const staticSrc = ctx.audio.ctx.createBufferSource(); staticSrc.buffer = ctx.audio.white; staticSrc.loop = true;
    const sf = ctx.audio.ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1800; const sg = ctx.audio.ctx.createGain(); sg.gain.value = 0.06;
    staticSrc.connect(sf).connect(sg).connect(ctx.audio.panner(W(14.5, 0.9, 2.0))); staticSrc.start();
    K.decal(0.8, 0.8, inkMaterial(TX.inkText([target.toFixed(1), 'MHz'], 44)), new THREE.Vector3(16.994, 1.5, 2.5), -Math.PI / 2);
    let hold = 0;
    for (const [lx, d, label] of [[-0.15, -0.5, 'tune down'], [0.15, 0.5, 'tune up']] as const) {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 14), M.brass); k.rotation.x = Math.PI / 2; k.position.set(lx, 0.06, 0.1); radio.add(k);
      hb(k, 0.1, 0.1, 0.1, 0, 0, 0);
      ias.push([k, () => (pz.solved ? null : label), () => { f = THREE.MathUtils.clamp(f + d, 88, 108); k.rotation.y += 0.6; ctx.audio.dialTick(); fx(); }]);
    }
    fx();
    pz.update = (dt) => { const k = Math.max(0, 1 - Math.abs(f - target) / 3); station.g.gain.value = k * k * 0.9; sg.gain.value = 0.07 * (1 - k * 0.9); if (f === target && !pz.solved) { hold += dt; if (hold > 2.5) solve(); } else hold = 0; };
    pz.dispose = () => { station.stop(); try { staticSrc.stop(); } catch {} };
  } else if (kind === 'order') {
    const syms = [0, 1, 2, 3, 4].sort(() => R() - 0.5).slice(0, 4);
    const counts = [1, 2, 3, 4].sort(() => R() - 0.5);
    syms.forEach((sym, i) => {
      const x = 13 + i * 1.0;
      K.box(0.36, 0.36, 0.03, M.darkFurn, x, 1.65, 1.03, false);
      K.decal(0.3, 0.3, new THREE.MeshStandardMaterial({ map: TX.symbolTex(sym), roughness: 0.8 }), new THREE.Vector3(x, 1.83, 1.05), 0);
      K.box(0.4, 0.03, 0.14, M.darkFurn, x, 1.25, 1.08, false);
      for (let c = 0; c < counts[i]; c++) {
        const cx = x - 0.12 + c * 0.08;
        K.cyl(0.012, 0.012, 0.08, new THREE.MeshStandardMaterial({ color: 0xe8e0cc }), cx, 1.28, 1.08, 8);
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffa040, emissiveIntensity: 4 })); fl.position.set(cx, 1.375, 1.08); g.add(fl);
      }
    });
    const order = syms.map((s, i) => ({ s, c: counts[i] })).sort((a, b) => a.c - b.c).map((o) => o.s);
    let step = 0;
    const panel = new THREE.Group(); panel.position.set(14.5, 0.76, 2.05); g.add(panel);
    K.box(0.6, 0.03, 0.2, M.metal, 0, 0, 0, false, 0, panel);
    [...syms].sort(() => R() - 0.5).forEach((sym, i) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.1), [M.brass, M.brass, new THREE.MeshStandardMaterial({ map: TX.symbolTex(sym), roughness: 0.6 }), M.brass, M.brass, M.brass]);
      b.position.set(-0.21 + i * 0.14, 0.04, 0); panel.add(b); hb(b, 0.13, 0.1, 0.13, 0, 0, 0);
      ias.push([b, () => (pz.solved ? null : 'press'), () => { b.position.y = 0.025; ctx.later(0.2, () => (b.position.y = 0.04)); if (order[step] === sym) { step++; ctx.audio.click(panner, 0.5); if (step === 4) solve(); } else { step = 0; ctx.audio.buzz(panner); } }]);
    });
  } else if (kind === 'melody') {
    const pitches = [261.6, 311.1, 349.2, 392.0, 466.2];
    const seq = Array.from({ length: 4 + Math.floor(R() * 2) }, () => Math.floor(R() * 5));
    let step = 0;
    const box = new THREE.Group(); box.position.set(14.5, 0.75, 2.0); g.add(box);
    K.box(0.22, 0.12, 0.16, M.darkFurn, 0, 0, 0, false, 0, box);
    const lid = K.box(0.22, 0.015, 0.16, M.darkFurn, 0, 0.12, 0, false, 0, box); lid.rotation.x = -0.9; lid.position.z = -0.06;
    hb(box, 0.3, 0.25, 0.25, 0, 0.08, 0);
    ias.push([box, () => (pz.solved ? null : 'wind music box'), () => { step = 0; seq.forEach((n, i) => ctx.later(0.5 + i * 0.6, () => ctx.audio.note(panner, pitches[n] * 2, 0.22, 0.6))); }]);
    const colors = [0x8a3a2a, 0x8a6a2a, 0x3a6a3a, 0x2a4a7a, 0x5a3a6a];
    pitches.forEach((p, i) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9 - i * 0.12, 12), new THREE.MeshStandardMaterial({ color: colors[i], metalness: 0.7, roughness: 0.3 }));
      pipe.position.set(13.1 + i * 0.7, 1.75 - (0.9 - i * 0.12) / 2 + 0.3, 1.12); g.add(pipe); hb(pipe, 0.14, 0.9, 0.14, 0, 0, 0);
      ias.push([pipe, () => (pz.solved ? null : 'strike'), () => { ctx.audio.note(panner, p * 2, 0.3, 1.4); pipe.rotation.z = 0.06; ctx.later(0.2, () => (pipe.rotation.z = 0)); if (seq[step] === i) { step++; if (step === seq.length) solve(); } else { step = seq[0] === i ? 1 : 0; ctx.later(0.4, () => ctx.audio.buzz(panner)); } }]);
    });
  } else if (kind === 'count') {
    const n = 3 + Math.floor(R() * 7);
    const spots: [number, number, number][] = [[12.3, 0, 1.3], [16.7, 0, 1.3], [12.3, 0, 3.6], [16.6, 0, 3.6], [14.5, 0, 2.0], [13.2, 0.75, 2.0], [15.8, 0.75, 1.9], [13.6, 0, 3.7], [15.4, 0, 1.2], [16.7, 0, 2.5], [12.3, 0, 2.4]];
    const dolls = spots.sort(() => R() - 0.5).slice(0, n).map(([x, y, z]) => { const d = makeFigure(); d.scale.setScalar(0.2 + R() * 0.08); d.position.set(x, y, z); d.rotation.y = R() * 6.28; g.add(d); return d; });
    let marks = 0;
    const boardMat = new THREE.MeshStandardMaterial({ map: TX.chalkTex(0), roughness: 0.95 });
    K.box(1.2, 0.76, 0.03, M.darkFurn, 14.5, 1.25, 1.02, false);
    const board = K.decal(1.12, 0.7, boardMat, new THREE.Vector3(14.5, 1.63, 1.04), 0);
    const redraw = () => { boardMat.map?.dispose(); boardMat.map = TX.chalkTex(marks); boardMat.needsUpdate = true; };
    ias.push([board, () => (pz.solved ? null : 'chalk a mark'), () => { marks = Math.min(20, marks + 1); ctx.audio.rustle(panner); redraw(); }]);
    const sponge = K.box(0.1, 0.04, 0.06, new THREE.MeshStandardMaterial({ color: 0xc8b060 }), 13.85, 1.24, 1.08, false); hb(sponge, 0.15, 0.1, 0.12, 0, 0.02, 0);
    ias.push([sponge, () => (pz.solved ? null : 'wipe board'), () => { marks = 0; redraw(); ctx.audio.rustle(panner); }]);
    const bell = K.cyl(0.04, 0.05, 0.06, M.brass, 15.2, 1.24, 1.08, 12); hb(bell, 0.14, 0.14, 0.14, 0, 0.03, 0);
    ias.push([bell, () => (pz.solved ? null : 'ring bell'), () => {
      ctx.audio.chime(panner);
      if (marks === n) solve();
      else { ctx.later(0.5, () => { ctx.audio.buzz(panner); dolls.forEach((d) => d.lookAt(ctx.playerPos.x, 0.1, ctx.playerPos.z)); ctx.danger(0.5); marks = 0; redraw(); }); }
    }]);
  }
  pz.dispose = ((d) => () => { d?.(); LW.puzzleRoot.remove(g); })(pz.dispose);
  return pz;
}

// =====================================================================================
//  RANDOM SCARE DIRECTOR (loop). Never the same twice: what, where and when are rolled.
// =====================================================================================
export type ScareKind = 'lightsFail' | 'slamBehind' | 'runBehind' | 'whisper' | 'knock' | 'breathBehind' | 'none';
export function rollScare(rng: () => number, tension: number): { kind: ScareKind; atX: number } {
  if (rng() > 0.3 + tension * 0.3) return { kind: 'none', atX: 0 };
  const pool: ScareKind[] = ['lightsFail', 'slamBehind', 'runBehind', 'whisper', 'knock', 'knock', 'whisper', 'breathBehind'];
  return { kind: pool[Math.floor(rng() * pool.length)], atX: 6 + rng() * 13 };
}
