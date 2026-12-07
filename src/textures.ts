import * as THREE from 'three';

// ---------- noise ----------
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x: number, y: number, s: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
const md = (a: number, p: number) => ((a % p) + p) % p;
export function vnoise(x: number, y: number, px: number, py: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = md(xi, px), x1 = md(xi + 1, px), y0 = md(yi, py), y1 = md(yi + 1, py);
  const a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** tileable fbm; u,v in [0,1), px/py integer base periods */
export function fbm(u: number, v: number, px: number, py: number, s: number, oct = 4) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(u * px * f, v * py * f, px * f, py * f, s + i * 31);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}
export const ss = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------- PBR set builder ----------
export interface TexSet { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; }
type Px = { r: number; g: number; b: number; h: number; ro: number };
type PixFn = (u: number, v: number, o: Px) => void;

function toTex(data: Uint8ClampedArray, w: number, h: number, srgb: boolean) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(data as any, w, h), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildSet(w: number, h: number, fn: PixFn, nStr = 3): TexSet {
  const col = new Uint8ClampedArray(w * h * 4), ro = new Uint8ClampedArray(w * h * 4);
  const hg = new Float32Array(w * h);
  const o: Px = { r: 0, g: 0, b: 0, h: 0, ro: 0 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    fn(x / w, 1 - y / h, o);
    const i = y * w + x, j = i * 4;
    col[j] = o.r; col[j + 1] = o.g; col[j + 2] = o.b; col[j + 3] = 255;
    const r = o.ro * 255; ro[j] = r; ro[j + 1] = r; ro[j + 2] = r; ro[j + 3] = 255;
    hg[i] = o.h;
  }
  const nm = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hg[y * w + md(x - 1, w)], r = hg[y * w + md(x + 1, w)];
    const d = hg[md(y + 1, h) * w + x], t = hg[md(y - 1, h) * w + x];
    let nx = (l - r) * nStr, ny = (d - t) * nStr, nz = 1;
    const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    const j = (y * w + x) * 4;
    nm[j] = (nx * 0.5 + 0.5) * 255; nm[j + 1] = (ny * 0.5 + 0.5) * 255; nm[j + 2] = (nz * 0.5 + 0.5) * 255; nm[j + 3] = 255;
  }
  return { map: toTex(col, w, h, true), normalMap: toTex(nm, w, h, false), roughnessMap: toTex(ro, w, h, false) };
}

// ---------- surfaces ----------
/** Peeling damask wallpaper over plaster. Tile = 3m x 3m, v=0 at floor */
export function wallpaper() {
  return buildSet(640, 640, (u, v, o) => {
    const X = u * 3, Y = v * 3;
    const sx = X / 0.3, sy = Y / 0.42, row = Math.floor(sy);
    const fx = sx - Math.floor(sx) - 0.5, fy = sy - row - 0.5;
    let fx2 = sx + (row % 2) * 0.5; fx2 = fx2 - Math.floor(fx2) - 0.5;
    const d = Math.sqrt(fx2 * fx2 + fy * fy * 0.55);
    const motif = ss(0.26, 0.22, d) * (1 - ss(0.16, 0.12, d) * 0.75) + ss(0.07, 0.04, d);
    const line = 1 - ss(0.004, 0.012, 0.5 - Math.abs(fx));
    let r = lerp(112, 84, motif), g = lerp(106, 82, motif), b = lerp(76, 60, motif);
    r = lerp(r, 132, line * 0.6); g = lerp(g, 122, line * 0.6); b = lerp(b, 88, line * 0.6);
    const age = 0.78 + 0.42 * fbm(u, v, 5, 5, 11);
    r *= age; g *= age; b *= age;
    const s = fbm(u, v, 4, 4, 23, 5);
    const tide = ss(0.56, 0.61, s), ring = Math.exp(-(((s - 0.61) / 0.011) ** 2));
    const st = tide * 0.45 + ring * 0.4;
    r = lerp(r, 66, st); g = lerp(g, 54, st); b = lerp(b, 36, st);
    const dc = vnoise(u * 90, 0.5, 90, 1, 31);
    const streak = ss(0.8, 0.95, dc) * ss(0.15, 0.9, v) * fbm(u, v, 90, 6, 37);
    r = lerp(r, 58, streak * 0.7); g = lerp(g, 48, streak * 0.7); b = lerp(b, 32, streak * 0.7);
    const damp = ss(0.34, 0.0, v) * (0.5 + 0.5 * fbm(u, v, 12, 12, 41));
    r = lerp(r, 40, damp * 0.8); g = lerp(g, 46, damp * 0.8); b = lerp(b, 30, damp * 0.8);
    let h = 0.5 + motif * 0.03, ro = 0.82 - damp * 0.32 + tide * 0.05;
    const p = fbm(u, v, 6, 6, 53, 5) + damp * 0.1;
    if (p > 0.585) {
      if (p < 0.6) { r = 158; g = 148; b = 118; h = 0.95; ro = 0.9; } // curled paper edge
      else {
        const pn = 0.72 + 0.32 * fbm(u, v, 30, 30, 59);
        const sh = p < 0.62 ? 0.55 : 1;
        r = 150 * pn * sh; g = 142 * pn * sh; b = 124 * pn * sh;
        r = lerp(r, 44, damp * 0.7); g = lerp(g, 48, damp * 0.7); b = lerp(b, 34, damp * 0.7);
        h = 0.18 + pn * 0.08; ro = 0.96 - damp * 0.25;
      }
    }
    o.r = r; o.g = g; o.b = b; o.h = h; o.ro = ro;
  }, 6);
}

/** Damp poured concrete. Tile 3m x 3m */
export function concrete() {
  return buildSet(640, 640, (u, v, o) => {
    const n = fbm(u, v, 24, 24, 101, 5), n2 = fbm(u, v, 6, 6, 103);
    let gr = 90 + (n - 0.5) * 55 + (n2 - 0.5) * 42;
    let h = n * 0.5;
    const pit = vnoise(u * 230, v * 230, 230, 230, 107) > 0.86;
    if (pit) { gr *= 0.62; h -= 0.35; }
    const cr = Math.abs(fbm(u, v, 5, 5, 109, 5) - 0.5);
    const crack = 1 - ss(0.003, 0.01, cr);
    gr *= 1 - crack * 0.6; h -= crack * 0.5;
    let r = gr, g = gr * 0.99, b = gr * 0.95;
    const s = fbm(u, v, 3, 3, 113, 5), tide = ss(0.57, 0.62, s), ring = Math.exp(-(((s - 0.62) / 0.012) ** 2));
    r = lerp(r, r * 0.66, tide * 0.6 + ring * 0.5); g = lerp(g, g * 0.62, tide * 0.6 + ring * 0.5); b = lerp(b, b * 0.55, tide * 0.6 + ring * 0.5);
    const dc = vnoise(u * 40, 0.5, 40, 1, 117);
    const rust = ss(0.82, 0.97, dc) * ss(0.4, 1.0, v) * fbm(u, v, 40, 8, 119);
    r = lerp(r, 92, rust * 0.8); g = lerp(g, 56, rust * 0.8); b = lerp(b, 32, rust * 0.8);
    const damp = ss(0.42, 0.0, v) * (0.55 + 0.45 * fbm(u, v, 10, 10, 121));
    r = lerp(r, 36, damp * 0.75); g = lerp(g, 42, damp * 0.75); b = lerp(b, 34, damp * 0.75);
    o.r = r; o.g = g; o.b = b; o.h = h; o.ro = 0.88 - damp * 0.48 + crack * 0.1;
  }, 4);
}

/** Old linoleum tiles over concrete with standing puddles. Tile 4m x 4m */
export function hallFloor() {
  return buildSet(768, 768, (u, v, o) => {
    const X = u * 4, Y = v * 4;
    const tx = Math.floor(X / 0.5), ty = Math.floor(Y / 0.5);
    const chk = (tx + ty) & 1;
    const fx = X / 0.5 - tx, fy = Y / 0.5 - ty;
    const seam = 1 - ss(0.0, 0.025, Math.min(fx, fy, 1 - fx, 1 - fy));
    let r = chk ? 96 : 66, g = chk ? 93 : 66, b = chk ? 80 : 60;
    const wear = fbm(u, v, 8, 8, 127);
    r *= 0.75 + wear * 0.5; g *= 0.75 + wear * 0.5; b *= 0.75 + wear * 0.5;
    r *= 1 - seam * 0.55; g *= 1 - seam * 0.55; b *= 1 - seam * 0.55;
    let h = 0.5 - seam * 0.2, ro = 0.62 + (wear - 0.5) * 0.3;
    const miss = fbm(u, v, 6, 6, 129, 4);
    if (miss > 0.64) {
      const c = 0.8 + 0.3 * fbm(u, v, 40, 40, 131);
      r = 74 * c; g = 72 * c; b = 66 * c; h = 0.25 + c * 0.1; ro = 0.9;
    }
    const grime = fbm(u, v, 16, 16, 133);
    r *= 0.8 + grime * 0.3; g *= 0.8 + grime * 0.3; b *= 0.8 + grime * 0.3;
    const pd = fbm(u, v, 3, 3, 137, 4);
    const wet = ss(0.6, 0.635, pd);
    const edge = Math.exp(-(((pd - 0.595) / 0.01) ** 2));
    r = lerp(r, r * 0.45, wet) * (1 - edge * 0.25); g = lerp(g, g * 0.45, wet) * (1 - edge * 0.25); b = lerp(b, b * 0.48, wet) * (1 - edge * 0.25);
    ro = lerp(ro, 0.04, wet); h = lerp(h, 0.3, wet);
    o.r = r; o.g = g; o.b = b; o.h = h; o.ro = ro;
  }, 4);
}

/** Dark worn floorboards. Tile 2m x 2m */
export function woodFloor() {
  return buildSet(512, 512, (u, v, o) => {
    const X = u * 2, Y = v * 2;
    const pw = 2 / 12, idx = Math.floor(Y / pw), fy = Y / pw - idx;
    const ps = hash2(idx, 7, 3);
    let jx = (X + ps * 3) % 1; if (jx < 0) jx += 1;
    const seam = Math.max(1 - ss(0.0, 0.06, Math.min(fy, 1 - fy)), 1 - ss(0.0, 0.004, Math.min(jx, 1 - jx)));
    const grain = Math.sin(fy * 9 + fbm(u, v, 2, 24, 200 + idx, 4) * 14 + X * 0.6) * 0.5 + 0.5;
    const tone = 0.75 + ps * 0.45;
    let r = (58 + grain * 18) * tone, g = (40 + grain * 11) * tone, b = (26 + grain * 6) * tone;
    const dirt = fbm(u, v, 6, 6, 211);
    r *= 0.7 + dirt * 0.45; g *= 0.7 + dirt * 0.45; b *= 0.7 + dirt * 0.45;
    r *= 1 - seam * 0.75; g *= 1 - seam * 0.75; b *= 1 - seam * 0.75;
    const st = fbm(u, v, 3, 3, 223, 5), ring = Math.exp(-(((st - 0.6) / 0.012) ** 2)), tide = ss(0.57, 0.6, st);
    r *= 1 - ring * 0.35 - tide * 0.2; g *= 1 - ring * 0.35 - tide * 0.22; b *= 1 - ring * 0.3 - tide * 0.2;
    o.r = r; o.g = g; o.b = b; o.h = 0.5 + grain * 0.06 - seam * 0.45; o.ro = 0.74 - tide * 0.3 + (1 - grain) * 0.06;
  }, 5);
}

/** Water-damaged plaster ceiling. Tile 3m */
export function ceiling() {
  return buildSet(512, 512, (u, v, o) => {
    const n = fbm(u, v, 18, 18, 301, 4);
    let c = 112 + (n - 0.5) * 30;
    let r = c, g = c * 0.97, b = c * 0.9;
    const s = fbm(u, v, 3, 3, 307, 5);
    const tide = ss(0.55, 0.6, s), ring = Math.exp(-(((s - 0.6) / 0.01) ** 2)) + Math.exp(-(((s - 0.66) / 0.008) ** 2)) * 0.7;
    r = lerp(r, 70, tide * 0.5 + ring * 0.5); g = lerp(g, 58, tide * 0.5 + ring * 0.5); b = lerp(b, 40, tide * 0.5 + ring * 0.5);
    const mold = ss(0.7, 0.8, fbm(u, v, 9, 9, 311, 5));
    r = lerp(r, 30, mold * 0.85); g = lerp(g, 33, mold * 0.85); b = lerp(b, 26, mold * 0.85);
    const cr = 1 - ss(0.002, 0.008, Math.abs(fbm(u, v, 4, 4, 313, 5) - 0.5));
    r *= 1 - cr * 0.5; g *= 1 - cr * 0.5; b *= 1 - cr * 0.5;
    o.r = r; o.g = g; o.b = b; o.h = n * 0.3 - cr * 0.4 - mold * 0.1; o.ro = 0.95;
  }, 3);
}

/** Chipped grey-green painted panel door (single, non-tiling) */
export function doorPaint() {
  return buildSet(256, 512, (u, v, o) => {
    const inP = (x0: number, x1: number, y0: number, y1: number) => {
      const dx = Math.min(u - x0, x1 - u), dy = Math.min(v - y0, y1 - v);
      return Math.min(dx, dy * 2);
    };
    const p1 = inP(0.18, 0.82, 0.55, 0.9), p2 = inP(0.18, 0.82, 0.1, 0.45);
    const pm = Math.max(p1, p2);
    const bevel = pm > 0 ? ss(0.0, 0.03, pm) : 1;
    const n = fbm(u, v, 6, 12, 401);
    let r = 72 + n * 26, g = 82 + n * 24, b = 74 + n * 20;
    let h = pm > 0 ? 0.35 + (1 - bevel) * 0.3 : 0.7;
    let ro = 0.55 + n * 0.2;
    const chip = fbm(u, v, 10, 20, 409, 5);
    if (chip > 0.63) { const w = fbm(u, v, 3, 60, 419); r = 78 + w * 30; g = 56 + w * 18; b = 36 + w * 10; h -= 0.15; ro = 0.85; }
    const grime = ss(0.35, 0.65, fbm(u, v, 4, 8, 421)) * 0.35 + ss(0.3, 0.0, v) * 0.4 + Math.exp(-(((u - 0.88) ** 2 + (v - 0.45) ** 2) / 0.006)) * 0.5;
    r *= 1 - grime; g *= 1 - grime; b *= 1 - grime;
    o.r = r; o.g = g; o.b = b; o.h = h; o.ro = ro;
  }, 4);
}

/** Painted steel with rust blooms */
export function rustyMetal() {
  return buildSet(256, 256, (u, v, o) => {
    const n = fbm(u, v, 8, 8, 501);
    let r = 62 + n * 20, g = 68 + n * 20, b = 62 + n * 16, ro = 0.5, h = 0.5;
    const rs = fbm(u, v, 5, 5, 509, 5) + ss(0.3, 0, v) * 0.15;
    if (rs > 0.56) {
      const k = ss(0.56, 0.7, rs), t = fbm(u, v, 40, 40, 511);
      r = lerp(r, 104 * (0.7 + t * 0.5), k); g = lerp(g, 54 * (0.7 + t * 0.5), k); b = lerp(b, 28 * (0.7 + t * 0.4), k);
      ro = lerp(0.5, 0.92, k); h = 0.5 + t * 0.3 * k;
    }
    o.r = r; o.g = g; o.b = b; o.h = h; o.ro = ro;
  }, 3);
}

/** Stained mattress ticking */
export function fabric() {
  return buildSet(256, 256, (u, v, o) => {
    const st = Math.sin(u * 2 * Math.PI * 14) > 0.6 ? 1 : 0;
    let r = st ? 92 : 150, g = st ? 98 : 140, b = st ? 108 : 118;
    const n = fbm(u, v, 30, 30, 601);
    r *= 0.85 + n * 0.25; g *= 0.85 + n * 0.25; b *= 0.85 + n * 0.25;
    const s = fbm(u, v, 3, 3, 607, 5), k = ss(0.52, 0.58, s), ring = Math.exp(-(((s - 0.58) / 0.012) ** 2));
    r = lerp(r, 92, k * 0.6 + ring * 0.4); g = lerp(g, 70, k * 0.6 + ring * 0.4); b = lerp(b, 40, k * 0.6 + ring * 0.4);
    o.r = r; o.g = g; o.b = b; o.h = n * 0.4; o.ro = 0.95;
  }, 2);
}

// ---------- 2D canvas helpers ----------
function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return { c, x: c.getContext('2d')! };
}
function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export const HAND = '"Reenie Beanie", "Segoe Script", cursive';

/** Aged handwritten note */
export function noteTexture(lines: string[], seed: number) {
  const R = rng(seed);
  const { c, x } = canvas(512, 724);
  x.fillStyle = '#b3a684'; x.fillRect(0, 0, 512, 724);
  for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(${90 + R() * 60},${70 + R() * 40},${40},${R() * 0.06})`; x.fillRect(R() * 512, R() * 724, 2, 2); }
  for (let i = 0; i < 4; i++) {
    const gx = R() * 512, gy = R() * 724, rr = 60 + R() * 140;
    const g = x.createRadialGradient(gx, gy, rr * 0.6, gx, gy, rr);
    g.addColorStop(0, 'rgba(140,100,50,0.10)'); g.addColorStop(0.92, 'rgba(120,80,40,0.22)'); g.addColorStop(1, 'rgba(120,80,40,0)');
    x.fillStyle = g; x.fillRect(0, 0, 512, 724);
  }
  x.strokeStyle = 'rgba(90,70,40,0.25)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(0, 362); x.lineTo(512, 358); x.stroke();
  x.fillStyle = 'rgba(28,26,38,0.9)';
  let fs = 46; x.font = `${fs}px ${HAND}`;
  const widest = () => Math.max(...lines.map((l) => x.measureText(l.trim()).width));
  while (fs > 18 && widest() > 430) { fs -= 2; x.font = `${fs}px ${HAND}`; }
  let y = 80;
  for (const l of lines) {
    x.save(); x.translate(40 + R() * 6, y); x.rotate((R() - 0.5) * 0.03); x.fillText(l.startsWith(' ') ? l.trim() : l, l.startsWith(' ') ? 330 : 0, 0); x.restore();
    y += l === '' ? fs * 0.55 : fs * 1.02;
  }
  const g = x.createRadialGradient(256, 362, 200, 256, 362, 460);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,40,20,0.35)');
  x.fillStyle = g; x.fillRect(0, 0, 512, 724);
  return tex(c);
}

function scratch(x: CanvasRenderingContext2D, R: () => number, x0: number, y0: number, x1: number, y1: number, light: string, dark: string, w = 3) {
  for (let k = 0; k < 3; k++) {
    x.strokeStyle = k === 0 ? dark : light; x.lineWidth = k === 0 ? w + 1.5 : w * (0.5 + R() * 0.5);
    x.beginPath();
    const ox = k === 0 ? 1.5 : (R() - 0.5) * 2, oy = k === 0 ? 1.5 : (R() - 0.5) * 2;
    x.moveTo(x0 + ox, y0 + oy);
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      x.lineTo(lerp(x0, x1, t) + (R() - 0.5) * 3 + ox, lerp(y0, y1, t) + (R() - 0.5) * 3 + oy);
    }
    x.stroke();
  }
}

/** n tallies (1-9) + scratched circle, transparent decal */
export function tallyDecal(n = 5) {
  const R = rng(77 + n);
  const { c, x } = canvas(512, 320);
  const L = 'rgba(20,14,10,0.92)', D = 'rgba(205,196,175,0.55)';
  let px = 30;
  for (let i = 0; i < n; i++) {
    const inGroup = i % 5;
    if (inGroup === 4) { scratch(x, R, px - 4 * 34 - 16, 230, px - 8, 86, L, D, 11); px += 34; continue; }
    scratch(x, R, px, 60, px - 6 + R() * 8, 260, L, D, 11); px += 34;
  }
  x.lineWidth = 11;
  for (let k = 0; k < 2; k++) {
    x.strokeStyle = k ? L : D; x.beginPath();
    for (let a = 0; a <= Math.PI * 2.1; a += 0.15) {
      const rr = 62 + (R() - 0.5) * 6;
      const qx = 430 + Math.cos(a) * rr + (k ? 0 : 1.5), qy = 160 + Math.sin(a) * rr + (k ? 0 : 1.5);
      a === 0 ? x.moveTo(qx, qy) : x.lineTo(qx, qy);
    }
    x.stroke();
  }
  for (let i = 0; i < 14; i++) { const sx = R() * 512, sy = R() * 320; scratch(x, R, sx, sy, sx + (R() - 0.5) * 40, sy + (R() - 0.5) * 40, 'rgba(200,190,170,0.4)', 'rgba(0,0,0,0.25)', 1.5); }
  return tex(c);
}

/** Wall covered in charcoal tallies (room C) */
export function tallyWall(seed = 5, w = 1024, h = 560) {
  const R = rng(seed);
  const { c, x } = canvas(w, h);
  x.lineCap = 'round';
  for (let gy = 30; gy < h - 30; gy += 50 + R() * 12) {
    for (let gx = 20 + R() * 20; gx < w - 60; gx += 58 + R() * 20) {
      if (R() < 0.08) continue;
      const a = 0.55 + R() * 0.4; x.strokeStyle = `rgba(16,12,10,${a})`; x.lineWidth = 2.5 + R() * 2;
      const sl = (R() - 0.5) * 0.25;
      for (let i = 0; i < 4; i++) {
        x.beginPath(); const bx = gx + i * 9; x.moveTo(bx, gy); x.lineTo(bx + sl * 36 + (R() - 0.5) * 4, gy + 36 + R() * 6); x.stroke();
      }
      if (R() > 0.12) { x.beginPath(); x.moveTo(gx - 6, gy + 30); x.lineTo(gx + 40, gy + 4); x.stroke(); }
    }
  }
  return tex(c);
}

/** UV-reactive ink (white on transparent; shader tints it) */
export function inkSquare8(digit = 8) {
  const R = rng(88);
  const { c, x } = canvas(512, 512);
  x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 14; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(70, 120); x.lineTo(212, 112); x.lineTo(218, 262); x.lineTo(64, 268); x.closePath(); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.95)'; x.font = `300px ${HAND}`; x.fillText(String(digit), 270, 300);
  // drips
  for (let i = 0; i < 9; i++) { const dx = 70 + R() * 380, dy = 120 + R() * 160; x.lineWidth = 3 + R() * 4; x.beginPath(); x.moveTo(dx, dy); x.lineTo(dx + (R() - 0.5) * 4, dy + 60 + R() * 140); x.stroke(); }
  // handprint smear
  x.globalAlpha = 0.45; x.fillStyle = '#fff';
  x.beginPath(); x.ellipse(150, 400, 48, 58, 0.2, 0, Math.PI * 2); x.fill();
  for (let f = 0; f < 4; f++) { x.beginPath(); x.ellipse(110 + f * 26, 320 - (f === 0 ? 0 : 14), 11, 34, 0.15, 0, Math.PI * 2); x.fill(); }
  x.globalAlpha = 0.8; x.font = `56px ${HAND}`; x.fillText('the last one', 250, 470);
  return tex(c);
}
export function inkText(lines: string[], seed: number) {
  const R = rng(seed);
  const { c, x } = canvas(512, 512);
  x.fillStyle = 'rgba(255,255,255,0.95)'; x.font = `72px ${HAND}`;
  lines.forEach((l, i) => { x.save(); x.translate(30, 110 + i * 92); x.rotate((R() - 0.5) * 0.08); x.fillText(l, 0, 0); x.restore(); });
  x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 5;
  for (let g = 0; g < 3; g++) for (let i = 0; i < 5; i++) {
    x.beginPath();
    if (i < 4) { x.moveTo(40 + g * 140 + i * 18, 420); x.lineTo(44 + g * 140 + i * 18, 480); }
    else { x.moveTo(30 + g * 140, 470); x.lineTo(110 + g * 140, 428); }
    x.stroke();
  }
  return tex(c);
}

/** Combination dial digits; drawn rotated for a horizontal-axis cylinder */
export function dialDigits() {
  const { c, x } = canvas(640, 128);
  x.fillStyle = '#3a3122'; x.fillRect(0, 0, 640, 128);
  for (let i = 0; i < 640; i += 4) { x.fillStyle = i % 8 ? 'rgba(0,0,0,0.25)' : 'rgba(255,230,180,0.06)'; x.fillRect(i, 0, 2, 128); }
  x.fillStyle = '#e8dcc0'; x.font = 'bold 54px "Special Elite", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let d = 0; d < 10; d++) {
    x.save(); x.translate(d * 64 + 32, 64); x.rotate(-Math.PI / 2); x.fillText(String(d), 0, 2); x.restore();
    x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(d * 64, 0, 2, 128); x.fillStyle = '#e8dcc0';
  }
  return tex(c);
}
export function lockPlate() {
  const R = rng(9);
  const { c, x } = canvas(256, 234);
  const g = x.createLinearGradient(0, 0, 256, 234); g.addColorStop(0, '#5a4a30'); g.addColorStop(1, '#2c2418');
  x.fillStyle = g; x.fillRect(0, 0, 256, 234);
  for (let i = 0; i < 160; i++) { x.strokeStyle = `rgba(255,230,180,${R() * 0.12})`; x.lineWidth = 1; const sx = R() * 256, sy = R() * 234; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + (R() - 0.5) * 50, sy + (R() - 0.5) * 12); x.stroke(); }
  x.strokeStyle = '#d9c9a0'; x.lineWidth = 6;
  x.beginPath(); x.arc(64, 50, 18, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.moveTo(128, 30); x.lineTo(148, 68); x.lineTo(108, 68); x.closePath(); x.stroke();
  x.strokeRect(174, 32, 36, 36);
  x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(20, 92, 216, 80);
  x.fillStyle = '#b8a070'; for (const px of [64, 128, 192]) { x.beginPath(); x.moveTo(px - 30, 132); x.lineTo(px - 40, 124); x.lineTo(px - 40, 140); x.fill(); }
  x.fillStyle = 'rgba(0,0,0,0.6)'; x.beginPath(); x.arc(128, 205, 10, 0, Math.PI * 2); x.fill();
  return tex(c);
}
export function cassetteLabel() {
  const { c, x } = canvas(256, 160);
  x.fillStyle = '#1b1a19'; x.fillRect(0, 0, 256, 160);
  x.fillStyle = '#d8ccae'; x.fillRect(14, 12, 228, 92);
  x.fillStyle = '#8a3a2a'; x.fillRect(14, 12, 228, 10);
  x.fillStyle = 'rgba(30,28,40,0.92)'; x.font = `38px ${HAND}`; x.fillText('for E. — listen', 26, 62);
  x.strokeStyle = 'rgba(30,28,40,0.92)'; x.lineWidth = 4; x.beginPath(); x.moveTo(206, 36); x.lineTo(226, 76); x.lineTo(186, 76); x.closePath(); x.stroke();
  x.fillStyle = '#0c0b0b'; x.fillRect(64, 112, 128, 36);
  x.fillStyle = '#3b3632'; x.beginPath(); x.arc(92, 130, 13, 0, 7); x.arc(164, 130, 13, 0, 7); x.fill();
  return tex(c);
}
export function windowTex(cookie: boolean) {
  const R = rng(cookie ? 3 : 4);
  const { c, x } = canvas(256, 256);
  if (cookie) {
    x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256);
    const g = x.createRadialGradient(128, 128, 20, 128, 128, 130); g.addColorStop(0, '#fff'); g.addColorStop(1, '#888');
    x.fillStyle = g; x.fillRect(34, 34, 188, 188);
  } else {
    const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#9aa8b8'); g.addColorStop(1, '#4b5560');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(40,36,30,${R() * 0.25})`; x.fillRect(R() * 256, R() * 256, 3, 3); }
    x.fillStyle = 'rgba(40,36,28,0.5)'; x.fillRect(0, 190, 256, 66);
  }
  x.fillStyle = '#000';
  x.fillRect(0, 0, 256, 26); x.fillRect(0, 230, 256, 26); x.fillRect(0, 0, 26, 256); x.fillRect(230, 0, 26, 256);
  x.fillRect(122, 0, 12, 256); x.fillRect(0, 122, 256, 12);
  x.save(); x.translate(128, 128); x.rotate(0.35); x.fillRect(-180, -60, 360, 30); x.rotate(-0.62); x.fillRect(-180, 40, 360, 28); x.restore();
  return tex(c);
}
export function eyeTex() {
  const R = rng(66);
  const { c, x } = canvas(512, 256);
  x.fillStyle = '#d8cbb8'; x.fillRect(0, 0, 512, 256);
  x.strokeStyle = 'rgba(150,20,20,0.6)';
  for (let i = 0; i < 90; i++) {
    x.lineWidth = 0.5 + R() * 1.5; x.beginPath();
    let px = 128 + (R() - 0.5) * 300, py = 128 + (R() - 0.5) * 200; x.moveTo(px, py);
    for (let k = 0; k < 8; k++) { px += (128 - px) * 0.12 + (R() - 0.5) * 14; py += (128 - py) * 0.12 + (R() - 0.5) * 14; x.lineTo(px, py); }
    x.stroke();
  }
  const g = x.createRadialGradient(128, 128, 6, 128, 128, 44);
  g.addColorStop(0, '#000'); g.addColorStop(0.45, '#000'); g.addColorStop(0.5, '#3a4232'); g.addColorStop(0.9, '#1d2219'); g.addColorStop(1, '#0a0a08');
  x.fillStyle = g; x.beginPath(); x.arc(128, 128, 44, 0, Math.PI * 2); x.fill();
  return tex(c);
}
export function paperPlain() {
  const R = rng(12);
  const { c, x } = canvas(128, 128);
  x.fillStyle = '#b3a88c'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(60,50,30,${R() * 0.15})`; x.fillRect(R() * 128, R() * 128, 2, 2); }
  x.fillStyle = 'rgba(40,40,60,0.35)'; for (let i = 0; i < 9; i++) x.fillRect(12, 16 + i * 12, 60 + R() * 50, 2);
  return tex(c);
}

export const tick = () => new Promise<void>((r) => setTimeout(r, 0));


// ===================== v2: signage, art, clues =====================
export function plateTex(text: string, mirrored = false) {
  const { c, x } = canvas(256, 96);
  const g = x.createLinearGradient(0, 0, 0, 96); g.addColorStop(0, '#8a7448'); g.addColorStop(1, '#4c3c22');
  x.fillStyle = g; x.fillRect(0, 0, 256, 96);
  x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 6; x.strokeRect(6, 6, 244, 84);
  if (mirrored) { x.translate(256, 0); x.scale(-1, 1); }
  x.fillStyle = '#1a140c'; x.font = 'bold 56px "Special Elite", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 52);
  return tex(c);
}
export function muralTex(num: string, tallies: number, msg: string) {
  const R = rng(500 + tallies);
  const { c, x } = canvas(1024, 540);
  x.fillStyle = 'rgba(120,12,10,0.88)'; x.font = 'bold 330px "Special Elite", Georgia, serif'; x.textBaseline = 'alphabetic';
  x.fillText(num, 40, 330);
  for (let i = 0; i < 40; i++) { const dx = 50 + R() * 330, dy = 120 + R() * 200; x.fillRect(dx, dy, 3 + R() * 3, 30 + R() * 140); }
  x.strokeStyle = 'rgba(25,18,14,0.9)'; x.lineWidth = 9; x.lineCap = 'round';
  let px = 470;
  for (let i = 0; i < tallies; i++) {
    const g = i % 5;
    if (g === 4) { x.beginPath(); x.moveTo(px - 4 * 30 - 14, 290); x.lineTo(px - 6, 120); x.stroke(); px += 46; continue; }
    x.beginPath(); x.moveTo(px, 110); x.lineTo(px - 4 + R() * 6, 300); x.stroke(); px += 30;
  }
  x.fillStyle = 'rgba(25,18,14,0.9)'; x.font = `62px ${HAND}`;
  x.fillText(msg, 46, 470);
  return tex(c);
}
export function noticeTex(title: string, lines: string[]) {
  const R = rng(91);
  const { c, x } = canvas(512, 700);
  x.fillStyle = '#a49c88'; x.fillRect(0, 0, 512, 700);
  for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(90,70,40,${R() * 0.07})`; x.fillRect(R() * 512, R() * 700, 2, 2); }
  x.fillStyle = '#1d1a16'; x.font = 'bold 40px "Special Elite", Georgia, serif'; x.textAlign = 'center';
  x.fillText(title, 256, 80);
  x.fillRect(60, 100, 392, 3);
  x.textAlign = 'left'; x.font = '27px "Special Elite", Georgia, serif';
  let y = 150;
  for (const l of lines) { x.fillText(l, 42, y); y += l === '' ? 18 : 38; }
  x.fillStyle = 'rgba(160,30,20,0.85)'; x.font = `48px ${HAND}`; x.fillText('— she counts. you look.', 60, 660);
  x.fillStyle = '#777'; x.beginPath(); x.arc(256, 26, 8, 0, 7); x.fill();
  return tex(c);
}
export function portraitTex(v: 'normal' | 'eyes' | 'empty' | 'smile') {
  const { c, x } = canvas(384, 512);
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#3a4a3a'); g.addColorStop(1, '#141a14');
  x.fillStyle = g; x.fillRect(0, 0, 384, 512);
  x.fillStyle = '#2a1e16'; x.beginPath(); x.ellipse(192, 250, 120, 170, 0, 0, 7); x.fill();
  x.fillStyle = '#3a3a52'; x.beginPath(); x.moveTo(40, 512); x.quadraticCurveTo(192, 330, 344, 512); x.fill();
  if (v !== 'empty') {
    x.fillStyle = '#8f7058'; x.beginPath(); x.ellipse(192, 220, 78, 104, 0, 0, 7); x.fill();
    x.fillStyle = 'rgba(80,50,40,0.5)'; x.beginPath(); x.ellipse(192, 300, 30, 6, 0, 0, 7); x.fill();
    if (v === 'eyes') { for (const ex of [162, 222]) { x.fillStyle = '#d8d0c0'; x.beginPath(); x.ellipse(ex, 205, 22, 13, 0, 0, 7); x.fill(); x.fillStyle = '#000'; x.beginPath(); x.arc(ex + 9, 207, 9, 0, 7); x.fill(); } }
    else { x.strokeStyle = '#3a2a22'; x.lineWidth = 4; for (const ex of [162, 222]) { x.beginPath(); x.arc(ex, 208, 14, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); } }
    if (v === 'smile') { x.strokeStyle = '#5a1010'; x.lineWidth = 6; x.beginPath(); x.arc(192, 260, 52, 0.2, Math.PI - 0.2); x.stroke(); }
    else { x.strokeStyle = '#6a3a32'; x.lineWidth = 4; x.beginPath(); x.moveTo(170, 282); x.lineTo(214, 282); x.stroke(); }
  }
  for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; x.fillRect(Math.random() * 384, Math.random() * 512, 2, 2); }
  return tex(c);
}
export function clockFaceTex() {
  const { c, x } = canvas(256, 256);
  x.fillStyle = '#d8d0bc'; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill();
  x.fillStyle = '#1a1814'; x.font = 'bold 26px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2 - Math.PI / 2; x.fillText(String(i), 128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98); }
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; x.fillRect(128 + Math.cos(a) * 116 - 1, 128 + Math.sin(a) * 116 - 1, 2, 2); }
  const g = x.createRadialGradient(128, 128, 60, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(70,50,20,0.35)');
  x.fillStyle = g; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill();
  return tex(c);
}
export function posterTex(name: string, you = false) {
  const R = rng(61);
  const { c, x } = canvas(384, 540);
  x.fillStyle = '#b0aa98'; x.fillRect(0, 0, 384, 540);
  for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(90,70,40,${R() * 0.08})`; x.fillRect(R() * 384, R() * 540, 2, 2); }
  x.fillStyle = '#141210'; x.font = 'bold 64px "Special Elite", Georgia, serif'; x.textAlign = 'center'; x.fillText('MISSING', 192, 76);
  x.fillStyle = '#9a948a'; x.fillRect(72, 100, 240, 260);
  x.fillStyle = '#3a3630'; x.beginPath(); x.arc(192, 200, 54, 0, 7); x.fill(); x.beginPath(); x.ellipse(192, 360, 100, 90, 0, Math.PI, 0); x.fill();
  if (you) { x.fillStyle = 'rgba(255,240,200,0.9)'; x.beginPath(); x.moveTo(250, 300); x.lineTo(312, 270); x.lineTo(312, 330); x.fill(); }
  x.fillStyle = '#141210'; x.font = 'bold 44px "Special Elite", Georgia, serif'; x.fillText(name.toUpperCase().slice(0, 14), 192, 420);
  x.font = '22px "Special Elite", Georgia, serif';
  x.fillText(you ? 'LAST SEEN: ON THIS FLOOR' : 'LAST SEEN: BLOCK 7, FLOOR ?', 192, 462);
  x.fillText(you ? 'STILL WALKING' : 'IF FOUND, KEEP COUNTING', 192, 494);
  return tex(c);
}
export function drawingTex(figure: boolean) {
  const { c, x } = canvas(384, 288);
  x.fillStyle = '#efeadc'; x.fillRect(0, 0, 384, 288);
  x.lineWidth = 6; x.lineCap = 'round';
  x.strokeStyle = '#c24a2a'; x.strokeRect(40, 110, 120, 110); x.beginPath(); x.moveTo(30, 115); x.lineTo(100, 50); x.lineTo(170, 115); x.stroke();
  x.strokeStyle = '#2a6ac2'; const kid = (px: number, h: number) => { x.beginPath(); x.arc(px, 150 - h, 14, 0, 7); x.moveTo(px, 164 - h); x.lineTo(px, 220); x.moveTo(px - 18, 190 - h / 2); x.lineTo(px + 18, 190 - h / 2); x.moveTo(px, 220); x.lineTo(px - 14, 250); x.moveTo(px, 220); x.lineTo(px + 14, 250); x.stroke(); };
  kid(230, 0); kid(285, 12);
  x.fillStyle = '#e0b020'; x.beginPath(); x.arc(340, 46, 26, 0, 7); x.fill();
  if (figure) { x.fillStyle = '#111'; x.fillRect(318, 60, 22, 190); x.beginPath(); x.arc(329, 54, 18, 0, 7); x.fill(); x.fillRect(300, 90, 60, 8); }
  x.fillStyle = '#333'; x.font = `34px ${HAND}`; x.fillText(figure ? 'me + E + it' : 'me + E', 40, 276);
  return tex(c);
}
export function signTex(text: string, color = '#7fb08a') {
  const { c, x } = canvas(256, 96);
  x.fillStyle = '#101410'; x.fillRect(0, 0, 256, 96);
  x.fillStyle = color; x.font = 'bold 60px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 50);
  return tex(c);
}
export function footprintTex() {
  const { c, x } = canvas(256, 1024);
  x.fillStyle = 'rgba(30,24,18,0.75)';
  for (let i = 0; i < 9; i++) {
    const px = 128 + (i % 2 ? 34 : -34), py = 980 - i * 110;
    x.beginPath(); x.ellipse(px, py, 22, 42, 0, 0, 7); x.fill();
    for (let t = 0; t < 5; t++) { x.beginPath(); x.arc(px - 16 + t * 8, py - 50 - Math.abs(2 - t) * 3, 5, 0, 7); x.fill(); }
  }
  return tex(c);
}
export function handprintTex() {
  const R = rng(17);
  const { c, x } = canvas(512, 512);
  x.fillStyle = 'rgba(40,20,14,0.8)';
  for (let k = 0; k < 14; k++) {
    const hx = 40 + R() * 430, hy = 40 + R() * 430, a = R() * 6.28;
    x.save(); x.translate(hx, hy); x.rotate(a);
    x.beginPath(); x.ellipse(0, 0, 22, 26, 0, 0, 7); x.fill();
    for (let f = 0; f < 5; f++) { x.beginPath(); x.ellipse(-20 + f * 10, -36 - (f === 0 ? -14 : 0), 4.5, 15, f === 0 ? -0.8 : 0, 0, 7); x.fill(); }
    x.restore();
  }
  return tex(c);
}
export function bulbPatternTex(pattern: boolean[]) {
  const { c, x } = canvas(384, 288);
  x.fillStyle = '#efeadc'; x.fillRect(0, 0, 384, 288);
  x.lineWidth = 5; x.strokeStyle = '#333';
  pattern.forEach((on, i) => {
    const px = 50 + i * 71; x.beginPath(); x.moveTo(px, 20); x.lineTo(px, 90); x.stroke();
    x.beginPath(); x.arc(px, 120, 28, 0, 7); x.fillStyle = on ? '#f2c230' : '#efeadc'; x.fill(); x.stroke();
    if (on) { x.strokeStyle = '#f2a030'; for (let r = 0; r < 6; r++) { const a = r * 1.05; x.beginPath(); x.moveTo(px + Math.cos(a) * 36, 120 + Math.sin(a) * 36); x.lineTo(px + Math.cos(a) * 48, 120 + Math.sin(a) * 48); x.stroke(); } x.strokeStyle = '#333'; }
  });
  x.fillStyle = '#333'; x.font = `40px ${HAND}`; x.fillText('the way she liked it', 40, 250);
  return tex(c);
}
export function polaroidClockTex(h: number, m: number) {
  const { c, x } = canvas(256, 300);
  x.fillStyle = '#f2efe6'; x.fillRect(0, 0, 256, 300);
  x.fillStyle = '#2a2a26'; x.fillRect(18, 18, 220, 210);
  x.fillStyle = '#d8d0bc'; x.beginPath(); x.arc(128, 123, 84, 0, 7); x.fill();
  x.strokeStyle = '#111'; x.lineCap = 'round';
  const ha = ((h % 12) + m / 60) / 12 * Math.PI * 2 - Math.PI / 2, ma = (m / 60) * Math.PI * 2 - Math.PI / 2;
  x.lineWidth = 8; x.beginPath(); x.moveTo(128, 123); x.lineTo(128 + Math.cos(ha) * 44, 123 + Math.sin(ha) * 44); x.stroke();
  x.lineWidth = 5; x.beginPath(); x.moveTo(128, 123); x.lineTo(128 + Math.cos(ma) * 70, 123 + Math.sin(ma) * 70); x.stroke();
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; x.fillStyle = '#111'; x.fillRect(128 + Math.cos(a) * 74 - 3, 123 + Math.sin(a) * 74 - 3, 6, 6); }
  x.fillStyle = '#333'; x.font = `38px ${HAND}`; x.fillText('the night she left', 26, 278);
  return tex(c);
}
export function symbolTex(sym: number, color = '#d9c9a0', bg = '#2a2218') {
  const { c, x } = canvas(256, 256);
  x.fillStyle = bg; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = color; x.lineWidth = 16; x.lineJoin = 'round';
  x.beginPath();
  if (sym === 0) x.arc(128, 128, 70, 0, 7);
  else if (sym === 1) { x.moveTo(128, 50); x.lineTo(206, 196); x.lineTo(50, 196); x.closePath(); }
  else if (sym === 2) x.rect(58, 58, 140, 140);
  else if (sym === 3) { x.moveTo(60, 60); x.lineTo(196, 196); x.moveTo(196, 60); x.lineTo(60, 196); }
  else { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * (Math.PI * 4 / 5); i ? x.lineTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80) : x.moveTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80); } x.closePath(); }
  x.stroke();
  return tex(c);
}
export function chalkTex(n: number) {
  const R = rng(3 + n);
  const { c, x } = canvas(512, 320);
  x.fillStyle = '#1e2620'; x.fillRect(0, 0, 512, 320);
  for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(255,255,255,${R() * 0.04})`; x.fillRect(R() * 512, R() * 320, 3, 3); }
  x.strokeStyle = 'rgba(235,235,225,0.9)'; x.lineWidth = 8; x.lineCap = 'round';
  let px = 50, py = 70;
  for (let i = 0; i < n; i++) {
    if (i % 5 === 4) { x.beginPath(); x.moveTo(px - 4 * 26 - 12, py + 120); x.lineTo(px - 4, py + 10); x.stroke(); px += 46; }
    else { x.beginPath(); x.moveTo(px, py); x.lineTo(px + R() * 4, py + 130); x.stroke(); px += 26; }
    if (px > 470) { px = 50; py += 0; }
  }
  x.fillStyle = 'rgba(235,235,225,0.75)'; x.font = `40px ${HAND}`; x.fillText('how many of us are here?', 40, 290);
  return tex(c);
}
export function matTex(text: string) {
  const { c, x } = canvas(256, 128);
  x.fillStyle = '#3a3024'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1600; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; x.fillRect(Math.random() * 256, Math.random() * 128, 2, 2); }
  x.fillStyle = '#c9b48a'; x.font = 'bold 30px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const words = text.split('\n'); words.forEach((w, i) => x.fillText(w, 128, 64 + (i - (words.length - 1) / 2) * 34));
  return tex(c);
}
export function pageTex(lines: string[], seed: number, num: number) {
  const t = noteTexture([`${num} / 7`, '', ...lines], seed);
  return t;
}
