// OrtoFit3D — medición por fotografía: puntos anatómicos (MediaPipe Hands),
// segmentación del contorno por color y líneas de medida editables.

let handsP = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); }); }
export function initHands(onProgress) {
  if (handsP) return handsP;
  handsP = (async () => {
    onProgress && onProgress('Cargando modelo de IA…');
    onProgress && onProgress('Descargando modelo de IA (≈14 MB)…');
    await loadScript('./mp/mp_bin.js');
    if (!window.__ofFetch) { const of = window.fetch.bind(window); window.__ofFetch = of;
      window.fetch = (u, o) => { const n = String(u).split('/').pop().split('?')[0]; const b = window.__MPBIN && window.__MPBIN[n];
        return b ? Promise.resolve(new Response(b.slice())) : of(u, o); }; }
    await loadScript('./mp/hands.js');
    const H = new window.Hands({ locateFile: f => './mp/' + f });
    H.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.35, minTrackingConfidence: 0.35, selfieMode: false });
    let resolveRun = null; H.onResults(r => resolveRun && resolveRun(r));
    await H.initialize();
    onProgress && onProgress('Modelo listo');
    return { H, run: img => new Promise(async (res, rej) => { resolveRun = res; try { H.reset && H.reset(); await H.send({ image: img }); } catch (e) { rej(e); } }) };
  })();
  handsP.catch(() => { handsP = null; });
  return handsP;
}

export async function detect(canvas) {
  const { run } = await initHands();
  // MediaPipe trabaja mejor con ≤ 1280 px
  const r = await run(canvas);
  if (!r || !r.multiHandLandmarks || !r.multiHandLandmarks.length) return null;
  const lm = r.multiHandLandmarks[0].map(p => [p.x * canvas.width, p.y * canvas.height]);
  const score = r.multiHandedness && r.multiHandedness[0] ? r.multiHandedness[0].score : 0;
  return { lm, score };
}

export function fileToCanvas(file, maxDim = 1280) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const s = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Formato de imagen no compatible')); };
    img.src = url;
  });
}

// ---------- segmentación ----------
export function segment(canvas, seeds, sens = 3.2) {
  const sc = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
  const w = Math.round(canvas.width * sc), h = Math.round(canvas.height * sc);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
  const Y = new Float32Array(w * h), Cb = new Float32Array(w * h), Cr = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
    Y[i] = 0.299 * r + 0.587 * gg + 0.114 * b; Cb[i] = 128 - 0.1687 * r - 0.3313 * gg + 0.5 * b; Cr[i] = 128 + 0.5 * r - 0.4187 * gg - 0.0813 * b; }
  const sp = seeds.map(([x, y]) => [Math.round(x * sc), Math.round(y * sc)]).filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h);
  if (!sp.length) return null;
  let n = 0, mb = 0, mr = 0, my = 0; const samp = [];
  for (const [x0, y0] of sp) for (let y = y0 - 3; y <= y0 + 3; y++) for (let x = x0 - 3; x <= x0 + 3; x++) { if (x < 0 || y < 0 || x >= w || y >= h) continue; const i = y * w + x; samp.push(i); mb += Cb[i]; mr += Cr[i]; my += Y[i]; n++; }
  mb /= n; mr /= n; my /= n;
  let sbb = 0, srr = 0, sbr = 0, syy = 0; for (const i of samp) { const a = Cb[i] - mb, b = Cr[i] - mr; sbb += a * a; srr += b * b; sbr += a * b; syy += (Y[i] - my) ** 2; }
  sbb = sbb / n + 9; srr = srr / n + 9; sbr /= n; syy = syy / n + 400;
  const det = sbb * srr - sbr * sbr, ib = srr / det, ir = sbb / det, ibr = -sbr / det;
  // fondo: franja del borde de la imagen (hoja milimetrada, mesa, pared)
  const bgS = [], bw = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (x < bw || y < bw || x >= w - bw || y >= h - bw) bgS.push(y * w + x);
  let gb = 0, gr = 0, gy = 0; for (const i of bgS) { gb += Cb[i]; gr += Cr[i]; gy += Y[i]; } gb /= bgS.length; gr /= bgS.length; gy /= bgS.length;
  let qbb = 0, qrr = 0, qbr = 0, qyy = 0; for (const i of bgS) { const a = Cb[i] - gb, b = Cr[i] - gr; qbb += a * a; qrr += b * b; qbr += a * b; qyy += (Y[i] - gy) ** 2; }
  qbb = qbb / bgS.length + 4; qrr = qrr / bgS.length + 4; qbr /= bgS.length; qyy = qyy / bgS.length + 100;
  const qd = qbb * qrr - qbr * qbr, jb = qrr / qd, jr = qbb / qd, jbr = -qbr / qd;
  const cand = new Uint8Array(w * h), th = sens * sens;
  for (let i = 0; i < w * h; i++) { const a = Cb[i] - mb, b = Cr[i] - mr; const m2 = a * a * ib + b * b * ir + 2 * a * b * ibr; const ly = (Y[i] - my) ** 2 / syy;
    const c = Cb[i] - gb, e = Cr[i] - gr; const g2 = c * c * jb + e * e * jr + 2 * c * e * jbr + (Y[i] - gy) ** 2 / qyy;
    cand[i] = (m2 < th && ly < th * 2.2 && (m2 + ly * 0.5) < g2 * 0.9) ? 1 : 0; }
  // relleno por inundación desde las semillas
  let mask = new Uint8Array(w * h); const st = [];
  for (const [x, y] of sp) { const i = y * w + x; if (!mask[i]) { mask[i] = 1; st.push(i); } }
  while (st.length) { const i = st.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0 && cand[i - 1] && !mask[i - 1]) { mask[i - 1] = 1; st.push(i - 1); }
    if (x < w - 1 && cand[i + 1] && !mask[i + 1]) { mask[i + 1] = 1; st.push(i + 1); }
    if (y > 0 && cand[i - w] && !mask[i - w]) { mask[i - w] = 1; st.push(i - w); }
    if (y < h - 1 && cand[i + w] && !mask[i + w]) { mask[i + w] = 1; st.push(i + w); } }
  mask = morph(morph(mask, w, h, 1, 2), w, h, 0, 2);
  // rellena agujeros internos
  const out = new Uint8Array(w * h); const q = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (!mask[i] && !out[i]) { out[i] = 1; q.push(i); } }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (!mask[i] && !out[i]) { out[i] = 1; q.push(i); } }
  while (q.length) { const i = q.pop(), x = i % w, y = (i / w) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !mask[j] && !out[j]) { out[j] = 1; q.push(j); } }
  let area = 0; for (let i = 0; i < w * h; i++) { if (!out[i]) mask[i] = 1; area += mask[i]; }
  return { mask, w, h, sc, frac: area / (w * h) };
}
function morph(m, w, h, dil, r) {
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = dil ? 0 : 1;
    for (let dy = -r; dy <= r && (dil ? !v : v); dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy; const val = (xx < 0 || yy < 0 || xx >= w || yy >= h) ? 0 : m[yy * w + xx];
      if (dil && val) { v = 1; break; } if (!dil && !val) { v = 0; break; } }
    o[y * w + x] = v; }
  return o;
}
export function maskOverlay(seg) {
  const c = document.createElement('canvas'); c.width = seg.w; c.height = seg.h; const g = c.getContext('2d'); const im = g.createImageData(seg.w, seg.h);
  for (let i = 0; i < seg.w * seg.h; i++) if (seg.mask[i]) { im.data[i * 4] = 14; im.data[i * 4 + 1] = 160; im.data[i * 4 + 2] = 150; im.data[i * 4 + 3] = 95; }
  g.putImageData(im, 0, 0); return c;
}
function inMask(seg, x, y) { const xx = Math.round(x * seg.sc), yy = Math.round(y * seg.sc); if (xx < 0 || yy < 0 || xx >= seg.w || yy >= seg.h) return false; return !!seg.mask[yy * seg.w + xx]; }
// avanza desde p en dirección dir hasta salir de la máscara (tolera huecos pequeños)
function edgeFrom(seg, p, dir, maxLen) {
  const step = 0.5 / seg.sc; let last = p, miss = 0;
  for (let t = 0; t < maxLen; t += step) { const q = [p[0] + dir[0] * t, p[1] + dir[1] * t];
    if (inMask(seg, q[0], q[1])) { last = q; miss = 0; } else if (++miss * step * seg.sc > 4) break; }
  return last;
}
function scan(seg, c, dir, maxLen) { const d = nrm(dir); return [edgeFrom(seg, c, [-d[0], -d[1]], maxLen), edgeFrom(seg, c, d, maxLen)]; }
const nrm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const perp = v => [-v[1], v[0]];

// ---------- definición de medidas por vista ----------
export const VIEW_KEYS = {
  palmar: ['L_hand', 'L_palm', 'L_mid', 'L_ring', 'L_thumb', 'W_palm', 'W_wrist', 'W_45', 'W_thumb'],
  dorsal: ['W_wrist', 'W_f1', 'W_f2', 'L_hand', 'L_palm'],
  lateral: ['T_wrist', 'T_palm', 'T_f1'],
};

// eje de la mano (PCA de la máscara) si la IA no detecta puntos
function pcaAxis(seg) {
  let n = 0, mx = 0, my = 0; for (let y = 0; y < seg.h; y++) for (let x = 0; x < seg.w; x++) if (seg.mask[y * seg.w + x]) { n++; mx += x; my += y; }
  if (!n) return null; mx /= n; my /= n; let a = 0, b = 0, c = 0;
  for (let y = 0; y < seg.h; y++) for (let x = 0; x < seg.w; x++) if (seg.mask[y * seg.w + x]) { a += (x - mx) ** 2; b += (x - mx) * (y - my); c += (y - my) ** 2; }
  const ang = 0.5 * Math.atan2(2 * b, a - c); let dir = [Math.cos(ang), Math.sin(ang)]; if (dir[1] > 0) dir = [-dir[0], -dir[1]]; // distal hacia arriba de la foto
  let tmin = 1e9, tmax = -1e9; for (let y = 0; y < seg.h; y++) for (let x = 0; x < seg.w; x++) if (seg.mask[y * seg.w + x]) { const t = (x - mx) * dir[0] + (y - my) * dir[1]; tmin = Math.min(tmin, t); tmax = Math.max(tmax, t); }
  const s = 1 / seg.sc; return { c: [mx * s, my * s], dir, tmin: tmin * s, tmax: tmax * s };
}

export function autoLines(photo, flip = false) {
  const { lm, seg, view } = photo; const ppm = photo.ppm || 4; const L = {}; const big = Math.max(photo.w, photo.h);
  const W = (c, dir) => seg ? scan(seg, c, dir, big * 0.5) : [[c[0] - dir[0] * 25 * ppm, c[1] - dir[1] * 25 * ppm], [c[0] + dir[0] * 25 * ppm, c[1] + dir[1] * 25 * ppm]].map(p => p);
  if (lm) {
    const ax = nrm([lm[9][0] - lm[0][0], lm[9][1] - lm[0][1]]), pp = perp(ax), prox = [-ax[0], -ax[1]];
    const at = mm => [lm[0][0] + prox[0] * mm * ppm, lm[0][1] + prox[1] * mm * ppm];
    if (view === 'palmar' || view === 'dorsal') {
      L.L_hand = [lm[0], lm[12]]; L.L_palm = [lm[0], lm[9]];
      L.W_wrist = W(lm[0], pp);
    }
    if (view === 'palmar') {
      L.L_mid = [lm[9], lm[12]]; L.L_ring = [lm[13], lm[16]]; L.L_thumb = [lm[1], lm[4]];
      const d517 = nrm([lm[17][0] - lm[5][0], lm[17][1] - lm[5][1]]);
      L.W_palm = W(lerp(lm[5], lm[17], 0.5), d517);
      const d = nrm([lm[18][0] - lm[14][0], lm[18][1] - lm[14][1]]), mid = lerp(lm[10], lm[14], 0.5);
      const e = seg ? edgeFrom(seg, lm[18], d, big * 0.3) : lm[18];
      const t = (mid[0] - lm[14][0]) * d[0] + (mid[1] - lm[14][1]) * d[1];
      L.W_45 = [[lm[14][0] + d[0] * t, lm[14][1] + d[1] * t], e];
      L.W_thumb = W(lm[3], perp(nrm([lm[3][0] - lm[2][0], lm[3][1] - lm[2][1]])));
    }
    if (view === 'dorsal') { L.W_f1 = W(at(60), pp); L.W_f2 = W(at(120), pp); }
    if (view === 'lateral') { L.T_wrist = W(lm[0], pp); L.T_palm = W(lerp(lm[0], lm[9], 0.8), pp); L.T_f1 = W(at(60), pp); }
  } else if (seg) {
    const a = pcaAxis(seg); if (!a) return L; let dir = a.dir, t0 = a.tmin, t1 = a.tmax;
    if (flip) { dir = [-dir[0], -dir[1]]; t0 = -a.tmax; t1 = -a.tmin; }
    const len = t1 - t0, P = f => [a.c[0] + dir[0] * (t0 + f * len), a.c[1] + dir[1] * (t0 + f * len)];
    const pp = perp(dir), wr = view === 'palmar' ? 0.08 : 0.42;
    const pw = P(wr);
    const atp = mm => [pw[0] - dir[0] * mm * ppm, pw[1] - dir[1] * mm * ppm];
    if (view === 'palmar') { L.W_wrist = W(pw, pp); L.W_palm = W(P(0.55), pp); L.L_hand = [pw, P(1)]; L.L_palm = [pw, P(0.55)]; }
    if (view === 'dorsal') { L.W_wrist = W(pw, pp); L.W_f1 = W(atp(60), pp); L.W_f2 = W(atp(120), pp); L.L_hand = [pw, P(1)]; L.L_palm = [pw, P(0.75)]; }
    if (view === 'lateral') { L.T_wrist = W(pw, pp); L.T_palm = W(P(0.7), pp); L.T_f1 = W(atp(60), pp); }
  }
  for (const k in L) L[k] = L[k].map(p => [p[0], p[1]]);
  return L;
}
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
