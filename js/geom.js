// OrtoFit3D — generador paramétrico de órtesis (mano / muñeca / antebrazo)
// Unidades: mm. Sistema local: z = eje del miembro (proximal → distal),
// y = dorsal, x = radial (mano derecha). La izquierda se obtiene por espejo en x.

export const MODELS = {
  A: { id: 'A', short: 'Antebraquiopalmar funcional', name: 'Órtesis antebraquiopalmar de muñeca en posición funcional',
       use: 'Fractura distal de radio estable, esguince de muñeca, posoperatorio.', faces: 2, canChooseFaces: true,
       wrist: 25, mcp: 0, fingers: false, thumb: 'hole' },
  B: { id: 'B', short: 'Muñeca con estabilizador de pulgar', name: 'Órtesis de muñeca con estabilizador de pulgar',
       use: 'Tenosinovitis de De Quervain, fractura de escafoides, artrosis trapeciometacarpiana.', faces: 2, canChooseFaces: true,
       wrist: 20, mcp: 0, fingers: false, thumb: 'tube' },
  C: { id: 'C', short: 'Reposo nocturna, muñeca neutra', name: 'Órtesis de reposo nocturna con muñeca en posición neutra',
       use: 'Síndrome del túnel carpiano.', faces: 1, canChooseFaces: true,
       wrist: 0, mcp: 0, fingers: false, thumb: 'notch' },
  D: { id: 'D', short: 'Férula cubital tipo «gutter»', name: 'Férula cubital tipo «gutter» que incluye el 4.° y 5.° dedo',
       use: 'Fractura de metacarpianos (4.° y 5.°).', faces: 1, canChooseFaces: false,
       wrist: 20, mcp: 60, fingers: 'ulnar', thumb: 'none' },
  E: { id: 'E', short: 'Reposo mano–muñeca', name: 'Órtesis de reposo mano–muñeca',
       use: 'Artritis reumatoide, secuelas neurológicas con espasticidad.', faces: 1, canChooseFaces: false,
       wrist: 20, mcp: 40, fingers: 'all', thumb: 'trough' },
};

export const MEAS = [
  // key, etiqueta, rango plausible [min,max], ejemplo (adulto)
  ['L_hand', 'Longitud de la mano (muñeca → punta del 3.er dedo)', [140, 230], 188],
  ['L_palm', 'Longitud palmar (muñeca → MCF del 3.er dedo)', [75, 130], 104],
  ['L_mid', 'Longitud del 3.er dedo', [60, 110], 84],
  ['L_ring', 'Longitud del 4.° dedo', [55, 105], 78],
  ['L_thumb', 'Longitud del pulgar (CMC → punta)', [70, 130], 98],
  ['W_palm', 'Ancho palmar a nivel de MCF', [65, 110], 84],
  ['W_wrist', 'Ancho de muñeca', [42, 80], 58],
  ['W_f1', 'Ancho de antebrazo a 6 cm', [48, 95], 64],
  ['W_f2', 'Ancho de antebrazo a 12 cm', [52, 110], 71],
  ['W_45', 'Ancho de 4.° y 5.° dedo juntos', [26, 55], 38],
  ['W_thumb', 'Ancho del pulgar (IF)', [15, 30], 21],
  ['T_wrist', 'Espesor de muñeca', [28, 60], 38],
  ['T_palm', 'Espesor palmar a nivel de MCF', [20, 45], 29],
  ['T_f1', 'Espesor de antebrazo a 6 cm', [32, 75], 45],
];
export const EXAMPLE = Object.fromEntries(MEAS.map(m => [m[0], m[3]]));

export const DEFAULT_PARAMS = {
  forearmCover: 150, thickness: 3, clearance: 2, vent: true, cell: 15, strut: 3.4,
  res: 1.0, wrist: 25, mcp: 0, faces: 2, thumbLen: 50, seed: 7, wrap: 10,
};

export function defaultParams(modelId, m) {
  const md = MODELS[modelId];
  const fl = m.forearmLen || 1.35 * m.L_hand;
  return {
    ...DEFAULT_PARAMS,
    forearmCover: Math.round(Math.min(220, Math.max(100, fl * 0.62)) / 5) * 5,
    wrist: md.wrist, mcp: md.mcp, faces: md.faces,
    thumbLen: Math.round((md.thumb === 'tube' ? 0.5 : 0.72) * m.L_thumb),
  };
}

// ---------- utilidades ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function mono(xs, ys) { // interpolación cúbica monótona (Fritsch–Carlson)
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return x => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
function knots(list) { list.sort((a, b) => a[0] - b[0]); const xs = [], ys = [];
  for (const [x, y] of list) { if (xs.length && x - xs[xs.length - 1] < 1e-6) { ys[ys.length - 1] = y; continue; } xs.push(x); ys.push(y); }
  return mono(xs, ys); }

function hash2(a, b, s) { let h = (a * 374761393 + b * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

// ---------- secciones (superelipse, parametrizada por longitud de arco) ----------
const K = 256;
function secTable(A, B, n, cx, cy) {
  const xs = new Float64Array(K + 1), ys = new Float64Array(K + 1), L = new Float64Array(K + 1);
  for (let k = 0; k <= K; k++) {
    const p = 2 * Math.PI * k / K, c = Math.cos(p), s = Math.sin(p);
    const r = Math.pow(Math.pow(Math.abs(c) / A, n) + Math.pow(Math.abs(s) / B, n), -1 / n);
    xs[k] = cx + r * c; ys[k] = cy + r * s;
    if (k) L[k] = L[k - 1] + Math.hypot(xs[k] - xs[k - 1], ys[k] - ys[k - 1]);
  }
  return { xs, ys, L, Per: L[K], A, B, n, cx, cy };
}
function secPoint(t, u) {
  let f = u - Math.floor(u); const s = f * t.Per; let lo = 0, hi = K;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t.L[mid] <= s) lo = mid; else hi = mid; }
  const seg = t.L[lo + 1] - t.L[lo] || 1, w = (s - t.L[lo]) / seg;
  return [t.xs[lo] + w * (t.xs[lo + 1] - t.xs[lo]), t.ys[lo] + w * (t.ys[lo + 1] - t.ys[lo])];
}

// Cuerpo: eje con flexiones suaves + sección variable
function makeBody({ vMin, vMax, bends, sec }) {
  const step = 0.25, nS = Math.ceil((vMax - vMin) / step) + 2;
  const phi = new Float64Array(nS), oy = new Float64Array(nS), oz = new Float64Array(nS);
  const head = v => bends.reduce((acc, b) => acc + b.ang * smooth((v - (b.v - b.half)) / (2 * b.half)), 0);
  oz[0] = vMin;
  for (let k = 0; k < nS; k++) {
    const v = vMin + k * step; phi[k] = head(v);
    if (k) { const pm = (phi[k] + phi[k - 1]) / 2; oy[k] = oy[k - 1] + Math.sin(pm) * step; oz[k] = oz[k - 1] + Math.cos(pm) * step; }
  }
  const cache = new Map();
  const body = {
    vMin, vMax,
    frame(v) {
      let f = (v - vMin) / step; f = clamp(f, 0, nS - 1.001); const k = Math.floor(f), w = f - k;
      const p = phi[k] + w * (phi[k + 1] - phi[k]);
      let y = oy[k] + w * (oy[k + 1] - oy[k]), z = oz[k] + w * (oz[k + 1] - oz[k]);
      if (v < vMin) { z += (v - vMin) * Math.cos(phi[0]); }
      if (v > vMin + (nS - 1) * step) { const e = v - (vMin + (nS - 1) * step); y += Math.sin(p) * e; z += Math.cos(p) * e; }
      return { O: [0, y, z], X: [1, 0, 0], Y: [0, Math.cos(p), -Math.sin(p)], T: [0, Math.sin(p), Math.cos(p)] };
    },
    tab(v) { const key = Math.round(v * 1e4); let t = cache.get(key); if (!t) { const s = sec(v); t = secTable(s.A, s.B, s.n, s.cx || 0, s.cy || 0); cache.set(key, t); } return t; },
    point(u, v) { const t = body.tab(v), f = body.frame(v), [x, y] = secPoint(t, u); return add(f.O, add(mul(f.X, x), mul(f.Y, y))); },
    normal(u, v) {
      const t = body.tab(v), du = 0.5 / t.Per;
      const pu = sub(body.point(u + du, v), body.point(u - du, v)), pv = sub(body.point(u, v + 0.5), body.point(u, v - 0.5));
      let nn = norm(cross(pu, pv)); const f = body.frame(v);
      const c = add(f.O, add(mul(f.X, t.cx), mul(f.Y, t.cy)));
      if (dot(nn, sub(body.point(u, v), c)) < 0) nn = mul(nn, -1); return nn;
    },
  };
  return body;
}

function makeTubeBody(base, dir, refX, rA, rB, len) {
  const T = norm(dir); const X = norm(sub(refX, mul(T, dot(refX, T)))); const Y = cross(T, X);
  return makeGenericBody({
    vMin: -8, vMax: len + 2,
    frame: v => ({ O: add(base, mul(T, v)), X, Y, T }),
    sec: v => { const r = rA + (rB - rA) * clamp(v / len, 0, 1); return { A: r, B: r, n: 2 }; },
  });
}
function makeGenericBody({ vMin, vMax, frame, sec }) {
  const cache = new Map();
  const body = { vMin, vMax, frame,
    tab(v) { const key = Math.round(v * 1e4); let t = cache.get(key); if (!t) { const s = sec(v); t = secTable(s.A, s.B, s.n, s.cx || 0, s.cy || 0); cache.set(key, t); } return t; },
    point(u, v) { const t = body.tab(v), f = frame(v), [x, y] = secPoint(t, u); return add(f.O, add(mul(f.X, x), mul(f.Y, y))); },
  };
  return body;
}

// ---------- barrido con campo escalar → malla cerrada (marching squares + espesor) ----------
function sweep(body, o) {
  const d = o.res, v0 = o.v0, v1 = o.v1;
  const nj = Math.max(3, Math.ceil((v1 - v0) / d) + 1), dv = (v1 - v0) / (nj - 1);
  const rows = [];
  let PerMax = 0;
  for (let j = 0; j < nj; j++) { const v = v0 + j * dv; const t = body.tab(v); PerMax = Math.max(PerMax, t.Per); rows.push({ v, t, f: body.frame(v) }); }
  let ni, du, u0 = o.u0;
  if (o.closed) { ni = Math.max(12, Math.round(PerMax / d)); du = 1 / ni; u0 = 0; }
  else { ni = Math.max(3, Math.ceil((o.u1 - o.u0) * PerMax / d) + 1); du = (o.u1 - o.u0) / (ni - 1); }
  const NN = ni * nj, P = new Float64Array(NN * 3), F = new Float32Array(NN);
  for (let j = 0; j < nj; j++) {
    const { v, t, f } = rows[j];
    for (let i = 0; i < ni; i++) {
      const u = u0 + i * du, [x, y] = secPoint(t, u), k = (j * ni + i) * 3;
      P[k] = f.O[0] + f.X[0] * x + f.Y[0] * y; P[k + 1] = f.O[1] + f.X[1] * x + f.Y[1] * y; P[k + 2] = f.O[2] + f.X[2] * x + f.Y[2] * y;
      let val = o.field(u, v, u * t.Per, t.Per, [P[k], P[k + 1], P[k + 2]]);
      if (Math.abs(val) < 1e-5) val = -1e-5;
      if (!o.closed && (i === 0 || i === ni - 1)) val = Math.min(val, -0.05);
      if (j === 0 || j === nj - 1) val = Math.min(val, -0.05);
      F[j * ni + i] = val;
    }
  }
  // normales
  const N = new Float32Array(NN * 3);
  const idx = (i, j) => j * ni + i;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    let ia, ib; if (o.closed) { ia = (i - 1 + ni) % ni; ib = (i + 1) % ni; } else { ia = Math.max(0, i - 1); ib = Math.min(ni - 1, i + 1); }
    const ja = Math.max(0, j - 1), jb = Math.min(nj - 1, j + 1);
    const a = idx(ia, j) * 3, b = idx(ib, j) * 3, c = idx(i, ja) * 3, e = idx(i, jb) * 3;
    const pu = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], pv = [P[e] - P[c], P[e + 1] - P[c + 1], P[e + 2] - P[c + 2]];
    const n = norm(cross(pu, pv)), k = idx(i, j) * 3; N[k] = n[0]; N[k + 1] = n[1]; N[k + 2] = n[2];
  }
  // orientación global
  const jm = nj >> 1, im = ni >> 1, km = idx(im, jm) * 3, rw = rows[jm];
  const cen = add(rw.f.O, add(mul(rw.f.X, rw.t.cx), mul(rw.f.Y, rw.t.cy)));
  const sgn = dot([N[km], N[km + 1], N[km + 2]], sub([P[km], P[km + 1], P[km + 2]], cen)) >= 0 ? 1 : -1;
  if (sgn < 0) for (let k = 0; k < N.length; k++) N[k] = -N[k];

  const pos = [], tri = [];
  const r0 = o.r0, r1 = o.r1;
  const addV = (p, n) => { const b = pos.length / 3; pos.push(p[0] + n[0] * r0, p[1] + n[1] * r0, p[2] + n[2] * r0, p[0] + n[0] * r1, p[1] + n[1] * r1, p[2] + n[2] * r1); return b; };
  const nodeV = new Int32Array(NN).fill(-1), hE = new Int32Array(NN).fill(-1), vE = new Int32Array(NN).fill(-1);
  const getNode = k => { if (nodeV[k] < 0) nodeV[k] = addV([P[k * 3], P[k * 3 + 1], P[k * 3 + 2]], [N[k * 3], N[k * 3 + 1], N[k * 3 + 2]]); return nodeV[k]; };
  const edgePt = (a, b) => { const t = F[a] / (F[a] - F[b]);
    const p = [P[a * 3] + t * (P[b * 3] - P[a * 3]), P[a * 3 + 1] + t * (P[b * 3 + 1] - P[a * 3 + 1]), P[a * 3 + 2] + t * (P[b * 3 + 2] - P[a * 3 + 2])];
    const n = norm([N[a * 3] + t * (N[b * 3] - N[a * 3]), N[a * 3 + 1] + t * (N[b * 3 + 1] - N[a * 3 + 1]), N[a * 3 + 2] + t * (N[b * 3 + 2] - N[a * 3 + 2])]);
    return addV(p, n); };
  const getH = (i, j) => { const k = idx(i, j); if (hE[k] < 0) hE[k] = edgePt(k, idx((i + 1) % ni, j)); return hE[k]; };
  const getVv = (i, j) => { const k = idx(i, j); if (vE[k] < 0) vE[k] = edgePt(k, idx(i, j + 1)); return vE[k]; };
  const cellsI = o.closed ? ni : ni - 1;
  const poly = [], typ = [];
  for (let j = 0; j < nj - 1; j++) for (let i = 0; i < cellsI; i++) {
    const i1 = (i + 1) % ni;
    const c = [idx(i, j), idx(i1, j), idx(i1, j + 1), idx(i, j + 1)];
    const f = [F[c[0]], F[c[1]], F[c[2]], F[c[3]]];
    if (f[0] <= 0 && f[1] <= 0 && f[2] <= 0 && f[3] <= 0) continue;
    poly.length = 0; typ.length = 0;
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) & 3;
      if (f[k] > 0) { poly.push(getNode(c[k])); typ.push(0); }
      if ((f[k] > 0) !== (f[k1] > 0)) {
        let e; if (k === 0) e = getH(i, j); else if (k === 1) e = getVv(i1, j); else if (k === 2) e = getH(i, j + 1); else e = getVv(i, j);
        poly.push(e); typ.push(1);
      }
    }
    const m = poly.length;
    for (let k = 1; k < m - 1; k++) {
      const a = poly[0], b = poly[k], cc = poly[k + 1];
      tri.push(a + 1, b + 1, cc + 1); // exterior
      tri.push(a, cc, b);             // interior
    }
    for (let k = 0; k < m; k++) {
      const k1 = (k + 1) % m;
      if (typ[k] === 1 && typ[k1] === 1) { const p = poly[k], q = poly[k1]; tri.push(q + 1, p + 1, p, q + 1, p, q); }
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(tri) };
}

// ---------- primitivas ----------
function basisFor(dir) { const T = norm(dir); const h = Math.abs(T[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const e1 = norm(cross(h, T)); const e2 = cross(T, e1); return [T, e1, e2]; }
function cylinder(c0, c1, r, seg = 40) {
  const [T, e1, e2] = basisFor(sub(c1, c0)), pos = [], tri = [];
  for (const c of [c0, c1]) for (let k = 0; k < seg; k++) { const a = 2 * Math.PI * k / seg; const p = add(c, add(mul(e1, r * Math.cos(a)), mul(e2, r * Math.sin(a)))); pos.push(...p); }
  pos.push(...c0, ...c1); const C0 = 2 * seg, C1 = 2 * seg + 1;
  for (let k = 0; k < seg; k++) { const a = k, b = (k + 1) % seg, c = seg + b, d = seg + a;
    tri.push(a, b, c, a, c, d, C0, b, a, C1, d, c); }
  return { positions: new Float32Array(pos), indices: new Uint32Array(tri) };
}
function tube(c0, c1, ri, ro, seg = 40) {
  const [T, e1, e2] = basisFor(sub(c1, c0)), pos = [], tri = [];
  for (const c of [c0, c1]) for (const r of [ro, ri]) for (let k = 0; k < seg; k++) { const a = 2 * Math.PI * k / seg; pos.push(...add(c, add(mul(e1, r * Math.cos(a)), mul(e2, r * Math.sin(a))))); }
  const O0 = 0, I0 = seg, O1 = 2 * seg, I1 = 3 * seg;
  for (let k = 0; k < seg; k++) { const a = k, b = (k + 1) % seg;
    tri.push(O0 + a, O0 + b, O1 + b, O0 + a, O1 + b, O1 + a); // exterior
    tri.push(I0 + a, I1 + b, I0 + b, I0 + a, I1 + a, I1 + b); // interior
    tri.push(O0 + a, I0 + a, I0 + b, O0 + a, I0 + b, O0 + b); // tapa inicial
    tri.push(O1 + a, I1 + b, I1 + a, O1 + a, O1 + b, I1 + b); // tapa final
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(tri) };
}
function box(c, X, Y, Z, hx, hy, hz) {
  const pos = [];
  for (let k = 0; k < 8; k++) { const sx = k & 1 ? 1 : -1, sy = k & 2 ? 1 : -1, sz = k & 4 ? 1 : -1;
    pos.push(...add(c, add(mul(X, sx * hx), add(mul(Y, sy * hy), mul(Z, sz * hz))))); }
  const tri = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  // asegura orientación exterior (X,Y,Z dextrógiro)
  if (dot(cross(X, Y), Z) < 0) for (let k = 0; k < tri.length; k += 3) { const t = tri[k + 1]; tri[k + 1] = tri[k + 2]; tri[k + 2] = t; }
  return { positions: new Float32Array(pos), indices: new Uint32Array(tri) };
}

// ---------- campos ----------
function rounded(qs, qv, rc) { if (qs < rc && qv < rc) return rc - Math.hypot(rc - qs, rc - qv); return Math.min(qs, qv); }
function holeDist(h, s, v, Per) {
  const hs = s - (h.u * Per + h.mm), hv = v - h.v;
  if (h.rect) { const qx = Math.abs(hs) - h.rs, qy = Math.abs(hv) - h.rv; const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)); return out > 0 ? out : Math.max(qx, qy); }
  return (Math.sqrt((hs / h.rs) ** 2 + (hv / h.rv) ** 2) - 1) * Math.min(h.rs, h.rv);
}
function faceField(face, p) {
  const cell = p.cell, strut = p.strut, seed = p.seed;
  return (u, v, s, Per, P) => {
    const sLo = face.uLo * Per + face.mmLo, sHi = face.uHi * Per + face.mmHi;
    const q1 = s - sLo, q2 = sHi - s, ve = face.vEnd(u);
    const w1 = v - face.vStart, w2 = ve - v;
    let o = rounded(Math.min(q1, q2), Math.min(w1, w2), face.rc ?? 7);
    let hm = -1e9;
    for (const h of face.holes || []) { const dh = holeDist(h, s, v, Per); o = Math.min(o, dh); hm = Math.max(hm, (h.margin ?? 4.5) - dh); }
    if (face.cavity) o = Math.min(o, face.cavity(P));
    if (!face.vent) return o;
    let m = Math.max((face.mLo ?? 6) - q1, (face.mHi ?? 6) - q2, (face.mEnd ?? 6) - w1, (face.mEnd ?? 6) - w2, hm);
    for (const z of face.zones || []) { const zs = s - (z.u * Per + z.mm); m = Math.max(m, z.r - Math.hypot(zs, v - z.v)); }
    // Voronoi (semillas en rejilla hexagonal con jitter, determinista)
    const x = s - (sLo + sHi) / 2, y = v;
    const a0 = Math.floor(x / cell), b0 = Math.floor(y / cell);
    let d1 = 1e9, d2 = 1e9;
    for (let b = b0 - 2; b <= b0 + 2; b++) for (let a = a0 - 2; a <= a0 + 2; a++) {
      const sx = (a + 0.5 + (b & 1 ? 0.5 : 0) + (hash2(a, b, seed) - 0.5) * 0.55) * cell;
      const sy = (b + 0.5 + (hash2(a, b, seed + 101) - 0.5) * 0.55) * cell;
      const dd = Math.hypot(x - sx, y - sy);
      if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
    }
    const vs = strut / 2 - (d2 - d1) / 2;
    return Math.min(o, Math.max(vs, m));
  };
}
function patchField(sA, sB, vA, vB, rc = 1.2) {
  return (u, v, s, Per) => { const a = sA(Per, v), b = sB(Per, v); return rounded(Math.min(s - a, b - s), Math.min(v - vA, vB - v), rc); };
}

// ---------- generador principal ----------
export function generate(modelId, side, m, p) {
  const md = MODELS[modelId];
  const t = p.thickness, clr = p.clearance, res = p.res;
  const Lp = m.L_palm, Wp = m.W_palm, Ww = m.W_wrist;
  const fc = p.forearmCover, vStart = -fc;
  const faces = md.canChooseFaces ? p.faces : md.faces;
  const tf2 = m.T_f1 * Math.min(1.12, Math.max(1, m.W_f2 / m.W_f1));
  const slopeW = (m.W_f2 - m.W_f1) / 60, ext = Math.max(0, fc + 30 - 120);
  const Wfar = m.W_f2 + clamp(slopeW * ext, 0, 14), Tfar = tf2 + clamp(slopeW * 0.6 * ext, 0, 9);

  const fingerLen = md.fingers === 'all' ? m.L_mid : md.fingers === 'ulnar' ? m.L_ring : 0;
  const vTip = Lp + fingerLen;
  const Wk = [[vStart - 40, Wfar], [-120, m.W_f2], [-60, m.W_f1], [0, Ww], [0.32 * Lp, (Ww + Wp) / 2 + 2], [Lp, Wp]];
  const Tk = [[vStart - 40, Tfar], [-120, tf2], [-60, m.T_f1], [0, m.T_wrist], [0.5 * Lp, m.T_palm * 1.07], [Lp, m.T_palm]];
  const Nk = [[vStart - 40, 2.05], [0, 2.25], [0.45 * Lp, 2.7], [Lp, 2.9]];
  if (md.fingers === 'all') { Wk.push([Lp + 14, Wp * 0.95], [vTip + 10, Wp * 0.86]); Tk.push([Lp + 14, m.T_palm * 0.74], [vTip + 10, m.T_palm * 0.6]); Nk.push([Lp + 14, 2.8], [vTip + 10, 2.6]); }
  if (md.fingers === 'ulnar') { Wk.push([Lp + 16, m.W_45], [vTip + 10, m.W_45 * 0.88]); Tk.push([Lp + 16, m.T_palm * 0.72], [vTip + 10, m.T_palm * 0.6]); Nk.push([Lp + 16, 2.3], [vTip + 10, 2.2]); }
  const Wf = knots(Wk), Tf = knots(Tk), Nf = knots(Nk);
  const CX = v => (md.fingers === 'ulnar' && v > Lp) ? -(Wp - Wf(v)) / 2 : 0;
  const sec = v => ({ A: Wf(v) / 2 + clr, B: Tf(v) / 2 + clr, n: Nf(v), cx: CX(v), cy: 0 });
  const bends = [{ v: 0, ang: p.wrist * Math.PI / 180, half: 18 }];
  if (md.fingers && p.mcp) bends.push({ v: Lp + 4, ang: -p.mcp * Math.PI / 180, half: 11 });
  const vEndBase = md.fingers ? vTip + 3 : Lp - 11;
  const vEndMax = md.fingers ? vEndBase : Lp - 5;
  const body = makeBody({ vMin: vStart - 40, vMax: vEndMax + 40, bends, sec });
  const vEnd = md.fingers ? () => vEndBase : u => Lp - 11 + 5 * Math.cos(2 * Math.PI * u);

  // cavidad (para recortar el pulgar dentro del molde)
  const axisS = [];
  for (let v = vStart - 10; v <= vEndMax + 5; v += 1) axisS.push([v, body.frame(v)]);
  const cavity = P => {
    let best = 1e18, bv = null;
    for (const [v, f] of axisS) { const d = sub(P, f.O); const along = dot(d, f.T); const perp = dot(d, d) - along * along; const sc = perp + 40 * along * along; if (sc < best) { best = sc; bv = [v, f]; } }
    const [v, f] = bv; if (v < vStart - 2 || v > vEndMax + 2) return 50;
    const s = sec(v), d = sub(P, f.O), x = dot(d, f.X) - s.cx, y = dot(d, f.Y);
    const F = Math.pow(Math.abs(x) / s.A, s.n) + Math.pow(Math.abs(y) / s.B, s.n);
    return (Math.pow(F, 1 / s.n) - 1) * Math.min(s.A, s.B);
  };

  const parts = [];
  const g = 1.0; // separación entre caras (mm)
  const thumbR0 = m.W_thumb * 0.64 + clr, thumbR1 = m.W_thumb * 0.5 + clr;
  const thumbV = 0.42 * Lp;
  const holesPal = [], holesDor = [];
  if (md.thumb === 'hole') {
    if (faces === 2) { holesPal.push({ u: 1, mm: -14, v: 0.45 * Lp, rs: 15, rv: 21 }); holesDor.push({ u: 0, mm: -14, v: 0.45 * Lp, rs: 15, rv: 21 }); }
    else holesPal.push({ u: 1, mm: 10, v: 0.45 * Lp, rs: 22, rv: 25 });
  }
  if (md.thumb === 'notch') {
    if (faces === 2) { holesPal.push({ u: 1, mm: -14, v: 0.45 * Lp, rs: 15, rv: 21 }); holesDor.push({ u: 0, mm: -14, v: 0.45 * Lp, rs: 15, rv: 21 }); }
    else holesPal.push({ u: 1, mm: 10, v: 0.45 * Lp, rs: 20, rv: 24 });
  }
  const thumbMm = md.thumb === 'tube' ? -22 : -18;
  if (md.thumb === 'tube' || md.thumb === 'trough') holesPal.push({ u: 1, mm: thumbMm, v: thumbV, rs: thumbR0 - 1, rv: thumbR0 * 1.25 });

  const base = { vStart, vEnd, vent: p.vent, rc: 8 };
  const fp = { cell: p.cell, strut: p.strut, seed: p.seed };
  const faceList = [];
  if (md.fingers === 'ulnar') {
    faceList.push({ ...base, name: 'cubital', uLo: 0.21, mmLo: 0, uHi: 0.79, mmHi: 0, holes: [], zones: [] });
  } else if (faces === 2) {
    faceList.push({ ...base, name: 'dorsal', uLo: 0, mmLo: g / 2, uHi: 0.5, mmHi: -g / 2, holes: holesDor, zones: [], mHi: 12, mLo: 7 });
    faceList.push({ ...base, name: 'palmar', uLo: 0.5, mmLo: g / 2, uHi: 1, mmHi: -g / 2, holes: holesPal, zones: [], mLo: 12, mHi: 7 });
  } else {
    faceList.push({ ...base, name: 'palmar', uLo: 0.5, mmLo: -p.wrap, uHi: 1, mmHi: p.wrap, holes: holesPal, zones: [] });
  }

  const patches = [];
  const addPatch = (sA, sB, vA, vB, r0, r1, rc) => patches.push({ sA, sB, vA, vB, r0, r1, rc });
  const notes = [];

  // ---- cierres ----
  if (faces === 2 && !md.fingers) {
    const dor = faceList[0], pal = faceList[1];
    // pestañas de encaje en el borde radial
    const tabsV = fc >= 110 ? [vStart + 16, (vStart - 26) / 2, -27] : [vStart + 14, -27];
    for (const vk of tabsV) {
      addPatch((Per) => g / 2 + 0.6, (Per) => g / 2 + 5.5, vk - 7, vk + 7, t - 0.8, 2 * t + 0.45, 1);     // poste
      addPatch((Per) => -15, (Per) => g / 2 + 5.5, vk - 7, vk + 7, t + 0.45, 2 * t + 0.45, 2);           // lengüeta
      addPatch((Per) => -12.4, (Per) => -8.1, vk - 4.9, vk + 4.9, 0.6, t + 0.9, 0.8);                    // diente
      pal.holes.push({ u: 1, mm: -10.25, v: vk, rs: 2.7, rv: 5.4, rect: true, margin: 4 });
      dor.zones.push({ u: 0, mm: 6, v: vk, r: 11 });
      pal.zones.push({ u: 1, mm: -11, v: vk, r: 15 });
    }
    // bisagra integrada en el borde cubital
    const va = vStart + 5, vb = -24;
    if (vb - va >= 40) {
      const Rk = 4.2, rp = 1.9, ri = 2.45, gap = 0.6;
      let nseg = Math.floor((vb - va) / 13); if (nseg % 2 === 0) nseg -= 1; nseg = Math.max(3, nseg);
      const segL = (vb - va - (nseg - 1) * gap) / nseg;
      const xAt = v => -(sec(v).A + t + Rk + 0.7);
      let xa = xAt(va), xb = xAt(vb), short = 0;
      for (let k = 0; k <= 20; k++) { const v = va + (vb - va) * k / 20; const need = xAt(v), line = xa + (xb - xa) * k / 20; short = Math.max(short, line - need); }
      xa -= short; xb -= short;
      const C = v => [xa + (xb - xa) * (v - va) / (vb - va), 0, v];
      const Z = [0, 0, 1];
      for (let k = 0; k < nseg; k++) {
        const z1 = va + k * (segL + gap), z2 = z1 + segL, zm = (z1 + z2) / 2, isA = k % 2 === 0;
        parts.push(isA ? cylinder(C(z1), C(z2), Rk) : tube(C(z1), C(z2), ri, Rk));
        const Per = body.tab(zm).Per;
        const uq = isA ? 0.5 + (g / 2 + 7) / Per : 0.5 - (g / 2 + 7) / Per;
        const Q = add(body.point(uq, zm), mul(body.normal(uq, zm), t / 2));
        const Cm = C(zm), X = norm(sub(Q, Cm)), Y = cross(Z, X), L = Math.hypot(...sub(Q, Cm));
        parts.push(box(mul(add(Cm, Q), 0.5), X, Y, Z, L / 2, 1.2, segL / 2));
      }
      parts.push(cylinder(C(va), C(vb), rp));
      notes.push(`Bisagra impresa en sitio: ${nseg} nudillos, holgura radial ${(ri - rp).toFixed(2)} mm.`);
    } else notes.push('Antebrazo corto: sin bisagra; cierre con pestañas.');
  } else {
    // ganchos de ajuste para correa (una cara)
    const f = faceList[0];
    const st = [];
    const fv = [vStart + 16, vStart / 2 + 4];
    if (md.fingers === 'ulnar') st.push(...fv.flatMap(v => [[v, 'lo'], [v, 'hi']]), [0.5 * Lp, 'lo'], [0.5 * Lp, 'hi'], [Lp + 0.55 * m.L_ring, 'lo'], [Lp + 0.55 * m.L_ring, 'hi']);
    else if (md.fingers === 'all') st.push(...fv.flatMap(v => [[v, 'lo'], [v, 'hi']]), [0.55 * Lp, 'lo'], [0.88 * Lp, 'hi'], [Lp + 0.55 * m.L_mid, 'lo'], [Lp + 0.55 * m.L_mid, 'hi']);
    else st.push(...fv.flatMap(v => [[v, 'lo'], [v, 'hi']]), [0.6 * Lp, 'lo'], [0.9 * Lp - 8, 'hi']);
    for (const [vk, sd] of st) {
      const edge = sd === 'lo' ? (Per => f.uLo * Per + f.mmLo) : (Per => f.uHi * Per + f.mmHi);
      const dir = sd === 'lo' ? 1 : -1;
      const S = (a) => (Per) => edge(Per) + dir * a;
      const lo = (a, b) => dir > 0 ? [S(a), S(b)] : [S(b), S(a)];
      const [r1a, r1b] = lo(4.5, 8.5); addPatch(r1a, r1b, vk - 11, vk + 11, t - 0.8, t + 5.5, 1);
      const [l1a, l1b] = lo(4.5, 16); addPatch(l1a, l1b, vk - 11, vk + 11, t + 3.5, t + 5.5, 1.5);
      f.zones.push({ u: sd === 'lo' ? f.uLo : f.uHi, mm: (sd === 'lo' ? f.mmLo : f.mmHi) + dir * 10, v: vk, r: 17 });
    }
    notes.push(`${st.length} ganchos de ajuste para correas de 20–25 mm.`);
  }

  // ---- pulgar (manga o canal) ----
  let thumbBody = null;
  if (md.thumb === 'tube' || md.thumb === 'trough') {
    const Per = body.tab(thumbV).Per, uc = 1 + thumbMm / Per, fr = body.frame(thumbV);
    const P0 = body.point(uc, thumbV), N0 = body.normal(uc, thumbV);
    const dl = md.thumb === 'tube' ? [0.5, -0.4, 0.77] : [0.55, -0.32, 0.78];
    const d = norm(add(mul(fr.X, dl[0]), add(mul(fr.Y, dl[1]), mul(fr.T, dl[2]))));
    const b0 = add(P0, mul(N0, thumbR0 * 0.35));
    thumbBody = makeTubeBody(b0, d, fr.X, thumbR0, thumbR1, p.thumbLen);
    const tf = { vStart: -6, vEnd: () => p.thumbLen, vent: false, rc: 3, cavity };
    if (md.thumb === 'tube') {
      const fld = (u, v, s, PerT, P) => Math.min(Math.min(v + 6, p.thumbLen - v), cavity(P));
      parts.push(sweep(thumbBody, { closed: true, v0: -8, v1: p.thumbLen + 2, res: Math.min(res, 0.9), r0: 0, r1: t, field: fld }));
    } else {
      const ff = faceField({ ...tf, uLo: 0.43, mmLo: 0, uHi: 1.07, mmHi: 0, holes: [] }, fp);
      parts.push(sweep(thumbBody, { u0: 0.43 - 6 / (2 * Math.PI * thumbR1), u1: 1.07 + 6 / (2 * Math.PI * thumbR1), v0: -8, v1: p.thumbLen + 2, res: Math.min(res, 0.9), r0: 0, r1: t, field: ff }));
    }
  }

  // ---- caras principales ----
  for (const f of faceList) {
    let PerMin = 1e9; for (let v = vStart; v <= vEndMax; v += 5) PerMin = Math.min(PerMin, body.tab(v).Per);
    const pad = (Math.max(Math.abs(f.mmLo), Math.abs(f.mmHi)) + 3 + 2 * res) / PerMin;
    parts.push(sweep(body, { u0: f.uLo - pad, u1: f.uHi + pad, v0: vStart - 2 * res, v1: vEndMax + 2 * res, res, r0: 0, r1: t, field: faceField(f, fp) }));
  }
  // ---- parches (ganchos, pestañas) ----
  for (const pt of patches) {
    const vm = (pt.vA + pt.vB) / 2, Per = body.tab(vm).Per;
    const a = pt.sA(Per, vm), b = pt.sB(Per, vm);
    parts.push(sweep(body, { u0: (a - 2) / Per, u1: (b + 2) / Per, v0: pt.vA - 1.5, v1: pt.vB + 1.5, res: 0.5, r0: pt.r0, r1: pt.r1, field: patchField(pt.sA, pt.sB, pt.vA, pt.vB, pt.rc) }));
  }

  // ---- fantasma del miembro (solo visualización) ----
  const ghost = [sweep(body, { closed: true, v0: vStart - 30, v1: (md.fingers ? vTip : Lp + m.L_mid * 0.9), res: 3, r0: -clr, r1: -clr + 0.4, field: (u, v) => Math.min(v - (vStart - 30), (md.fingers ? vTip : Lp + m.L_mid * 0.9) - v) })];
  if (thumbBody) ghost.push(sweep(thumbBody, { closed: true, v0: -8, v1: p.thumbLen + (md.thumb === 'tube' ? 25 : 8), res: 2.5, r0: -clr, r1: -clr + 0.4, field: (u, v) => Math.min(v + 8, p.thumbLen + 20 - v) }));

  let merged = mergeMeshes(parts), ghostM = mergeMeshes(ghost);
  if (side === 'L') { mirrorX(merged); mirrorX(ghostM); }
  // reubica: z mínimo = 0, centrado en xy
  const bb = bbox(merged.positions), off = [-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]];
  translate(merged.positions, off); translate(ghostM.positions, off);
  const vol = Math.abs(volume(merged));
  const bb2 = bbox(merged.positions);
  return {
    mesh: merged, ghost: ghostM, notes, faces,
    info: { size: [bb2.max[0] - bb2.min[0], bb2.max[1] - bb2.min[1], bb2.max[2] - bb2.min[2]], volume: vol / 1000, triangles: merged.indices.length / 3 },
    perims: {},
  };
}

export function mergeMeshes(list) {
  let nv = 0, ni = 0; for (const m of list) { nv += m.positions.length; ni += m.indices.length; }
  const positions = new Float32Array(nv), indices = new Uint32Array(ni); let pv = 0, pi = 0;
  for (const m of list) { positions.set(m.positions, pv); const base = pv / 3; for (let k = 0; k < m.indices.length; k++) indices[pi + k] = m.indices[k] + base; pv += m.positions.length; pi += m.indices.length; }
  return { positions, indices };
}
function mirrorX(m) { for (let k = 0; k < m.positions.length; k += 3) m.positions[k] = -m.positions[k]; for (let k = 0; k < m.indices.length; k += 3) { const t = m.indices[k + 1]; m.indices[k + 1] = m.indices[k + 2]; m.indices[k + 2] = t; } }
function translate(p, o) { for (let k = 0; k < p.length; k += 3) { p[k] += o[0]; p[k + 1] += o[1]; p[k + 2] += o[2]; } }
function bbox(p) { const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (let k = 0; k < p.length; k += 3) for (let a = 0; a < 3; a++) { if (p[k + a] < min[a]) min[a] = p[k + a]; if (p[k + a] > max[a]) max[a] = p[k + a]; } return { min, max }; }
export function volume(m) { const p = m.positions, I = m.indices; let v = 0;
  for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); }
  return v / 6; }

export function ellipsePerimeter(w, t) { const a = w / 2, b = t / 2, h = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))); }

// ---------- exportación ----------
export function toSTL(m, name = 'ortesis') {
  const p = m.positions, I = m.indices, nt = I.length / 3;
  const buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
  const hdr = ('OrtoFit3D ' + name).slice(0, 79); for (let k = 0; k < hdr.length; k++) dv.setUint8(k, hdr.charCodeAt(k) & 127);
  dv.setUint32(80, nt, true); let o = 84;
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], w = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]], n = norm(cross(u, w));
    dv.setFloat32(o, n[0], true); dv.setFloat32(o + 4, n[1], true); dv.setFloat32(o + 8, n[2], true); o += 12;
    for (const q of [a, b, c]) { dv.setFloat32(o, p[q], true); dv.setFloat32(o + 4, p[q + 1], true); dv.setFloat32(o + 8, p[q + 2], true); o += 12; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(d) { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export function makeZip(files) { // [{name, data:Uint8Array}] — sin compresión
  const enc = new TextEncoder(), chunks = [], central = []; let off = 0;
  const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)), dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate());
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true);
    h.setUint32(14, crc, true); h.setUint32(18, sz, true); h.setUint32(22, sz, true); h.setUint16(26, nm.length, true);
    chunks.push(new Uint8Array(h.buffer), nm, f.data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true);
    c.setUint32(16, crc, true); c.setUint32(20, sz, true); c.setUint32(24, sz, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + sz;
  }
  let cs = 0; for (const c of central) cs += c.length;
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...chunks, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
