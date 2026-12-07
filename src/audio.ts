/** Fully synthesized Web Audio soundscape: no audio files needed. */
type V3 = { x: number; y: number; z: number };

export class GameAudio {
  ctx: AudioContext;
  master: GainNode; amb: GainNode; sfx: GainNode; wetIn: GainNode;
  white: AudioBuffer; brown: AudioBuffer;
  radioGain: GainNode; buzzGains: GainNode[] = [];
  danger = 0; private nextBeat = 0; private nextDrip = 0;
  dripPanner: PannerNode;
  ready = false;

  init() {
    if (this.ready) return;
    const ctx = (this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);
    this.amb = ctx.createGain(); this.amb.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    // reverb
    const conv = ctx.createConvolver();
    const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    conv.buffer = ir;
    this.wetIn = ctx.createGain(); this.wetIn.gain.value = 0.35;
    const wetOut = ctx.createGain(); wetOut.gain.value = 0.55;
    this.wetIn.connect(conv).connect(wetOut).connect(this.master);
    // noise buffers
    const n = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, n, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, n, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
    this.ready = true;
    this.startAmbience();
  }

  get now() { return this.ctx.currentTime; }

  panner(p: V3, bus: AudioNode = this.sfx, ref = 1.2, roll = 1.4) {
    const pn = this.ctx.createPanner();
    pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = roll; pn.maxDistance = 80;
    this.setPos(pn, p);
    pn.connect(bus); pn.connect(this.wetIn);
    return pn;
  }
  setPos(pn: PannerNode, p: V3) {
    if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y; pn.positionZ.value = p.z; }
    else (pn as any).setPosition(p.x, p.y, p.z);
  }
  listener(p: V3, f: V3) {
    if (!this.ready) return;
    const l = this.ctx.listener as any;
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }

  // ---------- primitives ----------
  tone(dest: AudioNode, type: OscillatorType, f0: number, f1: number, t0: number, dur: number, vol: number, atk = 0.005) {
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + atk); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  }
  noise(dest: AudioNode, t0: number, dur: number, vol: number, type: BiquadFilterType, freq: number, Q = 1, atk = 0.003, buf?: AudioBuffer, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = buf || this.white; s.loop = true; s.playbackRate.value = rate;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + atk); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(dest); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
    return { s, f, g };
  }

  // ---------- ambience ----------
  private startAmbience() {
    const c = this.ctx, t = c.currentTime;
    // low room drone
    const s = c.createBufferSource(); s.buffer = this.brown; s.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
    const g = c.createGain(); g.gain.value = 0.22;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.05; const lg = c.createGain(); lg.gain.value = 60; lfo.connect(lg).connect(lp.frequency); lfo.start();
    s.connect(lp).connect(g).connect(this.amb); s.start();
    for (const f of [41, 41.6, 61.7]) { const o = c.createOscillator(); o.frequency.value = f; const og = c.createGain(); og.gain.value = 0.025; o.connect(og).connect(this.amb); o.start(); }
    // wind through broken window
    const ws = c.createBufferSource(); ws.buffer = this.white; ws.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 7;
    const wl = c.createOscillator(); wl.frequency.value = 0.09; const wlg = c.createGain(); wlg.gain.value = 180; wl.connect(wlg).connect(bp.frequency); wl.start();
    const wg = c.createGain(); wg.gain.value = 0.035;
    const wp = this.panner({ x: 0.5, y: 1.7, z: 5 }, this.amb, 2, 0.8);
    ws.connect(bp).connect(wg).connect(wp); ws.start();
    // radio static in the study
    const rs = c.createBufferSource(); rs.buffer = this.white; rs.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 1700; rf.Q.value = 0.7;
    this.radioGain = c.createGain(); this.radioGain.gain.value = 0.05;
    const rp = this.panner({ x: 20.7, y: 1.2, z: 3.6 }, this.amb, 0.8, 1.6);
    rs.connect(rf).connect(this.radioGain).connect(rp); rs.start();
    const hum = c.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 60;
    const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 300;
    const hg = c.createGain(); hg.gain.value = 0.25; hum.connect(hf).connect(hg).connect(this.radioGain); hum.start();
    const wob = c.createOscillator(); wob.frequency.value = 0.3; const wobg = c.createGain(); wobg.gain.value = 600; wob.connect(wobg).connect(rf.frequency); wob.start();
    // drip
    this.dripPanner = this.panner({ x: 13, y: 0.1, z: 9 }, this.amb, 1, 1.5);
    this.nextDrip = t + 2;
  }
  /** fluorescent ballast buzz, one per hallway fixture */
  addBuzz(p: V3) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 480; f.Q.value = 3;
    const g = c.createGain(); g.gain.value = 0;
    o.connect(f).connect(g).connect(this.panner(p, this.amb, 0.7, 1.8)); o.start();
    this.buzzGains.push(g);
    return g;
  }
  setAmbience(level: number, secs: number) {
    const t = this.now; this.amb.gain.cancelScheduledValues(t);
    this.amb.gain.setValueAtTime(this.amb.gain.value, t);
    this.amb.gain.linearRampToValueAtTime(level, t + Math.max(0.01, secs));
  }
  setRadio(v: number, secs = 0.5) { const t = this.now; this.radioGain.gain.cancelScheduledValues(t); this.radioGain.gain.setValueAtTime(this.radioGain.gain.value, t); this.radioGain.gain.linearRampToValueAtTime(v, t + secs); }

  update(dt: number) {
    if (!this.ready) return;
    const t = this.now;
    if (t > this.nextDrip) {
      this.tone(this.dripPanner, 'sine', 1400 + Math.random() * 500, 520, t, 0.12, 0.12, 0.002);
      this.nextDrip = t + 1.2 + Math.random() * 2.5;
    }
    if (this.danger > 0.04 && t >= this.nextBeat) {
      const bpm = 62 + this.danger * 88, vol = Math.min(0.9, this.danger * 0.9);
      this.beat(t, vol); this.beat(t + 0.24 * (60 / bpm) + 0.06, vol * 0.7);
      this.nextBeat = t + 60 / bpm;
    } else if (this.danger <= 0.04) this.nextBeat = t;
  }
  private beat(t: number, vol: number) {
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 140; f.connect(this.master);
    this.tone(f, 'sine', 78, 40, t, 0.2, vol, 0.008);
  }

  // ---------- one-shots ----------
  click(dest: AudioNode = this.sfx, vol = 0.25) {
    const t = this.now;
    this.noise(dest, t, 0.03, vol, 'highpass', 2500, 1, 0.001);
    this.tone(dest, 'square', 3200, 1800, t, 0.025, vol * 0.25, 0.001);
  }
  clunk(dest: AudioNode = this.sfx, vol = 0.6) {
    const t = this.now;
    this.tone(dest, 'sine', 110, 45, t, 0.25, vol, 0.003);
    this.noise(dest, t, 0.12, vol * 0.5, 'bandpass', 900, 2, 0.002);
    this.tone(dest, 'triangle', 1100, 900, t + 0.01, 0.15, vol * 0.15);
  }
  footstep(surface: 'wood' | 'concrete' | 'wet', vol: number) {
    const t = this.now, d = this.sfx;
    if (surface === 'wood') { this.noise(d, t, 0.1, 0.22 * vol, 'lowpass', 650, 1, 0.004, this.white, 0.9 + Math.random() * 0.2); this.tone(d, 'sine', 95, 60, t, 0.09, 0.2 * vol); }
    else if (surface === 'wet') { this.noise(d, t, 0.16, 0.2 * vol, 'bandpass', 1300, 0.8, 0.006); this.noise(d, t + 0.03, 0.12, 0.1 * vol, 'highpass', 4000, 1, 0.01); }
    else { this.noise(d, t, 0.07, 0.25 * vol, 'bandpass', 1900 + Math.random() * 500, 1.2, 0.002); this.noise(d, t, 0.06, 0.08 * vol, 'lowpass', 300, 1, 0.002); }
  }
  creak(dest: AudioNode = this.sfx, dur = 1.2, vol = 0.22, base = 110) {
    const c = this.ctx, t = this.now;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 1.5, t + dur * 0.55); o.frequency.linearRampToValueAtTime(base * 1.15, t + dur);
    const am = c.createGain(); am.gain.value = 0.5;
    const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.setValueAtTime(13, t); lfo.frequency.linearRampToValueAtTime(34, t + dur);
    const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 720; bp.Q.value = 8;
    const bp2 = c.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 1650; bp2.Q.value = 10;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(vol, t + 0.08); env.gain.setValueAtTime(vol, t + dur * 0.8); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(am); am.connect(bp).connect(env); am.connect(bp2).connect(env); env.connect(dest);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  }
  boardCreak(vol: number) { this.creak(this.sfx, 0.35 + Math.random() * 0.3, 0.07 * vol, 150 + Math.random() * 70); }
  slam(dest: AudioNode = this.sfx, vol = 0.9) {
    const t = this.now;
    this.noise(dest, t, 0.6, vol * 0.7, 'lowpass', 500, 1, 0.002, this.brown);
    this.tone(dest, 'sine', 70, 35, t, 0.5, vol, 0.002);
    this.noise(dest, t, 0.08, vol * 0.3, 'bandpass', 2400, 2, 0.001);
  }
  rattle(dest: AudioNode = this.sfx) {
    const t = this.now;
    for (let i = 0; i < 5; i++) {
      const tt = t + i * 0.065 + Math.random() * 0.02;
      this.noise(dest, tt, 0.04, 0.3, 'highpass', 2200, 1, 0.001);
      this.tone(dest, 'triangle', 1300 + Math.random() * 300, 900, tt, 0.05, 0.08);
      this.tone(dest, 'sine', 140, 80, tt, 0.06, 0.2);
    }
  }
  dialTick() { const t = this.now; this.noise(this.sfx, t, 0.02, 0.2, 'highpass', 4000, 1, 0.001); this.tone(this.sfx, 'triangle', 2400, 2000, t, 0.03, 0.06, 0.001); }
  drawer(dest: AudioNode = this.sfx, open = true) {
    const c = this.ctx, t = this.now;
    const n = this.noise(dest, t, 0.45, 0.25, 'bandpass', open ? 520 : 460, 2.5, 0.04, this.white, 0.8);
    const lfo = c.createOscillator(); lfo.frequency.value = 38; const lg = c.createGain(); lg.gain.value = 120; lfo.connect(lg).connect(n.f.frequency); lfo.start(t); lfo.stop(t + 0.5);
    this.tone(dest, 'sine', 160, 80, t + 0.42, 0.12, 0.35);
  }
  rustle(dest: AudioNode = this.sfx) { const t = this.now; for (let i = 0; i < 3; i++) this.noise(dest, t + i * 0.06, 0.12, 0.08, 'bandpass', 3000 + Math.random() * 1500, 0.9, 0.01); }
  pop(dest: AudioNode = this.sfx) {
    const t = this.now;
    this.noise(dest, t, 0.08, 0.6, 'highpass', 1200, 1, 0.001);
    this.tone(dest, 'sine', 90, 40, t, 0.2, 0.5);
    for (let i = 0; i < 5; i++) this.tone(dest, 'sine', 3000 + Math.random() * 3000, 2500, t + 0.05 + Math.random() * 0.3, 0.06, 0.04);
  }
  powerUp(dest: AudioNode = this.sfx) {
    const t = this.now;
    this.clunk(dest, 0.8);
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(40, t); o.frequency.exponentialRampToValueAtTime(120, t + 1.6);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.connect(f).connect(g).connect(dest); o.start(t); o.stop(t + 2.3);
    for (let i = 0; i < 6; i++) this.noise(dest, t + 0.3 + i * 0.18 + Math.random() * 0.1, 0.03, 0.2, 'highpass', 3000, 1, 0.001);
  }
  knock(dest: AudioNode, count = 3, gap = 0.9) {
    const t = this.now;
    for (let i = 0; i < count; i++) {
      const tt = t + i * gap;
      this.tone(dest, 'sine', 120, 55, tt, 0.25, 0.9, 0.002);
      this.noise(dest, tt, 0.15, 0.5, 'lowpass', 600, 1, 0.002, this.brown);
    }
  }
  distantSteps(from: V3, to: V3, n = 8, gap = 0.62) {
    const pn = this.panner(from, this.amb, 2, 1);
    const t = this.now;
    if (pn.positionX) {
      pn.positionX.setValueAtTime(from.x, t); pn.positionX.linearRampToValueAtTime(to.x, t + n * gap);
      pn.positionY.setValueAtTime(from.y, t); pn.positionY.linearRampToValueAtTime(to.y, t + n * gap);
      pn.positionZ.setValueAtTime(from.z, t); pn.positionZ.linearRampToValueAtTime(to.z, t + n * gap);
    }
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 280; f.connect(pn);
    for (let i = 0; i < n; i++) {
      const tt = t + i * gap + Math.random() * 0.05;
      this.tone(f, 'sine', 90, 45, tt, 0.22, 0.8, 0.004);
      this.noise(f, tt, 0.12, 0.4, 'lowpass', 400, 1, 0.003, this.brown);
    }
  }
  stinger(vol = 1) {
    const c = this.ctx, t = this.now;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 6); }
    shaper.curve = curve;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55 * vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    shaper.connect(g); g.connect(this.master); g.connect(this.wetIn);
    for (const f of [98, 138.6, 207.7, 293.7, 415.3, 587.3, 830.6, 1174.7, 1661]) {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * (1 + (Math.random() - 0.5) * 0.03), t); o.frequency.exponentialRampToValueAtTime(f * 0.94, t + 2.5);
      const og = c.createGain(); og.gain.value = 0.12; o.connect(og).connect(shaper); o.start(t); o.stop(t + 2.9);
    }
    this.noise(this.master, t, 0.7, 0.5 * vol, 'bandpass', 2800, 0.6, 0.004);
    this.noise(this.wetIn, t, 1.4, 0.4 * vol, 'highpass', 1500, 0.6, 0.01);
    this.tone(this.master, 'sine', 70, 28, t, 1.2, 0.9 * vol, 0.004);
  }
  /** Cassette: hiss, the triangle's three chimes (twice), then a whisper. Returns duration. */
  tape(dest: AudioNode, count = 3) {
    const c = this.ctx, t = this.now;
    this.click(dest, 0.4);
    this.noise(dest, t + 0.2, 4 + count * 1.8, 0.03, 'highpass', 3500, 0.7, 0.3);
    this.noise(dest, t + 0.2, 4 + count * 1.8, 0.05, 'lowpass', 180, 1, 0.3, this.brown);
    const wow = c.createOscillator(); wow.frequency.value = 0.8; const wg = c.createGain(); wg.gain.value = 9; wow.connect(wg); wow.start(t); wow.stop(t + 30);
    const gap = count > 5 ? 0.55 : 0.8, span = count * gap + 1.2;
    for (const base of [1.6, 1.6 + span]) for (let i = 0; i < count; i++) {
      const f = 587.3;
      const o = this.tone(dest, 'triangle', f, f * 0.995, t + base + i * gap, 1.2, 0.18, 0.01);
      wg.connect(o.detune);
      this.tone(dest, 'sine', f * 2.01, f * 2, t + base + i * gap, 0.8, 0.05, 0.01);
    }
    const wEnd = 1.6 + span * 2 + 0.4;
    for (const [fr, q] of [[700, 9], [1150, 10], [2400, 12]] as const) {
      const n = this.noise(dest, t + wEnd, 2.2, 0.0001, 'bandpass', fr, q, 0.05);
      n.g.gain.cancelScheduledValues(t);
      n.g.gain.setValueAtTime(0.0001, t + wEnd);
      for (let k = 0; k < 10; k++) n.g.gain.linearRampToValueAtTime(Math.random() * 0.35, t + wEnd + k * 0.2);
      n.g.gain.linearRampToValueAtTime(0.0001, t + wEnd + 2.2);
    }
    setTimeout(() => this.click(dest, 0.4), (wEnd + 2.5) * 1000);
    return wEnd + 2.6;
  }

  // ---------- v2 ----------
  ring(dest: AudioNode, secs = 2) {
    const t = this.now;
    for (let k = 0; k < secs / 3; k++) for (let i = 0; i < 2; i++) {
      const tt = t + k * 3 + i * 0.45;
      const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = 440;
      const lfo = this.ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 20; const lg = this.ctx.createGain(); lg.gain.value = 0.5;
      const g = this.ctx.createGain(); g.gain.value = 0;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 2;
      lfo.connect(lg).connect(g.gain);
      g.gain.setValueAtTime(0.0, tt); g.gain.linearRampToValueAtTime(0.15, tt + 0.01); g.gain.setValueAtTime(0.15, tt + 0.38); g.gain.linearRampToValueAtTime(0, tt + 0.4);
      o.connect(f).connect(g).connect(dest); o.start(tt); lfo.start(tt); o.stop(tt + 0.42); lfo.stop(tt + 0.42);
    }
  }
  whisper(dest: AudioNode, dur = 1.6, vol = 0.3) {
    const t = this.now;
    for (const [fr, q] of [[900, 6], [1500, 8], [2600, 9]] as const) {
      const n = this.noise(dest, t, dur, 0.0001, 'bandpass', fr * (0.9 + Math.random() * 0.2), q, 0.05);
      n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(0.0001, t);
      for (let k = 0; k < dur * 6; k++) n.g.gain.linearRampToValueAtTime(Math.random() * vol, t + k / 6);
      n.g.gain.linearRampToValueAtTime(0.0001, t + dur);
    }
  }
  breath(dest: AudioNode, n = 3, vol = 0.25) {
    const t = this.now;
    for (let i = 0; i < n; i++) { this.noise(dest, t + i * 1.4, 0.7, vol, 'bandpass', 700, 1.2, 0.3, this.white, 0.7); this.noise(dest, t + i * 1.4 + 0.75, 0.55, vol * 0.7, 'bandpass', 500, 1.2, 0.2, this.white, 0.6); }
  }
  runSteps(dest: AudioNode, n = 8) {
    const t = this.now;
    for (let i = 0; i < n; i++) { const tt = t + i * 0.28; const v = 0.15 + (i / n) * 0.6; this.noise(dest, tt, 0.08, v * 0.4, 'lowpass', 500, 1, 0.003, this.brown); this.tone(dest, 'sine', 90, 50, tt, 0.1, v * 0.5); }
  }
  stairs(n = 10) { const t = this.now; for (let i = 0; i < n; i++) { const tt = t + i * 0.32; this.noise(this.sfx, tt, 0.09, 0.12, 'bandpass', 1300, 1.2, 0.003); this.tone(this.sfx, 'sine', 110, 70, tt, 0.08, 0.12); } }
  note(dest: AudioNode, f: number, vol = 0.25, dur = 1.2) { const t = this.now; this.tone(dest, 'triangle', f, f, t, dur, vol, 0.004); this.tone(dest, 'sine', f * 3.01, f * 3, t, dur * 0.4, vol * 0.25, 0.004); }
  buzz(dest: AudioNode = this.sfx) { const t = this.now; this.tone(dest, 'sawtooth', 90, 88, t, 0.45, 0.25, 0.005); }
  chime(dest: AudioNode = this.sfx) { const t = this.now; [784, 988, 1175].forEach((f, i) => this.tone(dest, 'sine', f, f, t + i * 0.12, 1.6, 0.18, 0.005)); }
  glitch() { const t = this.now; for (let i = 0; i < 12; i++) this.tone(this.master, 'square', 200 + Math.random() * 2000, 100 + Math.random() * 300, t + i * 0.04, 0.05, 0.12, 0.001); this.noise(this.master, t, 0.5, 0.3, 'highpass', 500, 0.5, 0.002); }
  /** continuous radio voice/melody source; returns gain to drive by proximity to station */
  radioStation(dest: AudioNode) {
    const g = this.ctx.createGain(); g.gain.value = 0; g.connect(dest);
    const notes = [392, 440, 523.3, 440, 392, 349.2, 392];
    let i = 0;
    const id = window.setInterval(() => { if (!this.ready) return; const f = notes[i++ % notes.length]; this.tone(g, 'sine', f, f, this.now, 0.7, 0.5, 0.01); }, 700);
    return { g, stop: () => { clearInterval(id); g.disconnect(); } };
  }
  battery() { this.click(this.sfx, 0.3); this.tone(this.sfx, 'triangle', 700, 500, this.now + 0.08, 0.06, 0.1); }
  dawn() {
    const t = this.now;
    for (let i = 0; i < 6; i++) {
      const f = [2600, 3100, 2900, 3400, 2700, 3300][i];
      this.tone(this.sfx, 'sine', f, f * 1.25, t + 1 + i * 0.7 + Math.random() * 0.3, 0.12, 0.02);
    }
  }
}
