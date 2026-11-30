(function () {
'use strict';
const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* téléphone ou ordinateur : mise en page choisie automatiquement */
const MQ_PHONE = matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 500px) and (orientation: landscape)');
const MQ_TOUCH = matchMedia('(pointer: coarse)');
const isPhone = () => document.documentElement.dataset.device === 'phone';
function applyDevice() {
  const d = MQ_PHONE.matches ? 'phone' : 'desktop', root = document.documentElement, changed = root.dataset.device !== d;
  root.dataset.device = d; root.dataset.touch = MQ_TOUCH.matches ? '1' : '0';
  return changed;
}
applyDevice();

/* ---------- musique ---------- */
const FR_S = ['Do','Do♯','Ré','Ré♯','Mi','Fa','Fa♯','Sol','Sol♯','La','La♯','Si'], FR_F = ['Do','Ré♭','Ré','Mi♭','Mi','Fa','Sol♭','Sol','La♭','La','Si♭','Si'];
const EN_S = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'], EN_F = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
const FLAT = [0,1,0,1,0,1,0,0,1,0,1,0];
const DEG = { 0:'1', 1:'♭2', 2:'2', 3:'♭3', 4:'3', 5:'4', 6:'♯4', 7:'5', 8:'♭6', 9:'6', 10:'♭7', 11:'7' };
const DNUM = { 0:1, 2:2, 4:3, 5:4, 7:5, 9:6, 11:7 };
const COL = { 1:'#ff3d5a', 2:'#ff9f1c', 3:'#ffd23f', 4:'#2ed47a', 5:'#22b8ff', 6:'#a77bff', 7:'#ff6ec7', 0:'#8791a8' };
const Q = { '':[0,4,7], m:[0,3,7], '7':[0,4,7,10], m7:[0,3,7,10], maj7:[0,4,7,11], sus4:[0,5,7], sus2:[0,2,7], dim:[0,3,6], '6':[0,4,7,9], add9:[0,4,7,2] };
const QFR = { '':'', m:'m', '7':'7', m7:'m7', maj7:'7M', sus4:'sus4', sus2:'sus2', dim:'°', '6':'6', add9:'add9' };
const QEN = Object.assign({}, QFR, { maj7:'maj7', dim:'dim' });
const QLIST = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', '6', 'add9'];
const QNAME = { '':'Majeur', m:'Mineur', '7':'7', m7:'m7', maj7:'7M', sus4:'sus4', sus2:'sus2', dim:'Diminué', '6':'6', add9:'add9' };
const STYLES = ['Louange','Adoration','Gospel','Cantique','Chorale','Instrumental','Autre'];
const LEVELS = ['Débutant','Intermédiaire','Avancé'];
const PEAKRATE = 100;
// même numéro de version que dans index.html, sinon le navigateur peut garder un ancien moteur
const WORKERJS = (() => { const t = document.querySelector('script[src^="worker.js"]'); return t ? t.getAttribute('src') : 'worker.js'; })();

const PF = { view:'tl', nota:'fr', zoom:90, speed:1, met:false, syn:false, simp:false, inst:'piano', oct:false, vol:0.9 };
try { const l = JSON.parse(localStorage.getItem('kadans-prefs') || '{}'); if (l && typeof l === 'object') Object.keys(PF).forEach(k => { if (typeof l[k] === typeof PF[k]) PF[k] = l[k]; }); } catch (e) {}
if (!['fr','en','deg'].includes(PF.nota)) PF.nota = 'fr';
if (!['piano','basse','guitare'].includes(PF.inst)) PF.inst = 'piano';
if (!['tl','grid'].includes(PF.view)) PF.view = 'tl';
const SECNAMES = ['Intro','Couplet','Pré-refrain','Refrain','Pont','Instrumental','Fin'];
PF.zoom = clamp(PF.zoom, 20, 400);
function savePF() { try { localStorage.setItem('kadans-prefs', JSON.stringify(PF)); } catch (e) {} }

let W = null;          // chant ouvert dans le studio
let TR = 0;            // transposition d'affichage
let UNDO = [];
// compte : on = connecté ET membre ; owner = rôle admin
const K = { on:false, uid:null, role:null, owner:false, nom:'', email:'', unwatch:null };
const CLOUD = !!(window.LV && window.LV.ready);
let LIB = [], LIBREADY = false, LIBERR = '';

function keyAt(k, s) { const ks = (s || W).keys; let r = ks[0]; for (const x of ks) { if (x.b <= k) r = x; else break; } return r; }
const spellOf = key => { const k = (key.pc + TR + 120) % 12; return key.mode === 'min' ? (k + 3) % 12 : k; };
const curBeat = () => W ? bIdx(audio.currentTime || 0) : 0;
function spellKey(k) { if (!W) return 0; return spellOf(keyAt(k == null ? curBeat() : k)); }
const keyShort = k => nm(k.pc + TR, spellOf(k)) + (k.mode === 'min' ? 'm' : '');
function normKeys() {
  W.keys.sort((a, b) => a.b - b.b); W.keys[0].b = 0;
  W.keys = W.keys.filter((k, i, a) => i === 0 || !(k.pc === a[i - 1].pc && k.mode === a[i - 1].mode) && k.b !== a[i - 1].b);
  W.key = { pc: W.keys[0].pc, mode: W.keys[0].mode };
}
function nm(pc, sk) {
  const kk = ((sk || 0) % 12 + 12) % 12, p = ((pc % 12) + 12) % 12, rel = (p - kk + 12) % 12;
  const fl = [1,3,8,10].includes(rel) ? 1 : rel === 6 ? 0 : FLAT[kk];
  const a = PF.nota === 'en' ? (fl ? EN_F : EN_S) : (fl ? FR_F : FR_S);
  return a[p];
}
const keyLabel = k => nm(k.pc + TR, k.mode === 'min' ? (k.pc + TR + 3) : k.pc + TR) + (k.mode === 'min' ? ' mineur' : ' majeur');
const cq = c => !PF.simp ? c.q : (c.q === 'm' || c.q === 'm7') ? 'm' : c.q === 'dim' ? 'dim' : '';
const relOf = (c, s) => ((c.r - keyAt(c.b, s).pc) % 12 + 12) % 12;
const DOUBT = 0.8, isDoubt = c => c && c.q !== 'N' && c.cf != null && c.cf < DOUBT && !(W && W.ok);
const ccol = c => (!c || c.q === 'N') ? COL[0] : COL[DNUM[relOf(c)] || 0];
function cparts(c, nota) {
  if (!c || c.q === 'N') return ['—', ''];
  nota = nota || PF.nota;
  const q = cq(c), sk = spellKey(c.b), bs = (!PF.simp && c.bs != null) ? c.bs : null;
  if (nota === 'deg') return [DEG[relOf(c)], QFR[q] + (bs != null ? '/' + DEG[((bs - keyAt(c.b).pc) % 12 + 12) % 12] : '')];
  return [nm(c.r + TR, sk), (nota === 'en' ? QEN : QFR)[q] + (bs != null ? '/' + nm(bs + TR, sk) : '')];
}
const clab = (c, n) => cparts(c, n).join('');
const cpcs = c => Q[cq(c)].map(i => (c.r + TR + i + 120) % 12);
const bassPc = c => (((PF.simp || c.bs == null) ? c.r : c.bs) + TR + 120) % 12;
const fnLabel = iv => ({ 0:'1', 1:'♭9', 2:'9', 3:'3', 4:'3', 5:'4', 6:'5', 7:'5', 8:'5', 9:'6', 10:'7', 11:'7' })[iv];
const isB = m => [1,3,6,8,10].includes(m % 12);

function voice(pcs, prev) {
  const u = Array.from(new Set(pcs)); let best = null, bs = 1e9;
  for (let i = 0; i < u.length; i++) {
    const r = u.slice(i).concat(u.slice(0, i));
    for (let lo = 52; lo <= 67; lo++) {
      if (lo % 12 !== r[0]) continue;
      const v = [lo];
      for (let j = 1; j < r.length; j++) { let n = v[j - 1] + 1; while (n % 12 !== r[j]) n++; v.push(n); }
      let s;
      if (!prev) s = Math.abs(v[0] - 60) + (i ? 5 : 0);
      else { s = Math.abs(v[0] - 58) * 0.15; for (const n of v) s += Math.min.apply(null, prev.map(p => Math.abs(p - n))); for (const p of prev) s += Math.min.apply(null, v.map(n => Math.abs(p - n))); }
      if (s < bs) { bs = s; best = v; }
    }
  }
  return best || [60, 64, 67];
}

/* ---------- son ---------- */
const audio = new Audio();
audio.preload = 'auto';
try { audio.preservesPitch = true; audio.mozPreservesPitch = true; audio.webkitPreservesPitch = true; } catch (e) {}
let actx = null, master = null;
function ac() {
  if (!actx) {
    const A = window.AudioContext || window.webkitAudioContext;
    actx = new A();
    const comp = actx.createDynamicsCompressor();
    master = actx.createGain(); master.gain.value = 0.5;
    master.connect(comp); comp.connect(actx.destination);
  }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
function tone(m, t, dur, vel) {
  const f = 440 * Math.pow(2, (m - 69 + ((W && W.tuning) || 0) / 100) / 12), g = actx.createGain(), lp = actx.createBiquadFilter(), o1 = actx.createOscillator(), o2 = actx.createOscillator(), g2 = actx.createGain();
  lp.type = 'lowpass'; lp.frequency.value = Math.min(5000, f * 6);
  o1.type = 'triangle'; o1.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2; g2.gain.value = 0.22;
  o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(master);
  const pk = vel * 0.35, d = Math.max(0.35, dur), end = t + d + 0.35;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 0.01);
  g.gain.exponentialRampToValueAtTime(pk * 0.4, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.3);
  o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
}
function tick(t, acc) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.frequency.value = acc ? 1750 : 1150;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(acc ? 0.5 : 0.3, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.06);
}
function hearChord(c) {
  if (!c || c.q === 'N') return;
  ac(); const t = actx.currentTime + 0.02, v = voice(cpcs(c), null);
  v.forEach(m => tone(m, t, 1.3, 0.42));
  let b = 36 + bassPc(c); if (b < 40) b += 12; tone(b, t, 1.3, 0.55);
}

/* ---------- repères de temps ---------- */
function bIdx(t) { const b = W.beats; if (t < b[0]) return 0; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m] <= t) lo = m; else hi = m - 1; } return lo; }
function cAtBeat(k) { const ch = W.chords; let lo = 0, hi = ch.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ch[m].b <= k) { r = m; lo = m + 1; } else hi = m - 1; } return (r >= 0 && ch[r].e > k) ? r : -1; }
function cStartAt(k) { const i = cAtBeat(k); return (i >= 0 && W.chords[i].b === k) ? i : -1; }
const bt = k => W.beats[clamp(k, 0, W.beats.length - 1)];
const barOf = k => k < W.down ? 0 : Math.floor((k - W.down) / W.bpb) + 1;
const posOf = k => ((k - W.down) % W.bpb + W.bpb) % W.bpb;
const barStart = k => k < W.down ? 0 : W.down + (barOf(k) - 1) * W.bpb;
const nearestBeat = t => { const k = bIdx(t), b = W.beats; return (k + 1 < b.length && t - b[k] > b[k + 1] - t) ? k + 1 : k; };
const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); };

/* ---------- petites interfaces ---------- */
function toast(m, ms) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms || 4000); }
function showLoading(m) { $('#loadmsg').textContent = m; $('#loading').hidden = false; }
function hideLoading() { $('#loading').hidden = true; }
let sheetResolve = null;
function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; if (sheetResolve) { const r = sheetResolve; sheetResolve = null; r(false); } }
function askConfirm(msg, ok) {
  return new Promise(res => {
    const s = $('#sheet');
    s.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h2>Confirmer</h2><p class="mute" style="margin-top:10px">${esc(msg)}</p><div class="acts"><button type="button" class="btn" data-x>Annuler</button><button type="button" class="btn red" data-ok>${esc(ok)}</button></div></div>`;
    s.hidden = false; sheetResolve = res;
    s.querySelector('[data-ok]').addEventListener('click', () => { sheetResolve = null; closeSheet(); res(true); });
    s.querySelector('[data-x]').addEventListener('click', closeSheet);
    s.querySelector('[data-ok]').focus();
  });
}
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

/* ---------- studio : rendu ---------- */
const TL = { pps: PF.zoom, view: -0.5, follow: true, sel: -1, w: 0, h: 0, need: true };
const ROW = { rh: 24, wy: 28, wh: 70, cy: 106, ch: 80 };
const LOOP = { on: false, a: 0, b: 0 };
const NOW = { ci: -2, bi: -1, li: -2, ln: -2 };
const IV = { prev: null, keys: null };
const SCH = { last: -1, pv: null };
const tl = $('#tl'), g = tl.getContext('2d');

function canWrite() { if (!W) return false; if (!W.id) return true; return K.on && (W.uid === K.uid || K.owner); }
function markDirty() { if (!W) return; W.dirty = true; renderHead(); }
function pushUndo() { UNDO.push(JSON.stringify({ beats: W.beats, down: W.down, bpb: W.bpb, bpm: W.bpm, chords: W.chords, key: W.key, keys: W.keys, sections: W.sections, lyrics: W.lyrics })); if (UNDO.length > 60) UNDO.shift(); }
function undo() { if (!W || !UNDO.length) return; const s = JSON.parse(UNDO.pop()); Object.assign(W, s); TL.sel = -1; markDirty(); refreshAll(); toast('Modification annulée', 1500); }

/* ---------- niveau automatique ---------- */
const KSIG = [0, 5, 2, 3, 4, 1, 6, 1, 4, 3, 2, 5]; // nombre d'altérations de chaque tonalité majeure
const SC_MAJ = [0, 2, 4, 5, 7, 9, 11], SC_MIN = [0, 2, 3, 5, 7, 8, 10, 11];
function levelOf(S) {
  const cs = (S.chords || []).filter(c => c.q !== 'N' && c.e > c.b);
  if (cs.length < 2 || !S.beats || !S.beats.length) return null;
  const bars = Math.max(1, S.beats.length / (S.bpb || 4)), beatSec = 60 / (S.bpm || 90);
  const ids = new Map(); cs.forEach(c => { const id = c.r + ':' + c.q + ':' + (c.bs != null ? c.bs : ''); ids.set(id, (ids.get(id) || 0) + (c.e - c.b)); });
  const tot = cs.reduce((a, c) => a + c.e - c.b, 0);
  const main = [...ids.entries()].filter(([, d]) => d / tot >= 0.015); // on ignore les accords de passage très brefs
  const distinct = main.length;
  const colored = main.filter(([id]) => { const p = id.split(':'); return (p[1] !== '' && p[1] !== 'm') || p[2] !== ''; }).length;
  const outs = new Set();
  cs.forEach(c => { const k = keyAt(c.b, S), sc = k.mode === 'min' ? SC_MIN : SC_MAJ; if (Q[c.q].slice(0, 3).some(i => !sc.includes(((c.r + i - k.pc) % 12 + 12) % 12))) outs.add(c.r + ':' + c.q); });
  const changes = cs.length - 1, perBar = changes / bars;
  const quick = cs.filter(c => (c.e - c.b) < 2 && (c.e - c.b) * beatSec < 1.2).length / cs.length;
  const k0 = S.keys && S.keys[0] ? S.keys[0] : S.key, sig = KSIG[k0.mode === 'min' ? (k0.pc + 3) % 12 : k0.pc];
  const mods = Math.max(0, (S.keys || []).length - 1);
  let pts = 0; const why = [];
  const add = (p, txt) => { pts += p; why.push({ p, txt }); };
  add(distinct <= 4 ? 0 : distinct <= 6 ? 1 : distinct <= 9 ? 2 : 3, `${distinct} accord${distinct > 1 ? 's' : ''} différent${distinct > 1 ? 's' : ''}`);
  add(colored === 0 ? 0 : colored <= 2 ? 1 : 2, colored ? `${colored} accord${colored > 1 ? 's' : ''} enrichi${colored > 1 ? 's' : ''} (septième, sus, renversement…)` : 'que des accords simples (majeurs et mineurs)');
  add(outs.size === 0 ? 0 : outs.size <= 2 ? 1 : 2, outs.size ? `${outs.size} accord${outs.size > 1 ? 's' : ''} hors de la tonalité` : 'tous les accords restent dans la tonalité');
  add(perBar <= 1.1 ? 0 : perBar <= 2 ? 1 : 2, perBar <= 1.1 ? "environ un accord par mesure ou moins" : `${perBar.toFixed(1).replace('.', ',')} changements d'accord par mesure`);
  if (quick > 0.2) add(1, 'beaucoup de changements rapides');
  add(sig >= 5 ? 2 : sig >= 3 ? 1 : 0, sig ? `tonalité avec ${sig} altération${sig > 1 ? 's' : ''} (touches noires au piano)` : 'tonalité sans altération');
  if (mods) add(mods >= 2 ? 2 : 1, `${mods} modulation${mods > 1 ? 's' : ''}`);
  if ((S.bpm || 0) > 135 && perBar > 1) add(1, 'tempo rapide');
  const level = pts <= 3 ? 'Débutant' : pts <= 7 ? 'Intermédiaire' : 'Avancé';
  return { level, pts, max: 14, why };
}
function autoLevel(S) { const L = levelOf(S); if (L && S.levelSrc !== 'manual') S.level = L.level; return L; }
function openLevel() {
  if (!W) return;
  const L = levelOf(W), s = $('#sheet');
  const rows = L ? L.why.map(w => `<li><span>${esc(w.txt)}</span><b class="${w.p ? 'up' : 'zero'}">${w.p ? '+' + w.p : '0'}</b></li>`).join('') : '<li>Pas assez d\'accords pour estimer le niveau.</li>';
  s.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="lvh"><h2 id="lvh">Niveau : ${esc(W.level)}</h2>
    <p class="mute sm" style="margin:8px 0 12px">${W.levelSrc === 'manual' ? 'Niveau choisi à la main dans Infos. Calcul automatique : <b>' + esc(L ? L.level : '—') + '</b>.' : 'Calculé tout seul à partir des accords du chant. Il se met à jour quand tu corriges la grille.'}</p>
    ${L ? `<div class="lvbar" aria-hidden="true"><i style="left:calc(${Math.round(Math.min(1, (L.pts + 0.5) / 11.5) * 100)}% - 4px)"></i><span>Débutant</span><span>Intermédiaire</span><span>Avancé</span></div>` : ''}
    <ul class="lvwhy">${rows}</ul>
    <p class="mute sm">0 à 3 points : Débutant · 4 à 7 : Intermédiaire · 8 et plus : Avancé.</p>
    <div class="acts">${W.levelSrc === 'manual' && canWrite() ? '<button type="button" class="btn" data-auto>Revenir au niveau automatique</button>' : ''}<button type="button" class="btn pri" data-x>Fermer</button></div></div>`;
  s.hidden = false;
  s.querySelector('[data-x]').addEventListener('click', closeSheet);
  const a = s.querySelector('[data-auto]'); if (a) a.addEventListener('click', () => { W.levelSrc = 'auto'; autoLevel(W); markDirty(); closeSheet(); renderHead(); });
  s.querySelector('[data-x]').focus();
}
$('#sinfo').addEventListener('click', e => { if (e.target.closest('[data-lvl]')) openLevel(); });

function renderHead() {
  if (!W) return;
  $('#stitle').textContent = W.title || 'Sans titre';
  $('#sartist').textContent = W.artist || (W.id ? '' : 'Artiste à préciser dans Infos');
  $('#sinfo').innerHTML = (W.keys.length > 1 ? `<span>Tonalités <b>${esc(W.keys.map(keyShort).join(' → '))}</b></span>` : `<span>Tonalité <b>${esc(keyLabel(W.key))}</b></span>`) + `<span><b>${Math.round(W.bpm)}</b> BPM</span><span><b>${W.bpb}</b> temps par mesure</span><span>${esc(W.style)}</span><button type="button" class="lvchip" data-lvl title="Voir comment le niveau est calculé">Niveau <b>${esc(W.level)}</b>${W.levelSrc === 'manual' ? '' : ' · auto'}</button><span>${fmt(W.dur)}</span>` + (W.tuning ? `<span title="L'enregistrement n'est pas accordé sur La 440 : le piano et les accords joués s'alignent dessus">Accordage <b>${W.tuning > 0 ? '+' : ''}${W.tuning}</b> centièmes</span>` : '');
  const st = $('#sstate'), b = $('#bsave');
  const vb = $('#bverif');
  vb.textContent = W.ok ? 'Grille vérifiée ✓' : 'Marquer la grille vérifiée'; vb.classList.toggle('done', !!W.ok); vb.setAttribute('aria-pressed', String(!!W.ok)); vb.disabled = !canWrite();
  if (!W.id) { st.className = 'badge warn'; st.textContent = 'Pas encore dans la bibliothèque'; }
  else if (W.dirty) { st.className = 'badge warn'; st.textContent = 'Modifications non enregistrées'; }
  else { st.className = 'badge ok'; st.textContent = 'Dans la bibliothèque'; }
  if (!canWrite()) { b.disabled = true; b.textContent = 'Lecture seule'; b.title = "Ce chant a été ajouté par quelqu'un d'autre"; }
  else { b.disabled = !!W.id && !W.dirty; b.textContent = !W.id ? 'Enregistrer dans la bibliothèque' : W.dirty ? 'Enregistrer les modifications' : 'Enregistré'; b.title = ''; }
}
function renderTools() {
  if (!W) return;
  const keys = [];
  for (const mode of ['maj', 'min']) for (let p = 0; p < 12; p++) keys.push(`<option value="${p}|${mode}"${W.key.pc === p && W.key.mode === mode ? ' selected' : ''}>${esc(nm(p, mode === 'min' ? p + 3 : p))} ${mode === 'min' ? 'mineur' : 'majeur'}</option>`);
  $('#tools').innerHTML = `<div class="g"><span>Tempo</span><b>${Math.round(W.bpm)} BPM</b><button type="button" class="btn sm" data-t="x2" title="Le tempo trouvé est deux fois trop lent">×2</button><button type="button" class="btn sm" data-t="d2" title="Le tempo trouvé est deux fois trop rapide">÷2</button></div>
  <div class="g"><span>Premier temps</span><button type="button" class="btn sm" data-t="dl" aria-label="Décaler le premier temps vers la gauche">←</button><button type="button" class="btn sm" data-t="dr" aria-label="Décaler le premier temps vers la droite">→</button></div>
  <div class="g"><label for="tbpb"><span>Temps par mesure</span></label><select id="tbpb">${[2,3,4,6].map(n => `<option${n === W.bpb ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
  <div class="g"><label for="tkey"><span>${W.keys.length > 1 ? 'Tonalité de départ' : 'Tonalité'}</span></label><select id="tkey">${keys.join('')}</select></div>
  <div class="g"><span>Modulations</span>${W.keys.length > 1 ? W.keys.slice(1).map((k, i) => `<button type="button" class="btn sm" data-t="kdel" data-i="${i + 1}" title="Supprimer cette modulation">Mesure ${barOf(k.b)} : ${esc(keyShort(k))} ×</button>`).join('') : '<span class="mute sm" style="font-weight:400">aucune · touche un accord pour en ajouter une</span>'}</div>
  <div class="g"><button type="button" class="btn sm" data-t="undo"${UNDO.length ? '' : ' disabled'}>Annuler la dernière modif</button><button type="button" class="btn sm" data-t="reanalyse" title="Relance la détection avec la dernière version de l'analyse">Ré-analyser l'audio</button></div>`;
}
function renderEditor() {
  const ed = $('#ed');
  if (!W || TL.sel < 0 || TL.sel >= W.chords.length) { ed.hidden = true; ed.innerHTML = ''; syncScrim(); return; }
  ed.hidden = false; syncScrim();
  const c = W.chords[TL.sel], sk = spellKey(c.b), ck = keyAt(c.b), kb0 = barStart(c.b);
  const roots = [];
  for (let i = 0; i < 12; i++) {
    const p = (ck.pc + i) % 12, lab = PF.nota === 'deg' ? DEG[i] : nm(p + TR, sk);
    roots.push(`<button type="button" class="pick${c.q !== 'N' && c.r === p ? ' on' : ''}" data-r="${p}" style="${DNUM[i] ? 'box-shadow:inset 0 -3px 0 ' + COL[DNUM[i]] : ''}">${esc(lab)}</button>`);
  }
  const quals = QLIST.map(q => `<button type="button" class="pick${c.q === q ? ' on' : ''}" data-q="${q}">${esc(QNAME[q])}</button>`).join('') + `<button type="button" class="pick${c.q === 'N' ? ' on' : ''}" data-q="N">Pas d'accord</button>`;
  const bass = `<select id="edbs" aria-label="Note de basse"><option value="">Fondamentale</option>${Array.from({ length: 12 }, (_, i) => { const p = (ck.pc + i) % 12; return `<option value="${p}"${c.bs === p ? ' selected' : ''}>${esc(PF.nota === 'deg' ? DEG[i] : nm(p + TR, sk))}</option>`; }).join('')}</select>`;
  ed.innerHTML = `<div class="ed-hd"><h3>Accord : ${esc(clab(c))}</h3><span class="mute sm">Mesure ${barOf(c.b)}${barOf(c.e - 1) !== barOf(c.b) ? '–' + barOf(c.e - 1) : ''} · ${c.e - c.b} temps</span>
    <button type="button" class="btn sm" data-op="listen">Écouter</button><button type="button" class="btn sm" data-op="loop">Boucler ce passage</button><button type="button" class="ic" data-op="close" aria-label="Fermer l'éditeur">×</button></div>
    ${isDoubt(c) ? `<div class="ed-row doubt"><span class="l">À vérifier</span><span class="sm">L'appli hésite. Écoute bien :</span>${(c.alt || []).map((a, i) => `<button type="button" class="pick" data-sug="${i}">${esc(clab({ r: a[0], q: a[1], b: c.b }))}</button>`).join('')}<button type="button" class="btn sm" data-op="okchord">C'est juste</button></div>` : ''}
    <div class="ed-row"><span class="l">Note</span>${roots.join('')}</div>
    <div class="ed-row"><span class="l">Type</span>${quals}</div>
    <div class="ed-row"><span class="l">Basse</span>${bass}</div>
    <div class="ed-row"><span class="l">Tonalité</span><select id="edkey" aria-label="Tonalité à partir de cette mesure">${['maj', 'min'].flatMap(m => Array.from({ length: 12 }, (_, p) => `<option value="${p}|${m}"${ck.pc === p && ck.mode === m ? ' selected' : ''}>${esc(nm(p + TR, m === 'min' ? p + TR + 3 : p + TR))} ${m === 'min' ? 'mineur' : 'majeur'}</option>`)).join('')}</select><span class="mute sm">à partir de la mesure ${barOf(kb0) || 1}${W.keys.some(k => k.b === kb0 && k.b > 0) ? ' (modulation)' : ''}</span></div>
    <div class="ed-row"><span class="l">Section</span><select id="edsec" aria-label="Commencer une section à cette mesure"><option value="">Commencer une section ici…</option>${SECNAMES.map(n => `<option>${n}</option>`).join('')}</select><span class="mute sm">à la mesure ${barOf(kb0) || 1}</span></div>
    <div class="ed-row"><span class="l">Durée</span><button type="button" class="btn sm" data-op="b-">Début ←</button><button type="button" class="btn sm" data-op="b+">Début →</button><button type="button" class="btn sm" data-op="e-">Fin ←</button><button type="button" class="btn sm" data-op="e+">Fin →</button><button type="button" class="btn sm" data-op="split">Couper en deux</button><button type="button" class="btn sm" data-op="merge">Fusionner avec le suivant</button></div>`;
}

function buildPiano() {
  const wh = []; for (let m = 36; m <= 84; m++) if (!isB(m)) wh.push(m);
  let h = `<div class="kbw"><div class="kb" style="--n:${wh.length}">` + wh.map(m => `<div class="wk${m === 60 ? ' c4' : ''}" data-m="${m}"><span></span><em></em></div>`).join('');
  for (let m = 36; m <= 84; m++) if (isB(m)) h += `<div class="bk" data-m="${m}" style="--i:${wh.indexOf(m - 1) + 1}"><span></span><em></em></div>`;
  h += `</div></div><p class="mute sm" style="margin:8px 0 0">Plein : fondamentale · clair : autres notes de l'accord · rayé : basse (main gauche). Le point marque le do central.</p>`;
  $('#iview').innerHTML = h; IV.keys = $$('#iview [data-m]');
}
function lightPiano(c) {
  if (!IV.keys || !IV.keys.length || !IV.keys[0].isConnected) buildPiano();
  const on = new Set(), rt = new Set(); let bs = -1, root = -1;
  if (c && c.q !== 'N') {
    const pcs = cpcs(c); root = (c.r + TR + 120) % 12;
    if (PF.oct) { for (let m = 36; m <= 84; m++) if (pcs.includes(m % 12)) (m % 12 === root ? rt : on).add(m); }
    else { const v = voice(pcs, IV.prev); IV.prev = v; v.forEach(m => (m % 12 === root ? rt : on).add(m)); bs = 36 + bassPc(c); if (bs < 40) bs += 12; }
  }
  const sk = spellKey(c ? c.b : undefined);
  IV.keys.forEach(el => {
    const m = +el.dataset.m, a = on.has(m), r = rt.has(m), b = m === bs, show = a || r || b;
    el.classList.toggle('on', a); el.classList.toggle('rt', r); el.classList.toggle('bs', b);
    el.children[0].textContent = show ? nm(m % 12, sk) : '';
    el.children[1].textContent = show && root >= 0 ? fnLabel((m % 12 - root + 12) % 12) : '';
  });
  if (isPhone() && !PF.oct) {
    const w = $('#iview .kbw'), lit = IV.keys.filter(el => el.classList.contains('on') || el.classList.contains('rt'));
    if (w && lit.length) { const a = lit[0].offsetLeft, b = lit[lit.length - 1].offsetLeft + lit[lit.length - 1].offsetWidth; w.scrollTo({ left: Math.max(0, (a + b) / 2 - w.clientWidth / 2), behavior: RM ? 'auto' : 'smooth' }); }
  }
}
/* ---------- guitare et basse : positions réelles ---------- */
const GT = [40, 45, 50, 55, 59, 64], BT = [28, 33, 38, 43];
const P = s => s.split('').map(ch => ch === 'x' ? -1 : parseInt(ch, 36));
// accords ouverts de référence : [cases, doigts]
const GOPEN = {
  '0:': ['x32010', '032010'], '0:7': ['x32310', '032410'], '0:maj7': ['x32000', '032000'], '0:add9': ['x32030', '032040'], '0:6': ['x32210', '042310'], '0:sus4': ['x33011', '034011'],
  '2:': ['xx0232', '000132'], '2:m': ['xx0231', '000231'], '2:7': ['xx0212', '000213'], '2:m7': ['xx0211', '000211'], '2:maj7': ['xx0222', '000111'], '2:sus4': ['xx0233', '000134'], '2:sus2': ['xx0230', '000130'],
  '4:': ['022100', '023100'], '4:m': ['022000', '023000'], '4:7': ['020100', '020100'], '4:m7': ['020000', '020000'], '4:maj7': ['021100', '031200'], '4:sus4': ['022200', '023400'],
  '7:': ['320003', '210003'], '7:7': ['320001', '320001'], '7:maj7': ['320002', '320001'], '7:6': ['320000', '210000'],
  '9:': ['x02220', '001230'], '9:m': ['x02210', '002310'], '9:7': ['x02020', '002030'], '9:m7': ['x02010', '002010'], '9:maj7': ['x02120', '002130'], '9:sus4': ['x02230', '001240'], '9:sus2': ['x02200', '001200'], '9:6': ['x02222', '001111'],
  '11:7': ['x21202', '021304']
};
// formes mobiles (barrés) : décalages depuis la case de la fondamentale
const GE = { dim: ['0120xx', '1231xx'], add9: ['xx2102', '003214'], '': ['022100', '134211'], m: ['022000', '134111'], '7': ['020100', '131211'], m7: ['020000', '131111'], sus4: ['022200', '123411'], maj7: ['0x110x', '103420'] };
const GA = { add9: ['x02420', '012431'], '': ['x02220', '013331'], m: ['x02210', '013421'], '7': ['x02020', '013141'], m7: ['x02010', '013121'], maj7: ['x02120', '013241'], sus4: ['x02230', '012341'], sus2: ['x02200', '013411'], '6': ['x02222', '013333'], dim: ['x0121x', '012430'] };
function fingersFor(fr) {
  const n = fr.length, fretted = []; let first = fr.findIndex(f => f >= 0), last = n - 1; while (last >= 0 && fr[last] < 0) last--;
  fr.forEach((f, i) => { if (f > 0) fretted.push(i); });
  const fing = new Array(n).fill(0); if (!fretted.length) return { fing, barre: null };
  const ord = fretted.slice().sort((a, b) => fr[a] - fr[b] || a - b), minF = fr[ord[0]];
  if (ord.length <= 4) { ord.forEach((i, k) => { fing[i] = k + 1; }); return { fing, barre: null }; }
  const atMin = fretted.filter(i => fr[i] === minF), a = atMin[0];
  for (let i = a; i <= last; i++) if (fr[i] < minF) return null;
  const rest = ord.filter(i => fr[i] > minF); if (rest.length > 3) return null;
  atMin.forEach(i => { fing[i] = 1; }); rest.forEach((i, k) => { fing[i] = k + 2; });
  return { fing, barre: { f: minF, a, z: last } };
}
function barreOf(fr, fing) { // barre implicite quand l'index tient plusieurs cordes
  const idx = []; fr.forEach((f, i) => { if (fing[i] === 1 && f > 0) idx.push(i); });
  if (idx.length < 2) return null; return { f: fr[idx[0]], a: idx[0], z: idx[idx.length - 1] };
}
function mk(fr, fing) { return { fr, fing, barre: barreOf(fr, fing) }; }
function search(pcs, bass, tune) {
  const n = tune.length, set = new Set(pcs.concat([bass])), fifth = (pcs[0] + 7) % 12, need = pcs.filter(p => !(pcs.length >= 4 && p === fifth));
  let best = null;
  for (let p = 0; p <= 10; p++) {
    const lo = Math.max(1, p), hi = p + 3, opts = tune.map(o => { const a = [-1]; if (set.has(o % 12)) a.push(0); for (let f = lo; f <= hi; f++) if (set.has((o + f) % 12)) a.push(f); return a; });
    const cur = new Array(n);
    (function rec(i) {
      if (i === n) {
        const fr = cur.slice(); let first = fr.findIndex(f => f >= 0); if (first < 0) return; let last = n - 1; while (fr[last] < 0) last--;
        let mutes = 0; for (let k = first; k <= last; k++) if (fr[k] < 0) mutes++;
        if (mutes > 1 || last - first + 1 - mutes < 4) return;
        if ((tune[first] + fr[first]) % 12 !== bass) return;
        const got = new Set(); for (let k = first; k <= last; k++) if (fr[k] >= 0) got.add((tune[k] + fr[k]) % 12);
        if (need.some(q => !got.has(q))) return;
        const fz = fr.filter(f => f > 0), minF = fz.length ? Math.min.apply(null, fz) : 0, maxF = fz.length ? Math.max.apply(null, fz) : 0;
        if (maxF - minF > 3) return;
        const ff = fingersFor(fr); if (!ff) return;
        let inner = 0; for (let k = first + 1; k < last; k++) if (fr[k] === 0 && fr.slice(first, k).some(f => f >= 3) && fr.slice(k + 1).some(f => f >= 3)) inner++;
        const opens = fr.filter(f => f === 0).length;
        const sc = minF * 0.9 + (opens && maxF > 4 ? 3 : 0) - opens * 0.4 + inner * 2 + (ff.barre ? 2 : 0) + fz.length * 0.25 - (last - first + 1 - mutes) * 0.6 + mutes * 1.2 + (maxF - minF) * 0.35;
        if (!best || sc < best.sc) best = { sc, fr, fing: ff.fing, barre: ff.barre };
        return;
      }
      for (const f of opts[i]) { cur[i] = f; rec(i + 1); }
    })(0);
  }
  return best;
}
function rootShape(r, q) {
  const o = GOPEN[r + ':' + q]; if (o) return mk(P(o[0]), P(o[1]));
  const e = GE[q], a = GA[q], re = (r - 4 + 12) % 12, ra = (r - 9 + 12) % 12;
  const cands = [];
  if (e) cands.push({ r: re, s: e }); if (a) cands.push({ r: ra, s: a });
  if (!cands.length) return null;
  cands.sort((x, y) => x.r - y.r);
  const c = cands[0], off = P(c.s[0]), fg = P(c.s[1]);
  const fr = off.map(f => f < 0 ? -1 : f + c.r);
  if (c.r === 0) { const ff = fingersFor(fr); if (ff) return { fr, fing: ff.fing, barre: ff.barre }; }
  return mk(fr, fg.map((g, i) => off[i] < 0 ? 0 : g));
}
function withBass(sh, bass, tune) {
  const fr = sh.fr.slice(); let first = fr.findIndex(f => f >= 0);
  if ((tune[first] + fr[first]) % 12 === bass) return sh;
  const fz = fr.filter(f => f > 0), minF = fz.length ? Math.min.apply(null, fz) : 0, maxF = fz.length ? Math.max.apply(null, fz) : 0;
  for (let s = 0; s <= Math.min(first + 2, 3); s++) {
    const cand = []; for (let f = 0; f <= 12; f++) if ((tune[s] + f) % 12 === bass && (f === 0 || (f >= Math.max(1, maxF - 3) && f <= Math.max(minF, 1) + 3))) cand.push(f);
    for (const f of cand) {
      const t = fr.slice(); for (let k = 0; k < s; k++) t[k] = -1; t[s] = f;
      if (s < first) for (let k = s + 1; k < first; k++) t[k] = -1;
      const got = new Set(); t.forEach((x, k) => { if (x >= 0) got.add((tune[k] + x) % 12); });
      if (sh.need && sh.need.some(p => !got.has(p))) continue;
      if (t.filter(x => x >= 0).length < 4) continue;
      let firstS = s, mutes = 0, last = 5; while (t[last] < 0) last--; for (let k = firstS; k <= last; k++) if (t[k] < 0) mutes++;
      if (mutes > 1) continue;
      const ff = fingersFor(t); if (!ff) continue;
      return { fr: t, fing: ff.fing, barre: ff.barre };
    }
  }
  return null;
}
const QQ = (r, q) => Q[q].map(i => (r + i) % 12);
const SHC = new Map();
function guitarShape(r, q, bass) {
  const key = r + ':' + q + ':' + bass; if (SHC.has(key)) return SHC.get(key);
  let rs = rootShape(r, q), out = null;
  try {
    if (rs) { const fz = rs.fr.filter(f => f > 0); if (fz.length && Math.min.apply(null, fz) > 7) { const sv = search(QQ(r, q), r, GT); if (sv) { const fz2 = sv.fr.filter(f => f > 0); if (!fz2.length || Math.min.apply(null, fz2) < Math.min.apply(null, fz)) rs = sv; } } rs.need = QQ(r, q).filter(p => !(Q[q].length >= 4 && p === (r + 7) % 12)); }
    out = bass === r ? (rs || search(QQ(r, q), bass, GT)) : ((rs && withBass(rs, bass, GT)) || search(QQ(r, q), bass, GT));
  } catch (e) { out = null; }
  SHC.set(key, out); return out;
}
// basse : une position autour de la note de basse (corde de Mi ou de La), avec les notes de l'accord à portée de main
function bassBox(pcs, bass) {
  const fe = (bass - 4 + 12) % 12, fa = (bass - 9 + 12) % 12;
  const s = fe <= 5 || fa > 7 ? 0 : 1, f = s === 0 ? fe : fa, lo = Math.max(0, f - 1), hi = f + 3, notes = [];
  notes.push({ s, f, bass: true });
  for (let k = s; k < 4; k++) for (let x = lo; x <= hi; x++) { if (k === s && x === f) continue; if (x === 0 && f > 2) continue; const pc = (BT[k] + x) % 12; if (pcs.includes(pc) && (k > s || x > f)) notes.push({ s: k, f: x }); }
  return { notes, lo, hi };
}
function renderFret(c, open) {
  const box = $('#iview'), bass = open.length === 4, n = open.length, phone = document.documentElement.dataset.device === 'phone';
  const Wd = Math.max(300, Math.floor(box.clientWidth || 600)), tune = bass ? BT : GT;
  const has = c && c.q !== 'N', root = has ? (c.r + TR + 120) % 12 : 0, pcs = has ? cpcs(c) : [], bpc = has ? bassPc(c) : 0, col = ccol(c);
  const all = PF.oct || !has;
  let shape = null, bb = null;
  if (!all && !bass) shape = guitarShape(root, cq(c), bpc);
  if (!all && bass) bb = bassBox(pcs, bpc);
  const useAll = all || (!bass && !shape);
  // fenêtre de cases affichée
  let f0 = 0, f1 = 12;
  if (!useAll) {
    const fs = bass ? bb.notes.map(x => x.f) : shape.fr.filter(f => f > 0);
    const mn = fs.length ? Math.min.apply(null, fs) : 0, mx = fs.length ? Math.max.apply(null, fs) : 0;
    if (mx <= 5) { f0 = 0; f1 = 5; } else if (mn >= 4) { f0 = mn - 1; f1 = f0 + 5; } else { f0 = 0; f1 = Math.max(5, mx + 1); }
  }
  const rowH = bass ? (phone ? 30 : 34) : (phone ? 24 : 27), top = 16, H = top + (n - 1) * rowH + (phone ? 34 : 38);
  const L = 58, xN = L, xEnd = Wd - 8, pos = f => 1 - Math.pow(2, -f / 12);
  const endP = pos(f1) + (pos(f1 + 1) - pos(f1)) * 0.3, sc = (xEnd - xN) / (endP - pos(f0)), X = f => xN + (pos(f) - pos(f0)) * sc;
  const dotX = f => f === 0 && f0 === 0 ? xN - 14 : (X(f - 1) + X(f)) / 2;
  const yOf = s => top + (n - 1 - s) * rowH, bt0 = top - rowH * 0.5, bt1 = top + (n - 1) * rowH + rowH * 0.5, midY = (bt0 + bt1) / 2;
  const R = Math.min(11.5, rowH * 0.43);
  let s = `<svg viewBox="0 0 ${Wd} ${H}" width="${Wd}" height="${H}" role="img" aria-label="${bass ? 'Manche de basse' : 'Manche de guitare'}, accord ${esc(has ? clab(c) : 'aucun')}">
<defs>
<linearGradient id="fwood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3520"/><stop offset=".5" stop-color="#3b2214"/><stop offset="1" stop-color="#4d2c19"/></linearGradient>
<linearGradient id="fhead" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#21140b"/><stop offset="1" stop-color="#3a2415"/></linearGradient>
<linearGradient id="fbone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cfc4a6"/><stop offset=".5" stop-color="#f7f0dc"/><stop offset="1" stop-color="#bfb391"/></linearGradient>
<linearGradient id="ffret" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7d7f86"/><stop offset=".45" stop-color="#f4f5f7"/><stop offset="1" stop-color="#6c6e74"/></linearGradient>
<linearGradient id="fsteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#b9bcc4"/><stop offset="1" stop-color="#5c5f66"/></linearGradient>
<linearGradient id="fbronze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe3ad"/><stop offset=".5" stop-color="#c99a52"/><stop offset="1" stop-color="#6e4f1f"/></linearGradient>
<pattern id="fwind" width="2.4" height="8" patternUnits="userSpaceOnUse" patternTransform="skewX(-35)"><rect width="1" height="8" fill="rgba(0,0,0,.35)"/></pattern>
<radialGradient id="fpearl" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fffef6"/><stop offset=".6" stop-color="#e3dccb"/><stop offset="1" stop-color="#a99f8a"/></radialGradient>
<filter id="fds" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.4" flood-color="#000" flood-opacity=".55"/></filter>
</defs>`;
  // tête (si on part de la case 0) ou repère de case
  if (f0 === 0) {
    s += `<path d="M${xN} ${bt0 - 2} L8 ${bt0 - 9} Q2 ${midY} 8 ${bt1 + 9} L${xN} ${bt1 + 2} Z" fill="url(#fhead)"/>`;
  } else {
    s += `<text x="${L / 2}" y="${midY + 5}" text-anchor="middle" fill="#ffd23f" font-size="13" font-weight="800" font-family="Inter,sans-serif">${f0 + 1}<tspan font-size="10" dx="1">e</tspan></text>`;
  }
  // touche en bois + veines + filets
  s += `<rect x="${xN}" y="${bt0}" width="${xEnd - xN}" height="${bt1 - bt0}" rx="2" fill="url(#fwood)"/>`;
  for (let g = 0; g < 7; g++) { const y = bt0 + (bt1 - bt0) * (0.08 + g * 0.14); s += `<path d="M${xN} ${y} C ${xN + (xEnd - xN) * 0.3} ${y - 3 + (g % 3)}, ${xN + (xEnd - xN) * 0.65} ${y + 3 - (g % 2) * 2}, ${xEnd} ${y + 1}" stroke="${g % 2 ? '#2a170c' : '#6b4128'}" stroke-opacity=".45" stroke-width="${0.6 + (g % 3) * 0.4}" fill="none"/>`; }
  s += `<rect x="${xN}" y="${bt0 - 1.5}" width="${xEnd - xN}" height="1.5" fill="#e8dcbc" opacity=".55"/><rect x="${xN}" y="${bt1}" width="${xEnd - xN}" height="1.5" fill="#e8dcbc" opacity=".55"/>`;
  // repères nacrés
  [3, 5, 7, 9, 15].forEach(f => { if (f > f0 && f <= f1) s += `<circle cx="${dotX(f)}" cy="${midY}" r="${bass ? 6.5 : 5.5}" fill="url(#fpearl)"/>`; });
  if (12 > f0 && 12 <= f1) s += `<circle cx="${dotX(12)}" cy="${midY - rowH}" r="${bass ? 6.5 : 5.5}" fill="url(#fpearl)"/><circle cx="${dotX(12)}" cy="${midY + rowH}" r="${bass ? 6.5 : 5.5}" fill="url(#fpearl)"/>`;
  // sillet et frettes
  if (f0 === 0) s += `<rect x="${xN - 6}" y="${bt0 - 1.5}" width="7" height="${bt1 - bt0 + 3}" rx="1.5" fill="url(#fbone)"/>`;
  for (let f = f0 === 0 ? 1 : f0; f <= f1; f++) s += `<rect x="${X(f) - 1.6}" y="${bt0}" width="3.2" height="${bt1 - bt0}" rx="1" fill="url(#ffret)"/>`;
  // cordes (ombre, métal, filet pour les cordes filées)
  const thick = bass ? [4.8, 4, 3.3, 2.7] : [3.3, 2.8, 2.2, 1.6, 1.25, 1];
  for (let k = 0; k < n; k++) {
    const y = yOf(k), th = thick[k], wound = bass || k < 3, x0 = f0 === 0 ? 28 : xN;
    s += `<rect x="${x0}" y="${y - th / 2 + 2}" width="${xEnd - x0}" height="${th}" fill="#000" opacity=".35"/>`;
    s += `<rect x="${x0}" y="${y - th / 2}" width="${xEnd - x0}" height="${th}" fill="url(#${!bass && wound ? 'fbronze' : 'fsteel'})"/>`;
    if (wound && th > 1.8) s += `<rect x="${x0}" y="${y - th / 2}" width="${xEnd - x0}" height="${th}" fill="url(#fwind)"/>`;
    if (f0 === 0) s += `<circle cx="${x0}" cy="${y}" r="${bass ? 4.5 : 3.6}" fill="url(#fsteel)" stroke="#2b2b2b" stroke-width=".6"/>`;
    s += `<text x="${f0 === 0 ? 6 : 2}" y="${y + 4}" fill="#c9c2b0" font-size="${phone ? 10.5 : 11.5}" font-weight="700" font-family="Inter,sans-serif">${esc(nm(tune[k] % 12, 0))}</text>`;
  }
  // numéros de cases
  for (let f = Math.max(1, f0 + 1); f <= f1; f++) if (!useAll || [1, 3, 5, 7, 9, 12].includes(f)) s += `<text x="${dotX(f)}" y="${H - 8}" text-anchor="middle" fill="#8b93ad" font-size="11.5" font-family="Inter,sans-serif">${f}</text>`;
  const dot = (k, f, label, isR, ring) => { const x = dotX(f), y = yOf(k); return `<g filter="url(#fds)"><circle cx="${x}" cy="${y}" r="${R}" fill="${isR ? col : '#f6f2ea'}" stroke="${ring ? '#ffffff' : col}" stroke-width="${ring ? 3 : 2.5}"/></g><text x="${x}" y="${y + 4.5}" text-anchor="middle" font-size="12.5" font-weight="800" font-family="Inter,sans-serif" fill="#10131f">${esc(label)}</text>`; };
  let cap = '';
  if (useAll) {
    if (has) for (let k = 0; k < n; k++) for (let f = 0; f <= f1; f++) { const pc = (tune[k] + f) % 12; if (pcs.includes(pc)) s += dot(k, f, fnLabel((pc - root + 12) % 12), pc === root); }
    cap = has ? `Toutes les notes de l'accord sur les cases 0 à 12 · rond plein = fondamentale (1).` : '';
    if (!PF.oct && has && !bass) cap = "Pas de position simple trouvée pour cet accord : voici toutes ses notes.";
  } else if (bass) {
    bb.notes.forEach(x => { const pc = (tune[x.s] + x.f) % 12; s += x.f === 0 ? `<circle cx="${xN - 14}" cy="${yOf(x.s)}" r="${R - 2}" fill="${x.bass ? col : '#1d1209'}" stroke="${x.bass ? '#fff' : col}" stroke-width="2.5"/><text x="${xN - 14}" y="${yOf(x.s) + 4}" text-anchor="middle" font-size="11" font-weight="800" font-family="Inter,sans-serif" fill="${x.bass ? '#10131f' : '#f6f2ea'}">${fnLabel((pc - root + 12) % 12)}</text>` : dot(x.s, x.f, fnLabel((pc - root + 12) % 12), x.bass, x.bass); });
    const b0 = bb.notes[0];
    cap = `Note de basse : ${esc(nm(bpc, spellKey(c.b)))} sur la corde de ${b0.s === 0 ? 'Mi' : 'La'}, ${b0.f === 0 ? 'à vide' : 'case ' + b0.f} (rond plein) · autour : les autres notes de l'accord à portée de main (3 = tierce, 5 = quinte, 7 = septième).`;
  } else {
    const fr = shape.fr, fg = shape.fing, br = shape.barre;
    if (br) { const x = dotX(br.f), ya = yOf(br.z), yb = yOf(br.a); s += `<g filter="url(#fds)"><rect x="${x - R + 1}" y="${ya - R + 1}" width="${2 * R - 2}" height="${yb - ya + 2 * R - 2}" rx="${R - 1}" fill="#f6f2ea" stroke="${col}" stroke-width="2.5"/></g><text x="${x}" y="${(ya + yb) / 2 + 4.5}" text-anchor="middle" font-size="12.5" font-weight="800" font-family="Inter,sans-serif" fill="#10131f">1</text>`; }
    for (let k = 0; k < n; k++) {
      const f = fr[k], y = yOf(k), mx = f0 === 0 ? xN - 14 : L - 12;
      if (f < 0) { s += `<text x="${mx}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="800" font-family="Inter,sans-serif" fill="#ff6b81">×</text>`; continue; }
      const pc = (tune[k] + f) % 12;
      if (f === 0) { s += `<circle cx="${mx}" cy="${y}" r="6" fill="none" stroke="${pc === root ? col : '#e8e2d3'}" stroke-width="2.4"/>`; continue; }
      if (br && f === br.f && k >= br.a && k <= br.z && pc !== root) continue;
      s += dot(k, f, String(fg[k] || ''), pc === root);
    }
    const tab = fr.map(f => f < 0 ? 'x' : f).join(' ');
    cap = `Position : <b>${tab}</b> (de la grosse corde à la fine)${br ? ` · barré case ${br.f} avec l'index` : ''} · chiffres = doigts (1 index, 2 majeur, 3 annulaire, 4 auriculaire) · ○ corde à vide · × corde à ne pas jouer · rond plein = fondamentale.`;
  }
  s += '</svg>';
  box.innerHTML = `<div class="fret">${s}</div>${cap ? `<p class="mute sm" style="margin:6px 0 0">${cap}</p>` : ''}`;
  IV.keys = null;
}
function renderInst() {
  if (!W) return;
  const c = NOW.ci >= 0 ? W.chords[NOW.ci] : null;
  $$('#itab button').forEach(b => b.classList.toggle('on', b.dataset.i === PF.inst));
  $('#ioct').checked = PF.oct;
  if (PF.inst === 'piano') lightPiano(c);
  else renderFret(c, PF.inst === 'basse' ? [43, 38, 33, 28] : [64, 59, 55, 50, 45, 40]);
}

function nextChordFrom(ci, k) {
  let j = ci >= 0 ? ci + 1 : W.chords.findIndex(x => x.b > k);
  if (j < 0) return -1;
  while (j < W.chords.length && W.chords[j].q === 'N') j++;
  return j < W.chords.length ? j : -1;
}
function updateNow(force) {
  if (!W) return;
  const t = audio.currentTime || 0, k = bIdx(t), ci = cAtBeat(k);
  if (force || ci !== NOW.ci) {
    NOW.ci = ci;
    const c = ci >= 0 ? W.chords[ci] : null, col = ccol(c);
    $('#sbody').style.setProperty('--cc', col);
    $('#now').classList.toggle('nc', !c || c.q === 'N');
    const p = cparts(c);
    $('#nname').innerHTML = esc(p[0]) + (p[1] ? `<small>${esc(p[1])}</small>` : '');
    $('#nsub').textContent = !c || c.q === 'N' ? "Pas d'accord" : PF.nota === 'deg' ? clab(c, 'fr') + ' en ' + keyLabel(keyAt(c.b)) : 'Degré ' + clab(c, 'deg') + ' en ' + keyLabel(keyAt(c.b));
    $('#nnotes').textContent = c && c.q !== 'N' ? 'Notes : ' + cpcs(c).map(pc => nm(pc, spellKey(c.b))).join(' · ') : '';
    renderInst();
    TL.need = true;
  }
  if (force || k !== NOW.bi || force) {
    const changed = k !== NOW.bi;
    NOW.bi = k;
    const pos = posOf(k), dots = $('#nbeats');
    if (dots.children.length !== W.bpb) dots.innerHTML = '<i></i>'.repeat(W.bpb);
    Array.from(dots.children).forEach((d, i) => d.classList.toggle('on', i === pos && k >= W.down));
    const total = barOf(W.beats.length - 2);
    $('#nbar').textContent = k < W.down ? 'Intro' : `Mesure ${barOf(k)} / ${total}`;
    const j = nextChordFrom(ci, k);
    if (j >= 0) { const n = W.chords[j]; $('#xname').textContent = clab(n); $('#xname').style.setProperty('--nc', ccol(n)); const d = n.b - k; $('#xin').textContent = d > 0 ? `dans ${d} temps` : ''; }
    else { $('#xname').textContent = '—'; $('#xname').style.setProperty('--nc', '#8791a8'); $('#xin').textContent = 'fin du chant'; }
    markGridBar(false); showLyricNow(k);
    if (changed && !audio.paused && !RM && $('#now').animate) $('#now').animate([{ transform: 'scale(1.012)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
  }
}

/* ---------- timeline ---------- */
function sizeTL() {
  const r = tl.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  TL.w = r.width; TL.h = r.height;
  tl.width = Math.round(r.width * dpr); tl.height = Math.round(r.height * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  ROW.rh = 24; ROW.wy = 28; ROW.wh = Math.round(TL.h * 0.34); ROW.cy = ROW.wy + ROW.wh + 8; ROW.ch = TL.h - ROW.cy - 10;
  TL.need = true;
}
function rr(x, y, w, h, r) { w = Math.max(0, w); r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function draw() {
  if (!W || !TL.w) return;
  const Wd = TL.w, H = TL.h, pps = TL.pps, cur = audio.currentTime || 0;
  if (TL.follow && !audio.paused) TL.view = cur - Wd * 0.3 / pps;
  const v0 = TL.view, X = t => (t - v0) * pps, t1 = v0 + Wd / pps, b = W.beats;
  g.clearRect(0, 0, Wd, H); g.fillStyle = '#0f162a'; g.fillRect(0, 0, Wd, H);
  g.fillStyle = 'rgba(255,255,255,.03)'; g.fillRect(0, ROW.wy, Wd, ROW.wh);
  if (LOOP.on && LOOP.b > LOOP.a) { const a = X(LOOP.a), c = X(LOOP.b); g.fillStyle = 'rgba(255,210,63,.14)'; g.fillRect(a, 0, c - a, H); g.fillStyle = '#ffd23f'; g.fillRect(a - 1, 0, 2, H); g.fillRect(c - 1, 0, 2, H); }
  // temps et mesures
  const barPx = pps * 60 / W.bpm * W.bpb;
  g.font = '700 12px Inter, sans-serif'; g.textBaseline = 'middle';
  for (let k = bIdx(Math.max(0, v0)); k < b.length && b[k] <= t1; k++) {
    const xx = Math.round(X(b[k])), down = k >= W.down && posOf(k) === 0;
    if (down) {
      g.fillStyle = 'rgba(246,242,234,.16)'; g.fillRect(xx, ROW.wy, 1, H - ROW.wy);
      g.fillStyle = 'rgba(246,242,234,.7)'; g.fillRect(xx, 4, 2, ROW.rh - 6);
      const bn = barOf(k);
      if (barPx > 34 || bn % 4 === 1) { g.fillStyle = '#f6f2ea'; g.fillText(String(bn), xx + 5, 13); }
    } else { g.fillStyle = 'rgba(246,242,234,.28)'; g.fillRect(xx, 14, 1, ROW.rh - 14); }
  }
  // modulations
  for (let i = 1; i < W.keys.length; i++) {
    const kx = X(bt(W.keys[i].b)); if (kx < -60 || kx > Wd) continue;
    const lab = 'Tonalité ' + keyShort(W.keys[i]); g.font = '700 12px Inter, sans-serif';
    const tw = g.measureText(lab).width + 14; g.fillStyle = '#ffd23f'; rr(kx + 3, ROW.wy + 3, tw, 20, 10); g.fill();
    g.fillStyle = '#1b1405'; g.textBaseline = 'middle'; g.fillText(lab, kx + 10, ROW.wy + 13.5);
  }
  // sections
  for (const s of (W.sections || [])) {
    const sx = X(bt(s.b)); if (sx < -120 || sx > Wd) continue;
    g.font = '800 12px Inter, sans-serif'; const tw = g.measureText(s.name).width + 14;
    g.fillStyle = '#f6f2ea'; rr(Math.max(0, sx) + 18, 2, tw, 20, 10); g.fill();
    g.fillStyle = '#10131f'; g.textBaseline = 'middle'; g.fillText(s.name, Math.max(0, sx) + 25, 12.5);
  }
  // forme d'onde
  if (W.peaks) {
    const pk = W.peaks, mid = ROW.wy + ROW.wh / 2, amp = ROW.wh / 2 - 3, step = 3;
    for (let px = 0; px < Wd; px += step) {
      const ta = v0 + px / pps, tb = v0 + (px + step) / pps;
      if (tb < 0 || ta > W.dur) continue;
      const i0 = Math.max(0, Math.floor(ta * PEAKRATE)), i1 = Math.min(pk.length, Math.ceil(tb * PEAKRATE));
      let m = 0; for (let i = i0; i < i1; i++) if (pk[i] > m) m = pk[i];
      if (i1 <= i0 && i0 < pk.length) m = pk[i0];
      const h = Math.max(1, m * amp);
      g.fillStyle = ta < cur ? '#22b8ff' : '#3b4a78';
      g.fillRect(px, mid - h, step - 1, h * 2);
    }
  } else { g.fillStyle = '#717a96'; g.font = '600 13px Inter, sans-serif'; g.fillText("Préparation de la forme d'onde…", 12, ROW.wy + ROW.wh / 2); }
  // accords
  const ch = W.chords, y = ROW.cy, h = ROW.ch;
  let i0 = cAtBeat(bIdx(Math.max(0, v0))); if (i0 < 0) i0 = Math.max(0, ch.findIndex(c => bt(c.e) > v0));
  for (let i = i0; i < ch.length; i++) {
    const c = ch[i], xa = X(bt(c.b)), xb = X(bt(c.e));
    if (xa > Wd) break; if (xb < 0) continue;
    const bw = xb - xa - 4;
    if (c.q === 'N') { g.strokeStyle = 'rgba(135,145,168,.55)'; g.setLineDash([4, 4]); rr(xa + 2, y + 4, bw, h - 8, 10); g.stroke(); g.setLineDash([]); }
    else {
      g.globalAlpha = i === NOW.ci ? 1 : 0.8; g.fillStyle = ccol(c); rr(xa + 2, y + 4, bw, h - 8, 10); g.fill(); g.globalAlpha = 1;
      if (i === NOW.ci) { g.fillStyle = 'rgba(255,255,255,.35)'; const pw = clamp(X(cur) - xa - 2, 0, bw); rr(xa + 2, y + 4, pw, 6, 3); g.fill(); }
      if (bw > 16) {
        g.save(); g.beginPath(); g.rect(xa + 2, y, bw, h); g.clip();
        const p = cparts(c), big = bw > 70 && h > 54;
        g.fillStyle = '#10131f'; g.font = `800 ${big ? 26 : 18}px "Baloo 2", sans-serif`; g.textBaseline = 'middle';
        const mw = g.measureText(p[0]).width; g.fillText(p[0], xa + 10, y + h / 2 + 2);
        if (p[1]) { g.font = '700 13px Inter, sans-serif'; g.fillText(p[1], xa + 12 + mw, y + h / 2 - 7); }
        g.restore();
      }
    }
    if (isDoubt(c) && bw > 18) {
      g.strokeStyle = 'rgba(16,19,31,.75)'; g.setLineDash([5, 4]); g.lineWidth = 2; rr(xa + 5, y + 7, bw - 6, h - 14, 8); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
      const qx = xa + 2 + bw - 13, qy = y + 17; g.fillStyle = '#10131f'; g.beginPath(); g.arc(qx, qy, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd23f'; g.font = '800 13px Inter, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText('?', qx, qy + 1); g.textAlign = 'left';
    }
    if (i === TL.sel) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; rr(xa + 2, y + 4, bw, h - 8, 10); g.stroke(); g.lineWidth = 1; }
  }
  // tête de lecture
  const px = Math.round(X(cur));
  g.fillStyle = '#ffffff'; g.fillRect(px - 1, 0, 2, H);
  g.beginPath(); g.moveTo(px - 7, 0); g.lineTo(px + 7, 0); g.lineTo(px, 9); g.closePath(); g.fill();
}

/* ---------- lecture ---------- */
function seek(t) {
  if (!W) return;
  t = clamp(t, 0, Math.max(0, (W.dur || audio.duration || 0) - 0.05));
  try { audio.currentTime = t; } catch (e) {}
  SCH.last = bIdx(t) - 1; SCH.pv = null;
  const x = (t - TL.view) * TL.pps;
  if (x < 20 || x > TL.w - 20) TL.view = t - TL.w * 0.3 / TL.pps;
  TL.need = true; updateNow(false);
}
function setPlayIcon() {
  const p = !audio.paused;
  $('#tplayi').innerHTML = p ? '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>' : '<path d="M7 4l13 8-13 8z" fill="currentColor"/>';
  $('#tplay').setAttribute('aria-label', p ? 'Pause' : 'Lecture');
}
function togglePlay() {
  if (!W) return;
  if (audio.paused) {
    ac();
    if (LOOP.on && LOOP.b > LOOP.a && (audio.currentTime < LOOP.a - 0.05 || audio.currentTime >= LOOP.b)) audio.currentTime = LOOP.a;
    TL.follow = true; SCH.last = bIdx(audio.currentTime) - 1; SCH.pv = null;
    audio.play().catch(() => toast('Lecture impossible pour ce fichier.'));
  } else audio.pause();
}
audio.addEventListener('play', setPlayIcon);
audio.addEventListener('pause', setPlayIcon);
audio.addEventListener('ended', () => { setPlayIcon(); TL.need = true; });
audio.addEventListener('loadedmetadata', () => { if (W && !W.dur && isFinite(audio.duration)) { W.dur = audio.duration; renderHead(); } });
function schedRun() {
  if (!W || audio.paused || !actx || (!PF.met && !PF.syn)) { if (W && !audio.paused) SCH.last = Math.max(SCH.last, bIdx(audio.currentTime)); return; }
  const now = audio.currentTime, rate = audio.playbackRate || 1, look = 0.18 * rate, b = W.beats;
  for (let k = SCH.last + 1; k < b.length && b[k] <= now + look; k++) {
    SCH.last = k;
    if (b[k] < now - 0.04) continue;
    const tc = actx.currentTime + Math.max(0, (b[k] - now) / rate);
    if (PF.met) tick(tc, k >= W.down && posOf(k) === 0);
    if (PF.syn) {
      const ci = cStartAt(k);
      if (ci >= 0 && W.chords[ci].q !== 'N') {
        const c = W.chords[ci], dur = (bt(c.e) - bt(c.b)) / rate, v = voice(cpcs(c), SCH.pv);
        SCH.pv = v; v.forEach(m => tone(m, tc, dur, 0.3));
        let bm = 36 + bassPc(c); if (bm < 40) bm += 12; tone(bm, tc, dur, 0.5);
      }
    }
  }
}
setInterval(schedRun, 30);
let lastTime = -1;
function frame() {
  if (W && !$('#v-studio').hidden) {
    if (!audio.paused && LOOP.on && LOOP.b > LOOP.a && audio.currentTime >= LOOP.b - 0.01) { audio.currentTime = LOOP.a; SCH.last = bIdx(LOOP.a) - 1; SCH.pv = null; }
    if (!audio.paused || TL.need) { draw(); TL.need = false; }
    updateNow(false);
    const tt = Math.floor((audio.currentTime || 0) * 4);
    if (tt !== lastTime) { lastTime = tt; $('#ttime').textContent = fmt(audio.currentTime) + ' / ' + fmt(W.dur); }
  }
  requestAnimationFrame(frame);
}
function gotoBar(dir) {
  if (!W) return;
  const t = audio.currentTime || 0, k = bIdx(t);
  let s = barStart(k);
  if (dir < 0) { if (t - bt(s) < 0.4) s = k < W.down ? 0 : Math.max(0, s - W.bpb); }
  else s = k < W.down ? W.down : s + W.bpb;
  seek(bt(Math.min(s, W.beats.length - 1)));
}
function loopBar(k0, k1) {
  const s = barStart(k0), e = Math.min(W.beats.length - 1, barStart(k1) + (k1 < W.down ? W.down : W.bpb));
  LOOP.a = bt(s); LOOP.b = bt(Math.max(e, s + 1)); LOOP.on = true; $('#tloop').checked = true; TL.need = true;
  seek(LOOP.a);
}

/* pointeur sur la timeline */
let PD = null;
tl.addEventListener('pointerdown', e => { if (!W) return; const r = tl.getBoundingClientRect(); PD = { x: e.clientX - r.left, y: e.clientY - r.top, sx: e.clientX, mode: null, view: TL.view, id: e.pointerId }; });
tl.addEventListener('pointermove', e => {
  if (!PD || !W) return;
  const dx = e.clientX - PD.sx;
  if (!PD.mode && Math.abs(dx) > 6) { PD.mode = PD.y < ROW.cy ? 'loop' : 'pan'; try { tl.setPointerCapture(PD.id); } catch (er) {} }
  if (PD.mode === 'pan') { TL.follow = false; TL.view = PD.view - dx / TL.pps; TL.need = true; }
  else if (PD.mode === 'loop') {
    const r = tl.getBoundingClientRect(), ta = TL.view + PD.x / TL.pps, tb = TL.view + (e.clientX - r.left) / TL.pps;
    const ka = nearestBeat(Math.min(ta, tb)), kb = nearestBeat(Math.max(ta, tb));
    if (kb > ka) { LOOP.a = bt(ka); LOOP.b = bt(kb); LOOP.on = true; $('#tloop').checked = true; TL.need = true; }
  }
});
tl.addEventListener('pointerup', () => {
  if (!PD || !W) return;
  const p = PD; PD = null;
  if (p.mode === 'loop') { seek(LOOP.a); return; }
  if (p.mode) return;
  const t = TL.view + p.x / TL.pps;
  if (p.y >= ROW.cy) {
    const ci = cAtBeat(bIdx(t));
    if (ci >= 0) { TL.sel = ci; renderEditor(); seek(bt(W.chords[ci].b)); if (audio.paused) hearChord(W.chords[ci]); TL.need = true; return; }
  }
  seek(t);
});
tl.addEventListener('pointercancel', () => { PD = null; });
tl.addEventListener('wheel', e => {
  if (!W) return;
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.offsetX); }
  else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); TL.follow = false; TL.view += (e.shiftKey ? e.deltaY : e.deltaX) / TL.pps; TL.need = true; }
}, { passive: false });
function zoom(f, ax) {
  if (!W) return;
  if (ax == null) ax = ((audio.currentTime || 0) - TL.view) * TL.pps;
  const tAt = TL.view + ax / TL.pps;
  TL.pps = clamp(TL.pps * f, 20, 400); TL.view = tAt - ax / TL.pps;
  PF.zoom = TL.pps; savePF(); TL.need = true;
}
const tlObs = new ResizeObserver(() => { if (W) sizeTL(); });
tlObs.observe(tl);
const ivObs = new ResizeObserver(() => { if (W && PF.inst !== 'piano') renderInst(); });
ivObs.observe($('#iview'));

/* ---------- édition ---------- */
$('#ed').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !W || TL.sel < 0) return;
  const i = TL.sel, ch = W.chords, c = ch[i];
  if (t.dataset.r != null) { pushUndo(); c.r = +t.dataset.r; if (c.q === 'N') c.q = ''; c.cf = 1; return edited(); }
  if (t.dataset.q != null) { pushUndo(); c.q = t.dataset.q; if (c.q === 'N') delete c.bs; c.cf = 1; return edited(); }
  if (t.dataset.sug != null) { pushUndo(); const a = c.alt[+t.dataset.sug]; c.r = a[0]; c.q = a[1]; delete c.bs; c.cf = 1; return edited(); }
  if (t.dataset.op === 'okchord') { pushUndo(); c.cf = 1; markDirty(); renderEditor(); updateDoubt(); TL.need = true; toast('Accord confirmé', 1500); return; }
  const op = t.dataset.op; if (!op) return;
  const prev = ch[i - 1], next = ch[i + 1], last = W.beats.length - 1;
  if (op === 'close') { TL.sel = -1; renderEditor(); TL.need = true; return; }
  if (op === 'listen') return hearChord(c);
  if (op === 'loop') return loopBar(c.b, c.e - 1);
  pushUndo();
  let ok = true;
  if (op === 'b-') { if (prev && prev.e === c.b) { if (prev.e - prev.b > 1) { prev.e--; c.b--; } else ok = false; } else if (c.b > 0) c.b--; else ok = false; }
  else if (op === 'b+') { if (c.e - c.b > 1) { c.b++; if (prev && prev.e === c.b - 1) prev.e++; } else ok = false; }
  else if (op === 'e-') { if (c.e - c.b > 1) { c.e--; if (next && next.b === c.e + 1) next.b--; } else ok = false; }
  else if (op === 'e+') { if (next && next.b === c.e) { if (next.e - next.b > 1) { next.b++; c.e++; } else ok = false; } else if (c.e < last) c.e++; else ok = false; }
  else if (op === 'split') {
    if (c.e - c.b < 2) ok = false;
    else { const pk = bIdx(audio.currentTime || 0); const m = (pk > c.b && pk < c.e) ? pk : Math.floor((c.b + c.e) / 2); const n = Object.assign({}, c, { b: m }); c.e = m; ch.splice(i + 1, 0, n); }
  }
  else if (op === 'merge') { if (next) { c.e = next.e; ch.splice(i + 1, 1); } else ok = false; }
  if (!ok) { UNDO.pop(); toast('Impossible ici : il faut au moins un temps de chaque côté.', 2500); return; }
  edited();
});
function setKeyFrom(b0, pc, mode) {
  pushUndo();
  const ex = W.keys.find(k => k.b === b0);
  if (ex) { ex.pc = pc; ex.mode = mode; } else W.keys.push({ b: b0, pc, mode });
  normKeys(); markDirty(); refreshAll();
  toast(b0 === 0 ? 'Tonalité du début modifiée' : `Tonalité ${keyShort(keyAt(b0))} à partir de la mesure ${barOf(b0)}`, 2500);
}
$('#ed').addEventListener('change', e => {
  if (e.target.id === 'edsec' && W && TL.sel >= 0 && e.target.value) { const sel = TL.sel; addSection(barStart(W.chords[sel].b), e.target.value); TL.sel = sel; renderEditor(); return; }
  if (e.target.id === 'edkey' && W && TL.sel >= 0) { const [p, m] = e.target.value.split('|'); const sel = TL.sel; setKeyFrom(barStart(W.chords[sel].b), +p, m === 'min' ? 'min' : 'maj'); TL.sel = sel; renderEditor(); return; }
});
$('#ed').addEventListener('change', e => { if (e.target.id !== 'edbs' || !W || TL.sel < 0) return; pushUndo(); const v = e.target.value; const c = W.chords[TL.sel]; if (v === '' || +v === c.r) delete c.bs; else c.bs = +v; c.cf = 1; edited(); });
function edited() { autoLevel(W); renderHead(); updateDoubt(); renderGrid(); markDirty(); NOW.ci = -2; renderEditor(); renderTools(); updateNow(true); TL.need = true; const c = W.chords[TL.sel]; if (audio.paused && c) hearChord(c); }
function retime(fn) { pushUndo(); fn(); TL.sel = -1; markDirty(); refreshAll(); }
$('#tools').addEventListener('click', e => {
  const t = e.target.closest('[data-t]'); if (!t || !W) return;
  const a = t.dataset.t, b = W.beats;
  if (a === 'undo') return undo();
  if (a === 'kdel') { const i = +t.dataset.i; if (i > 0) retime(() => { W.keys.splice(i, 1); normKeys(); }); return; }
  if (a === 'reanalyse') return reanalyse('');
  if (a === 'x2') retime(() => { const nb = []; for (let i = 0; i < b.length - 1; i++) nb.push(b[i], Math.round((b[i] + b[i + 1]) / 2 * 1000) / 1000); nb.push(b[b.length - 1]); W.beats = nb; W.chords.forEach(c => { c.b *= 2; c.e *= 2; }); W.keys.forEach(k => { k.b *= 2; }); W.sections.forEach(s => { s.b *= 2; }); lyrLines().forEach(l => { if (l.b != null) l.b *= 2; }); W.down = (W.down * 2) % W.bpb; W.bpm *= 2; });
  if (a === 'd2') retime(() => {
    if (b.length < 5) return;
    const nb = []; for (let i = 0; i < b.length; i += 2) nb.push(b[i]); if ((b.length - 1) % 2 === 1) nb.push(b[b.length - 1]);
    const mp = k => Math.min(nb.length - 1, Math.round(k / 2)), out = [];
    W.chords.forEach(c => { const n = Object.assign({}, c, { b: mp(c.b), e: mp(c.e) }); if (n.e <= n.b) return; const l = out[out.length - 1]; if (l && l.r === n.r && l.q === n.q && l.bs === n.bs && l.e === n.b) l.e = n.e; else { if (l && n.b < l.e) n.b = l.e; if (n.e > n.b) out.push(n); } });
    W.keys.forEach(k => { k.b = mp(k.b); }); normKeys(); W.sections.forEach(s => { s.b = mp(s.b); }); lyrLines().forEach(l => { if (l.b != null) l.b = mp(l.b); });
    W.beats = nb; W.chords = out; W.down = Math.floor(W.down / 2) % W.bpb; W.bpm /= 2;
  });
  if (a === 'dl') retime(() => { W.down = (W.down - 1 + W.bpb) % W.bpb; });
  if (a === 'dr') retime(() => { W.down = (W.down + 1) % W.bpb; });
});
$('#tools').addEventListener('change', e => {
  if (!W) return;
  if (e.target.id === 'tbpb') retime(() => { W.bpb = +e.target.value; W.down = W.down % W.bpb; });
  if (e.target.id === 'tkey') { const [p, m] = e.target.value.split('|'); retime(() => { W.keys[0].pc = +p; W.keys[0].mode = m === 'min' ? 'min' : 'maj'; normKeys(); }); }
});

/* ---------- paroles ---------- */
const LY = { mode: 'text', ptr: 0 };
const SECRE = /^\s*(?:[\[(]\s*(?:intro|couplet|verse|refrain|chorus|pr[ée][- ]?refrain|pre[- ]?chorus|pont|bridge|fin|outro|tag|instrumental)\b[^\])]*[\])]|(?:intro|couplet|verse|refrain|chorus|pr[ée][- ]?refrain|pre[- ]?chorus|pont|bridge|fin|outro|tag|instrumental)\s*\d*\s*(?:x\s*\d+)?\s*:?)\s*$/i;
function secLabel(s) { s = s.toLowerCase(); if (/^\W*intro/.test(s)) return 'Intro'; if (/pr[ée][- ]?refrain|pre[- ]?chorus/.test(s)) return 'Pré-refrain'; if (/couplet|verse/.test(s)) return 'Couplet'; if (/refrain|chorus|tag/.test(s)) return 'Refrain'; if (/pont|bridge/.test(s)) return 'Pont'; if (/instrumental/.test(s)) return 'Instrumental'; return 'Fin'; }
const lyrLines = () => (W && W.lyrics && Array.isArray(W.lyrics.lines)) ? W.lyrics.lines : [];
const isSung = l => l && l.t && !SECRE.test(l.t);
function setLyricsText(txt) {
  const old = lyrLines(), keep = {};
  old.forEach(l => { if (isSung(l) && l.b != null) (keep[l.t] = keep[l.t] || []).push([l.b, l.a]); });
  const rows = txt.replace(/\r/g, '').split('\n').map(s => s.trim()).slice(0, 400);
  const lines = []; rows.forEach(t => { if (!t) { if (lines.length && lines[lines.length - 1].t) lines.push({ t: '', b: null }); return; } const arr = keep[t]; const kv = arr && arr.length ? arr.shift() : null; const ln = { t: t.slice(0, 160), b: kv ? kv[0] : null }; if (kv && kv[1]) ln.a = 1; lines.push(ln); });
  while (lines.length && !lines[lines.length - 1].t) lines.pop();
  W.lyrics = { lines }; LY.ptr = 0; markDirty();
}
function lineAt(k) { const L = lyrLines(); let cur = -1; for (let i = 0; i < L.length; i++) if (isSung(L[i]) && L[i].b != null && L[i].b <= k && (cur < 0 || L[i].b >= L[cur].b)) cur = i; return cur; }
function nextSynced(i) { const L = lyrLines(); let best = -1; for (let q = 0; q < L.length; q++) if (isSung(L[q]) && L[q].b != null && (i < 0 || L[q].b > L[i].b) && (best < 0 || L[q].b < L[best].b)) best = q; return best; }
function showLyricNow(k) {
  const box = $('#nlyr'), L = lyrLines();
  if (!L.some(l => isSung(l) && l.b != null)) { box.hidden = true; return; }
  const i = lineAt(k), n = nextSynced(i);
  if (i === NOW.li && n === NOW.ln) return; NOW.li = i; NOW.ln = n;
  box.hidden = false;
  $('#nly1').textContent = i >= 0 ? L[i].t : '…';
  $('#nly2').textContent = n >= 0 ? L[n].t : '';
  if (!$('#lyr').hidden && LY.mode === 'sync') $$('#lylist li[data-i]').forEach(li => li.classList.toggle('on', +li.dataset.i === i));
}
function renderLyrPanel() {
  if (!W) return;
  $$('#lymode button').forEach(b => b.classList.toggle('on', b.dataset.m === LY.mode));
  $('#lytext').hidden = LY.mode !== 'text'; $('#lysync').hidden = LY.mode !== 'sync';
  if (LY.mode === 'text') { $('#lyta').value = lyrLines().map(l => l.t).join('\n'); return; }
  const L = lyrLines();
  if (!L.length) { $('#lylist').innerHTML = '<li class="hd">Ajoute d\'abord le texte dans l\'onglet « Texte ».</li>'; return; }
  $('#lylist').innerHTML = L.map((l, i) => !l.t ? '' : SECRE.test(l.t) ? `<li class="hd">${esc(l.t)}</li>` : `<li data-i="${i}" class="${i === LY.ptr ? 'ptr' : ''}"><span class="lt">${l.b != null ? 'Mesure ' + (barOf(l.b) || 1) + (l.a ? ' · auto' : '') : 'à caler'}</span><span class="tx">${esc(l.t)}</span></li>`).join('');
  const p = $(`#lylist li[data-i="${LY.ptr}"]`); if (p) p.scrollIntoView({ block: 'nearest' });
}
function openLyr(open) { $('#lyr').hidden = !open; if (open) { if (!lyrLines().length) LY.mode = 'text'; renderLyrPanel(); $('#lyr').scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' }); } }
$('#blyr').addEventListener('click', () => openLyr($('#lyr').hidden));
$('#lyx').addEventListener('click', () => openLyr(false));
$('#lymode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; if (LY.mode === 'text' && b.dataset.m === 'sync' && $('#lyta').value.trim() !== lyrLines().map(l => l.t).join('\n').trim()) setLyricsText($('#lyta').value); LY.mode = b.dataset.m; renderLyrPanel(); });
$('#lysave').addEventListener('click', () => { if (!W) return; pushUndo(); setLyricsText($('#lyta').value); NOW.li = -2; renderGrid(); toast('Texte validé : touche « Caler automatiquement » pour placer les lignes sur la musique.', 4000); LY.mode = 'sync'; renderLyrPanel(); });
function lyrTap() {
  if (!W) return; const L = lyrLines();
  let i = LY.ptr; while (i < L.length && !isSung(L[i])) i++;
  if (i >= L.length) { toast('Toutes les lignes sont calées.', 2000); return; }
  if (audio.paused) { toast('Lance la lecture, puis touche « Ligne suivante » quand la ligne commence.', 3000); return; }
  L[i].b = nearestBeat(Math.max(0, (audio.currentTime || 0) - 0.12)); delete L[i].a;
  let n = i + 1; while (n < L.length && !isSung(L[n])) n++;
  LY.ptr = n; markDirty(); NOW.li = -2; renderLyrPanel(); renderGrid();
}
$('#lytap').addEventListener('click', lyrTap);
// synchro automatique : repère la voix (centre du mix, vibrato) puis place les lignes
function voiceRun(L2, R2, sr, prog) {
  return new Promise((res, rej) => {
    let w, done = false;
    const fallback = () => setTimeout(() => { try { res(window.KadansVoice(L2, R2, sr, prog)); } catch (e) { rej(e); } }, 30);
    try { w = new Worker(WORKERJS); } catch (e) { fallback(); return; }
    w.onmessage = e => { const m = e.data || {}; if (m.type === 'progress') prog(m.p); else if (m.type === 'done') { done = true; w.terminate(); res(m.res); } else if (m.type === 'error') { done = true; w.terminate(); rej(new Error(m.message)); } };
    w.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); if (done) return; done = true; try { w.terminate(); } catch (er) {} fallback(); };
    const a = new Float32Array(L2), b = R2 ? new Float32Array(R2) : null;
    w.postMessage({ type: 'voice', L: a, R: b, sr }, b ? [a.buffer, b.buffer] : [a.buffer]);
  });
}
async function voiceOf(S) {
  if (S.voice) return S.voice;
  const buf = await ac().decodeAudioData((await S.file.arrayBuffer()).slice(0));
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, ch = Math.min(2, buf.numberOfChannels), sr = 11025;
  let Lc, Rc;
  try { const off = new OAC(ch, Math.max(1, Math.ceil(buf.duration * sr)), sr), src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start(); const r = await off.startRendering(); Lc = r.getChannelData(0); Rc = ch > 1 ? r.getChannelData(1) : null; }
  catch (e) { throw { u: "Impossible de lire l'audio pour repérer la voix." }; }
  S.voice = await voiceRun(Lc, Rc, sr, p => { $('#loadmsg').textContent = 'Repérage de la voix… ' + Math.round(p * 100) + ' %'; });
  return S.voice;
}
const sylOf = t => Math.max(1, (t.toLowerCase().match(/[aeiouyàâäéèêëîïôöùûüœæ]+/g) || []).length);
let AUTOSYNC = false;
$('#lyauto').addEventListener('click', async () => {
  if (!W || AUTOSYNC) return;
  const L = lyrLines(), idx = []; L.forEach((l, i) => { if (isSung(l)) idx.push(i); });
  if (!idx.length) { toast("Ajoute d'abord le texte dans l'onglet « Texte ».", 3000); return; }
  if (!W.file) { toast("L'audio de ce chant n'est pas encore chargé.", 3000); return; }
  AUTOSYNC = true; audio.pause(); showLoading('Repérage de la voix…');
  try {
    const v = await voiceOf(W);
    const lines = idx.map((i, k) => { const l = L[i], nx = L[i + 1]; return { syl: sylOf(l.t), brk: !nx || !nx.t || SECRE.test(nx.t), at: (l.b != null && !l.a) ? bt(l.b) : null }; });
    const path = window.KadansAlign(v.cands, lines, { dur: W.dur || audio.duration || 0, act: v.act, fps: v.fps });
    if (!path || path.every(x => x == null)) { toast("Je n'ai pas réussi à repérer la voix sur ce chant : cale les lignes à la main.", 5000); return; }
    pushUndo();
    let n = 0; idx.forEach((i, k) => { const l = L[i]; if (lines[k].at != null || path[k] == null) return; l.b = nearestBeat(path[k] + 0.1); l.a = 1; n++; });
    LY.ptr = 0; markDirty(); NOW.li = -2; renderLyrPanel(); renderGrid();
    toast(`${n} ligne${n > 1 ? 's' : ''} calée${n > 1 ? 's' : ''} automatiquement : écoute pour vérifier, et corrige une ligne en la touchant puis « Ligne suivante ».`, 6000);
  } catch (e) { toast(e && e.u ? e.u : 'Le repérage de la voix a échoué.', 4000); }
  finally { AUTOSYNC = false; hideLoading(); }
});
// dictée : lire les paroles à voix haute pour les écrire
// API Web Speech du navigateur (Chrome, Edge, Safari), avec la même interface que l'ancienne dictée
function makeDictation() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const LANG = { fr: 'fr-FR', en: 'en-US', es: 'es-ES', pt: 'pt-BR', de: 'de-DE', it: 'it-IT' };
  let rec = null, want = false, onFinal = () => {}, onState = () => {};
  return {
    onFinal(f) { onFinal = f; }, onState(f) { onState = f; },
    start() {
      return new Promise((res, rej) => {
        let started = false;
        rec = new SR();
        rec.lang = (W && W.ia && LANG[W.ia.langue]) || 'fr-FR';
        rec.continuous = true; rec.interimResults = false;
        rec.onstart = () => { if (!started) { started = true; onState({ state: 'listening' }); res(); } };
        rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onFinal({ text: e.results[i][0].transcript }); };
        rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') { want = false; if (!started) rej({ code: 'not_granted' }); } };
        // le navigateur coupe l'écoute après un silence : on relance tant que la personne n'a pas arrêté
        rec.onend = () => { if (want) { try { rec.start(); return; } catch (er) {} } want = false; onState({ state: 'idle' }); };
        want = true;
        try { rec.start(); } catch (e) { want = false; rej(e); }
      });
    },
    stop() { want = false; try { if (rec) rec.stop(); } catch (e) {} return Promise.resolve(); }
  };
}
let DICT = makeDictation(), DICTON = false;
(() => { if (!DICT) return; $('#lydict').hidden = false;
  DICT.onFinal(({ text }) => { const ta = $('#lyta'), t = String(text || '').trim(); if (!t) return; ta.value = ta.value.replace(/[ \t]*$/, '') + (ta.value && !/\n$/.test(ta.value) ? '\n' : '') + t + '\n'; ta.scrollTop = ta.scrollHeight; });
  DICT.onState(({ state }) => { DICTON = state === 'listening'; $('#lydict').textContent = DICTON ? 'Arrêter la dictée' : 'Dicter au micro'; $('#lydict').classList.toggle('pri', DICTON); });
})();
$('#lydict').addEventListener('click', () => {
  if (!DICT) return;
  if (DICTON) { DICT.stop().catch(() => {}); return; }
  DICT.start().catch(err => { const c = err && (err.code || err.message || ''); if (/not_granted/.test(c)) { $('#lydict').hidden = true; toast("Micro refusé : tu peux toujours coller ou taper le texte.", 4000); } });
  toast('Lis une ligne, fais une petite pause : chaque phrase devient une ligne. Laisse une ligne vide entre les strophes.', 5000);
});
$('#lylist').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (!li) return; LY.ptr = +li.dataset.i; const l = lyrLines()[LY.ptr]; if (l.b != null) seek(bt(l.b)); renderLyrPanel(); });
$('#lyclear').addEventListener('click', async () => { if (!W || !(await askConfirm('Effacer le calage de toutes les lignes ? Le texte est conservé.', 'Effacer'))) return; pushUndo(); lyrLines().forEach(l => { l.b = null; }); LY.ptr = 0; markDirty(); NOW.li = -2; renderLyrPanel(); renderGrid(); });
function wordsSim(a, b) { const A = new Set(a.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)), B = new Set(b.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)); let n = 0; A.forEach(w => { if (B.has(w)) n++; }); return n / (Math.max(A.size, B.size) || 1); }
$('#lystruct').addEventListener('click', () => {
  if (!W) return;
  const stanzas = []; let cur = null, label = null;
  lyrLines().forEach(l => { if (!l.t) { cur = null; return; } if (SECRE.test(l.t)) { label = secLabel(l.t); cur = null; return; } if (!cur) { cur = { label, lines: [] }; label = null; stanzas.push(cur); } cur.lines.push(l); });
  const syn = stanzas.filter(s => s.lines.some(l => l.b != null));
  if (!syn.length) { toast("Cale d'abord au moins la première ligne de chaque strophe.", 3500); return; }
  const txt = s => s.lines.map(l => l.t).join(' ');
  let refrains = 0; const secs = [];
  syn.forEach((s, i) => {
    const first = s.lines.filter(l => l.b != null).sort((p, q) => p.b - q.b)[0];
    let name = s.label || (syn.some((o, k2) => k2 !== i && wordsSim(txt(o), txt(s)) > 0.6) ? 'Refrain' : 'Couplet');
    if (!s.label && name === 'Couplet' && refrains >= 2) name = 'Pont';
    if (name === 'Refrain') refrains++;
    secs.push({ b: barStart(first.b), name });
  });
  secs.sort((p, q) => p.b - q.b);
  if (secs[0].b >= W.bpb * 2) secs.unshift({ b: 0, name: 'Intro' }); else secs[0].b = 0;
  const lastLine = Math.max.apply(null, lyrLines().filter(l => l.b != null).map(l => l.b)), end = W.beats.length - 1;
  if (end - lastLine > W.bpb * 8) secs.push({ b: barStart(lastLine) + W.bpb * 2, name: 'Fin' });
  pushUndo(); W.sections = secs.filter((s, i, a) => i === 0 || s.b > a[i - 1].b);
  markDirty(); renderGrid(); TL.need = true; toast(`${W.sections.length} sections créées à partir des paroles`, 2500);
});
$('#lycopy').addEventListener('click', () => {
  if (!W) return;
  const L = lyrLines().filter(l => l.t), out = [], synced = L.filter(l => isSung(l) && l.b != null).sort((p, q) => p.b - q.b);
  const chordsIn = (a, z) => W.chords.filter(c => c.q !== 'N' && c.e > a && c.b < z).map(c => clab(c));
  out.push(W.title + (W.artist ? ' – ' + W.artist : ''), (W.keys.length > 1 ? 'Tonalités : ' + W.keys.map(keyShort).join(' → ') : 'Tonalité : ' + keyLabel(W.key)) + ' · ' + Math.round(W.bpm) + ' BPM', '');
  L.forEach(l => {
    if (SECRE.test(l.t)) { out.push('', l.t); return; }
    if (l.b == null) { out.push(l.t); return; }
    const ix = synced.indexOf(l), z = ix >= 0 && synced[ix + 1] ? synced[ix + 1].b : l.b + W.bpb * 2;
    const cs = chordsIn(l.b, z).filter((c, i, a) => i === 0 || c !== a[i - 1]);
    out.push((cs.length ? '[' + cs.join('] [') + '] ' : '') + l.t);
  });
  const txt = out.join('\n');
  try { navigator.clipboard.writeText(txt).then(() => toast('Fiche copiée : colle-la dans un message ou un document.', 3000), () => toast('Copie impossible ici.')); } catch (e) { toast('Copie impossible ici.'); }
});

/* ---------- sections et vue grille ---------- */
function secRanges() {
  const end = W.beats.length - 1, ss = (W.sections && W.sections.length) ? W.sections : [{ b: 0, name: 'Chant' }];
  return ss.map((s, i) => ({ i, name: s.name, a: s.b, z: i + 1 < ss.length ? ss[i + 1].b : end }));
}
function barsIn(a, z) {
  const out = []; let k = a;
  if (k < W.down) { out.push({ no: 0, a: 0, z: Math.min(W.down, z) }); k = W.down; }
  for (; k < z; k += W.bpb) out.push({ no: barOf(k), a: k, z: Math.min(k + W.bpb, z) });
  return out.filter(b => b.z > b.a);
}
const GRID = { cells: {} };
function renderGrid() {
  const box = $('#gridv'); if (!W || PF.view !== 'grid') { box.hidden = true; return; }
  box.hidden = false; GRID.cells = {};
  const rs0 = secRanges(), tot = {}, seen = {}; rs0.forEach(s => { tot[s.name] = (tot[s.name] || 0) + 1; });
  box.innerHTML = rs0.map(s => {
    seen[s.name] = (seen[s.name] || 0) + 1; const disp = s.name + (s.name === 'Couplet' && tot[s.name] > 1 ? ' ' + seen[s.name] : '');
    const bars = barsIn(s.a, s.z);
    const cells = bars.map(bar => {
      const parts = [];
      for (const c of W.chords) { const o = Math.min(c.e, bar.z) - Math.max(c.b, bar.a); if (o > 0) parts.push([c, o]); }
      const mod = W.keys.find(k => k.b > 0 && k.b >= bar.a && k.b < bar.z);
      const lys = lyrLines().filter(l => isSung(l) && l.b != null && l.b >= bar.a && l.b < bar.z).map(l => l.t);
      return `<button type="button" class="gbar" data-bar="${bar.no}" data-a="${bar.a}"><span class="gn">${bar.no || 'Intro'}</span><span class="gch">${parts.map(([c, o]) => { const p = cparts(c); return c.q === 'N' ? `<i class="nc" style="--w:${o}">—</i>` : `<i style="--w:${o};--c:${ccol(c)}">${esc(p[0])}${p[1] ? `<small>${esc(p[1])}</small>` : ''}</i>`; }).join('')}</span>${mod ? `<em>→ ${esc(keyShort(mod))}</em>` : ''}${lys.length ? `<span class="gly">${esc(lys.join(' / '))}</span>` : ''}</button>`;
    }).join('');
    const nA = bars.length ? (bars[0].no || 1) : 1, nZ = bars.length ? bars[bars.length - 1].no : 1;
    return `<section class="gsec"><div class="gsh"><button type="button" class="gname" data-sec="${s.i}" title="Renommer la section">${esc(disp)} ▾</button><span class="mute sm sp">Mesures ${nA}–${nZ}</span><button type="button" class="btn sm" data-gplay="${s.i}">Jouer d'ici</button><button type="button" class="btn sm" data-gloop="${s.i}">Boucler</button></div><div class="gbars">${cells}</div></section>`;
  }).join('');
  $$('#gridv .gbar').forEach(el => { GRID.cells[el.dataset.bar] = el; });
  markGridBar(true);
}
function markGridBar(force) {
  if (PF.view !== 'grid' || !W) return;
  const no = barOf(bIdx(audio.currentTime || 0));
  if (!force && GRID.cur === no) return;
  if (GRID.cur != null && GRID.cells[GRID.cur]) GRID.cells[GRID.cur].classList.remove('on');
  GRID.cur = no; const el = GRID.cells[no];
  if (el) { el.classList.add('on'); if (!audio.paused) el.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' }); }
}
function setView(v) {
  PF.view = v; savePF();
  $$('#tview button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('.tlw').hidden = v !== 'tl'; $('.tlh').hidden = v !== 'tl';
  renderGrid(); if (v === 'tl') requestAnimationFrame(() => { sizeTL(); TL.need = true; });
}
$('#tview').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); });
function loopBeats(a, z) { LOOP.a = bt(a); LOOP.b = bt(z); LOOP.on = true; $('#tloop').checked = true; TL.need = true; seek(LOOP.a); }
$('#gridv').addEventListener('click', e => {
  if (!W) return;
  const t = e.target.closest('button'); if (!t) return;
  const rs = secRanges();
  if (t.dataset.gplay != null) { const s = rs[+t.dataset.gplay]; seek(bt(s.a)); if (audio.paused) togglePlay(); return; }
  if (t.dataset.gloop != null) { const s = rs[+t.dataset.gloop]; loopBeats(s.a, s.z); toast(`Boucle sur « ${s.name} »`, 1800); return; }
  if (t.dataset.sec != null) {
    const i = +t.dataset.sec, sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Nom de la section');
    sel.innerHTML = SECNAMES.map(n => `<option${n === rs[i].name ? ' selected' : ''}>${n}</option>`).join('') + (W.sections.length && i > 0 ? '<option value="__del">Supprimer cette section</option>' : '');
    t.replaceWith(sel); sel.focus();
    sel.addEventListener('change', () => {
      pushUndo();
      if (!W.sections.length) W.sections = [{ b: 0, name: sel.value }];
      else if (sel.value === '__del') W.sections.splice(i, 1);
      else W.sections[i].name = sel.value;
      markDirty(); renderGrid(); TL.need = true;
    });
    sel.addEventListener('blur', () => setTimeout(() => { if (sel.isConnected) renderGrid(); }, 150));
    return;
  }
  if (t.dataset.a != null) {
    const a = +t.dataset.a; seek(bt(a));
    const ci = cAtBeat(a); if (ci >= 0) { TL.sel = ci; renderEditor(); if (audio.paused) hearChord(W.chords[ci]); }
  }
});
function addSection(b0, name) {
  pushUndo();
  if (!W.sections.length) W.sections = [{ b: 0, name: 'Intro' }];
  const ex = W.sections.find(s => s.b === b0);
  if (ex) ex.name = name; else W.sections.push({ b: b0, name });
  W.sections.sort((a, b) => a.b - b.b); W.sections[0].b = 0;
  markDirty(); renderGrid(); TL.need = true; toast(`Section « ${name} » à partir de la mesure ${barOf(b0) || 1}`, 2000);
}

function updateDoubt() {
  const b = $('#bdoubt'); if (!W) return;
  const n = W.chords.filter(isDoubt).length;
  b.hidden = !n; b.textContent = `Accord à vérifier suivant (${n})`;
}
$('#bdoubt').addEventListener('click', () => {
  if (!W) return;
  const k = bIdx(audio.currentTime || 0), list = W.chords.map((c, i) => [c, i]).filter(([c]) => isDoubt(c));
  if (!list.length) return;
  const nx = list.find(([c, i]) => c.b > k && i !== TL.sel) || list[0];
  audio.pause(); TL.sel = nx[1]; renderEditor(); seek(bt(nx[0].b)); hearChord(nx[0]); TL.need = true;
});
function refreshAll() { if (!W) return; NOW.li = -2; autoLevel(W); updateDoubt(); renderGrid(); NOW.ci = -2; NOW.bi = -1; IV.prev = null; renderHead(); renderTools(); renderEditor(); updateNow(true); TL.need = true; }
function renderStudio() {
  $('#sempty').hidden = !!W; $('#sbody').hidden = !W;
  if (!W) return;
  syncControls(); refreshAll(); renderIA();
  requestAnimationFrame(() => { sizeTL(); draw(); });
}

/* ---------- contrôles ---------- */
function syncControls() {
  $('#tspeed').value = String(PF.speed); $('#tmet').checked = PF.met; $('#tsyn').checked = PF.syn; $('#tsimp').checked = PF.simp; $('#tvol').value = PF.vol; $('#tloop').checked = LOOP.on;
  $$('#tnota button').forEach(b => b.classList.toggle('on', b.dataset.n === PF.nota));
  $$('#tview button').forEach(b => b.classList.toggle('on', b.dataset.v === PF.view));
  $('.tlw').hidden = PF.view !== 'tl'; $('.tlh').hidden = PF.view !== 'tl';
  $('#ttv').textContent = 'Transpo ' + (TR > 0 ? '+' : '') + TR;
  audio.playbackRate = PF.speed; audio.volume = PF.vol;
}
$('#tplay').addEventListener('click', togglePlay);
$('#tprev').addEventListener('click', () => gotoBar(-1));
$('#tnext').addEventListener('click', () => gotoBar(1));
$('#tspeed').addEventListener('change', e => { PF.speed = +e.target.value; audio.playbackRate = PF.speed; SCH.last = W ? bIdx(audio.currentTime) : -1; savePF(); });
$('#tmet').addEventListener('change', e => { PF.met = e.target.checked; if (PF.met) ac(); savePF(); });
$('#tsyn').addEventListener('change', e => { PF.syn = e.target.checked; if (PF.syn) ac(); savePF(); });
$('#tsimp').addEventListener('change', e => { PF.simp = e.target.checked; savePF(); refreshAll(); });
$('#tvol').addEventListener('input', e => { PF.vol = +e.target.value; audio.volume = PF.vol; savePF(); });
$('#tloop').addEventListener('change', e => { if (!W) return; if (e.target.checked && !(LOOP.b > LOOP.a)) { const k = bIdx(audio.currentTime || 0); loopBar(k, k); } else { LOOP.on = e.target.checked; TL.need = true; } });
$('#tloopbar').addEventListener('click', () => { if (!W) return; const k = bIdx(audio.currentTime || 0); loopBar(k, k); });
$('#tnota').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; PF.nota = b.dataset.n; savePF(); syncControls(); refreshAll(); });
$('#ttm').addEventListener('click', () => { TR = Math.max(-6, TR - 1); syncControls(); refreshAll(); applyAudioShift(); });
$('#ttp').addEventListener('click', () => { TR = Math.min(6, TR + 1); syncControls(); refreshAll(); applyAudioShift(); if (TR === 1 && !$('#taudio').checked) toast("La transposition change l'affichage, le piano et les accords joués. Coche « Audio aussi » pour transposer l'enregistrement.", 5000); });
$('#taudio').addEventListener('change', () => applyAudioShift());
function encodeWav(x, sr) {
  const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), true);
  return new Blob([b], { type: 'audio/wav' });
}
function setAudioSrc(url) {
  if (audio.src === url) return;
  const t = audio.currentTime || 0, playing = !audio.paused;
  audio.src = url; audio.playbackRate = PF.speed; audio.volume = PF.vol;
  audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = t; } catch (e) {} SCH.last = bIdx(t) - 1; if (playing) audio.play().catch(() => {}); }, { once: true });
}
function runPitch(x, semis, prog) {
  return new Promise((res, rej) => {
    let w, done = false;
    const fallback = () => setTimeout(() => { try { res(window.KadansPitch(x, semis, prog)); } catch (e) { rej(e); } }, 30);
    try { w = new Worker(WORKERJS); } catch (e) { fallback(); return; }
    w.onmessage = e => { const m = e.data || {}; if (m.type === 'progress') prog(m.p); else if (m.type === 'done') { done = true; w.terminate(); res(m.chs[0]); } else if (m.type === 'error') { done = true; w.terminate(); rej(new Error(m.message)); } };
    w.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); if (done) return; done = true; try { w.terminate(); } catch (er) {} fallback(); };
    const copy = new Float32Array(x); w.postMessage({ type: 'pitch', chs: [copy], semis }, [copy.buffer]);
  });
}
let SHIFTING = false;
async function applyAudioShift() {
  if (!W) return;
  const want = $('#taudio').checked && TR !== 0;
  if (want && W.track !== 'original') { W.track = 'original'; renderIA(); toast("La transposition de l'audio ne marche que sur la piste originale : retour à l'original.", 3500); }
  if (!want) { setAudioSrc(trackUrl()); return; }
  W.shift = W.shift || {};
  if (W.shift[TR]) { setAudioSrc(W.shift[TR]); return; }
  if (SHIFTING) return;
  SHIFTING = true; const semis = TR;
  showLoading("Transposition de l'audio…");
  try {
    if (!W.pcm) {
      const buf = await ac().decodeAudioData((await W.file.arrayBuffer()).slice(0));
      const n = buf.length, m = new Float32Array(n), c = buf.numberOfChannels;
      for (let ch = 0; ch < c; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) m[i] += d[i] / c; }
      W.pcm = { x: m, sr: buf.sampleRate };
    }
    const y = await runPitch(W.pcm.x, semis, p => { $('#loadmsg').textContent = "Transposition de l'audio… " + Math.round(p * 100) + ' %'; });
    W.shift[semis] = URL.createObjectURL(encodeWav(y, W.pcm.sr));
    if (TR === semis && $('#taudio').checked) setAudioSrc(W.shift[semis]);
    toast(`Audio transposé de ${semis > 0 ? '+' : ''}${semis} demi-ton${Math.abs(semis) > 1 ? 's' : ''}`, 2500);
  } catch (e) { toast("La transposition de l'audio a échoué."); $('#taudio').checked = false; }
  finally { SHIFTING = false; hideLoading(); if (W && TR !== semis) applyAudioShift(); }
}
$('#tzo').addEventListener('click', () => zoom(1 / 1.25));
$('#tzi').addEventListener('click', () => zoom(1.25));
$('#itab').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; PF.inst = b.dataset.i; IV.keys = null; IV.prev = null; savePF(); renderInst(); });
$('#ioct').addEventListener('change', e => { PF.oct = e.target.checked; savePF(); renderInst(); });
$('#binfo').addEventListener('click', () => openInfos(false));
function setMore(open) { $('#tpmore').classList.toggle('open', open); $('.transport').classList.toggle('raise', open); $('#bmore').setAttribute('aria-expanded', String(open)); syncScrim(); }
function syncScrim() { $('#scrim').hidden = !(isPhone() && ($('#tpmore').classList.contains('open') || !$('#ed').hidden)); }
$('#scrim').addEventListener('click', () => { setMore(false); if (TL.sel >= 0) { TL.sel = -1; renderEditor(); TL.need = true; } });
$('#bmore').addEventListener('click', () => setMore(!$('#tpmore').classList.contains('open')));
$('#bmorex').addEventListener('click', () => setMore(false));
function onDeviceChange() { if (applyDevice()) { setMore(false); IV.keys = null; IV.prev = null; if (W) { renderInst(); requestAnimationFrame(() => { sizeTL(); TL.need = true; }); } } }
MQ_PHONE.addEventListener('change', onDeviceChange);
MQ_TOUCH.addEventListener('change', onDeviceChange);
$('#bsave').addEventListener('click', () => doSave());
$('#bverif').addEventListener('click', async () => {
  if (!W || !canWrite()) return;
  if (!W.ok && !(await askConfirm("Tu confirmes que toute la grille est juste (accords, mesures, tonalité) ? Les chants vérifiés servent à améliorer la détection pour tout le monde.", 'Oui, elle est juste'))) return;
  W.ok = !W.ok; if (W.ok) W.chords.forEach(c => { c.cf = 1; }); W.okBy = W.ok ? K.uid : null; W.okAt = W.ok ? Date.now() : 0; markDirty();
  if (W.id || W.named) doSave(); else toast('Grille marquée vérifiée : enregistre le chant pour la partager.');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) { closeSheet(); return; }
  if (e.key === 'Escape' && $('#tpmore').classList.contains('open')) { setMore(false); return; }
  if ($('#v-studio').hidden || !W || !$('#sheet').hidden) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (['input', 'textarea', 'select'].includes(tag)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.key === 'Enter' && !$('#lyr').hidden && LY.mode === 'sync' && tag !== 'button') { e.preventDefault(); lyrTap(); return; }
  if (e.key === ' ' && tag !== 'button') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); gotoBar(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); gotoBar(1); }
  else if (e.key.toLowerCase() === 'l') { $('#tloop').click(); }
  else if (e.key === 'Escape') { TL.sel = -1; renderEditor(); TL.need = true; }
});

/* ---------- infos, enregistrement, suppression ---------- */
function openInfos(saveAfter) {
  if (!W) return;
  const s = $('#sheet'), canDel = W.id && canWrite();
  s.innerHTML = `<form id="fi" role="dialog" aria-modal="true" aria-labelledby="fih"><h2 id="fih">${saveAfter ? 'Enregistrer dans la bibliothèque' : 'Infos du chant'}</h2>
    <label class="lab" for="fit">Titre</label><input type="text" id="fit" maxlength="90" value="${esc(W.title)}">
    <label class="lab" for="fia">Artiste ou chorale</label><input type="text" id="fia" maxlength="90" value="${esc(W.artist)}">
    <div class="row2"><div><label class="lab" for="fis">Style</label><select id="fis">${STYLES.map(x => `<option${x === W.style ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
    <div><label class="lab" for="fil">Niveau</label><select id="fil"><option value="auto"${W.levelSrc !== 'manual' ? ' selected' : ''}>Automatique (${esc((levelOf(W) || { level: W.level }).level)})</option>${LEVELS.map(x => `<option${W.levelSrc === 'manual' && x === W.level ? ' selected' : ''}>${x}</option>`).join('')}</select></div></div>
    <p class="mute sm" id="fie" style="margin-top:12px">${saveAfter ? "L'audio et la grille seront visibles par toutes les personnes qui ont accès à LéviLab." : ''}</p>
    <div class="acts">${canDel ? '<button type="button" class="btn" data-del style="margin-right:auto">Supprimer le chant</button>' : ''}<button type="button" class="btn" data-x>Annuler</button><button class="btn pri">${saveAfter ? 'Enregistrer' : 'Valider'}</button></div></form>`;
  s.hidden = false;
  $('#fit').focus();
  s.querySelector('[data-x]').addEventListener('click', closeSheet);
  const del = s.querySelector('[data-del]');
  if (del) del.addEventListener('click', () => { if (!del.dataset.c) { del.dataset.c = '1'; del.textContent = 'Confirmer : supprimer pour tout le monde'; del.classList.add('red'); return; } closeSheet(); doDelete(); });
  $('#fi').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('#fit').value.trim();
    if (!title) { $('#fie').textContent = 'Donne un titre au chant.'; $('#fie').style.color = 'var(--d1)'; $('#fit').focus(); return; }
    const lv = $('#fil').value, src = lv === 'auto' ? 'auto' : 'manual';
    const nv = { title, artist: $('#fia').value.trim(), style: $('#fis').value, level: lv === 'auto' ? ((levelOf(W) || { level: W.level }).level) : lv, levelSrc: src };
    if (['title', 'artist', 'style', 'level', 'levelSrc'].some(k => nv[k] !== (W[k] || (k === 'levelSrc' ? 'auto' : W[k])))) { Object.assign(W, nv); markDirty(); }
    W.named = true; closeSheet(); renderHead();
    if (saveAfter) doSave();
  });
}
function needAccount() {
  if (!CLOUD) return "LéviLab n'est pas encore relié à sa base (config.js à remplir) : impossible d'enregistrer pour l'instant.";
  if (!K.uid) return 'Connecte-toi (onglet Bibliothèque) pour enregistrer dans la bibliothèque.';
  if (!K.on) return "Ton compte n'est pas encore membre de LéviLab : demande à l'administrateur de t'ajouter.";
  return '';
}
let SAVING = false;
async function doSave() {
  if (!W || SAVING) return;
  if (!canWrite()) { toast(K.on ? "Ce chant a été ajouté par quelqu'un d'autre : tu peux le travailler, pas l'enregistrer." : needAccount(), 5000); return; }
  const na = needAccount(); if (na) { toast(na, 5000); return; }
  if (!W.id && !W.named) { openInfos(true); return; }
  SAVING = true; $('#bsave').disabled = true; $('#bsave').textContent = 'Enregistrement…';
  const S = W;
  try {
    const r = await persistSong(S, showLoading);
    toast('Chant enregistré dans la bibliothèque');
    if (r.fresh && LV.modalReady) startIA(S, true);
    fetchLib(true);
  }
  catch (e) { toast(e && e.u ? e.u : "L'enregistrement a échoué, réessaie.", 6000); }
  finally { SAVING = false; hideLoading(); renderHead(); renderIA(); }
}
const extOf = (name, mime) => { const m = /\.([a-z0-9]{2,5})$/i.exec(name || ''); if (m) return m[1].toLowerCase(); return ({ 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/aac': 'aac' })[mime] || 'mp3'; };
// enregistre un chant dans la bibliothèque : audio dans le stockage, grille dans la base
async function persistSong(S, say) {
  if (!K.on) throw { u: needAccount() };
  const fresh = !S.id, owner = S.uid || K.uid;
  // l'identifiant est fixé avant l'envoi de l'audio : si l'enregistrement échoue, un nouvel essai réutilise le même dossier
  const sid = S.id || S.pendingId || (S.pendingId = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), now = Date.now();
  if (!S.audioPath) {
    if (!S.file) throw { u: 'Audio introuvable : réimporte le fichier.' };
    if (S.file.size > 50 * 1024 * 1024) throw { u: 'Fichier trop lourd (50 Mo maximum). Convertis-le en MP3 puis réimporte-le.' };
    say("Envoi de l'audio…");
    const path = `${owner}/${sid}/original.${extOf(S.file.name, S.mime)}`;
    await LV.upload(path, S.file, S.mime || 'audio/mpeg');
    S.audioPath = path;
  }
  say('Enregistrement du chant…');
  const detail = {
    v: 1, title: S.title.slice(0, 90), artist: (S.artist || '').slice(0, 90), style: S.style, level: S.level, levelSrc: S.levelSrc === 'manual' ? 'manual' : 'auto',
    key: { pc: S.keys[0].pc, mode: S.keys[0].mode }, keys: S.keys.map(k => ({ b: k.b, pc: k.pc, mode: k.mode })), bpm: Math.round(S.bpm * 10) / 10, bpb: S.bpb, down: S.down,
    beats: S.beats.map(t => Math.round(t * 1000) / 1000),
    chords: S.chords.map(c => { const o = { b: c.b, e: c.e, r: c.r, q: c.q }; if (c.bs != null) o.s = c.bs; if (c.cf != null && c.cf < 1) o.c = c.cf; if (Array.isArray(c.alt) && c.cf != null && c.cf < 1) o.a = c.alt; return o; }),
    sections: (S.sections || []).map(s => ({ b: s.b, name: s.name })),
    lyrics: S.lyrics && Array.isArray(S.lyrics.lines) ? { lines: S.lyrics.lines.map(l => { const o = { t: l.t, b: l.b == null ? null : l.b }; if (l.a && l.b != null) o.a = 1; return o; }) } : null,
    mime: S.mime || 'audio/mpeg', dur: Math.round((S.dur || 0) * 100) / 100, tuning: S.tuning || 0,
    created: S.created || now, updated: now, by: S.by || K.uid,
    ok: !!S.ok
  };
  if (S.ok) { detail.okBy = S.okBy || K.uid; detail.okAt = S.okAt || now; }
  if (S.auto) {
    const a = S.auto, same = JSON.stringify((a.beats || []).map(t => Math.round(t * 1000) / 1000)) === JSON.stringify(detail.beats);
    detail.auto = { ver: a.ver || '', bpm: a.bpm, down: a.down, bpb: a.bpb, key: a.key, keys: a.keys || null, chords: a.chords.map(c => { const o = { b: c.b, e: c.e, r: c.r, q: c.q }; if (c.bs != null) o.bs = c.bs; return o; }) };
    if (!same && Array.isArray(a.beats)) detail.auto.beats = a.beats.map(t => Math.round(t * 1000) / 1000);
  }
  const resume = { title: detail.title, artist: detail.artist, style: detail.style, level: detail.level, key: detail.key, bpm: detail.bpm, dur: detail.dur, created: detail.created, by: detail.by, ok: detail.ok, mods: S.keys.length - 1, degs: S.chords.filter(c => c.q !== 'N').slice(0, 8).map(c => DNUM[relOf(c, S)] || 0) };
  const row = { resume, detail, audio_path: S.audioPath, maj_le: new Date(now).toISOString() };
  // pas d'upsert : les droits par colonne de la table l'interdisent
  if (fresh) await LV.insertSong(Object.assign({ id: sid, owner }, row));
  else await LV.updateSong(sid, row);
  S.id = sid; S.pendingId = null; S.uid = owner; S.created = detail.created; S.by = detail.by; S.dirty = false;
  return { fresh };
}
async function doDelete() {
  if (!W || !W.id || !K.on) return;
  showLoading('Suppression…');
  try {
    await LV.deleteSong(W.id, W.uid);
    audio.pause(); clearTimeout(IA.timer); dropMedia(W); W = null;
    toast('Chant supprimé'); location.hash = 'bibliotheque'; renderStudio(); fetchLib(true);
  } catch (e) { toast(e && e.u ? e.u : 'La suppression a échoué.'); } finally { hideLoading(); }
}
// libère les adresses temporaires des audios d'un chant (original, pistes IA, versions transposées)
function dropMedia(S) {
  if (!S) return;
  if (S.url) URL.revokeObjectURL(S.url);
  if (S.shift) Object.values(S.shift).forEach(u => URL.revokeObjectURL(u));
  if (S.stems) Object.values(S.stems).forEach(u => URL.revokeObjectURL(u));
}

/* ---------- ouverture d'un chant ---------- */
function peaksOf(buf) {
  const n = Math.ceil(buf.duration * PEAKRATE), out = new Float32Array(n), chs = [buf.getChannelData(0)];
  if (buf.numberOfChannels > 1) chs.push(buf.getChannelData(1));
  const spp = buf.sampleRate / PEAKRATE; let mx = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.floor(i * spp), e = Math.min(chs[0].length, Math.floor((i + 1) * spp)); let m = 0;
    for (const c of chs) for (let j = s; j < e; j += 4) { const v = Math.abs(c[j]); if (v > m) m = v; }
    out[i] = m; if (m > mx) mx = m;
  }
  if (mx > 0) for (let i = 0; i < n; i++) out[i] = Math.pow(out[i] / mx, 0.8);
  return out;
}
async function setWorking(song, blob) {
  audio.pause();
  clearTimeout(IA.timer);
  if (W !== song) dropMedia(W);
  $('#taudio').checked = false; $('#lyr').hidden = true; LY.ptr = 0;
  if (!Array.isArray(song.sections)) song.sections = [];
  W = song; W.file = W.file || blob; W.url = URL.createObjectURL(blob);
  W.shift = {}; W.stems = {}; W.stemBlob = {}; W.track = 'original';
  audio.src = W.url; audio.playbackRate = PF.speed; audio.volume = PF.vol;
  try { audio.preservesPitch = true; } catch (e) {}
  UNDO = []; TL.sel = -1; TL.view = -0.5; TL.follow = true; TL.pps = (innerWidth < 640 && PF.zoom === 90) ? 55 : PF.zoom; LOOP.on = false; LOOP.a = LOOP.b = 0; TR = 0;
  NOW.ci = -2; NOW.bi = -1; IV.prev = null; SCH.last = -1; SCH.pv = null;
  if (!W.peaks) { try { const ab = await blob.arrayBuffer(); const buf = await ac().decodeAudioData(ab); W.peaks = peaksOf(buf); if (!W.dur) W.dur = buf.duration; } catch (e) {} }
  W.iaSeen = iaState(W.ia);
  if (W.iaSeen === 'fini' && !lyrLines().length && iaLines(W).length) applyIALyrics(true);
  renderStudio(); pollIA(); autoStems(W);
}
function num(v, d) { v = +v; return isFinite(v) ? v : d; }
function parseKeys(x, last) {
  const k0 = { b: 0, pc: ((Math.round(num(x.key && x.key.pc, 0)) % 12) + 12) % 12, mode: x.key && x.key.mode === 'min' ? 'min' : 'maj' };
  const ks = Array.isArray(x.keys) ? x.keys.slice(0, 40).filter(k => k && isFinite(+k.b) && isFinite(+k.pc)).map(k => ({ b: clamp(Math.round(+k.b), 0, last), pc: ((Math.round(+k.pc) % 12) + 12) % 12, mode: k.mode === 'min' ? 'min' : 'maj' })).sort((a, b) => a.b - b.b) : [];
  if (!ks.length) return [k0];
  ks[0].b = 0; return ks;
}
function fromDetail(x, uid, id, audioPath, ia) {
  if (!x || typeof x !== 'object' || !Array.isArray(x.beats) || !Array.isArray(x.chords)) throw { u: 'Ce chant est incomplet.' };
  const beats = x.beats.map(Number).filter(isFinite).slice(0, 5000);
  for (let i = 1; i < beats.length; i++) if (beats[i] <= beats[i - 1]) beats[i] = beats[i - 1] + 0.01;
  if (beats.length < 2) throw { u: 'Ce chant est incomplet.' };
  const last = beats.length - 1;
  const chords = x.chords.map(c => { const o = { b: clamp(Math.round(num(c.b, 0)), 0, last), e: clamp(Math.round(num(c.e, 0)), 0, last), r: ((Math.round(num(c.r, 0)) % 12) + 12) % 12, q: (c.q === 'N' || Q[c.q]) ? c.q : '' }; if (c.s != null && isFinite(+c.s)) o.bs = ((Math.round(+c.s) % 12) + 12) % 12; if (isFinite(+c.c) && c.c != null) o.cf = clamp(+c.c, 0, 1); if (Array.isArray(c.a)) o.alt = c.a.slice(0, 3).filter(a => Array.isArray(a) && isFinite(+a[0])).map(a => [((Math.round(+a[0]) % 12) + 12) % 12, a[1] === 'm' ? 'm' : '']); return o; })
    .filter(c => c.e > c.b).sort((a, b) => a.b - b.b);
  for (let i = 1; i < chords.length; i++) if (chords[i].b < chords[i - 1].e) chords[i].b = chords[i - 1].e;
  const bpb = [2, 3, 4, 6].includes(+x.bpb) ? +x.bpb : 4;
  return {
    id, uid, title: String(x.title || 'Sans titre').slice(0, 90), artist: String(x.artist || '').slice(0, 90),
    style: STYLES.includes(x.style) ? x.style : 'Autre', level: LEVELS.includes(x.level) ? x.level : 'Débutant', levelSrc: x.levelSrc === 'manual' ? 'manual' : 'auto',
    key: { pc: ((Math.round(num(x.key && x.key.pc, 0)) % 12) + 12) % 12, mode: x.key && x.key.mode === 'min' ? 'min' : 'maj' },
    keys: parseKeys(x, last),
    lyrics: x.lyrics && Array.isArray(x.lyrics.lines) ? { lines: x.lyrics.lines.slice(0, 400).filter(l => l && typeof l.t === 'string').map(l => { const o = { t: l.t.slice(0, 160), b: (l.b == null || !isFinite(+l.b)) ? null : clamp(Math.round(+l.b), 0, last) }; if (l.a && o.b != null) o.a = 1; return o; }) } : null,
    sections: Array.isArray(x.sections) ? x.sections.slice(0, 60).filter(s => s && isFinite(+s.b) && typeof s.name === 'string').map(s => ({ b: clamp(Math.round(+s.b), 0, last), name: s.name.slice(0, 24) })).sort((a, b) => a.b - b.b) : [],
    bpm: clamp(num(x.bpm, 100), 20, 400), bpb, down: clamp(Math.round(num(x.down, 0)), 0, bpb - 1),
    beats, chords: chords.filter(c => c.e > c.b), audioPath: typeof audioPath === 'string' && audioPath ? audioPath : null, ia: ia && typeof ia === 'object' ? ia : null, ok: x.ok === true, okBy: typeof x.okBy === 'string' ? x.okBy : null, okAt: num(x.okAt, 0),
    auto: x.auto && typeof x.auto === 'object' && Array.isArray(x.auto.chords) ? Object.assign({}, x.auto, { beats: Array.isArray(x.auto.beats) ? x.auto.beats : beats.slice() }) : null, mime: typeof x.mime === 'string' && /^audio\/[\w.+-]+$/.test(x.mime) ? x.mime : 'audio/mpeg',
    dur: num(x.dur, 0), tuning: clamp(Math.round(num(x.tuning, 0)), -50, 50), created: num(x.created, 0), by: typeof x.by === 'string' ? x.by : null, dirty: false, named: true, file: null, peaks: null
  };
}
async function openFromLib(uid, id) {
  if (!K.on) return;
  if (W && W.dirty && !(await askConfirm(`« ${W.title} » a des modifications non enregistrées. Les abandonner pour ouvrir un autre chant ?`, 'Abandonner'))) return;
  showLoading('Chargement du chant…');
  try {
    const row = await LV.getSong(id);
    if (!row) throw { u: "Ce chant n'existe plus." };
    const song = fromDetail(row.detail, row.owner || uid, row.id, row.audio_path, row.ia);
    if (!song.audioPath) throw { u: "L'audio de ce chant est introuvable." };
    $('#loadmsg').textContent = "Chargement de l'audio…";
    let blob = await LV.download(song.audioPath);
    if (!/^audio\//.test(blob.type)) blob = new Blob([blob], { type: song.mime });
    await setWorking(song, blob);
    location.hash = 'studio';
  } catch (e) { toast(e && e.u ? e.u : "Impossible d'ouvrir ce chant."); }
  finally { hideLoading(); }
}

/* ---------- import et analyse ---------- */
function setStep(i, p) { $$('#isteps li').forEach((li, j) => { li.className = j < i ? 'ok' : j === i ? 'on' : ''; }); $('#ibar i').style.width = Math.round(clamp(p, 0, 1) * 100) + '%'; }
async function toMono(buf) {
  try {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const off = new OAC(1, Math.max(1, Math.ceil(buf.duration * 11025)), 11025);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    const r = await off.startRendering();
    return { samples: r.getChannelData(0), sr: 11025 };
  } catch (e) {
    const n = buf.length, out = new Float32Array(n), c = buf.numberOfChannels;
    for (let ch = 0; ch < c; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) out[i] += d[i] / c; }
    return { samples: out, sr: buf.sampleRate };
  }
}
function runAnalysis(samples, sr, prog, stems) {
  return new Promise((res, rej) => {
    let w, done = false;
    const fallback = () => setTimeout(() => { try { res(window.KadansAnalyse(samples, sr, prog, stems)); } catch (e) { rej(e); } }, 30);
    try { w = new Worker(WORKERJS); } catch (e) { fallback(); return; }
    w.onmessage = e => { const m = e.data || {}; if (m.type === 'progress') prog(m.p); else if (m.type === 'done') { done = true; w.terminate(); res(m.res); } else if (m.type === 'error') { done = true; w.terminate(); rej(new Error(m.message)); } };
    w.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); if (done) return; done = true; try { w.terminate(); } catch (er) {} fallback(); };
    const copy = new Float32Array(samples);
    w.postMessage({ samples: copy, sr, stems }, [copy.buffer]);
  });
}
const mimeOf = n => /\.m4a$/i.test(n) ? 'audio/mp4' : /\.wav$/i.test(n) ? 'audio/wav' : /\.ogg$/i.test(n) ? 'audio/ogg' : /\.flac$/i.test(n) ? 'audio/flac' : /\.aac$/i.test(n) ? 'audio/aac' : 'audio/mpeg';
let IMPORTING = false;
const keysOf = res => (Array.isArray(res.keys) && res.keys.length ? res.keys : [{ b: 0, pc: res.key.pc, mode: res.key.mode }]).map(k => ({ b: k.b, pc: k.pc, mode: k.mode }));
const autoOf = res => JSON.parse(JSON.stringify({ ver: res.ver || '', bpm: res.bpm, down: res.down, bpb: res.bpb, key: res.key, keys: keysOf(res), beats: res.beats, chords: res.chords }));
const hasStems = S => ['basse', 'batterie', 'autres'].every(t => hasStem(S, t));
async function monoOf(blob) { return toMono(await ac().decodeAudioData((await blob.arrayBuffer()).slice(0))); }
// détection sur les pistes séparées : batterie pour les temps, basse pour les fondamentales et renversements, autres pour l'harmonie
async function detectStems(original, get, prog) {
  const mix = await monoOf(original), stems = {};
  for (const t of ['basse', 'batterie', 'autres']) {
    const m = await monoOf(await get(t));
    if (m.sr !== mix.sr) throw { u: "Les pistes n'ont pas pu être lues par ce navigateur." };
    stems[t] = m.samples;
  }
  return runAnalysis(mix.samples, mix.sr, prog, stems);
}
// remplace la grille par une nouvelle détection, en gardant les paroles à la même seconde
function applyDetection(S, res) {
  pushUndo();
  const old = S.beats, secs = lyrLines().map(l => l.b == null ? null : old[clamp(l.b, 0, old.length - 1)]);
  Object.assign(S, { tuning: res.tuning || 0, key: res.key, keys: keysOf(res), sections: res.sections || [], bpm: res.bpm, bpb: res.bpb, down: res.down, beats: res.beats, chords: res.chords, auto: autoOf(res), ok: false });
  lyrLines().forEach((l, i) => { if (secs[i] != null) l.b = nearestBeat(secs[i]); });
  TL.sel = -1; LOOP.on = false; NOW.li = -2; markDirty(); refreshAll();
}
// mode : '' = audio d'origine, 'pistes' = pistes séparées de l'IA, 'musique' = piste musique seule (chants analysés avant ia-1.3)
async function reanalyse(mode) {
  if (!W || !W.file || IMPORTING) return;
  if (mode && !(mode === 'pistes' ? hasStems(W) : hasStem(W, 'musique'))) { toast("Les pistes ne sont pas encore prêtes : lance d'abord l'analyse IA.", 4000); return; }
  if (!(await askConfirm(`Relancer la détection${mode ? ' sans la voix' : ''} remplace le tempo, les mesures, la tonalité et les accords de ce chant (tu pourras annuler). Les paroles calées sont recalées sur les nouveaux temps.`, 'Ré-analyser'))) return;
  const S = W, prog = p => { $('#loadmsg').textContent = "Ré-analyse de l'audio… " + Math.round(p * 100) + ' %'; };
  IMPORTING = true; audio.pause(); showLoading(mode ? 'Chargement des pistes…' : "Ré-analyse de l'audio…");
  try {
    let res;
    if (mode === 'pistes') res = await detectStems(S.file, t => stemBlob(S, t), prog);
    else { const mono = await monoOf(mode === 'musique' ? await stemBlob(S, 'musique') : S.file); res = await runAnalysis(mono.samples, mono.sr, prog); }
    if (W !== S) return;
    applyDetection(S, res);
    toast("Nouvelle analyse prête : vérifie la grille, puis enregistre les modifications.", 5000);
  } catch (e) { toast(e && e.u ? e.u : "La ré-analyse a échoué."); }
  finally { IMPORTING = false; hideLoading(); }
}
// la grille est-elle encore exactement celle de la détection ? (dans le doute : non, on n'y touche pas)
function untouched(S) {
  const a = S && S.auto;
  if (!a || S.ok || !Array.isArray(a.beats) || !a.key || a.bpb !== S.bpb || a.down !== S.down) return false;
  const r = x => x.map(t => Math.round(t * 1000)).join(), c = x => x.map(o => [o.b, o.e, o.r, o.q, o.bs == null ? '' : o.bs].join(':')).join(), k = x => (x || []).map(o => [o.b, o.pc, o.mode].join(':')).join();
  return r(a.beats) === r(S.beats) && c(a.chords) === c(S.chords) && k(a.keys || [{ b: 0, pc: a.key.pc, mode: a.key.mode }]) === k(S.keys);
}
// après l'IA : la grille est refaite sur les pistes séparées, seulement si personne ne l'a retouchée
async function autoStems(S) {
  if (!S || W !== S || S.stemTried || IMPORTING || !S.file || !K.on || !canWrite() || !hasStems(S) || /\+pistes/.test((S.auto && S.auto.ver) || '') || !untouched(S)) return;
  S.stemTried = true; S.stemBusy = true; renderIA();
  try {
    const res = await detectStems(S.file, t => stemBlob(S, t), () => {});
    if (W !== S || IMPORTING || SAVING || !untouched(S)) return; // retouchée entre-temps : on n'y touche pas
    applyDetection(S, res);
    toast('Accords et temps refaits sur les pistes séparées. Vérifie, puis enregistre (Ctrl+Z pour revenir).', 6000);
  } catch (e) { if (W === S) toast("La grille n'a pas pu être refaite sur les pistes séparées : l'ancienne est gardée.", 4500); }
  finally { S.stemBusy = false; if (W === S) renderIA(); }
}
/* ---------- analyse IA (voix / musique / paroles) ---------- */
const IA = { timer: null };
const IASTEP = { telechargement: "Récupération de l'audio", separation: 'Séparation de la voix et de la musique', paroles: 'Écriture des paroles', envoi: 'Envoi des pistes' };
const TRACKS = [['original', 'Original'], ['musique', 'Musique'], ['voix', 'Voix']];
function iaState(ia) {
  if (!ia || typeof ia !== 'object') return '';
  const e = ia.etat;
  if ((e === 'en_attente' || e === 'en_cours') && Date.now() - num(ia.debut, 0) > 15 * 60 * 1000) return 'bloque';
  return typeof e === 'string' ? e : '';
}
const hasStem = (S, t) => !!(S && iaState(S.ia) === 'fini' && S.ia.pistes && typeof S.ia.pistes[t] === 'string');
async function stemBlob(S, t) {
  if (S.stemBlob[t]) return S.stemBlob[t];
  let b = await LV.download(S.ia.pistes[t]);
  if (!/^audio\//.test(b.type)) b = new Blob([b], { type: 'audio/mp4' });
  S.stemBlob[t] = b; S.stems[t] = URL.createObjectURL(b);
  return b;
}
function trackUrl() { if (!W) return ''; return (W.track !== 'original' && W.stems[W.track]) || W.url; }
async function setTrack(t) {
  if (!W || t === W.track) return;
  const S = W;
  if (t !== 'original') {
    if (!hasStem(S, t)) return;
    if ($('#taudio').checked) { $('#taudio').checked = false; toast("La transposition de l'audio ne marche que sur la piste originale.", 3500); }
    if (!S.stems[t]) {
      showLoading('Chargement de la piste…');
      try { await stemBlob(S, t); } catch (e) { toast(e && e.u ? e.u : 'Piste introuvable.'); return; } finally { hideLoading(); }
      if (W !== S) return;
    }
  }
  S.track = t; renderIA(); applyAudioShift();
}
const IALANGS = [['', 'Langue : automatique'], ['fr', 'Français'], ['ht', 'Créole haïtien'], ['en', 'Anglais'], ['es', 'Espagnol'], ['pt', 'Portugais']];
const IALNAME = { fr: 'français', ht: 'créole', en: 'anglais', es: 'espagnol', pt: 'portugais', de: 'allemand', it: 'italien' };
// la détection automatique de Whisper confond parfois le créole avec l'anglais ou le français : on laisse choisir
const langSel = cur => `<select id="ialang" aria-label="Langue des paroles pour l'analyse IA" title="Langue des paroles">${IALANGS.map(([v, l]) => `<option value="${v}"${v === (cur || '') ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
async function startIA(S, quiet, langue) {
  if (!S || !S.id) return;
  if (!LV.modalReady) { if (!quiet) toast("L'analyse IA n'est pas encore branchée (adresse Modal manquante dans config.js).", 5000); return; }
  if (W === S) { S.ia = { etat: 'en_attente', debut: Date.now() }; S.iaSeen = 'en_attente'; renderIA(); }
  try {
    await LV.analyse(S.id, langue || null);
    if (W === S) { S.ia = { etat: 'en_attente', debut: Date.now() }; renderIA(); pollIA(); }
    if (!quiet) toast("Analyse IA lancée : compte environ une minute.", 3000);
  } catch (e) {
    if (W === S) { S.ia = { etat: 'erreur', message: e && e.u ? e.u : "L'analyse IA n'a pas pu démarrer." }; renderIA(); }
    else if (!quiet) toast(e && e.u ? e.u : "L'analyse IA n'a pas pu démarrer.");
  }
}
function pollIA() {
  clearTimeout(IA.timer);
  if (!W || !W.id || !K.on) return;
  const st = iaState(W.ia);
  if (st !== 'en_attente' && st !== 'en_cours') return;
  const S = W;
  IA.timer = setTimeout(async () => {
    try { const ia = await LV.getIA(S.id); if (W !== S) return; S.ia = ia || S.ia; onIA(); } catch (e) {}
    if (W === S) pollIA();
  }, 4000);
}
function onIA() {
  const st = iaState(W.ia), was = W.iaSeen; W.iaSeen = st;
  if (st === 'fini' && was !== 'fini') {
    const n = iaLines(W).filter(l => l.t).length;
    if (n && !lyrLines().length) { applyIALyrics(true); toast(`Analyse IA terminée : ${n} ligne${n > 1 ? 's' : ''} de paroles ajoutée${n > 1 ? 's' : ''}. Vérifie-les, puis enregistre.`, 6000); }
    else toast('Analyse IA terminée : les pistes voix et musique sont prêtes.', 4000);
    W.stemBlob = {}; W.stemTried = false; autoStems(W);
  }
  renderIA();
}
function renderIA() {
  const box = $('#sia');
  if (!W || !W.id || !CLOUD) { box.hidden = true; box.innerHTML = ''; $('#lyia').hidden = true; return; }
  const st = iaState(W.ia), ia = W.ia || {}, can = canWrite() && K.on;
  let h = '';
  if (st === 'fini') {
    const n = iaLines(W).filter(l => l.t).length;
    h = `<span class="iat">IA</span><div class="seg" id="iatrack" role="group" aria-label="Piste écoutée">${TRACKS.map(([k, l]) => `<button type="button" data-track="${k}" class="${W.track === k ? 'on' : ''}"${k !== 'original' && !hasStem(W, k) ? ' disabled' : ''}>${l}</button>`).join('')}</div>
      <span class="mute sm">${n ? `${n} ligne${n > 1 ? 's' : ''} de paroles${ia.langue ? ' en ' + esc(IALNAME[ia.langue] || String(ia.langue)) : ''}` : 'Pas de paroles détectées'}</span>
      ${W.stemBusy ? '<span class="iaspin" aria-hidden="true"></span><span class="mute sm">Accords refaits sur les pistes séparées…</span>' : can && hasStem(W, 'musique') ? '<button type="button" class="btn sm" data-ia="chords" title="Relance la détection des temps et des accords sur les pistes séparées, sans la voix">Accords sans la voix</button>' : ''}
      ${can ? `<span class="iarun">${langSel('')}<button type="button" class="btn sm" data-ia="run" title="Refaire la séparation et les paroles (par exemple dans une autre langue)">Relancer l'IA</button></span>` : ''}`;
  } else if (st === 'en_attente' || st === 'en_cours') {
    const step = st === 'en_attente' ? 'Démarrage du serveur (jusqu\'à une minute)' : (IASTEP[ia.etape] || 'Analyse en cours');
    h = `<span class="iat">IA</span><span class="iaspin" aria-hidden="true"></span><span>${esc(step)}…</span><span class="mute sm">Tu peux continuer à travailler : voix, musique et paroles arrivent toutes seules.</span>`;
  } else if (st === 'erreur' || st === 'bloque') {
    const msg = st === 'bloque' ? "L'analyse IA est bloquée depuis plus de 15 minutes." : (ia.message || "L'analyse IA a échoué.");
    h = `<span class="iat err">IA</span><span>${esc(msg)}</span>${can ? `<span class="iarun">${langSel('')}<button type="button" class="btn sm" data-ia="run">Relancer</button></span>` : ''}`;
  } else {
    if (!can || !LV.modalReady) { box.hidden = true; box.innerHTML = ''; $('#lyia').hidden = true; return; }
    h = `<span class="iat">IA</span><span class="mute sm">Sépare la voix de la musique et écrit les paroles (environ une minute).</span><span class="iarun">${langSel('')}<button type="button" class="btn sm pri" data-ia="run">Lancer l'analyse IA</button></span>`;
  }
  box.innerHTML = h; box.hidden = false;
  $('#lyia').hidden = !(st === 'fini' && iaLines(W).length);
}
$('#sia').addEventListener('click', e => {
  const t = e.target.closest('[data-track]'); if (t) { setTrack(t.dataset.track); return; }
  const b = e.target.closest('[data-ia]'); if (!b || !W) return;
  if (b.dataset.ia === 'run') startIA(W, false, $('#ialang') ? $('#ialang').value : '');
  else if (b.dataset.ia === 'chords') reanalyse(hasStems(W) ? 'pistes' : 'musique');
});
// paroles de l'IA ([{t, s, e}] en secondes) → lignes calées sur les temps, une ligne vide quand la pause dépasse 2,5 s
function iaLines(S) {
  const P = S && S.ia && Array.isArray(S.ia.paroles) ? S.ia.paroles : [];
  if (!S || S !== W) return [];
  const out = []; let prevE = null;
  for (const p of P) {
    if (!p || typeof p.t !== 'string' || !p.t.trim() || !isFinite(+p.s)) continue;
    const s = +p.s, e = isFinite(+p.e) ? +p.e : s;
    if (prevE != null && s - prevE > 2.5 && out.length && out[out.length - 1].t) out.push({ t: '', b: null });
    out.push({ t: p.t.trim().replace(/\s+/g, ' ').slice(0, 160), b: nearestBeat(s), a: 1 });
    prevE = e;
    if (out.length >= 400) break;
  }
  return out;
}
function applyIALyrics(auto) {
  const lines = iaLines(W); if (!lines.length) return false;
  if (!auto) pushUndo();
  W.lyrics = { lines }; LY.ptr = 0; NOW.li = -2;
  if (canWrite()) W.dirty = true; // lecture seule : les paroles s'affichent sans rien à enregistrer
  renderHead(); renderGrid(); updateNow(true); TL.need = true; if (!$('#lyr').hidden) renderLyrPanel();
  return true;
}
$('#lyia').addEventListener('click', async () => {
  if (!W) return;
  if (lyrLines().some(l => l.t) && !(await askConfirm("Remplacer les paroles actuelles (et leur calage) par celles de l'IA ? Tu pourras annuler avec Ctrl+Z.", 'Remplacer'))) return;
  if (applyIALyrics(false)) toast("Paroles de l'IA reprises : vérifie le texte et le calage.", 3500);
});
const isAudioFile = f => /^audio\//.test(f.type) || /\.(mp3|m4a|wav|ogg|oga|flac|aac)$/i.test(f.name);
function makeSong(file, res, dur, peaks) {
  const s = {
    id: null, uid: null, title: file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 90) || 'Nouveau chant', artist: '', style: 'Louange', level: 'Débutant',
    tuning: res.tuning || 0, key: res.key, keys: keysOf(res), sections: res.sections || [], bpm: res.bpm, bpb: res.bpb, down: res.down, beats: res.beats, chords: res.chords, audioPath: null, ia: null, ok: false, auto: autoOf(res), mime: /^audio\//.test(file.type) ? file.type : mimeOf(file.name),
    dur, file, peaks, dirty: true, named: false, created: 0, by: null, levelSrc: 'auto'
  };
  autoLevel(s); return s;
}
// plusieurs fichiers : analyse et ajout direct à la bibliothèque, l'un après l'autre
async function importBatch(files) {
  if (IMPORTING) return;
  if (!K.on) { const p = importFile(files[0]); $('#imsg').textContent = "Pour importer plusieurs chants d'un coup, connecte-toi avec un compte membre. J'importe seulement le premier."; return p; }
  IMPORTING = true;
  const list = $('#ibatch'); list.hidden = false; $('#isteps').hidden = false; $('#ibar').hidden = false; $('#imsg').textContent = '';
  list.innerHTML = files.map(f => `<li><b>${esc(f.name)}</b><span>En attente</span></li>`).join('');
  let okN = 0;
  for (let i = 0; i < files.length; i++) {
    const li = list.children[i], st = m => { li.querySelector('span').textContent = m; };
    li.className = 'on';
    try {
      const f = files[i];
      if (!isAudioFile(f)) throw { u: "Ce n'est pas un audio" };
      st('Lecture…');
      let buf; try { buf = await ac().decodeAudioData((await f.arrayBuffer()).slice(0)); } catch (e) { throw { u: 'Illisible, convertis-le en MP3' }; }
      const mono = await toMono(buf);
      const res = await runAnalysis(mono.samples, mono.sr, p => { st('Analyse ' + Math.round(p * 100) + ' %'); setStep(p < 0.32 ? 1 : p < 0.8 ? 2 : 3, (i + p) / files.length); });
      const S = makeSong(f, res, buf.duration, null); S.named = true;
      await persistSong(S, m => st(m));
      li.className = 'ok'; st('Ajouté ✓'); okN++;
      if (LV.modalReady) LV.analyse(S.id).then(() => st('Ajouté ✓ · analyse IA lancée')).catch(x => st('Ajouté ✓ · IA non lancée : ' + (x && x.u ? x.u : 'serveur injoignable') + ' (relance-la depuis le studio)'));
    } catch (e) { li.className = 'err'; st(e && e.u ? e.u : 'Échec'); }
  }
  setStep(4, 1); IMPORTING = false; $('#file').value = ''; $('#file2').value = '';
  $('#imsg').textContent = `${okN} chant${okN > 1 ? 's' : ''} ajouté${okN > 1 ? 's' : ''} à la bibliothèque sur ${files.length}. Ouvre-les pour vérifier les grilles et compléter les infos.`;
  fetchLib(true);
  toast(`${okN} chant${okN > 1 ? 's' : ''} ajouté${okN > 1 ? 's' : ''} à la bibliothèque`, 5000);
}
function pickFiles(fl) { const files = Array.from(fl || []); if (files.length > 1) importBatch(files); else if (files.length) importFile(files[0]); }
async function importFile(file) {
  if (!file || IMPORTING) return;
  const msg = m => { $('#imsg').textContent = m; };
  if (!isAudioFile(file)) { msg("Ce fichier ne ressemble pas à un audio. Choisis un MP3, M4A, WAV, OGG ou FLAC."); return; }
  if (W && W.dirty && !(await askConfirm(`« ${W.title} » a des modifications non enregistrées. Les abandonner pour importer un nouveau chant ?`, 'Abandonner'))) return;
  IMPORTING = true; $('#isteps').hidden = false; $('#ibar').hidden = false; setStep(0, 0.02); msg('');
  try {
    const ab = await file.arrayBuffer();
    let buf;
    try { buf = await ac().decodeAudioData(ab.slice(0)); } catch (e) { throw { u: "Impossible de lire ce fichier. Essaie de le convertir en MP3." }; }
    const peaks = peaksOf(buf); setStep(0, 0.06);
    const mono = await toMono(buf);
    const res = await runAnalysis(mono.samples, mono.sr, p => setStep(p < 0.32 ? 1 : p < 0.8 ? 2 : 3, 0.06 + 0.94 * p));
    setStep(4, 1);
    await setWorking(makeSong(file, res, buf.duration, peaks), file);
    msg('Analyse terminée.');
    location.hash = 'studio';
    toast('Analyse terminée : vérifie les accords, puis enregistre le chant.', 5000);
  } catch (e) { msg(e && e.u ? e.u : "L'analyse a échoué. Essaie un autre fichier."); }
  finally { IMPORTING = false; $('#file').value = ''; $('#file2').value = ''; }
}
$('#file').addEventListener('change', e => pickFiles(e.target.files));
$('#file2').addEventListener('change', e => pickFiles(e.target.files));
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', e => { e.preventDefault(); pickFiles(e.dataTransfer && e.dataTransfer.files); });

/* ---------- bibliothèque ---------- */
const LF = { q: '', style: '', level: '', sort: 'new' };
$('#llevel').innerHTML += LEVELS.map(l => `<option>${l}</option>`).join('');
function renderStyleChips() { $('#lstyle').innerHTML = ['', ...STYLES].map(s => `<button type="button" class="chip${LF.style === s ? ' on' : ''}" data-s="${s}">${s || 'Tous les styles'}</button>`).join(''); }
renderStyleChips();
$('#lstyle').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; LF.style = b.dataset.s; renderStyleChips(); renderLib(); });
$('#lq').addEventListener('input', e => { LF.q = e.target.value; renderLib(); });
$('#llevel').addEventListener('change', e => { LF.level = e.target.value; renderLib(); });
$('#lsort').addEventListener('change', e => { LF.sort = e.target.value; renderLib(); });
$('#lgrid').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) openFromLib(c.dataset.uid, c.dataset.id); });
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function cleanSum(s, uid, id, etat) {
  if (!s || typeof s !== 'object' || typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id)) return null;
  return {
    id, uid, etat: typeof etat === 'string' ? etat : '', title: String(s.title || 'Sans titre').slice(0, 90), artist: String(s.artist || '').slice(0, 90),
    style: STYLES.includes(s.style) ? s.style : 'Autre', level: LEVELS.includes(s.level) ? s.level : 'Débutant',
    key: { pc: ((Math.round(num(s.key && s.key.pc, 0)) % 12) + 12) % 12, mode: s.key && s.key.mode === 'min' ? 'min' : 'maj' },
    bpm: num(s.bpm, 0), dur: num(s.dur, 0), created: num(s.created, 0), by: typeof s.by === 'string' ? s.by : uid,
    ok: s.ok === true, mods: clamp(Math.round(num(s.mods, 0)), 0, 40), degs: Array.isArray(s.degs) ? s.degs.slice(0, 8).map(d => clamp(Math.round(num(d, 0)), 0, 7)) : []
  };
}
function renderLib() {
  const grid = $('#lgrid');
  const contrib = new Set(LIB.map(s => s.by)).size, mins = Math.round(LIB.reduce((a, s) => a + s.dur, 0) / 60);
  $('#lstats').innerHTML = `<div class="stat"><b>${LIB.length}</b><span>chant${LIB.length > 1 ? 's' : ''}</span></div><div class="stat"><b>${contrib}</b><span>contributeur${contrib > 1 ? 's' : ''}</span></div><div class="stat"><b>${LIB.filter(s => s.ok).length}</b><span>grille${LIB.filter(s => s.ok).length > 1 ? 's' : ''} vérifiée${LIB.filter(s => s.ok).length > 1 ? 's' : ''}</span></div><div class="stat"><b>${mins}</b><span>minute${mins > 1 ? 's' : ''} de musique</span></div>`;
  $('.filters').hidden = !LIBREADY; $('#lstyle').hidden = !LIBREADY; $('#lstats').hidden = !LIBREADY;
  if (!LIBREADY) {
    if (LIBERR === 'login') { if (!grid.querySelector('#fauth')) grid.innerHTML = authHTML(); return; }
    grid.innerHTML = LIBERR === 'nocfg'
      ? `<div class="empty"><h2>LéviLab n'est pas encore relié à sa base</h2><p>Il manque l'adresse Supabase et la clé publique dans <b>config.js</b>. En attendant, tu peux importer un audio et le travailler, sans l'enregistrer.</p><a class="btn pri" href="#importer">Importer un audio</a></div>`
      : LIBERR === 'notmember'
      ? `<div class="empty"><h2>Compte en attente</h2><p>Tu es connecté avec <b>${esc(K.email)}</b>, mais cette adresse n'est pas encore dans la liste des membres de LéviLab. Demande à l'administrateur de l'ajouter, puis touche « Réessayer ».</p><div class="acts" style="justify-content:center"><button type="button" class="btn pri" data-lib="reload">Réessayer</button><button type="button" class="btn" data-lib="logout">Changer de compte</button></div></div>`
      : LIBERR === 'nodb'
      ? `<div class="empty"><h2>Bibliothèque injoignable</h2><p>La bibliothèque n'a pas répondu. Vérifie ta connexion, puis réessaie. Tu peux quand même importer un audio et le travailler.</p><div class="acts" style="justify-content:center"><button type="button" class="btn pri" data-lib="retry">Réessayer</button><a class="btn" href="#importer">Importer un audio</a></div></div>`
      : `<div class="empty"><h2>Chargement de la bibliothèque…</h2><p>${LIBERR === 'slow' ? 'La bibliothèque met du temps à répondre. Vérifie ta connexion.' : 'Un instant.'}</p></div>`;
    return;
  }
  const q = norm(LF.q);
  let list = LIB.filter(s => (!q || norm(s.title + ' ' + s.artist).includes(q)) && (!LF.style || s.style === LF.style) && (!LF.level || s.level === LF.level));
  list.sort(LF.sort === 'title' ? (a, b) => a.title.localeCompare(b.title, 'fr') : LF.sort === 'bpm' ? (a, b) => a.bpm - b.bpm : (a, b) => b.created - a.created);
  if (!LIB.length) { grid.innerHTML = `<div class="empty"><h2>La bibliothèque est vide</h2><p>Importe le premier chant : il sera analysé, tu corriges la grille, puis il rejoint la base de toute l'équipe.</p><a class="btn pri" href="#importer">Importer le premier chant</a></div>`; return; }
  if (!list.length) { grid.innerHTML = `<div class="empty"><h2>Aucun chant trouvé</h2><p>Essaie un autre mot ou enlève un filtre.</p></div>`; return; }
  grid.innerHTML = '<div class="grid">' + list.map(s => {
    const strip = s.degs.length ? s.degs.map(d => `<span style="background:${COL[d]}">${d || '·'}</span>`).join('') : `<span style="background:${COL[0]}"></span>`;
    const kl = nm(s.key.pc, s.key.mode === 'min' ? s.key.pc + 3 : s.key.pc) + (s.key.mode === 'min' ? ' mineur' : ' majeur');
    return `<button type="button" class="card" data-id="${esc(s.id)}" data-uid="${esc(s.uid)}"><div class="strip" aria-hidden="true">${strip}</div><div class="cb"><h3>${esc(s.title)}</h3><span class="mute sm">${esc(s.artist || 'Artiste non précisé')}</span>
      <div class="meta">${s.ok ? '<span class="vok">✓ Vérifiée</span>' : ''}<span>${esc(kl)}${s.mods ? ` · ${s.mods} modulation${s.mods > 1 ? 's' : ''}` : ''}</span><span>${Math.round(s.bpm)} BPM</span><span>${fmt(s.dur)}</span><span>${esc(s.style)}</span><span>${esc(s.level)}</span>${s.etat === 'fini' ? '<span title="Voix, musique et paroles séparées par l\'IA">IA ✓</span>' : (s.etat === 'en_cours' || s.etat === 'en_attente') ? '<span>IA en cours…</span>' : ''}</div><div class="by" data-who="${esc(s.by)}"></div></div></button>`;
  }).join('') + '</div>';
  fillNames();
}
// noms des membres (cache, pour ne pas les redemander à chaque frappe dans la recherche)
const PROF = {};
function fillNames() {
  const put = () => $$('#lgrid [data-who]').forEach(el => { const p = PROF[el.dataset.who]; el.textContent = 'Ajouté par ' + ((p && p.name) || 'un membre') + (p && p.isMe ? ' (toi)' : ''); });
  put();
  if (!K.on) return;
  const miss = Array.from(new Set(LIB.map(s => s.by))).filter(id => !(id in PROF));
  if (!miss.length) return;
  miss.forEach(id => { PROF[id] = null; });
  LV.profiles(miss).then(ps => { Object.assign(PROF, ps || {}); put(); }).catch(() => { miss.forEach(id => { delete PROF[id]; }); });
}
let LIBSEQ = 0;
async function fetchLib(quiet) {
  if (!K.on) return;
  const seq = ++LIBSEQ;
  const to = setTimeout(() => { if (!LIBREADY && seq === LIBSEQ) { LIBERR = 'slow'; renderLib(); } }, 10000);
  try {
    const rows = await LV.listSongs();
    if (seq !== LIBSEQ || !K.on) return;
    LIB = rows.map(r => cleanSum(r.resume, r.owner, r.id, r.etat)).filter(Boolean);
    LIBREADY = true; LIBERR = ''; renderLib();
  } catch (e) {
    if (seq !== LIBSEQ) return;
    if (!LIBREADY) { LIBERR = 'nodb'; renderLib(); } else if (!quiet) toast(e && e.u ? e.u : 'La bibliothèque ne répond pas.');
  } finally { clearTimeout(to); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && K.on) fetchLib(true); });

/* ---------- compte ---------- */
let AUTHMODE = 'in';
function authHTML() {
  const up = AUTHMODE === 'up';
  return `<form class="empty authf" id="fauth" novalidate><h2>${up ? 'Créer ton compte' : 'Connexion'}</h2>
    <p class="mute">La bibliothèque est réservée aux membres de l'équipe. ${up ? "Ton adresse doit avoir été ajoutée par l'administrateur." : 'Connecte-toi pour la voir et la remplir.'}</p>
    <div class="seg" role="group" aria-label="Choix"><button type="button" data-am="in" class="${up ? '' : 'on'}">J'ai un compte</button><button type="button" data-am="up" class="${up ? 'on' : ''}">Créer un compte</button></div>
    ${up ? '<label class="lab" for="aname">Prénom</label><input type="text" id="aname" maxlength="40" autocomplete="given-name" required>' : ''}
    <label class="lab" for="amail">E-mail</label><input type="email" id="amail" autocomplete="email" required>
    <label class="lab" for="apw">Mot de passe${up ? ' (8 caractères minimum)' : ''}</label><input type="password" id="apw" minlength="8" autocomplete="${up ? 'new-password' : 'current-password'}" required>
    <p class="sm" id="aerr" role="alert" style="margin:12px 0 0;color:var(--d1)"></p>
    <div class="acts" style="justify-content:center;margin-top:14px"><button class="btn pri" id="ago">${up ? 'Créer mon compte' : 'Se connecter'}</button></div>
    <p class="mute sm" style="margin-top:14px">Tu peux aussi <a href="#importer">importer un audio</a> et le travailler sans compte, sans l'enregistrer.</p></form>`;
}
$('#lgrid').addEventListener('click', e => {
  const m = e.target.closest('[data-am]');
  if (m) { const keep = { n: $('#aname') && $('#aname').value, m: $('#amail').value }; AUTHMODE = m.dataset.am; $('#lgrid').innerHTML = authHTML(); if ($('#aname')) $('#aname').value = keep.n || ''; $('#amail').value = keep.m || ''; ($('#aname') || $('#amail')).focus(); return; }
  const b = e.target.closest('[data-lib]'); if (!b) return;
  if (b.dataset.lib === 'retry') { LIBERR = ''; renderLib(); fetchLib(); }
  else if (b.dataset.lib === 'reload') location.reload();
  else if (b.dataset.lib === 'logout') LV.signOut();
});
$('#lgrid').addEventListener('submit', async e => {
  if (e.target.id !== 'fauth') return;
  e.preventDefault();
  const up = AUTHMODE === 'up', er = $('#aerr'), go = $('#ago');
  const name = up ? $('#aname').value.trim() : '', mail = $('#amail').value.trim(), pw = $('#apw').value;
  er.textContent = '';
  if (up && !name) { er.textContent = 'Écris ton prénom.'; $('#aname').focus(); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { er.textContent = 'Écris une adresse e-mail valide.'; $('#amail').focus(); return; }
  if (pw.length < (up ? 8 : 1)) { er.textContent = up ? 'Mot de passe trop court : 8 caractères minimum.' : 'Écris ton mot de passe.'; $('#apw').focus(); return; }
  go.disabled = true; go.textContent = up ? 'Création…' : 'Connexion…';
  try {
    if (up) { const r = await LV.signUp(mail, pw, name); if (r.needsConfirm) { er.style.color = 'var(--d4)'; er.textContent = 'Compte créé : ouvre le lien reçu par e-mail pour le confirmer, puis connecte-toi.'; AUTHMODE = 'in'; } }
    else await LV.signIn(mail, pw);
  } catch (x) { er.textContent = x && x.u ? x.u : 'Connexion impossible.'; }
  finally { if (go.isConnected) { go.disabled = false; go.textContent = up ? 'Créer mon compte' : 'Se connecter'; } }
});
function renderWho() {
  const box = $('#who');
  if (!CLOUD) { box.replaceChildren(); return; }
  if (!K.uid) { box.innerHTML = '<a class="btn sm" href="#bibliotheque">Se connecter</a>'; return; }
  const n = K.nom || K.email || 'Moi';
  box.innerHTML = `<button type="button" class="whob" id="whob" aria-label="Mon compte : ${esc(n)}"><i aria-hidden="true">${esc(n.slice(0, 1).toUpperCase())}</i><span>${esc(n)}${K.owner ? ' · admin' : ''}</span></button>`;
}
$('#who').addEventListener('click', e => { if (e.target.closest('#whob')) openAccount(); });
function openAccount() {
  if (!K.uid) return;
  const s = $('#sheet');
  s.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="ach"><h2 id="ach">Mon compte</h2>
    <p class="mute sm" style="margin-top:6px">${esc(K.email)} · ${K.owner ? 'administrateur' : K.on ? 'membre' : 'pas encore membre'}</p>
    <form id="fname"><label class="lab" for="anm">Nom affiché</label><div class="acts" style="margin:0;flex-wrap:nowrap"><input type="text" id="anm" maxlength="40" value="${esc(K.nom)}" style="flex:1"><button class="btn">Changer</button></div></form>
    ${K.owner ? `<h3 style="margin-top:22px">Membres</h3><p class="mute sm" style="margin:6px 0 10px">Seules ces adresses peuvent voir et remplir la bibliothèque. Ajoute l'adresse avant que la personne crée son compte.</p>
      <ul class="mlist" id="mlist"><li class="mute sm">Chargement…</li></ul>
      <form id="fmem"><label class="lab" for="amem">Ajouter un membre</label><div class="acts" style="margin:0;flex-wrap:nowrap"><input type="email" id="amem" placeholder="adresse e-mail" autocomplete="off" style="flex:1"><button class="btn pri">Ajouter</button></div></form>` : ''}
    <p class="sm" id="aer" role="alert" style="margin:10px 0 0;color:var(--d1)"></p>
    <div class="acts"><button type="button" class="btn" data-out style="margin-right:auto">Se déconnecter</button>${K.on ? '<button type="button" class="btn" data-score>Fiabilité</button>' : ''}<button type="button" class="btn pri" data-x>Fermer</button></div></div>`;
  s.hidden = false;
  const say = (m, ok) => { const p = $('#aer'); p.style.color = ok ? 'var(--d4)' : 'var(--d1)'; p.textContent = m; };
  s.querySelector('[data-x]').addEventListener('click', closeSheet);
  if (s.querySelector('[data-score]')) s.querySelector('[data-score]').addEventListener('click', () => { closeSheet(); openScore(); });
  s.querySelector('[data-out]').addEventListener('click', async () => { closeSheet(); await LV.signOut(); toast('Tu es déconnecté.', 2500); });
  $('#fname').addEventListener('submit', async e => {
    e.preventDefault(); const v = $('#anm').value.trim(); if (!v) return;
    try { await LV.setName(v); say('Nom changé.', true); Object.keys(PROF).forEach(k => delete PROF[k]); fillNames(); } catch (x) { say(x && x.u ? x.u : "Le nom n'a pas pu être changé."); }
  });
  if (!K.owner) { s.querySelector('[data-x]').focus(); return; }
  const loadM = async () => {
    try {
      const ms = await LV.listMembers(), me = String(K.email || '').toLowerCase();
      $('#mlist').innerHTML = ms.map(m => `<li><span>${esc(m.email)}${m.role === 'admin' ? ' <b class="sm">admin</b>' : ''}</span>${m.email.toLowerCase() === me ? '<span class="mute sm">toi</span>' : `<button type="button" class="btn sm" data-rm="${esc(m.email)}">Retirer</button>`}</li>`).join('') || '<li class="mute sm">Aucun membre.</li>';
    } catch (x) { $('#mlist').innerHTML = `<li class="mute sm">${esc(x && x.u ? x.u : 'Liste illisible.')}</li>`; }
  };
  loadM();
  $('#mlist').addEventListener('click', async e => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    if (!b.dataset.c) { b.dataset.c = '1'; b.textContent = 'Confirmer le retrait'; b.classList.add('red'); return; }
    try { await LV.removeMember(b.dataset.rm); say(b.dataset.rm + ' ne fait plus partie des membres.', true); loadM(); } catch (x) { say(x && x.u ? x.u : 'Le retrait a échoué.'); }
  });
  $('#fmem').addEventListener('submit', async e => {
    e.preventDefault(); const v = $('#amem').value.trim();
    try { await LV.addMember(v); $('#amem').value = ''; say(v + ' peut maintenant créer son compte et utiliser LéviLab.', true); loadM(); } catch (x) { say(x && x.u ? x.u : "L'ajout a échoué."); }
  });
  $('#anm').focus();
}
/* ---------- fiabilité de la détection (grilles vérifiées) ---------- */
let SCORING = false;
const pct = v => v == null ? '—' : Math.round(v * 100) + ' %';
function scoreTable(cols) {
  const R = [['root', 'Bonne fondamentale'], ['mm', 'Bon accord, majeur ou mineur'], ['exact', 'Type exact (7, sus…)'], ['full', 'Type exact et bonne basse'], ['inv', 'Renversements trouvés'], ['key', 'Bonne tonalité'], ['beat', 'Temps bien placés'], ['down', 'Premiers temps bien placés']];
  return `<div class="sctab"><table><thead><tr><th scope="col"></th>${cols.map(c => `<th scope="col">${esc(c.name)}<br><span class="mute sm">${c.t.n} chant${c.t.n > 1 ? 's' : ''}</span></th>`).join('')}</tr></thead><tbody>${R.map(([k, l]) => `<tr><th scope="row">${l}</th>${cols.map(c => `<td>${pct(c.t[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function openScore() {
  const s = $('#sheet'), ids = LIB.filter(x => x.ok);
  s.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="sch"><h2 id="sch">Fiabilité de la détection</h2>
    <p class="mute sm" style="margin-top:6px">Compare la détection aux grilles marquées « vérifiées ». ${ids.length} grille${ids.length > 1 ? 's' : ''} vérifiée${ids.length > 1 ? 's' : ''} sur ${LIB.length} chant${LIB.length > 1 ? 's' : ''}.${ids.length < 10 ? ' Vise au moins 10 chants variés : en dessous, le score est trop incertain.' : ''}</p>
    ${ids.length ? '<div id="scout" aria-live="polite"></div><p class="mute sm">« Rejouer » relance le moteur actuel sur chaque audio vérifié (quelques secondes par chant, rien n\'est modifié).</p>' : '<p>Ouvre un chant, corrige toute sa grille à l\'oreille, clique sur « Marquer la grille vérifiée », puis enregistre.</p>'}
    <p class="sm" id="scm" role="status" style="margin:10px 0 0"></p>
    <div class="acts">${ids.length ? '<button type="button" class="btn" id="scgo" style="margin-right:auto">Rejouer le moteur actuel</button>' : ''}<button type="button" class="btn pri" data-x>Fermer</button></div></div>`;
  s.hidden = false;
  const alive = () => !!(s.querySelector('#sch')) && !s.hidden;
  s.querySelector('[data-x]').addEventListener('click', closeSheet); s.querySelector('[data-x]').focus();
  if (!ids.length) return;
  const msg = m => { if (alive() && $('#scm')) $('#scm').textContent = m; };
  const load = async id => { const row = await LV.getSong(id); return row ? fromDetail(row.detail, row.owner, row.id, row.audio_path, row.ia) : null; };
  const gridOf = x => ({ beats: x.beats, chords: x.chords, bpb: x.bpb, down: x.down, key: x.key, keys: x.keys });
  (async () => {
    msg('Lecture des grilles…'); const list = []; let fail = 0;
    for (const x of ids) { if (!alive()) return; try { const S = await load(x.id); if (S && S.ok && S.auto) list.push(LVScore.compare(gridOf(S), gridOf(S.auto))); else fail++; } catch (e) { fail++; } }
    if (!alive()) return;
    $('#scout').innerHTML = list.length ? scoreTable([{ name: "Détection d'origine", t: LVScore.total(list) }]) : '';
    msg(fail ? `${fail} chant${fail > 1 ? 's' : ''} non mesuré${fail > 1 ? 's' : ''} (détection d'origine absente ou illisible).` : '');
  })();
  $('#scgo').addEventListener('click', async () => {
    if (SCORING) return;
    SCORING = true; $('#scgo').disabled = true;
    const mix = [], mixP = [], pis = []; let fail = 0;
    try {
      for (let i = 0; i < ids.length; i++) {
        if (!alive()) return;
        msg(`Chant ${i + 1} sur ${ids.length} : ${ids[i].title}…`);
        try {
          const S = await load(ids[i].id), ref = gridOf(S), o = await LV.download(S.audioPath), m = await monoOf(o);
          const a = LVScore.compare(ref, gridOf(await runAnalysis(m.samples, m.sr, () => {})));
          mix.push(a);
          if (hasStems(S)) { const b = LVScore.compare(ref, gridOf(await detectStems(o, t => LV.download(S.ia.pistes[t]), () => {}))); pis.push(b); mixP.push(a); }
        } catch (e) { fail++; }
      }
      if (!alive()) return;
      if (!mix.length) { msg("Aucun audio n'a pu être rejoué."); return; }
      const cols = [{ name: 'Mélange', t: LVScore.total(mix) }];
      // comparaison juste : les mêmes chants dans les deux colonnes
      if (pis.length) { if (mixP.length !== mix.length) cols.push({ name: 'Mélange (mêmes chants)', t: LVScore.total(mixP) }); cols.push({ name: 'Pistes séparées', t: LVScore.total(pis) }); }
      $('#scout').innerHTML = scoreTable(cols);
      msg((fail ? `${fail} chant${fail > 1 ? 's' : ''} en échec. ` : '') + (pis.length ? '' : "Aucun chant vérifié n'a encore les pistes séparées : relance l'IA sur ces chants pour comparer."));
    } finally { SCORING = false; if (alive() && $('#scgo')) $('#scgo').disabled = false; }
  });
}
function initCaps() {
  if (!CLOUD) { LIBERR = 'nocfg'; LIBREADY = false; renderLib(); renderWho(); return; }
  LV.onAuth(st => {
    const was = K.uid;
    K.uid = st.uid; K.email = st.email || ''; K.role = st.role; K.owner = st.role === 'admin'; K.nom = st.nom || ''; K.on = !!(st.uid && st.role);
    if (K.unwatch) { K.unwatch(); K.unwatch = null; }
    if (was !== K.uid) { LIB = []; LIBREADY = false; Object.keys(PROF).forEach(k => delete PROF[k]); }
    if (!K.uid) { LIBREADY = false; LIBERR = 'login'; renderLib(); }
    else if (!K.on) { LIBREADY = false; LIBERR = 'notmember'; renderLib(); }
    else { if (!LIBREADY) { LIBERR = ''; renderLib(); } fetchLib(); K.unwatch = LV.watch(() => fetchLib(true)); }
    renderWho();
    if (W) { renderHead(); renderIA(); }
  });
}

/* ---------- navigation ---------- */
const VIEWS = ['bibliotheque', 'importer', 'studio', 'academy'];
function route() {
  let v = location.hash.slice(1); if (!VIEWS.includes(v)) v = 'bibliotheque';
  VIEWS.forEach(x => { $('#v-' + x).hidden = x !== v; });
  $$('.nav a, .tabbar a').forEach(a => { const on = a.dataset.v === v; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v !== 'studio' && !audio.paused) audio.pause();
  setMore(false); window.scrollTo(0, 0);
  if (v === 'studio') renderStudio();
}
addEventListener('hashchange', route);
syncControls(); setPlayIcon(); renderLib(); route();
requestAnimationFrame(frame);
initCaps();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { TL.need = true; });
})();
