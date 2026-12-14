import { MODELS, MEAS, EXAMPLE, defaultParams, generate, toSTL, makeZip, ellipsePerimeter } from './geom.js';
import { initHands, detect, fileToCanvas, segment, maskOverlay, autoLines, VIEW_KEYS, dist } from './measure.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = x => (x == null || !isFinite(x)) ? '—' : (Math.round(x * 10) / 10).toFixed(1);
const MEASMAP = Object.fromEntries(MEAS.map(m => [m[0], { label: m[1], range: m[2], ex: m[3] }]));
const SHORT = { L_hand: 'Long. mano', L_palm: 'Long. palmar', L_mid: '3.er dedo', L_ring: '4.° dedo', L_thumb: 'Pulgar', W_palm: 'Ancho palma', W_wrist: 'Ancho muñeca', W_f1: 'Antebrazo 6 cm', W_f2: 'Antebrazo 12 cm', W_45: 'Dedos 4–5', W_thumb: 'Ancho pulgar', T_wrist: 'Esp. muñeca', T_palm: 'Esp. palma', T_f1: 'Esp. antebrazo' };
const VIEWS = [['palmar', 'Palmar'], ['lateral', 'Lateral radial'], ['dorsal', 'Dorsal']];

const S = { step: 1, side: 'R', model: 'A', view: 'palmar', photos: {}, ov: {}, tape: {}, params: null, paramsFor: null, result: null, approved: null, ghost: true };

let toastT; function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }

// ---------------- ilustraciones ----------------
const HAND = 'M74 300 L77 196 C72 182 60 170 50 152 C44 141 48 132 57 137 C65 142 72 151 78 157 L80 121 C80 101 80 72 82 52 C83 41 93 41 94 51 L95 46 C96 31 108 31 109 46 L111 50 C112 36 123 36 123 52 L125 62 C126 52 137 54 136 66 L133 121 C135 151 131 176 127 196 L131 300 Z';
const SIDE = 'M70 300 L72 202 C70 172 72 142 80 112 L84 62 C86 46 104 46 106 60 L108 110 C120 120 134 128 136 140 C138 150 128 152 118 146 L112 170 C112 185 110 196 108 202 L112 300 Z';
function sil(view, stroke = '#0E5E5A', fill = 'rgba(14,94,90,.12)', dash = '') { return `<path d="${view === 'lateral' ? SIDE : HAND}" fill="${fill}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''} ${view === 'dorsal' ? 'transform="translate(200 0) scale(-1 1)"' : ''}/>`; }
function refIllustration(view) {
  const grid = `<defs><pattern id="mm" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M6 0H0V6" fill="none" stroke="#9CC9B8" stroke-width=".5"/></pattern><pattern id="cm" width="30" height="30" patternUnits="userSpaceOnUse"><rect width="30" height="30" fill="url(#mm)"/><path d="M30 0H0V30" fill="none" stroke="#5FA88E" stroke-width="1"/></pattern></defs>`;
  const lat = view === 'lateral';
  return `<svg viewBox="0 0 300 240" role="img" aria-label="Cómo tomar la vista ${view}">${grid}
  <rect x="0" y="0" width="300" height="240" rx="12" fill="#EAF2EF"/>
  <path d="M40 200 L260 200 L238 138 L62 138 Z" fill="url(#cm)" stroke="#5FA88E"/>
  <g transform="translate(104 112) scale(.46 .3)">${sil(view, '#0E5E5A', '#F3D2B8')}</g>
  <g stroke="#15201F" stroke-width="2.4" stroke-linecap="round" fill="none"><path d="M150 40 L34 214 M150 40 L266 214 M150 40 L150 120"/></g>
  <rect x="124" y="20" width="52" height="26" rx="6" fill="#15201F"/><circle cx="150" cy="33" r="5" fill="#4FC1B6"/>
  <path d="M142 48 L104 150 M158 48 L196 150" stroke="#E07A1F" stroke-width="1.6" stroke-dasharray="4 4" fill="none"/>
  <text x="184" y="30" font-family="Inter,sans-serif" font-size="11" fill="#15201F">smartphone en trípode</text>
  <text x="182" y="226" font-family="Inter,sans-serif" font-size="11" fill="#15201F">hoja milimetrada</text>
  </svg>`;
}
const GUIDE = {
  palmar: ['Palma hacia la cámara, dedos juntos y extendidos, pulgar ligeramente separado.', 'Incluye la muñeca y al menos 4 cm de antebrazo.', 'La hoja milimetrada debe verse junto a la mano, en el mismo plano.'],
  lateral: ['Mano de canto, borde radial (pulgar) hacia la cámara.', 'Muñeca recta, dedos juntos; incluye 8 cm de antebrazo.', 'Apoya la mano sobre su borde cubital, encima de la hoja milimetrada.'],
  dorsal: ['Dorso hacia la cámara, dedos juntos.', 'Incluye el antebrazo hasta 14 cm por encima de la muñeca.', 'Mantén la hoja milimetrada visible bajo la mano.'],
};

// ---------------- paso 1 ----------------
function modelIcon(id) {
  const clip = { A: '<rect x="0" y="118" width="200" height="182"/>', B: '<rect x="0" y="118" width="200" height="182"/><rect x="40" y="128" width="40" height="40"/>', C: '<rect x="0" y="118" width="200" height="182"/>', D: '<rect x="100" y="40" width="100" height="260"/>', E: '<rect x="0" y="40" width="200" height="260"/>' }[id];
  return `<svg viewBox="0 20 200 290" aria-hidden="true"><clipPath id="cl${id}">${clip}</clipPath><path d="${HAND}" fill="#E8D3C2" stroke="#B9A08D" stroke-width="2"/><g clip-path="url(#cl${id})"><path d="${HAND}" fill="#0E5E5A" opacity=".85"/></g>${id === 'A' || id === 'C' ? '<circle cx="64" cy="146" r="13" fill="#E8D3C2"/>' : ''}</svg>`;
}
function renderModels() {
  $('#models').innerHTML = Object.values(MODELS).map(m => `<button class="card" data-model="${m.id}" aria-pressed="${S.model === m.id}">${modelIcon(m.id)}<span class="letter">${m.id} · ${m.faces === 2 ? 'dos caras' : 'una cara'}</span><h3>${esc(m.name)}</h3><p>${esc(m.use)}</p></button>`).join('');
}
$('#models').addEventListener('click', e => { const b = e.target.closest('[data-model]'); if (!b) return; S.model = b.dataset.model; S.params = null; invalidate(); renderModels(); });
$$('[data-side]').forEach(b => b.addEventListener('click', () => { S.side = b.dataset.side; $$('[data-side]').forEach(x => x.setAttribute('aria-pressed', x.dataset.side === S.side)); invalidate(); }));

// ---------------- navegación ----------------
function go(n) {
  S.step = n; ['#s1', '#s2', '#s3'].forEach((s, i) => $(s).hidden = i + 1 !== n);
  $$('.steps button').forEach(b => { if (+b.dataset.go === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  window.scrollTo({ top: 0 });
  if (n === 2) { renderView(); renderReview(); }
  if (n === 3) enterDesign();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go); });

// ---------------- paso 2: fotos ----------------
function renderTabs() {
  $('#viewtabs').innerHTML = VIEWS.map(([v, l]) => { const p = S.photos[v]; const st = !p ? '' : (p.lm && p.rulerSet ? 'ok' : 'warn');
    return `<button role="tab" aria-selected="${S.view === v}" data-view="${v}"><span class="dot ${st}"></span>${l}</button>`; }).join('');
}
$('#viewtabs').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (!b) return; S.view = b.dataset.view; renderView(); });
function renderView() {
  renderTabs();
  $('#guide').innerHTML = refIllustration(S.view) + `<strong>Vista ${VIEWS.find(v => v[0] === S.view)[1].toLowerCase()}</strong><ol>${GUIDE[S.view].map(g => `<li>${esc(g)}</li>`).join('')}</ol><div class="small mut">Usa el trípode a 40 cm o más de la mano: reduce el error por la altura de la mano sobre la hoja. Luego alinea los extremos de la <b style="color:#E07A1F">regla naranja</b> con dos líneas gruesas de la hoja (por defecto 10 cm).</div>`;
  const p = S.photos[S.view];
  $('#edempty').hidden = !!p; $('#cv').hidden = !p; $('#edtools').hidden = !p;
  if (p) { $('#rulerMm').value = p.ruler.mm; $('#sens').value = p.sens; $('#flip').hidden = !!p.lm; draw(); renderMlist(); edMsg(); }
}
function edMsg() {
  const p = S.photos[S.view]; if (!p) return;
  let m = '';
  if (p.error) m = p.error;
  else if (!p.lm && !p.seg) m = 'La IA no encontró la mano. Toca la mano en la foto para segmentarla y luego ajusta las líneas.';
  else if (!p.lm) m = 'Sin puntos anatómicos: las líneas se colocaron por el eje del contorno. Revísalas una por una.';
  else m = `IA: 21 puntos detectados (confianza ${(p.score * 100).toFixed(0)} %). ${p.rulerSet ? 'Regla calibrada.' : 'Ahora ajusta la regla naranja sobre la hoja.'}`;
  if (p.seg && p.seg.frac > 0.6) m += ' El contorno ocupa casi toda la imagen: baja la sensibilidad.';
  $('#edmsg').textContent = m;
}
async function onFile(file) {
  if (!file) return; const view = S.view;
  $('#busy').hidden = false; $('#busy').textContent = 'Leyendo imagen…';
  try {
    const c = await fileToCanvas(file);
    const p = { view, canvas: c, w: c.width, h: c.height, lm: null, seg: null, overlay: null, score: 0, sens: 3.2, flip: false, lines: {}, rulerSet: false,
      ruler: { a: [c.width * 0.08, c.height * 0.93], b: [c.width * 0.5, c.height * 0.93], mm: 100 } };
    p.ppm = dist(p.ruler.a, p.ruler.b) / p.ruler.mm;
    S.photos[view] = p; renderView(); invalidate();
    $('#busy').hidden = false; $('#busy').textContent = 'Detectando puntos anatómicos…';
    try { const d = await detect(c); if (d) { p.lm = d.lm; p.score = d.score; } }
    catch (e) { p.error = 'No se pudo cargar el modelo de IA (' + e.message + '). Ajusta las líneas manualmente.'; }
    if (p.lm) { // regla inicial con escala aproximada (palma ≈ 104 mm)
      const g = dist(p.lm[0], p.lm[9]) / 104; const len = 100 * g;
      const y = Math.min(c.height - 20, Math.max(...p.lm.map(q => q[1])) + 40 > c.height ? c.height * 0.06 : c.height * 0.94);
      p.ruler.a = [Math.max(10, c.width * 0.06), y]; p.ruler.b = [Math.min(c.width - 10, p.ruler.a[0] + len), y];
      resegment(p);
    }
    p.ppm = dist(p.ruler.a, p.ruler.b) / p.ruler.mm;
    p.lines = autoLines(p);
  } catch (e) { toast(e.message); }
  $('#busy').hidden = true; renderView(); renderReview();
}
function resegment(p, seeds) {
  if (p.lm) { const L = p.lm; const cx = (L[0][0] + L[5][0] + L[9][0] + L[13][0] + L[17][0]) / 5, cy = (L[0][1] + L[5][1] + L[9][1] + L[13][1] + L[17][1]) / 5;
    seeds = [[cx, cy], L[0], L[9], L[13], [(L[0][0] + L[9][0]) / 2, (L[0][1] + L[9][1]) / 2]]; }
  seeds = seeds || p.seeds; if (!seeds) return; p.seeds = seeds;
  p.seg = segment(p.canvas, seeds, p.sens); p.overlay = p.seg ? maskOverlay(p.seg) : null;
}
$('#camIn').addEventListener('change', e => { onFile(e.target.files[0]); e.target.value = ''; });
$('#fileIn').addEventListener('change', e => { onFile(e.target.files[0]); e.target.value = ''; });
$('#sens').addEventListener('change', e => { const p = S.photos[S.view]; if (!p) return; p.sens = +e.target.value; resegment(p); p.lines = autoLines(p, p.flip); draw(); renderMlist(); renderReview(); edMsg(); });
$('#showMask').addEventListener('change', draw);
$('#rulerMm').addEventListener('change', e => { const p = S.photos[S.view]; if (!p) return; p.ruler.mm = Math.max(5, +e.target.value || 100); updPpm(p); });
$('#relines').addEventListener('click', () => { const p = S.photos[S.view]; if (!p) return; p.lines = autoLines(p, p.flip); draw(); renderMlist(); renderReview(); toast('Líneas recolocadas con la escala actual'); });
$('#flip').addEventListener('click', () => { const p = S.photos[S.view]; if (!p) return; p.flip = !p.flip; p.lines = autoLines(p, p.flip); draw(); renderMlist(); renderReview(); });
function updPpm(p) { p.ppm = dist(p.ruler.a, p.ruler.b) / p.ruler.mm; draw(); renderMlist(); renderReview(); renderTabs(); invalidate(); }

// ----- editor de lienzo -----
const cv = $('#cv'); let ds = 1, drag = null, hiKey = null, loupe = null;
function fit() {
  const p = S.photos[S.view]; if (!p) return;
  const W = $('#ed').clientWidth, maxH = Math.max(320, window.innerHeight * 0.68);
  ds = Math.min(W / p.w, maxH / p.h); const dpr = window.devicePixelRatio || 1;
  cv.style.width = p.w * ds + 'px'; cv.style.height = p.h * ds + 'px'; cv.width = Math.round(p.w * ds * dpr); cv.height = Math.round(p.h * ds * dpr);
}
function draw() {
  const p = S.photos[S.view]; if (!p) return; fit();
  const g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1; g.setTransform(dpr * ds, 0, 0, dpr * ds, 0, 0);
  g.drawImage(p.canvas, 0, 0);
  if (p.overlay && $('#showMask').checked) { g.imageSmoothingEnabled = true; g.drawImage(p.overlay, 0, 0, p.w, p.h); }
  const k = 1 / ds; // grosor en px de pantalla
  if (p.lm) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.4 * k;
    const C = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];
    for (const ch of C) { g.beginPath(); ch.forEach((i, j) => j ? g.lineTo(...p.lm[i]) : g.moveTo(...p.lm[i])); g.stroke(); }
    g.fillStyle = '#FFFFFF'; for (const q of p.lm) { g.beginPath(); g.arc(q[0], q[1], 3 * k, 0, 7); g.fill(); } }
  for (const [key, [a, b]] of Object.entries(p.lines)) {
    const isL = key[0] === 'L', col = hiKey === key ? '#FFD23F' : isL ? '#6EA8FF' : '#3FE0CC';
    g.strokeStyle = col; g.lineWidth = (hiKey === key ? 3.5 : 2.4) * k; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    for (const q of [a, b]) { g.beginPath(); g.arc(q[0], q[1], 7 * k, 0, 7); g.fillStyle = 'rgba(0,0,0,.35)'; g.fill(); g.lineWidth = 2 * k; g.stroke(); }
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, txt = hiKey === key ? `${SHORT[key]} ${f1(dist(a, b) / p.ppm)} mm` : f1(dist(a, b) / p.ppm);
    g.font = `600 ${12 * k}px Inter, sans-serif`; const tw = g.measureText(txt).width;
    g.fillStyle = 'rgba(11,19,18,.82)'; g.fillRect(mx - tw / 2 - 5 * k, my - 18 * k, tw + 10 * k, 17 * k); g.fillStyle = col; g.fillText(txt, mx - tw / 2, my - 5 * k);
  }
  // regla
  const { a, b } = p.ruler; g.strokeStyle = '#E07A1F'; g.lineWidth = 4 * k; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  const L = dist(a, b), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; g.lineWidth = 1.5 * k;
  for (let i = 0; i <= 10; i++) { const t = L * i / 10, c = [a[0] + ux * t, a[1] + uy * t], hh = (i % 5 ? 6 : 11) * k; g.beginPath(); g.moveTo(c[0] - uy * hh, c[1] + ux * hh); g.lineTo(c[0] + uy * hh, c[1] - ux * hh); g.stroke(); }
  for (const q of [a, b]) { g.beginPath(); g.arc(q[0], q[1], 9 * k, 0, 7); g.fillStyle = 'rgba(224,122,31,.35)'; g.fill(); g.lineWidth = 2.5 * k; g.stroke(); }
  g.font = `700 ${13 * k}px Inter, sans-serif`; g.fillStyle = '#E07A1F'; g.fillText(`${p.ruler.mm} mm`, a[0], a[1] - 14 * k);
  if (loupe) { // lupa
    const R = 62, Z = 3, sx = loupe.x, sy = loupe.y, cx = sx * ds < p.w * ds / 2 ? p.w * ds - R - 10 : R + 10, cy = R + 10;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
    g.drawImage(p.canvas, sx - R / (Z * ds), sy - R / (Z * ds), 2 * R / (Z * ds), 2 * R / (Z * ds), cx - R, cy - R, 2 * R, 2 * R);
    g.restore(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    g.strokeStyle = '#E07A1F'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 12, cy); g.lineTo(cx + 12, cy); g.moveTo(cx, cy - 12); g.lineTo(cx, cy + 12); g.stroke();
  }
}
function evPt(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / ds, (e.clientY - r.top) / ds]; }
cv.addEventListener('pointerdown', e => {
  const p = S.photos[S.view]; if (!p) return; const q = evPt(e), R = 24 / ds; let best = null, bd = R;
  const cands = [['ruler', 'a', p.ruler.a], ['ruler', 'b', p.ruler.b], ...Object.entries(p.lines).flatMap(([k, [a, b]]) => [[k, 0, a], [k, 1, b]])];
  for (const [k, i, pt] of cands) { const d = dist(q, pt); if (d < bd) { bd = d; best = [k, i, pt]; } }
  if (!best) { if (!p.lm) { resegment(p, [q]); p.lines = autoLines(p, p.flip); draw(); renderMlist(); renderReview(); edMsg(); } return; }
  drag = { k: best[0], i: best[1], off: [best[2][0] - q[0], best[2][1] - q[1]] }; hiKey = best[0] === 'ruler' ? null : best[0];
  cv.setPointerCapture(e.pointerId); loupe = { x: best[2][0], y: best[2][1] }; draw(); e.preventDefault();
});
cv.addEventListener('pointermove', e => {
  if (!drag) return; const p = S.photos[S.view]; const q = evPt(e); const np = [Math.max(0, Math.min(p.w, q[0] + drag.off[0])), Math.max(0, Math.min(p.h, q[1] + drag.off[1]))];
  if (drag.k === 'ruler') p.ruler[drag.i] = np; else p.lines[drag.k][drag.i] = np;
  if (drag.k === 'ruler') p.ppm = dist(p.ruler.a, p.ruler.b) / p.ruler.mm;
  loupe = { x: np[0], y: np[1] }; draw(); $('#ppm').textContent = `${(p.ppm).toFixed(2)} px/mm`;
});
const endDrag = () => { if (!drag) return; const p = S.photos[S.view]; if (drag.k === 'ruler') { p.rulerSet = true; updPpm(p); edMsg(); } drag = null; loupe = null; draw(); renderMlist(); renderReview(); invalidate(); };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
window.addEventListener('resize', () => { if (S.step === 2) draw(); });
function renderMlist() {
  const p = S.photos[S.view]; if (!p) return; $('#ppm').textContent = `${p.ppm.toFixed(2)} px/mm`;
  $('#mlist').innerHTML = VIEW_KEYS[S.view].map(k => { const l = p.lines[k]; return `<button data-k="${k}"><span>${esc(SHORT[k])}</span><b>${l ? f1(dist(l[0], l[1]) / p.ppm) + ' mm' : 'sin línea'}</b></button>`; }).join('');
}
$('#mlist').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; hiKey = hiKey === b.dataset.k ? null : b.dataset.k; draw(); });

// ----- cámara en vivo con silueta (si el navegador la permite) -----
$('#liveBtn').addEventListener('click', async () => {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }); }
  catch (e) { toast('La cámara en vivo no está disponible en esta ventana. Usa «Tomar foto»: abre la cámara del teléfono.', 5000); return; }
  const box = document.createElement('div'); box.className = 'live';
  box.innerHTML = `<video playsinline autoplay muted></video><svg viewBox="0 0 200 320" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${sil(S.view, '#FFFFFF', 'rgba(255,255,255,.08)', '8 6')}</svg><div class="bar"><button class="btn" data-x="c">Cancelar</button><button class="btn acc" data-x="s">Capturar</button></div>`;
  document.body.appendChild(box); const vid = box.querySelector('video'); vid.srcObject = stream;
  const close = () => { stream.getTracks().forEach(t => t.stop()); box.remove(); };
  box.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (!x) return;
    if (x.dataset.x === 's') { const c = document.createElement('canvas'); c.width = vid.videoWidth; c.height = vid.videoHeight; c.getContext('2d').drawImage(vid, 0, 0); c.toBlob(b => { close(); onFile(new File([b], 'captura.jpg')); }, 'image/jpeg', 0.92); }
    else close(); });
});

// ---------------- paso 2: revisión ----------------
const EST = { L_hand: m => m.L_palm && m.L_palm * 1.81, L_palm: m => m.L_hand && m.L_hand * 0.553, L_mid: m => m.L_hand && m.L_hand * 0.447, L_ring: m => m.L_hand && m.L_hand * 0.415,
  L_thumb: m => m.L_hand && m.L_hand * 0.52, W_palm: m => (m.W_wrist && m.W_wrist * 1.45) || (m.L_hand && m.L_hand * 0.447), W_wrist: m => (m.W_palm && m.W_palm * 0.69) || (m.W_f1 && m.W_f1 * 0.9),
  W_f1: m => m.W_wrist && m.W_wrist * 1.1, W_f2: m => m.W_f1 && m.W_f1 * 1.11, W_45: m => m.W_palm && m.W_palm * 0.45, W_thumb: m => m.W_palm && m.W_palm * 0.25,
  T_wrist: m => m.W_wrist && m.W_wrist * 0.66, T_palm: m => m.W_palm && m.W_palm * 0.345, T_f1: m => m.W_f1 && m.W_f1 * 0.7 };
function viewValue(view, k) { const p = S.photos[view]; if (!p || !p.lines[k] || !p.ppm) return null; return dist(p.lines[k][0], p.lines[k][1]) / p.ppm; }
function computeMeas() {
  const out = {}, src = {};
  for (const [k] of MEAS) {
    if (S.ov[k] != null) { out[k] = S.ov[k]; src[k] = 'manual'; continue; }
    const vals = VIEWS.map(([v]) => viewValue(v, k)).filter(x => x != null);
    if (vals.length) { out[k] = vals.reduce((a, b) => a + b, 0) / vals.length; src[k] = 'foto'; }
  }
  for (let it = 0; it < 3; it++) for (const [k] of MEAS) if (out[k] == null) { const e = EST[k](out); if (e) { out[k] = e; src[k] = 'estimada'; } }
  for (const [k] of MEAS) if (out[k] == null) { out[k] = EXAMPLE[k]; src[k] = 'ejemplo'; }
  return { m: out, src };
}
function checksFor(m, src) {
  const C = [];
  const cmp = (k, tol) => { const a = viewValue('palmar', k), b = viewValue('dorsal', k); if (a == null || b == null) return;
    const d = Math.abs(a - b) / ((a + b) / 2); C.push([d <= tol ? 'ok' : 'warn', `${SHORT[k]}: palmar ${f1(a)} vs dorsal ${f1(b)} mm (${(d * 100).toFixed(1)} %)`]); };
  cmp('L_hand', 0.05); cmp('L_palm', 0.07); cmp('W_wrist', 0.06);
  const ratio = (a, b, lo, hi, txt) => { const r = m[a] / m[b]; C.push([r >= lo && r <= hi ? 'ok' : 'warn', `${txt}: ${r.toFixed(2)} (esperado ${lo}–${hi})`]); };
  ratio('T_wrist', 'W_wrist', 0.45, 0.85, 'Espesor/ancho de muñeca'); ratio('T_palm', 'W_palm', 0.25, 0.5, 'Espesor/ancho palmar'); ratio('W_palm', 'L_hand', 0.38, 0.56, 'Ancho palmar/longitud de mano');
  for (const [v, l] of VIEWS) { const p = S.photos[v]; if (p && !p.rulerSet) C.push(['warn', `Vista ${l.toLowerCase()}: la regla aún no fue ajustada sobre la hoja milimetrada.`]); }
  const n = Object.values(src).filter(s => s === 'estimada' || s === 'ejemplo').length; if (n) C.push(['warn', `${n} medidas no salen de una foto (estimadas o de ejemplo). Revísalas o corrígelas a mano.`]);
  return C;
}
function renderReview() {
  const { m, src } = computeMeas();
  const rows = MEAS.map(([k, label, [lo, hi]]) => {
    const vv = VIEWS.map(([v]) => viewValue(v, k)); const out = m[k] < lo || m[k] > hi;
    const st = out ? ['bad', 'fuera de rango'] : src[k] === 'foto' ? ['ok', 'medida'] : src[k] === 'manual' ? ['info', 'manual'] : ['warn', src[k]];
    return `<tr><td>${esc(label)}</td>${vv.map(x => `<td class="n">${x == null ? '' : f1(x)}</td>`).join('')}<td class="n"><input type="number" step="0.5" data-ov="${k}" value="${f1(m[k])}" aria-label="${esc(label)} final"></td><td><span class="chip ${st[0]}">${st[1]}</span></td></tr>`;
  }).join('');
  $('#mtable tbody').innerHTML = rows;
  $('#checks').innerHTML = checksFor(m, src).map(([s, t]) => `<div><span class="chip ${s}">${s === 'ok' ? 'OK' : 'Revisar'}</span><span>${esc(t)}</span></div>`).join('');
  const P = [['wrist', 'Muñeca', 'W_wrist', 'T_wrist'], ['palm', 'Palma (MCF)', 'W_palm', 'T_palm'], ['f1', 'Antebrazo a 6 cm', 'W_f1', 'T_f1']];
  $('#ptable tbody').innerHTML = P.map(([id, l, w, t]) => { const e = ellipsePerimeter(m[w], m[t]), tp = S.tape[id]; const d = tp ? (e - tp) / tp * 100 : null;
    return `<tr><td>${l}</td><td class="n">${f1(e)} mm</td><td><input type="number" step="1" data-tape="${id}" value="${tp ?? ''}" placeholder="mm" aria-label="Perímetro con cinta ${l}"></td><td class="n">${d == null ? '' : `<span class="chip ${Math.abs(d) <= 4 ? 'ok' : 'warn'}">${d > 0 ? '+' : ''}${d.toFixed(1)} %</span>`}</td><td>${tp ? `<button class="btn" data-fit="${id}" style="min-height:36px;padding:6px 10px">Ajustar a cinta</button>` : ''}</td></tr>`; }).join('');
  S._P = P; renderTabs();
}
$('#mtable').addEventListener('change', e => { const k = e.target.dataset.ov; if (!k) return; const v = parseFloat(e.target.value); if (isFinite(v) && v > 0) S.ov[k] = v; else delete S.ov[k]; invalidate(); renderReview(); });
$('#ptable').addEventListener('change', e => { const id = e.target.dataset.tape; if (!id) return; const v = parseFloat(e.target.value); if (isFinite(v) && v > 0) S.tape[id] = v; else delete S.tape[id]; renderReview(); });
$('#ptable').addEventListener('click', e => { const b = e.target.closest('[data-fit]'); if (!b) return; const { m } = computeMeas(); const [, , w, t] = S._P.find(x => x[0] === b.dataset.fit);
  const f = S.tape[b.dataset.fit] / ellipsePerimeter(m[w], m[t]); S.ov[w] = +(m[w] * f).toFixed(1); S.ov[t] = +(m[t] * f).toFixed(1); invalidate(); renderReview(); toast('Ancho y espesor escalados para igualar el perímetro medido con cinta'); });
$('#example').addEventListener('click', () => { for (const [k] of MEAS) S.ov[k] = EXAMPLE[k]; invalidate(); renderReview(); toast('Medidas de ejemplo de un adulto cargadas (puedes editarlas)'); });
$('#clearOv').addEventListener('click', () => { S.ov = {}; invalidate(); renderReview(); });

// ---------------- paso 3: diseño ----------------
let THREE, OrbitControls, renderer, scene, camera, controls, meshObj, ghostObj, bedObj;
async function ensureViewer() {
  if (renderer) return;
  if (renderer === false) return;
  THREE = await import('three'); ({ OrbitControls } = await import('three/addons/OrbitControls.js'));
  const el = $('#viewer');
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { renderer = false; const d = document.createElement('div'); d.className = 'gen'; d.style.textAlign = 'center'; d.style.padding = '20px';
    d.textContent = 'Este navegador no puede mostrar el visor 3D (WebGL desactivado). El modelo se genera igual: revisa las dimensiones y descárgalo tras la aprobación.'; el.appendChild(d); return; } renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  el.prepend(renderer.domElement); scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, 1, 1, 5000); camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.4)); const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(200, -300, 500); scene.add(dl);
  const dl2 = new THREE.DirectionalLight(0xffffff, 0.6); dl2.position.set(-300, 200, 100); scene.add(dl2);
  bedObj = new THREE.Group(); const grid = new THREE.GridHelper(220, 22, 0x6f8f8a, 0xb7c9c5); grid.rotation.x = Math.PI / 2; bedObj.add(grid); scene.add(bedObj);
  const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }); ro.observe(el);
  (function loop() { requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); })();
}
function geomFrom(m) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3)); g.setIndex(new THREE.BufferAttribute(m.indices, 1)); g.computeBoundingBox(); return g; }
function setCam(kind) {
  if (!meshObj) return; const bb = meshObj.geometry.boundingBox, c = new THREE.Vector3(); bb.getCenter(c); const R = bb.getSize(new THREE.Vector3()).length();
  const dir = { iso: [0.9, -1.1, 0.6], pal: [0.001, -1, 0.05], dor: [0.001, 1, 0.05], lat: [1, 0.001, 0.05] }[kind];
  const sgn = S.side === 'L' && kind === 'lat' ? -1 : 1;
  camera.position.set(c.x + dir[0] * R * 1.75 * sgn, c.y + dir[1] * R * 1.75, c.z + dir[2] * R * 1.75); controls.target.copy(c); controls.update();
}
$('.vbar').addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b) setCam(b.dataset.cam); });
$('#ghostBtn').addEventListener('click', () => { S.ghost = !S.ghost; $('#ghostBtn').setAttribute('aria-pressed', S.ghost); $('#ghostBtn').textContent = S.ghost ? 'Miembro ✓' : 'Miembro'; if (ghostObj) ghostObj.visible = S.ghost; });

const PDEF = [
  ['forearmCover', 'Cobertura de antebrazo', 'mm', 90, 240, 5],
  ['wrist', 'Extensión de muñeca', '°', -10, 40, 1],
  ['mcp', 'Flexión de MCF', '°', 0, 80, 5, md => !!md.fingers],
  ['thumbLen', 'Longitud de manga / canal del pulgar', 'mm', 25, 95, 1, md => md.thumb === 'tube' || md.thumb === 'trough'],
  ['thickness', 'Espesor de pared', 'mm', 2, 5, 0.5],
  ['clearance', 'Holgura sobre la piel (acolchado)', 'mm', 0, 5, 0.5],
  ['cell', 'Tamaño de celda Voronoi', 'mm', 10, 26, 1, (md, p) => p.vent],
  ['strut', 'Ancho de nervio Voronoi', 'mm', 2.5, 6, 0.1, (md, p) => p.vent],
];
function renderParams() {
  const md = MODELS[S.model], p = S.params;
  let h = '';
  if (md.canChooseFaces) h += `<div class="pr"><span>Caras</span><div class="seg" role="group" aria-label="Caras"><button data-faces="1" aria-pressed="${p.faces === 1}">Una (palmar)</button><button data-faces="2" aria-pressed="${p.faces === 2}">Dos + bisagra</button></div></div>`;
  h += `<label class="small" style="display:flex;gap:10px;align-items:center;font-weight:500"><input type="checkbox" id="pVent" ${p.vent ? 'checked' : ''} style="width:20px;height:20px"> Ventilación con patrón Voronoi</label>`;
  for (const [k, l, u, lo, hi, st, cond] of PDEF) { if (cond && !cond(md, p)) continue;
    h += `<label class="pr"><span>${l}</span><output id="o_${k}">${p[k]} ${u}</output><input type="range" data-p="${k}" min="${lo}" max="${hi}" step="${st}" value="${p[k]}"></label>`; }
  h += `<div class="pr"><span>Resolución de malla</span><select id="pRes" style="min-height:40px"><option value="1.4" ${p.res === 1.4 ? 'selected' : ''}>Borrador (1,4 mm)</option><option value="1" ${p.res === 1 ? 'selected' : ''}>Estándar (1,0 mm)</option><option value="0.7" ${p.res === 0.7 ? 'selected' : ''}>Fina (0,7 mm)</option></select></div>`;
  if (p.vent) h += `<button class="btn" id="pSeed">Otra variante del patrón</button>`;
  h += `<button class="btn" id="pReset">Restablecer parámetros del modelo</button>`;
  $('#params').innerHTML = h;
}
$('#params').addEventListener('input', e => { const k = e.target.dataset.p; if (!k) return; const v = +e.target.value; S.params[k] = v; $('#o_' + k).textContent = `${v} ${PDEF.find(d => d[0] === k)[2]}`; schedule(); });
$('#params').addEventListener('change', e => { if (e.target.id === 'pVent') { S.params.vent = e.target.checked; renderParams(); schedule(0); } if (e.target.id === 'pRes') { S.params.res = +e.target.value; schedule(0); } });
$('#params').addEventListener('click', e => { const f = e.target.closest('[data-faces]'); if (f) { S.params.faces = +f.dataset.faces; renderParams(); schedule(0); }
  if (e.target.id === 'pSeed') { S.params.seed = (S.params.seed * 7 + 13) % 997; schedule(0); }
  if (e.target.id === 'pReset') { S.params = defaultParams(S.model, computeMeas().m); renderParams(); schedule(0); } });

let tmr = null; function schedule(ms = 350) { clearTimeout(tmr); tmr = setTimeout(build, ms); revoke(true); }
function invalidate() { S.result = null; revoke(true); }
function revoke() { if (S.approved) { S.approved = null; toast('El diseño cambió: se requiere una nueva aprobación'); } renderApproval(); }

async function enterDesign() {
  const { m } = computeMeas(); const md = MODELS[S.model];
  if (!S.params || S.paramsFor !== S.model) { S.params = defaultParams(S.model, m); S.paramsFor = S.model; }
  $('#s3title').textContent = `${md.id} · ${md.name}`;
  $('#s3sub').textContent = `${S.side === 'R' ? 'Mano derecha' : 'Mano izquierda'}${$('#patient').value ? ' · Paciente ' + $('#patient').value : ''} · ${md.use}`;
  renderParams(); renderApproval();
  await ensureViewer(); if (!S.result) build(); else showResult();
}
function build() {
  $('#gen').hidden = false;
  setTimeout(() => {
    try { const { m } = computeMeas(); const t0 = performance.now(); S.result = generate(S.model, S.side, m, S.params); S.result.ms = performance.now() - t0; S.result.meas = m; showResult(); }
    catch (e) { console.error(e); toast('No se pudo generar el modelo: ' + e.message, 6000); }
    $('#gen').hidden = true;
  }, 30);
}
let firstView = true;
function showResult() {
  const r = S.result; if (!r) return;
  if (renderer) {
  if (meshObj) { scene.remove(meshObj); meshObj.geometry.dispose(); } if (ghostObj) { scene.remove(ghostObj); ghostObj.geometry.dispose(); }
  meshObj = new THREE.Mesh(geomFrom(r.mesh), new THREE.MeshStandardMaterial({ color: 0x2E8C84, roughness: 0.55, metalness: 0.02, flatShading: true }));
  const gg = geomFrom(r.ghost); gg.computeVertexNormals(); ghostObj = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ color: 0xE8C2A4, transparent: true, opacity: 0.38, roughness: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  ghostObj.visible = S.ghost; scene.add(meshObj); scene.add(ghostObj);
  if (firstView) { setCam('iso'); firstView = false; }
  }
  const [sx, sy, sz] = r.info.size, mass = r.info.volume * 1.24;
  const fitsV = sx <= 220 && sy <= 220 && sz <= 250, fitsH = Math.max(sx, sy, sz) <= 250;
  $('#stats').innerHTML = [[`${sx.toFixed(0)} × ${sy.toFixed(0)} × ${sz.toFixed(0)}`, 'mm (ancho × fondo × alto)'], [`${mass.toFixed(0)} g`, `PLA · ${r.info.volume.toFixed(1)} cm³ al 100 %`], [r.faces === 2 ? 'Dos caras' : 'Una cara', r.faces === 2 ? 'bisagra cubital + encajes' : 'ganchos para correa'], [(r.info.triangles / 1000).toFixed(0) + ' k', `triángulos · ${(r.ms / 1000).toFixed(1)} s`]].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
  const N = [...r.notes.map(n => ['info', n]), [fitsV ? 'ok' : fitsH ? 'warn' : 'bad', fitsV ? 'Cabe de pie en una cama de 220 × 220 × 250 mm.' : fitsH ? 'No cabe de pie en 250 mm de altura: imprímela acostada (con soportes) o usa una impresora más alta.' : 'Supera 250 mm: necesita una impresora de gran formato o reducir la cobertura.'],
    ['info', 'Recomendado: PETG o PLA+, 100 % de relleno (las paredes son delgadas), 0,2 mm de capa, eje del antebrazo vertical.']];
  $('#notes').innerHTML = N.map(([s, t]) => `<div><span class="chip ${s}">${s === 'ok' ? 'OK' : s === 'info' ? 'Nota' : 'Revisar'}</span><span>${esc(t)}</span></div>`).join('');
  renderApproval();
}

// ---------------- aprobación y descarga ----------------
function renderApproval() {
  const ok = !!S.approved; $('#apForm').hidden = ok; $('#apDone').hidden = !ok;
  $('#apBtn').disabled = !($('#apName').value.trim() && $('#apChk').checked && S.result);
  if (ok) $('#apText').innerHTML = `<b>Aprobado</b> por ${esc(S.approved.name)}${S.approved.reg ? ' (CMP/CTMP ' + esc(S.approved.reg) + ')' : ''}<br>${esc(S.approved.when)}`;
}
['#apName', '#apChk', '#apReg'].forEach(s => $(s).addEventListener('input', renderApproval));
$('#apBtn').addEventListener('click', () => { if (!S.result) return; const d = new Date(); S.approved = { name: $('#apName').value.trim(), reg: $('#apReg').value.trim(), when: d.toLocaleString('es-PE'), iso: d.toISOString() }; $('#apChk').checked = false; renderApproval(); });
$('#apUndo').addEventListener('click', () => { S.approved = null; renderApproval(); });
let dlNS; (async () => { try { if (window.claude && window.claude.use) dlNS = await window.claude.use('downloads'); } catch (e) { dlNS = null; } })();
$('#dlBtn').addEventListener('click', async () => {
  if (!S.approved || !S.result) return; const md = MODELS[S.model];
  const code = ($('#patient').value.trim() || 'paciente').replace(/[^A-Za-z0-9_-]+/g, '-');
  const base = `${code}_${md.id}_${S.side === 'R' ? 'der' : 'izq'}`;
  const ficha = { plataforma: 'OrtoFit3D', paciente: $('#patient').value.trim(), lado: S.side === 'R' ? 'derecho' : 'izquierdo', modelo: { id: md.id, nombre: md.name, indicaciones: md.use },
    medidas_mm: Object.fromEntries(Object.entries(S.result.meas).map(([k, v]) => [k, +v.toFixed(1)])), parametros: S.params,
    resultado: { dimensiones_mm: S.result.info.size.map(x => +x.toFixed(1)), volumen_cm3: +S.result.info.volume.toFixed(1), triangulos: S.result.info.triangles }, aprobacion: S.approved };
  const leeme = `OrtoFit3D — ${md.name}\nPaciente: ${ficha.paciente || '—'}  Lado: ${ficha.lado}\nAprobado por: ${S.approved.name} — ${S.approved.when}\n\nImpresión sugerida\n- Material: PETG o PLA+ (PETG recomendado por su tenacidad).\n- Orientación: de pie, extremo proximal (antebrazo) sobre la cama; así la bisagra, los ganchos y las pestañas se imprimen sin soportes.\n- Relleno 100 %, capa 0,2 mm, 3 perímetros, borde (brim) de 5 mm.\n- La bisagra se imprime armada: tras imprimir, gírala suavemente para liberar la holgura.\n- Si el laminador avisa de cuerpos superpuestos, activa la unión de volúmenes (Cura: «Union Overlapping Volumes»; PrusaSlicer/Bambu: lo hacen por defecto).\n- Lija los bordes y coloca acolchado en zonas de apoyo antes del uso.\n`;
  const enc = new TextEncoder();
  const zip = makeZip([{ name: base + '.stl', data: toSTL(S.result.mesh, base) }, { name: base + '_ficha.json', data: enc.encode(JSON.stringify(ficha, null, 2)) }, { name: 'LEEME.txt', data: enc.encode(leeme) }]);
  $('#dlMsg').textContent = 'Preparando archivo…';
  try {
    if (dlNS) { await dlNS.save({ filename: base + '.zip', data: zip }); $('#dlMsg').textContent = `Descargado: ${base}.zip (STL + ficha + instrucciones).`; }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(zip); a.download = base + '.zip'; document.body.appendChild(a); a.click(); a.remove(); $('#dlMsg').textContent = `Descarga iniciada: ${base}.zip`; }
  } catch (e) { $('#dlMsg').textContent = e && e.code === 'declined' ? 'Descarga cancelada.' : 'No se pudo descargar aquí (' + (e.code || e.message) + '). Abre la plataforma en el navegador.'; }
});

// ---------------- inicio ----------------
renderModels(); renderTabs();
initHands().catch(() => {}); // precarga del modelo de IA
