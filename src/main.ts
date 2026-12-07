import * as THREE from 'three';
import * as TX from './textures';
import { buildLevel, makeFigure, cellAt, type Level, type Box2, type TexBank } from './level';
import { GameAudio } from './audio';
import { makePost } from './post';
import { Player } from './player';
import { FL, beamMaterial, dustPoints } from './shared';
import { ASSETS, loadOptional, swapProxy } from './assets';

const $ = (id: string) => document.getElementById(id)!;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ============================== renderer / stage ==============================
const stage = $('stage');
const canvas = $('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
const LOW = new URLSearchParams(location.search).get('quality') === 'low';
const RW = LOW ? 960 : 1920, RH = LOW ? 540 : 1080;
renderer.setSize(RW, RH, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const fit = () => { const s = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = `translate(-50%,-50%) scale(${s})`; };
addEventListener('resize', fit); fit();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x050607, 0.085);
const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.03, 60);
scene.add(camera);
const post = makePost(renderer, scene, camera, RW, RH);
const audio = new GameAudio();
const player = new Player();
let L: Level;

// ============================== state ==============================
type Mode = 'title' | 'play' | 'inspect' | 'lock' | 'peek' | 'end';
const S = {
  mode: 'title' as Mode, paused: false,
  flashOn: false, uv: false, battery: 100, forceOff: 0, flickT: 0,
  inv: { fuse: false, tape: false, uv: false },
  lidOpen: false, fuseIn: false, power: false, tapeIn: false, tapeBusy: false, radioOn: true,
  danger: 0, dangerBase: 0,
  slam: false, knock: false, cross: false, peeks: 0, tapePlayed: false, solved: false, hintedF: false,
  breaker: { phase: 'none', t: 0, seen: 0 },
  uvScare: { phase: 'none', t: 0 },
  lockSel: 0, lockTotal: [0, 0, 0], dialAng: [0, 0, 0],
  fx: { shake: 0, fov: 0, ca: 0, distort: 0 },
  camSmooth: 0, fade: 1, fadeTarget: 1, fadeSpeed: 1,
};
const CODE = [5, 3, 8];

// timers
const timers: { t: number; fn: () => void }[] = [];
const later = (s: number, fn: () => void) => timers.push({ t: s, fn });

// ============================== flashlight ==============================
const flash = new THREE.SpotLight(0xffe4c0, 0, 20, 0.5, 0.42, 2);
flash.castShadow = true; flash.shadow.mapSize.set(1024, 1024); flash.shadow.bias = -0.0003; flash.shadow.normalBias = 0.02; flash.shadow.camera.near = 0.08;
scene.add(flash, flash.target);
const aim = new THREE.Quaternion();
const fModel = new THREE.Group(); camera.add(fModel); fModel.position.set(0.23, -0.25, -0.42);
const fBody = new THREE.Group(); fModel.add(fBody);
const leds: THREE.MeshStandardMaterial[] = [];
const lensMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffe4c0, emissiveIntensity: 0 });
{
  const metal = new THREE.MeshStandardMaterial({ color: 0x23262a, metalness: 0.7, roughness: 0.45 });
  const rub = new THREE.MeshStandardMaterial({ color: 0x0e0e0e, roughness: 0.9 });
  const mk = (g: THREE.BufferGeometry, m: THREE.Material, z: number) => { const me = new THREE.Mesh(g, m); me.rotation.x = Math.PI / 2; me.position.z = z; fBody.add(me); return me; };
  mk(new THREE.CylinderGeometry(0.016, 0.016, 0.15, 16), metal, 0.02);
  mk(new THREE.CylinderGeometry(0.0165, 0.0165, 0.06, 16), rub, 0.03);
  mk(new THREE.CylinderGeometry(0.025, 0.017, 0.045, 18), metal, -0.075);
  mk(new THREE.CircleGeometry(0.022, 18), lensMat, -0.098).rotation.x = Math.PI;
  for (let i = 0; i < 4; i++) {
    const m = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0x9fd39a, emissiveIntensity: 0 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0025, 0.007), m); b.position.set(-0.0075 + i * 0.005, 0.0165, 0.06); fBody.add(b); leds.push(m);
  }
  const sw = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.004, 0.012), rub); sw.position.set(0, 0.017, 0.035); fBody.add(sw);
}
const BEAM_LEN = 7;
const beamGeo = new THREE.ConeGeometry(Math.tan(0.5) * BEAM_LEN, BEAM_LEN, 40, 1, true);
beamGeo.translate(0, -BEAM_LEN / 2, 0); beamGeo.rotateX(Math.PI / 2);
const beam = new THREE.Mesh(beamGeo, beamMaterial(BEAM_LEN)); beam.frustumCulled = false; scene.add(beam);
const dust = dustPoints(1800); scene.add(dust);

// inspect rig
const inspectPivot = new THREE.Group(); camera.add(inspectPivot); inspectPivot.position.set(0, 0, -0.3);
const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.8, fog: false, depthWrite: false }));
backdrop.position.z = -0.9; backdrop.visible = false; camera.add(backdrop);
const inspectLight = new THREE.PointLight(0xffe8cc, 0, 1.5, 2); inspectLight.position.set(0.12, 0.15, -0.05); camera.add(inspectLight);
let I: null | { obj: THREE.Object3D; parent: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3; take?: () => void; note: boolean; dist: number } = null;

// figure
const fig = makeFigure(); fig.visible = false; scene.add(fig);
let figMixer: THREE.AnimationMixer | null = null;
const FG = { mode: 'hidden', t: 0, dur: 1, from: V(), to: V(), lunge: 0 };

// ============================== UI ==============================
const promptEl = $('prompt'), dotEl = $('dot'), invEl = $('inv'), hintEl = $('hint');
let lastPrompt = '';
function setPrompt(t: string) {
  if (t === lastPrompt) return; lastPrompt = t;
  promptEl.innerHTML = t ? `<b>E</b>${t}` : '';
  promptEl.classList.toggle('on', !!t); dotEl.classList.toggle('on', !!t);
}
let toastTimer = 0;
function toast(t: string, secs = 3.5) { invEl.textContent = t; invEl.classList.add('on'); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => invEl.classList.remove('on'), secs * 1000); }
function hint(t: string) { hintEl.textContent = t; hintEl.classList.toggle('on', !!t); }

// ============================== audio nodes (created on first click) ==============================
const P: Record<string, PannerNode> = {};
function initAudioNodes() {
  const d = L.doors;
  for (const k of ['A', 'B', 'C', 'X'] as const) P['door' + k] = audio.panner(d[k].center);
  P.fuseBox = audio.panner(V(2, 1.45, 12.8));
  P.deck = audio.panner(V(16.85, 0.85, 1.35), audio.sfx, 1, 1.2);
  P.drawerA = audio.panner(V(2.52, 0.45, 1.55));
  P.drawerB = audio.panner(V(17.76, 0.6, 1.8));
  P.roomC = audio.panner(V(10.5, 1.4, 7.3), audio.sfx, 1.5, 1);
  L.lights.hall.forEach((h) => (h.buzz = audio.addBuzz(h.pos)));
}

// ============================== interactions ==============================
interface IA { obj: THREE.Object3D; prompt: () => string | null; act: () => void; }
const IAs: IA[] = [];
let rayTargets: THREE.Object3D[] = [];
function addIA(obj: THREE.Object3D, prompt: () => string | null, act: () => void) {
  const ia = { obj, prompt, act }; obj.traverse((o) => (o.userData.ia = ia)); IAs.push(ia);
}
function hitbox(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); m.visible = false; m.position.set(x, y, z); parent.add(m); return m;
}
const removeIA = (obj: THREE.Object3D) => { const i = IAs.findIndex((a) => a.obj === obj); if (i >= 0) IAs.splice(i, 1); obj.traverse((o) => delete o.userData.ia); rebuildTargets(); };
const rebuildTargets = () => { rayTargets = [...IAs.map((a) => a.obj), ...L.occluders]; };

function toggleDoor(k: 'A' | 'B' | 'C' | 'X') {
  const d = L.doors[k];
  d.target = d.target > 0.5 ? 0 : 1;
  audio.creak(P['door' + k], 1.1, 0.16, 95 + Math.random() * 30);
  if (d.target === 0) later(1.0, () => audio.clunk(P['door' + k], 0.25));
}
function rattle(k: 'A' | 'B' | 'C' | 'X') { audio.rattle(P['door' + k]); L.doors[k].jolt = 0.015; }

function setupInteractions() {
  const o = L.obj, d = L.doors;
  addIA(d.A.panel, () => (d.A.target > 0.5 ? 'close' : 'open'), () => toggleDoor('A'));
  addIA(d.B.panel, () => (S.breaker.phase === 'done' ? (d.B.target > 0.5 ? 'close' : 'open') : 'locked'), () => {
    if (S.breaker.phase === 'done') toggleDoor('B'); else { rattle('B'); audio.click(P.doorB, 0.15); }
  });
  addIA(d.C.panel, () => 'locked', () => rattle('C'));
  addIA(hitbox(o.plate, 0.16, 0.22, 0.05, 0, 0, 0), () => 'look through', () => peek());
  addIA(d.X.panel, () => (S.solved ? (d.X.target > 0.5 ? 'close' : 'open') : 'locked'), () => (S.solved ? toggleDoor('X') : rattle('X')));
  addIA(hitbox(o.lockG, 0.3, 0.34, 0.08, 0, -0.03, -0.02), () => (S.solved ? null : 'examine lock'), () => enterLock());
  // drawers
  const drawer = (g: THREE.Group, front: THREE.Object3D, key: 'drawerA' | 'drawerB') => {
    const base = g.position.z; g.userData.open = 0; g.userData.target = 0; g.userData.base = base;
    addIA(front, () => (g.userData.target ? 'close' : 'open'), () => { g.userData.target = g.userData.target ? 0 : 1; audio.drawer(P[key], !!g.userData.target); });
  };
  drawer(o.drawerA, o.drawerAFront, 'drawerA');
  drawer(o.drawerB, o.drawerBFront, 'drawerB');
  hitbox(o.fuse, 0.1, 0.1, 0.1, 0, 0, 0); hitbox(o.uvBulb, 0.1, 0.1, 0.1, 0, 0, 0); hitbox(o.tape, 0.14, 0.06, 0.1, 0, 0, 0);
  for (const b of [o.batt1, o.batt2, o.batt3]) hitbox(b, 0.1, 0.1, 0.1, 0, 0, 0);
  addIA(o.fuse, () => (o.drawerA.userData.open > 0.8 ? 'pick up' : null), () => inspect(o.fuse, false, () => { S.inv.fuse = true; toast('fuse'); }));
  addIA(o.tape, () => 'pick up', () => inspect(o.tape, false, () => { S.inv.tape = true; toast('cassette'); }));
  addIA(o.uvBulb, () => (o.drawerB.userData.open > 0.8 ? 'pick up' : null), () => inspect(o.uvBulb, false, () => takeUV()));
  addIA(o.noteA, () => 'read', () => inspect(o.noteA, true));
  addIA(o.noteB, () => 'read', () => inspect(o.noteB, true));
  for (const b of [o.batt1, o.batt2, o.batt3]) addIA(b, () => 'take battery', () => {
    S.battery = Math.min(100, S.battery + 55); audio.battery(); b.visible = false; removeIA(b); toast('battery');
  });
  // fuse box
  addIA(o.lid, () => (S.lidOpen ? 'close panel' : 'open panel'), () => {
    S.lidOpen = !S.lidOpen; audio.creak(P.fuseBox, 0.5, 0.1, 210); later(0.45, () => audio.click(P.fuseBox, 0.3));
  });
  hitbox(o.socket, 0.16, 0.14, 0.05, 0, 0, -0.01);
  addIA(o.socket, () => (!S.lidOpen ? null : S.fuseIn ? null : S.inv.fuse ? 'insert fuse' : 'empty socket'), () => {
    if (S.inv.fuse && !S.fuseIn) { S.fuseIn = true; S.inv.fuse = false; o.fuseSlot.visible = true; audio.click(P.fuseBox, 0.5); audio.clunk(P.fuseBox, 0.2); }
    else audio.click(P.fuseBox, 0.15);
  });
  const leverHit = hitbox(o.leverArm, 0.08, 0.28, 0.08, 0, 0.1, 0);
  addIA(leverHit, () => (S.power ? null : 'pull lever'), () => pullLever());
  // tape deck
  hitbox(o.deck, 0.42, 0.22, 0.32, 0, 0.06, 0); hitbox(o.radio, 0.36, 0.26, 0.2, 0, 0.09, 0);
  addIA(o.deck, () => (S.tapeBusy ? null : S.tapeIn ? 'play tape' : S.inv.tape ? 'insert cassette' : 'cassette player'), () => {
    if (S.tapeBusy) return;
    if (!S.tapeIn && S.inv.tape) { S.tapeIn = true; S.inv.tape = false; o.deckTape.visible = true; audio.clunk(P.deck, 0.25); later(0.5, playTape); }
    else if (S.tapeIn) playTape();
    else audio.click(P.deck, 0.3);
  });
  addIA(o.radio, () => 'radio', () => { S.radioOn = !S.radioOn; audio.click(audio.sfx, 0.3); audio.setRadio(S.radioOn ? 0.05 : 0, 0.15); });
  rebuildTargets();
}

function playTape() {
  S.tapeBusy = true; (L.obj.deckLed.material as THREE.MeshStandardMaterial).emissiveIntensity = 2;
  audio.setRadio(0, 0.4); audio.setAmbience(0.35, 1);
  const dur = audio.tape(P.deck);
  later(dur, () => {
    S.tapeBusy = false; S.tapePlayed = true; (L.obj.deckLed.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    audio.setAmbience(1, 3); if (S.radioOn && S.uvScare.phase !== 'armed') audio.setRadio(0.05, 2);
  });
}

function pullLever() {
  const arm = L.obj.leverArm;
  arm.userData.target = -0.55; audio.clunk(P.fuseBox, 0.7);
  if (S.fuseIn && !S.power) { later(0.25, powerOn); }
  else { later(0.15, () => audio.pop(P.fuseBox)); later(0.6, () => { arm.userData.target = 0.5; audio.click(P.fuseBox, 0.3); }); S.fx.shake = Math.max(S.fx.shake, 0.08); }
}

function powerOn() {
  S.power = true; audio.powerUp(P.fuseBox);
  L.lights.hall.forEach((h, i) => later(0.6 + i * 0.45 + Math.random() * 0.2, () => { h.target = 1; h.flick = 0.7 + Math.random() * 0.5; }));
  placeFig(22.3, 9.0, -Math.PI / 2);
  S.breaker = { phase: 'watch', t: 0, seen: 0 };
}

function takeUV() {
  S.inv.uv = true; toast('violet bulb  ·  Q', 5);
  S.uvScare = { phase: 'armed', t: 0 };
  audio.setAmbience(0, 1.4); audio.setRadio(0, 0.25);
  placeFig(17.5, 6.3, Math.PI);
  S.danger = Math.max(S.danger, 0.2);
}

// ============================== inspect ==============================
function inspect(obj: THREE.Object3D, note: boolean, take?: () => void) {
  I = { obj, parent: obj.parent!, pos: obj.position.clone(), quat: obj.quaternion.clone(), scale: obj.scale.clone(), take, note, dist: note ? 0.44 : 0.26 };
  inspectPivot.rotation.set(0, 0, 0); inspectPivot.position.z = -I.dist;
  inspectPivot.add(obj); obj.position.set(0, 0, 0);
  obj.rotation.copy(obj.userData.inspectRot || new THREE.Euler());
  if (!note) obj.scale.multiplyScalar(obj === L.obj.tape ? 1.5 : 2.2);
  backdrop.visible = true; inspectLight.intensity = 0.6; fModel.visible = false;
  S.mode = 'inspect'; audio.rustle();
  setPrompt(''); hint(note ? 'E  put down' : 'E  take   ·   right-click  put back   ·   drag to turn');
}
function endInspect(takeIt: boolean) {
  if (!I) return;
  const it = I; I = null;
  if (takeIt && it.take) { inspectPivot.remove(it.obj); removeIA(it.obj); it.take(); audio.rustle(); }
  else { it.parent.add(it.obj); it.obj.position.copy(it.pos); it.obj.quaternion.copy(it.quat); it.obj.scale.copy(it.scale); audio.rustle(); }
  backdrop.visible = false; inspectLight.intensity = 0; fModel.visible = true;
  hint(''); if (S.mode === 'inspect') S.mode = 'play';
}

// ============================== combination lock ==============================
const lockCam = new THREE.PerspectiveCamera();
function enterLock() {
  S.mode = 'lock'; inspectLight.intensity = 0.5; fModel.visible = false; S.camSmooth = 1; setPrompt('');
  hint('A D  choose   ·   W S  turn   ·   right-click  step back');
  highlightDial();
}
function exitLock() { S.mode = 'play'; inspectLight.intensity = 0; fModel.visible = true; S.camSmooth = 0.4; hint(''); L.obj.dials.forEach((d) => ((d.material as THREE.MeshStandardMaterial).emissive.setHex(0))); }
function highlightDial() { L.obj.dials.forEach((d, i) => (d.material as THREE.MeshStandardMaterial).emissive.setHex(i === S.lockSel ? 0x2a1e0a : 0)); }
function turnDial(dir: number) {
  S.lockTotal[S.lockSel] += dir; audio.dialTick();
  const digits = S.lockTotal.map((t) => ((t % 10) + 10) % 10);
  if (digits.every((v, i) => v === CODE[i]) && !S.solved) {
    S.solved = true;
    later(0.45, () => { audio.clunk(audio.sfx, 0.9); L.obj.lockG.userData.open = true; });
    later(1.3, () => { exitLock(); L.doors.X.target = 1; audio.creak(P.doorX, 3.2, 0.2, 80); });
    later(2.0, () => { audio.setAmbience(0.4, 4); audio.dawn(); S.danger = 0; });
  }
}

// ============================== keyhole peek ==============================
const peekPos = V(10.88, 0.86, 7.44);
let peekT = 0;
function peek() {
  S.mode = 'peek'; peekT = 0; setPrompt(''); S.peeks++;
  post.u.keyhole.value = 1; S.camSmooth = 0;
  L.lights.bulbC.intensity = 5; audio.setAmbience(0.25, 0.6); S.danger = Math.max(S.danger, 0.3);
  audio.creak(P.doorC, 0.4, 0.05, 200);
}
function endPeek(scared: boolean) {
  S.mode = 'play'; post.u.keyhole.value = 0; L.lights.bulbC.intensity = 0; (L.lights.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
  L.obj.eye.visible = false;
  audio.setAmbience(1, scared ? 4 : 1.5);
  if (scared) { player.vel.set(0, 0, 2.4); L.doors.C.jolt = 0.05; }
}

// ============================== figure ==============================
function placeFig(x: number, z: number, ry: number) { fig.position.set(x, 0, z); fig.rotation.y = ry; fig.visible = true; FG.mode = 'stand'; FG.t = 0; shadowsDirty = true; }
function walkFig(from: THREE.Vector3, to: THREE.Vector3, dur: number) {
  fig.visible = true; FG.mode = 'walk'; FG.t = 0; FG.dur = dur; FG.from.copy(from); FG.to.copy(to);
  fig.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); fig.position.copy(from);
}
function hideFig() { fig.visible = false; FG.mode = 'hidden'; shadowsDirty = true; }
function updateFig(dt: number) {
  if (!fig.visible) return;
  FG.t += dt;
  const head = fig.userData.head as THREE.Mesh | undefined;
  if (head) head.rotation.z = 0.38 + (Math.sin(FG.t * 23) > 0.97 ? 0.15 : 0) + Math.sin(FG.t * 1.3) * 0.03;
  if (FG.mode === 'walk') {
    const k = Math.min(1, FG.t / FG.dur);
    fig.position.lerpVectors(FG.from, FG.to, k); fig.position.y = Math.abs(Math.sin(FG.t * 9)) * 0.03;
    if (k >= 1) hideFig();
  } else if (FG.mode === 'lunge') {
    fig.position.addScaledVector(FG.to, dt);
  }
  figMixer?.update(dt);
}

// ============================== effects ==============================
function shock(strength = 1) {
  audio.stinger(strength);
  S.fx.shake = 0.9 * strength; S.fx.fov = 14 * strength; S.fx.ca = 0.03 * strength; S.fx.distort = 1 * strength;
  S.danger = 1;
}
const fwd = V(), tmp = V();
function lookDot(p: THREE.Vector3) { camera.getWorldDirection(fwd); tmp.copy(p).sub(camera.position); const dist = tmp.length(); return { dot: fwd.dot(tmp.divideScalar(dist)), dist }; }

// ============================== director (tension & scares) ==============================
function director(dt: number) {
  const p = player.pos, d = L.doors;
  // 1) leaving the bedroom: the door eases shut behind you, then something walks upstairs
  if (!S.slam && d.A.open > 0.5 && p.z > 8.8 && S.mode === 'play') {
    S.slam = true;
    later(1.2, () => { d.A.target = 0; audio.creak(P.doorA, 1.4, 0.18, 85); });
    later(2.5, () => { audio.slam(P.doorA, 0.8); S.fx.shake = 0.15; S.danger = Math.max(S.danger, 0.4); });
    later(4.5, () => audio.distantSteps(V(2, 3.8, 9), V(19, 3.8, 9), 12, 0.7));
  }
  // 2) after power returns: something knocks from inside the sealed room
  if (S.breaker.phase === 'done' && !S.knock && Math.hypot(p.x - 10.5, p.z - 8.6) < 1.7) {
    S.knock = true; audio.setAmbience(0, 0.3);
    later(0.9, () => { audio.knock(P.roomC, 3, 0.85); d.C.jolt = 0.03; S.danger = Math.max(S.danger, 0.55); });
    later(1.8, () => (d.C.jolt = 0.03)); later(2.65, () => (d.C.jolt = 0.03));
    later(4.5, () => audio.setAmbience(1, 3));
  }
  // 3) breaker: lights return, something stands at the far end. Stare too long and the dark takes it back.
  const B = S.breaker;
  if (B.phase === 'watch') {
    B.t += dt;
    const head = V(22.3, 1.75, 9.0), l = lookDot(head);
    if (p.z < 10.1 && p.x < 21 && l.dot > 0.95 && B.t > 2.2) { B.seen += dt; S.danger = Math.max(S.danger, 0.3 + B.seen * 0.5); }
    if (B.seen > 0.7 || B.t > 18) {
      B.phase = 'dark'; B.t = 0;
      L.lights.hall.forEach((h) => { h.target = 0; h.level = 0; });
      audio.pop(audio.panner(V(18, 2.8, 9))); audio.setAmbience(0, 0.05);
      S.forceOff = 1.6; hideFig(); S.danger = Math.max(S.danger, 0.6);
    }
  } else if (B.phase === 'dark') {
    B.t += dt;
    if (B.t > 2.8) {
      B.phase = 'done';
      L.lights.hall.forEach((h, i) => later(i * 0.3 + Math.random() * 0.2, () => { h.target = 1; h.flick = 0.5; }));
      audio.setAmbience(1, 3);
      later(1.4, () => { audio.click(P.doorB, 0.6); audio.clunk(P.doorB, 0.3); L.obj.ledBMat.emissive.setHex(0x5aff7a); L.obj.ledBMat.emissiveIntensity = 0.5; });
      L.lights.lampB.intensity = 3.2; (L.lights.shade.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4;
    }
  }
  // 4) after the tape: a shape crosses the end of the corridor
  if (S.tapePlayed && !S.cross && S.mode === 'play' && p.z > 8 && p.z < 10 && p.x < 16) {
    const l = lookDot(V(21.8, 1.5, 9.3));
    if (l.dot > 0.9) {
      S.cross = true;
      walkFig(V(22.7, 0, 8.6), V(21.3, 0, 11.2), 1.5);
      const h = L.lights.hall[2]; h.flick = 1.4;
      audio.distantSteps(V(22.5, 0.2, 8.8), V(21.5, 0.2, 12), 3, 0.45);
      S.danger = Math.max(S.danger, 0.55);
    }
  }
  // 5) the violet bulb: dead silence while you hold it... turn around
  const U = S.uvScare;
  if (U.phase === 'armed' && S.mode === 'play') {
    U.t += dt;
    const l = lookDot(V(17.5, 1.75, 6.3));
    S.danger = Math.max(S.danger, 0.2 + Math.min(0.3, U.t * 0.05));
    if (U.t > 0.8 && l.dot > 0.8 && l.dist < 7) {
      U.phase = 'done'; shock(1);
      FG.mode = 'lunge'; FG.to.set(player.pos.x - fig.position.x, 0, player.pos.z - fig.position.z).normalize().multiplyScalar(3.2);
      S.forceOff = 0.55;
      later(0.3, hideFig);
      later(1.8, () => { audio.setAmbience(1, 6); if (S.radioOn) audio.setRadio(0.05, 6); });
    } else if (U.t > 30) { U.phase = 'done'; hideFig(); audio.setAmbience(1, 4); if (S.radioOn) audio.setRadio(0.05, 4); }
  }
  // ambient dread level
  S.dangerBase = Math.hypot(p.x - 10.5, p.z - 8) < 3 && S.peeks > 0 ? 0.18 : 0;
  // escape
  if (S.solved && L.doors.X.open > 0.6) {
    const k = Math.min(1, (L.doors.X.open - 0.6) / 0.4);
    L.lights.stair.intensity = 150 * k; L.lights.skyMat.emissiveIntensity = 2.2 * k; FL.warmInt.value = 1.4 * k;
    if (p.z > 18.6 && S.mode === 'play') endGame();
  }
}

function endGame() {
  S.mode = 'end'; setPrompt(''); hint('');
  post.u.fadeColor.value.setRGB(1, 0.93, 0.82); S.fadeTarget = 1; S.fadeSpeed = 0.45;
  audio.setAmbience(0, 4);
  later(3.2, () => { post.u.fadeColor.value.setRGB(0, 0, 0); });
  later(4.2, () => { document.exitPointerLock?.(); $('end').hidden = false; });
}

// ============================== input ==============================
const keys = new Set<string>();
let locked = false, lockOK = true, dragging = false;
const SENS = 0.0022;
addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (S.mode === 'title' || S.paused) return;
  if (S.mode === 'lock') {
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') { S.lockSel = (S.lockSel + 2) % 3; highlightDial(); audio.click(audio.sfx, 0.08); }
    if (e.code === 'KeyD' || e.code === 'ArrowRight') { S.lockSel = (S.lockSel + 1) % 3; highlightDial(); audio.click(audio.sfx, 0.08); }
    if (e.code === 'KeyW' || e.code === 'ArrowUp') turnDial(1);
    if (e.code === 'KeyS' || e.code === 'ArrowDown') turnDial(-1);
    if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Escape') exitLock();
    return;
  }
  if (e.code === 'KeyE') {
    if (S.mode === 'inspect' && I) endInspect(!!I.take);
    else if (S.mode === 'peek' && S.peeks > 1) endPeek(false);
    else if (S.mode === 'play' && current) current.act();
  }
  if (e.code === 'KeyF' && (S.mode === 'play' || S.mode === 'inspect')) { S.flashOn = !S.flashOn; audio.click(audio.sfx, 0.35); S.hintedF = true; if (hintEl.textContent?.startsWith('F')) hint(''); }
  if (e.code === 'KeyQ' && S.inv.uv && S.mode === 'play') { S.uv = !S.uv; audio.click(audio.sfx, 0.3); audio.tone(audio.sfx, 'sine', S.uv ? 900 : 600, S.uv ? 1200 : 400, audio.now, 0.08, 0.04); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousedown', (e) => {
  if (S.mode === 'title' || S.paused) return;
  if (e.button === 2) { if (S.mode === 'inspect') endInspect(false); else if (S.mode === 'lock') exitLock(); }
  if (e.button === 0) { dragging = true; if (S.mode === 'lock') turnDial(1); }
});
addEventListener('mouseup', () => (dragging = false));
addEventListener('mousemove', (e) => {
  if (S.mode === 'title' || S.paused) return;
  if (!locked && !(dragging && !lockOK) && !(dragging && S.mode === 'inspect')) return;
  const dx = e.movementX || 0, dy = e.movementY || 0;
  if (S.mode === 'inspect') { inspectPivot.rotation.y += dx * 0.008; inspectPivot.rotation.x += dy * 0.008; }
  else if (S.mode === 'play') player.look(dx * SENS, dy * SENS);
});
addEventListener('wheel', (e) => { if (S.mode === 'inspect' && I) { I.dist = THREE.MathUtils.clamp(I.dist + e.deltaY * 0.0003, 0.16, 0.6); } else if (S.mode === 'lock') turnDial(e.deltaY < 0 ? 1 : -1); }, { passive: true });

function requestLock() {
  try { const r: any = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockOK = false; }); } catch { lockOK = false; }
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) { lockOK = true; setPaused(false); }
  else if (S.mode !== 'title' && S.mode !== 'end') setPaused(true);
});
document.addEventListener('pointerlockerror', () => { lockOK = false; });
function setPaused(p: boolean) { S.paused = p; $('pause').hidden = !p; if (audio.ready) (p ? audio.ctx.suspend() : audio.ctx.resume()); }
$('pause').addEventListener('click', () => { setPaused(false); requestLock(); });
$('again').addEventListener('click', () => location.reload());

// ============================== start ==============================
$('start').addEventListener('click', () => {
  audio.init(); initAudioNodes();
  $('title').hidden = true;
  S.mode = 'play'; S.fadeTarget = 0; S.fadeSpeed = 0.35;
  requestLock();
  later(6, () => { if (!S.hintedF && !S.flashOn) hint('F  flashlight'); });
  later(13, () => { if (hintEl.textContent?.startsWith('F')) hint(''); });
});

// ============================== per-frame ==============================
let current: IA | null = null;
const ray = new THREE.Raycaster(); ray.far = 2.2;
let shadowsDirty = true;
let nearDist = 9, nearSmooth = 1;
const lockTarget = V(), lockQ = new THREE.Quaternion(), desiredQ = new THREE.Quaternion(), desiredP = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
let time = 0;

function updateFlashlight(dt: number) {
  // weighted aim lag
  aim.slerp(camera.quaternion, 1 - Math.exp(-dt * 13));
  const on = S.flashOn && S.battery > 0 && S.forceOff <= 0 && S.mode !== 'peek' && S.mode !== 'end';
  if (S.forceOff > 0) S.forceOff -= dt;
  if (on) S.battery = Math.max(0, S.battery - dt * (S.uv ? 0.38 : 0.25));
  let f = 1;
  if (S.battery < 20) {
    if (S.flickT <= 0 && Math.random() < dt * 2.2) S.flickT = 0.05 + Math.random() * 0.3;
    if (S.flickT > 0) { S.flickT -= dt; f = Math.random() < 0.5 ? 0.04 : 0.35; }
    f *= 0.75 + (S.battery / 20) * 0.25;
  }
  f *= 0.97 + Math.sin(time * 31) * 0.015 + Math.sin(time * 7.3) * 0.015;
  const base = S.uv ? 30 : 44;
  const near = S.mode === 'lock' ? 0.05 : THREE.MathUtils.clamp(Math.pow(nearDist / 2.6, 2), 0.03, 1);
  nearSmooth += (near - nearSmooth) * Math.min(1, dt * 8);
  const inten = on ? base * f * nearSmooth : 0;
  flash.intensity = inten;
  flash.color.setHex(S.uv ? 0x7a4bff : 0xffe4c0);
  FL.lightCol.value.copy(flash.color);
  lensMat.emissive.copy(flash.color); lensMat.emissiveIntensity = on ? 0.5 * f : 0;
  // position: just right/below the eye, aiming where the (lagged) hand points
  fModel.updateMatrixWorld(true);
  const p = fBody.localToWorld(V(0, 0, -0.105));
  const aimF = V(0, 0, -1).applyQuaternion(aim);
  const conv = THREE.MathUtils.clamp(nearDist, 0.4, 6);
  const dir = camera.position.clone().addScaledVector(aimF, conv).sub(p).normalize();
  flash.position.copy(p); flash.target.position.copy(p).addScaledVector(dir, 5);
  beam.position.copy(p); beam.quaternion.setFromUnitVectors(V(0, 0, -1), dir); beam.visible = on;
  FL.lightPos.value.copy(p); FL.lightDir.value.copy(dir); FL.inten.value = inten / 44; FL.uvOn.value = S.uv ? 1 : 0;
  // hand sway: the model shows the lag between head and hand
  const rel = camera.quaternion.clone().invert().multiply(aim);
  fBody.quaternion.copy(rel);
  const bob = Math.sin(player.phase) * 0.006 * Math.min(1, player.speed);
  fModel.position.set(0.23 + bob, -0.25 + Math.abs(Math.cos(player.phase)) * 0.006 * Math.min(1, player.speed) - player.crouch * 0.01, -0.4);
  // battery LEDs on the flashlight body
  const segs = Math.ceil(S.battery / 25);
  const col = S.battery > 50 ? 0x9fd39a : S.battery > 20 ? 0xe0b050 : 0xd04030;
  leds.forEach((m, i) => { m.emissive.setHex(col); m.emissiveIntensity = i < segs ? (S.battery < 20 ? (Math.sin(time * 6) > 0 ? 1.2 : 0.1) : 0.9) : 0; });
}

function updateLights(dt: number) {
  for (const h of L.lights.hall) {
    if (!S.power) h.target = 0;
    if (h.target > h.level) h.level = Math.min(h.target, h.level + dt * 2); else h.level = h.target;
    let out = h.level;
    if (h.flick > 0) { h.flick -= dt; out *= Math.random() < 0.45 ? 0.03 : 1; }
    if (h.broken && out > 0) { const n = Math.sin(time * 1.7) + Math.sin(time * 4.3); if (n > 1.3) out *= Math.random() < 0.6 ? 0.05 : 0.6; }
    h.light.intensity = out * 24; h.tubeMat.emissiveIntensity = out * 2.6;
    if (h.buzz) h.buzz.gain.value = out * 0.035;
  }
  // swinging bulb in the sealed room
  const b = L.lights.bulbC;
  if (b.intensity > 0) {
    b.position.x = 10.5 + Math.sin(time * 1.4) * 0.12; L.lights.bulbMesh.position.copy(b.position);
    const fl = Math.random() < 0.06 ? 0.2 : 1; b.intensity = 5 * fl;
    (L.lights.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 3 * fl;
  }
  // static shadow maps only redraw when something moved
  const doorsMoving = Object.values(L.doors).some((d) => d.moving);
  if (doorsMoving || shadowsDirty || FG.mode === 'walk' || FG.mode === 'lunge') {
    for (const h of L.lights.hall) h.light.shadow.needsUpdate = true;
    L.lights.moon.shadow.needsUpdate = true; shadowsDirty = false;
  }
}

function updateProps(dt: number) {
  const o = L.obj;
  for (const g of [o.drawerA, o.drawerB]) { g.userData.open += (g.userData.target - g.userData.open) * Math.min(1, dt * 6); g.position.z = g.userData.base + g.userData.open * 0.27; }
  o.lidPivot.rotation.y += ((S.lidOpen ? -1.9 : 0) - o.lidPivot.rotation.y) * Math.min(1, dt * 7);
  const arm = o.leverArm; if (arm.userData.target === undefined) arm.userData.target = 0.5;
  arm.rotation.x += (arm.userData.target - arm.rotation.x) * Math.min(1, dt * 14);
  o.dials.forEach((d, i) => { const t = -0.9 * Math.PI + S.lockTotal[i] * 0.2 * Math.PI; d.rotation.x += (t - d.rotation.x) * Math.min(1, dt * 14); });
  const sh = o.lockG.children[o.lockG.children.length - 1];
  sh.position.y += ((o.lockG.userData.open ? 0.15 : 0.12) - sh.position.y) * Math.min(1, dt * 10);
  for (const d of Object.values(L.doors)) d.update(dt);
}

function updateInteraction() {
  current = null;
  if (S.mode !== 'play') { setPrompt(''); nearDist = 9; return; }
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = ray.intersectObjects(rayTargets, true);
  nearDist = hits.length ? hits[0].distance : 9;
  for (const h of hits) {
    const ia = h.object.userData.ia as IA | undefined;
    if (!ia) break; // occluded by a wall or furniture
    if (!h.object.visible && !(h.object as any).isMesh) continue;
    const pr = ia.prompt();
    if (pr) { current = ia; setPrompt(pr); return; }
    break;
  }
  setPrompt('');
}

function updateCamera(dt: number) {
  const fx = S.fx;
  fx.shake *= Math.pow(0.04, dt); fx.fov *= Math.pow(0.02, dt); fx.ca *= Math.pow(0.05, dt); fx.distort *= Math.pow(0.03, dt);
  if (S.mode === 'lock') {
    L.obj.lockG.getWorldPosition(lockTarget);
    desiredP.copy(lockTarget).add(V(0, 0.03, -0.34));
    lockCam.position.copy(desiredP); lockCam.lookAt(lockTarget); desiredQ.copy(lockCam.quaternion);
  } else if (S.mode === 'peek') {
    desiredP.copy(peekPos);
    lockCam.position.copy(peekPos); lockCam.lookAt(10.6, 1.05, 3.0); desiredQ.copy(lockCam.quaternion);
  } else {
    const sp = Math.min(1, player.speed / 1.5);
    const bobY = Math.abs(Math.sin(player.phase)) * 0.04 * sp, bobX = Math.cos(player.phase) * 0.025 * sp;
    const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    desiredP.set(player.pos.x + rx * bobX, player.eye + bobY - 0.02, player.pos.z + rz * bobX);
    const br = 1 + S.danger * 2.5 + (player.sprinting ? 1.5 : 0);
    const swayP = (Math.sin(time * 1.6) * 0.004 + Math.sin(time * 0.37) * 0.003) * br;
    const swayY = (Math.sin(time * 0.9) * 0.003 + Math.sin(time * 0.23) * 0.004) * br;
    eul.set(player.pitch + swayP, player.yaw + swayY, Math.cos(player.phase) * 0.006 * sp + Math.sin(time * 0.5) * 0.004);
    desiredQ.setFromEuler(eul);
  }
  if (S.mode === 'lock' || S.camSmooth > 0) {
    const k = 1 - Math.exp(-dt * 9);
    camera.position.lerp(desiredP, k); camera.quaternion.slerp(desiredQ, k);
    if (S.mode !== 'lock') S.camSmooth = Math.max(0, S.camSmooth - dt);
  } else { camera.position.copy(desiredP); camera.quaternion.copy(desiredQ); }
  if (fx.shake > 0.002) {
    const s = fx.shake;
    camera.position.x += (Math.random() - 0.5) * 0.06 * s; camera.position.y += (Math.random() - 0.5) * 0.06 * s;
    camera.rotateZ((Math.random() - 0.5) * 0.05 * s); camera.rotateX((Math.random() - 0.5) * 0.04 * s);
  }
  camera.fov = 65 + (player.sprinting ? 3 : 0) + fx.fov - (S.mode === 'lock' ? 15 : 0);
  camera.updateProjectionMatrix();
}

function updatePeek(dt: number) {
  peekT += dt;
  if (S.peeks === 1) {
    if (peekT > 3.1 && !L.obj.eye.visible) {
      const e = L.obj.eye; camera.getWorldDirection(fwd);
      e.position.copy(camera.position).addScaledVector(fwd, 0.13); e.lookAt(camera.position); e.visible = true;
      shock(1.1); L.obj.chairC.rotation.y = Math.PI;
      later(0.5, () => endPeek(true));
    }
  } else if (peekT > 3.5) endPeek(false);
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!L) return;
  if (S.paused) { post.composer.render(dt); return; }
  step(dt);
  post.composer.render(dt);
}
function step(dt: number) {
  time += dt; FL.time.value = time;
  for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); } }

  const canMove = S.mode === 'play';
  const extra: Box2[] = [...L.colliders];
  for (const d of Object.values(L.doors)) if (d.blocking) extra.push(d.collider);
  const k = (c: string) => keys.has(c);
  if (S.mode === 'play' && !lockOK) { const t = dt * 1.8; if (k('ArrowLeft')) player.look(-t, 0); if (k('ArrowRight')) player.look(t, 0); if (k('ArrowUp')) player.look(0, -t); if (k('ArrowDown')) player.look(0, t); }
  player.update(dt, { f: k('KeyW'), b: k('KeyS'), l: k('KeyA'), r: k('KeyD'), sprint: k('ShiftLeft') || k('ShiftRight'), crouch: k('KeyC') || k('ControlLeft') }, extra, !canMove);
  if (S.mode === 'peek') updatePeek(dt);
  if (I) inspectPivot.position.z += (-I.dist - inspectPivot.position.z) * Math.min(1, dt * 10);
  if (S.mode !== 'title') director(dt);
  updateProps(dt);
  updateFig(dt);
  updateCamera(dt);
  updateFlashlight(dt);
  updateLights(dt);
  scene.updateMatrixWorld();
  updateInteraction();

  S.danger += (S.dangerBase - S.danger) * Math.min(1, dt * 0.12);
  audio.danger = S.danger; audio.update(dt);
  camera.getWorldDirection(fwd); audio.listener(camera.position, fwd);
  FL.camPos.value.copy(camera.position);

  // post
  S.fade += Math.sign(S.fadeTarget - S.fade) * Math.min(Math.abs(S.fadeTarget - S.fade), dt * S.fadeSpeed);
  const u = post.u;
  u.time.value = time; u.fade.value = S.fade;
  u.ca.value = 0.0016 + S.fx.ca + S.danger * 0.002; u.distort.value = S.fx.distort;
  u.vignette.value = 0.55 + S.danger * 0.25 + (S.mode === 'inspect' ? 0.15 : 0);
  u.grain.value = 0.065 + S.danger * 0.03;
}
const clock = new THREE.Clock();

// ============================== load ==============================
async function load() {
  const pct = $('pct');
  const fonts = Promise.all([document.fonts.load('40px "Reenie Beanie"'), document.fonts.load('40px "Special Elite"')]).catch(() => {});
  await Promise.race([fonts, new Promise((r) => setTimeout(r, 3000))]);
  const T = {} as TexBank;
  const steps: [keyof TexBank, () => TX.TexSet][] = [
    ['wall', TX.wallpaper], ['conc', TX.concrete], ['hall', TX.hallFloor], ['wood', TX.woodFloor],
    ['ceil', TX.ceiling], ['door', TX.doorPaint], ['metal', TX.rustyMetal], ['fab', TX.fabric],
  ];
  for (let i = 0; i < steps.length; i++) { pct.textContent = Math.round((i / (steps.length + 1)) * 100) + '%'; await TX.tick(); T[steps[i][0]] = steps[i][1](); }
  L = buildLevel(scene, T);
  player.pos.set(L.spawn.x, 0, L.spawn.z); player.yaw = player.tYaw = L.spawn.yaw;
  player.onStep = (vol) => {
    const c = cellAt(Math.floor(player.pos.x), Math.floor(player.pos.z));
    const wet = Math.hypot(player.pos.x - 13, (player.pos.z - 9) * 1.6) < 1.1;
    const surf = wet ? 'wet' : c === ',' ? 'wood' : 'concrete';
    if (!audio.ready) return;
    audio.footstep(surf, vol);
    if (surf === 'wood' && Math.random() < 0.22 * vol) audio.boardCreak(vol);
  };
  FL.moonPos.value.copy(L.lights.moon.position);
  FL.moonDir.value.copy(L.lights.moon.target.position).sub(L.lights.moon.position).normalize();
  setupInteractions();
  pct.textContent = '100%';
  // optional .glb swaps
  const g = await loadOptional(ASSETS.figure); if (g) figMixer = swapProxy(fig, g, 1.95);
  const fl = await loadOptional(ASSETS.flashlight); if (fl) { fBody.clear(); fBody.add(fl.scene); }
  updateCamera(0); updateFlashlight(0.016);
  renderer.compile(scene, camera);
  $('load').hidden = true; $('start').hidden = false;
  frame();
}
load();
