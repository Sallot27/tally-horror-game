import * as THREE from 'three';
import { isWall, Box2 } from './level';

export interface MoveInput { f: boolean; b: boolean; l: boolean; r: boolean; sprint: boolean; crouch: boolean; }

/** Heavy, grounded first-person body: inertia, stamina, crouch, head bob, footstep cadence. */
export class Player {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0; pitch = 0; tYaw = 0; tPitch = 0;
  crouch = 0; stamina = 1; phase = 0; speed = 0; sprinting = false;
  radius = 0.28;
  wallFn: (x: number, z: number) => boolean = isWall;
  onStep: (vol: number) => void = () => {};
  private lastSin = 0;

  get eye() { return 1.62 - this.crouch * 0.6; }

  look(dx: number, dy: number) {
    this.tYaw -= dx; this.tPitch = THREE.MathUtils.clamp(this.tPitch - dy, -1.35, 1.35);
  }

  update(dt: number, inp: MoveInput, extra: Box2[], frozen = false) {
    const k = 1 - Math.exp(-dt * 16);
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    this.crouch += ((inp.crouch ? 1 : 0) - this.crouch) * Math.min(1, dt * 7);
    const dir = new THREE.Vector3();
    if (!frozen) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      if (inp.f) { dir.x += fx; dir.z += fz; }
      if (inp.b) { dir.x -= fx; dir.z -= fz; }
      if (inp.r) { dir.x -= fz; dir.z += fx; }
      if (inp.l) { dir.x += fz; dir.z -= fx; }
    }
    const moving = dir.lengthSq() > 0;
    this.sprinting = moving && inp.sprint && inp.f && !inp.crouch && this.stamina > 0.05;
    const max = inp.crouch ? 0.9 : this.sprinting ? 3.0 : 1.5;
    this.stamina = THREE.MathUtils.clamp(this.stamina + (this.sprinting ? -0.2 : 0.12) * dt, 0, 1);
    if (moving) dir.normalize().multiplyScalar(max);
    this.vel.lerp(dir, 1 - Math.exp(-dt * (moving ? 5 : 8)));
    this.pos.addScaledVector(this.vel, dt);
    this.collide(extra);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * this.speed * 4.4;
    const s = Math.sin(this.phase);
    if (this.speed > 0.35 && Math.sign(s) !== Math.sign(this.lastSin)) this.onStep(this.crouch > 0.5 ? 0.35 : this.sprinting ? 1.4 : 0.85);
    this.lastSin = s;
  }

  private push(b: Box2) {
    const p = this.pos, r = this.radius;
    const cx = Math.max(b[0], Math.min(p.x, b[2])), cz = Math.max(b[1], Math.min(p.z, b[3]));
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d); }
    else {
      const l = p.x - b[0] + r, rr = b[2] - p.x + r, t = p.z - b[1] + r, bb = b[3] - p.z + r;
      const m = Math.min(l, rr, t, bb);
      if (m === l) p.x = b[0] - r; else if (m === rr) p.x = b[2] + r; else if (m === t) p.z = b[1] - r; else p.z = b[3] + r;
    }
  }
  collide(extra: Box2[]) {
    for (let it = 0; it < 2; it++) {
      const cx = Math.floor(this.pos.x), cz = Math.floor(this.pos.z);
      for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) if (this.wallFn(x, z)) this.push([x, z, x + 1, z + 1]);
      for (const b of extra) this.push(b);
    }
  }
}
