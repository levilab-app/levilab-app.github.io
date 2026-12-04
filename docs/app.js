(function () {
'use strict';
const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MQ_RM = matchMedia('(prefers-reduced-motion: reduce)'); let RM = MQ_RM.matches, SOFT = false;
// réglage « Animations » : automatique (suit l'appareil), oui ou non.
// En automatique, un appareil qui demande moins d'animations garde des fondus doux, sans mouvement (comme Apple) : data-rm = 2.
function setRM(a) { RM = a === 'off' || (a !== 'on' && MQ_RM.matches); SOFT = RM && a !== 'off'; document.documentElement.dataset.rm = !RM ? '0' : SOFT ? '2' : '1'; }
setRM('auto'); MQ_RM.addEventListener('change', () => setRM(PF.anim));
// toutes les animations passent par ici : seulement déplacement, échelle et transparence, jamais si l'appareil demande moins d'animations
// ressort mesuré (amortissement 0,62) : un léger dépassement, puis il se pose
const SPRING = window.CSS && CSS.supports && CSS.supports('transition-timing-function', 'linear(0,1)') ? 'linear(0,.048,.167,.32,.483,.638,.773,.882,.966,1.024,1.06,1.078,1.084,1.079,1.069,1.057,1.043,1.03,1.019,1.01,1.003,.998,.995,.993,.993,.994,.995,.996,.998,.999,1)' : 'cubic-bezier(.2,1.4,.4,1)', EASE = 'cubic-bezier(.2,.8,.2,1)';
function anim(n, kf, ms, ease, opt) {
  if (!n || !n.animate) return null;
  if (RM) { // moins d'animations : seulement le fondu, s'il y en a un
    if (!SOFT || !kf.some(k => 'opacity' in k)) return null;
    return n.animate(kf.map(k => ({ opacity: k.opacity == null ? 1 : k.opacity })), Object.assign({}, opt, { duration: Math.min(ms, 200), easing: 'ease' }));
  }
  return n.animate(kf, Object.assign({ duration: ms, easing: ease || EASE }, opt));
}
const pop = (n, k, ms) => anim(n, [{ transform: `scale(${k || 1.12})` }, { transform: 'scale(1)' }], ms || 260);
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
// couleurs lues dans app.css (thème clair ou sombre du téléphone)
const TH = {}, MQ_DARK = matchMedia('(prefers-color-scheme: dark)');
function readTheme() { const cs = getComputedStyle(document.documentElement); ['bg', 'surf', 'surf2', 'line', 'ink', 'mute', 'dim', 'acc', 'onacc', 'accbg', 'warn', 'warnbg', 'warnln', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 's0', 's1', 's2', 's3', 's4', 's5', 's6', 's7'].forEach(k => { TH[k] = cs.getPropertyValue('--' + k).trim() || '#888'; }); }
readTheme();
MQ_DARK.addEventListener('change', () => { readTheme(); if (W) refreshAll(); });
const Q = { '':[0,4,7], m:[0,3,7], '7':[0,4,7,10], m7:[0,3,7,10], maj7:[0,4,7,11], sus4:[0,5,7], sus2:[0,2,7], dim:[0,3,6], '6':[0,4,7,9], add9:[0,4,7,2], '9':[0,4,7,10,2], m9:[0,3,7,10,2], maj9:[0,4,7,11,2], '13':[0,4,7,10,9], m6:[0,3,7,9], '7sus4':[0,5,7,10], m7b5:[0,3,6,10], dim7:[0,3,6,9], aug:[0,4,8] };
const QFR = { '':'', m:'m', '7':'7', m7:'m7', maj7:'7M', sus4:'sus4', sus2:'sus2', dim:'°', '6':'6', add9:'add9', '9':'9', m9:'m9', maj9:'9M', '13':'13', m6:'m6', '7sus4':'7sus4', m7b5:'m7♭5', dim7:'°7', aug:'+' };
const QEN = Object.assign({}, QFR, { maj7:'maj7', maj9:'maj9', dim:'dim', dim7:'dim7', aug:'aug' });
const QLIST = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', '6', 'add9', '9', 'm9', 'maj9', '13', 'm6', '7sus4', 'm7b5', 'dim7', 'aug'];
const QNAME = { '':'Majeur', m:'Mineur', '7':'7', m7:'m7', maj7:'7M', sus4:'sus4', sus2:'sus2', dim:'Diminué', '6':'6', add9:'add9', '9':'9', m9:'m9', maj9:'9M', '13':'13', m6:'m6', '7sus4':'7sus4', m7b5:'m7♭5', dim7:'Dim 7', aug:'Augmenté' };
const STYLES = ['Louange','Adoration','Gospel','Cantique','Chorale','Instrumental','Autre'];
const LEVELS = ['Débutant','Intermédiaire','Avancé'];
const PEAKRATE = 100;
// même numéro de version que dans index.html, sinon le navigateur peut garder un ancien moteur
const WORKERJS = (() => { const t = document.querySelector('script[src^="worker.js"]'); return t ? t.getAttribute('src') : 'worker.js'; })();

const PF = { open:'ask', side:'lyr', view:'grid', nota:'fr', zoom:90, speed:1, met:false, syn:false, simp:false, inst:'piano', oct:false, vol:0.9, dock:true, lab:'note', dcol:true, niv:3, abc:'fr', metv:0.7, mets:'clic', meta:true, metb:1, metf:true, metseul:false, count:0, tr:false, tra:0.6, trz:1, trs:0.05, trn:2, jp:true, jb:true, jg:false, vp:0.7, vb:0.75, vg:0.7, sty:'plaque', real:true, anim:'auto' };
try { const l = JSON.parse(localStorage.getItem('levilab-prefs') || '{}'); if (l && typeof l === 'object') Object.keys(PF).forEach(k => { if (typeof l[k] === typeof PF[k]) PF[k] = l[k]; }); } catch (e) {}
if (!['fr','en','deg'].includes(PF.nota)) PF.nota = 'fr';
PF.abc = PF.nota === 'deg' ? (PF.abc === 'en' ? 'en' : 'fr') : PF.nota;
if (!['piano','basse','guitare'].includes(PF.inst)) PF.inst = 'piano';
if (!['tl','grid'].includes(PF.view)) PF.view = 'grid';
if (!['note','doigt','deg'].includes(PF.lab)) PF.lab = 'note';
if (!['clic','bois','charley','cloche'].includes(PF.mets)) PF.mets = 'clic';
if (![1,2,3,4].includes(PF.metb)) PF.metb = 1;
if (!['plaque','arpege','rythme'].includes(PF.sty)) PF.sty = 'plaque';
if (![0,1,2].includes(PF.count)) PF.count = 0;
PF.speed = clamp(PF.speed, 0.4, 1.3); PF.tra = clamp(PF.tra, 0.4, 1.2); PF.trz = clamp(PF.trz, 0.5, 1.3); if (![0.02,0.05,0.1].includes(PF.trs)) PF.trs = 0.05; if (![1,2,4].includes(PF.trn)) PF.trn = 2;
const SECNAMES = ['Intro','Couplet','Pré-refrain','Refrain','Pont','Instrumental','Fin'];
PF.zoom = clamp(PF.zoom, 20, 400);
if (!['auto','on','off'].includes(PF.anim)) PF.anim = 'auto';
setRM(PF.anim);
const optsHTML = (list, v) => list.map(([k, l]) => `<option value="${esc(String(k))}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('');
function setOpts(el, h, v) { if (el._h !== h && document.activeElement !== el) { el.innerHTML = h; el._h = h; } if (v != null) el.value = String(v); }
try { const l = JSON.parse(localStorage.getItem('levilab-prefs') || '{}'); if (l && l.simp === true && l.niv == null) PF.niv = 1; } catch (e) {} // « Simplifier » coché → niveau Débutant
function savePF() { try { localStorage.setItem('levilab-prefs', JSON.stringify(PF)); } catch (e) {} }

let W = null;          // chant ouvert dans le studio
let SAVING = false;
const PROF = {}; // noms des membres (cache, pour ne pas les redemander à chaque frappe dans la recherche)
let TR = 0;            // transposition d'affichage
/* historique : un par page (g = grille : accords, temps, tonalités, structure ; l = paroles), voir pushUndo */
const H = { g: { u: [], r: [] }, l: { u: [], r: [] } };
const hasUndo = () => !!(H.g.u.length || H.l.u.length);
function histReset() { H.g = { u: [], r: [] }; H.l = { u: [], r: [] }; }
// compte : on = connecté ET membre ; owner = rôle admin
const K = { on:false, uid:null, role:null, owner:false, nom:'', email:'', unwatch:null, partage:false };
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
  const a = PF.nota === 'en' || PF.nota === 'deg' && PF.abc === 'en' ? (fl ? EN_F : EN_S) : (fl ? FR_F : FR_S);
  return a[p];
}
const keyLabel = k => nm(k.pc + TR, k.mode === 'min' ? (k.pc + TR + 3) : k.pc + TR) + (k.mode === 'min' ? ' mineur' : ' majeur');
const cq = c => c.q;
const relOf = (c, s) => ((c.r - keyAt(c.b, s).pc) % 12 + 12) % 12;
const DOUBT = 0.8, isDoubt = c => c && c.q !== 'N' && c.cf != null && c.cf < DOUBT && !(W && W.ok);
// couleur du degré : une par note de la gamme, gris pour un accord étranger à la tonalité
const dnum = c => DNUM[relOf(c)] || 0, dsub = c => clab(c, PF.nota === 'deg' ? (PF.abc === 'en' ? 'en' : 'fr') : 'deg');
const ccol = c => (!c || c.q === 'N') ? TH.dim : PF.dcol ? TH['d' + dnum(c)] : TH.acc;
function cparts(c, nota) {
  if (!c || c.q === 'N') return ['—', ''];
  nota = nota || PF.nota;
  const q = cq(c), sk = spellKey(c.b), bs = c.bs != null ? c.bs : null;
  if (nota === 'deg') return [DEG[relOf(c)], QFR[q] + (bs != null ? '/' + DEG[((bs - keyAt(c.b).pc) % 12 + 12) % 12] : '')];
  return [nm(c.r + TR, sk), (nota === 'en' ? QEN : QFR)[q] + (bs != null ? '/' + nm(bs + TR, sk) : '')];
}
const clab = (c, n) => cparts(c, n).join('');
const cpcs = c => Q[cq(c)].map(i => (c.r + TR + i + 120) % 12);
const bassPc = c => ((c.bs == null ? c.r : c.bs) + TR + 120) % 12;
// nom d'une note dans un accord : la tierce de Si7 s'écrit Ré♯, pas Mi♭
const LET = { fr: ['Do','Ré','Mi','Fa','Sol','La','Si'], en: ['C','D','E','F','G','A','B'] }, LETPC = [0, 2, 4, 5, 7, 9, 11];
function tone12(c, pc) {
  pc = ((pc % 12) + 12) % 12; const sk = spellKey(c.b), plain = nm(pc, sk);
  if (c.q === 'N') return plain;
  const L = PF.nota === 'en' || PF.nota === 'deg' && PF.abc === 'en' ? LET.en : LET.fr, rn = nm(c.r + TR, sk), li = L.findIndex(x => rn.replace(/[♯♭]/g, '') === x), iv = ((pc - c.r - TR) % 12 + 24) % 12;
  if (li < 0) return plain;
  const st = iv === 6 ? (['dim', 'dim7', 'm7b5'].includes(c.q) ? 4 : 3) : iv === 9 && c.q === 'dim7' ? 6 : iv === 8 && c.q === 'aug' ? 4 : [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6][iv], l = (li + st) % 7, df = ((pc - LETPC[l] + 18) % 12) - 6;
  return Math.abs(df) > 1 ? plain : L[l] + (df > 0 ? '♯' : df < 0 ? '♭' : '');
}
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
// deux lecteurs derrière la même façade : le fichier d'origine (<audio>), ou le mixeur des pistes séparées (Web Audio)
const el = new Audio(), MX = LVMix;
const audio = {
  get currentTime() { return MX.on ? MX.time() : el.currentTime; }, set currentTime(t) { if (MX.on) MX.seek(t); else el.currentTime = t; },
  get paused() { return MX.on ? !MX.playing : el.paused; }, get ended() { return MX.on ? !MX.playing && MX.time() >= MX.dur - 0.05 : el.ended; },
  get duration() { return el.duration; }, get src() { return el.src; }, set src(u) { el.src = u; },
  get playbackRate() { return PF.speed; }, set playbackRate(v) { el.playbackRate = v; MX.setRate(v); },
  set volume(v) { el.volume = v; MX.setVol(v); }, set muted(v) { el.muted = v; MX.setMuted(v); },
  play() { return MX.on ? MX.play() : el.play(); }, pause() { if (MX.on) MX.pause(); else el.pause(); },
  addEventListener(...a) { el.addEventListener(...a); },
};
const cur = () => SCR.on ? SCR.t : audio.currentTime || 0; // position affichée : celle du doigt pendant un déplacement
const durOf = () => (W && (W.dur || W.beats[W.beats.length - 1])) || (isFinite(audio.duration) ? audio.duration : 0) || 0;
el.preload = 'auto';
try { el.preservesPitch = true; el.mozPreservesPitch = true; el.webkitPreservesPitch = true; } catch (e) {}
let actx = null, master = null;
function ac() {
  if (!actx) {
    const A = window.AudioContext || window.webkitAudioContext;
    actx = new A();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} // iPhone : jouer même en mode silencieux
    const comp = actx.createDynamicsCompressor();
    master = actx.createGain(); master.gain.value = 0.5;
    master.connect(comp); comp.connect(actx.destination);
    LVSon.init(actx); LVSon.real(PF.real); LVSon.metVol(PF.metv); [['piano', 'vp'], ['basse', 'vb'], ['guitare', 'vg']].forEach(([i, v]) => LVSon.vol(i, PF[v]));
  }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
const cents = () => (W && W.tuning) || 0;
const bassMidi = c => { let b = 36 + bassPc(c); if (b < 40) b += 12; return b - 12 < 28 ? b : b - 12; }; // vraie basse : du Mi grave (28) au Ré♯
// notes de la guitare, corde par corde (grave vers aigu) : la position affichée à l'écran
function guitarNotes(c) {
  const sh = guitarShapes((c.r + TR + 120) % 12, cq(c), bassPc(c))[0];
  return sh ? sh.fr.map((f, i) => f < 0 ? -1 : GT[i] + f).filter(m => m > 0) : voice(cpcs(c), null);
}
function strum(c, t, dur, vel, up, mute) { let n = guitarNotes(c); if (up) n = n.slice(-4).reverse(); n.forEach((m, i) => LVSon.play('guitare', m, t + i * (up ? 0.009 : 0.013), dur, vel * (up ? 0.75 : 1) * (1 - i * 0.02), cents(), mute)); }
// ce que jouent les instruments sur le temps k : accord plaqué, arpège ou rythme
const GRY = { 4: [[[0, 1]], [[0, 0.85], [0.5, -0.6]], [[0.5, -0.7]], [[0, 0.85], [0.5, -0.6]]], 3: [[[0, 1]], [[0, 0.75], [0.5, -0.55]], [[0, 0.75], [0.5, -0.55]]], 6: [[[0, 1]], [], [[0, -0.5]], [[0, 0.85]], [], [[0, -0.55]]], 2: [[[0, 1]], [[0, 0.8], [0.5, -0.55]]] };
function playBeat(k, at, rate) {
  const ci = vAtBeat(k), c = ci >= 0 ? CH()[ci] : null; if (!c || c.q === 'N') return;
  const first = c.b === k, p = k >= W.down ? posOf(k) : 0, bar0 = p === 0, bl = (k + 1 < W.beats.length ? bt(k + 1) - bt(k) : 60 / W.bpm) / rate, T = o => at(bt(k)) + o * bl, left = (bt(c.e) - bt(k)) / rate;
  const toBar = (W.bpb - p) * bl, hold = Math.min(left, toBar), st = PF.sty, tu = cents();
  if (first || !SCH.pv) SCH.pv = voice(cpcs(c), SCH.pv); const v = SCH.pv;
  if (PF.jp) {
    if (st === 'plaque') { if (first || bar0) v.forEach((m, i) => LVSon.play('piano', m, T(0) + i * 0.004, hold, first ? 0.62 : 0.5, tu)); }
    else if (st === 'arpege') { const seq = v.concat([v[0] + 12]), n = (k - c.b) * 2; [0, 1].forEach(j => { const q = (n + j) % (2 * seq.length - 2), m = seq[q < seq.length ? q : 2 * seq.length - 2 - q]; LVSon.play('piano', m, T(j * 0.5), Math.min(left - j * 0.5 * bl, bl * 1.6), j ? 0.46 : 0.58, tu); }); }
    else { if (first || p % 2 === 0) v.forEach(m => LVSon.play('piano', m, T(0), Math.min(left, bl * 0.9), bar0 || first ? 0.6 : 0.48, tu)); if (p % 2 === 1 && left > bl * 0.6 && W.bpb !== 6) v.slice(1).forEach(m => LVSon.play('piano', m, T(0.5), bl * 0.35, 0.36, tu)); }
  }
  if (PF.jg) {
    if (st === 'plaque') { if (first || bar0) strum(c, T(0), hold, 0.62, false); }
    else if (st === 'arpege') { const g = guitarNotes(c), hi = g.slice(-3), seq = [g[0], hi[0], hi[1] || hi[0], hi[2] || hi[0], hi[1] || hi[0], hi[0]], n = (k - c.b) * 2; [0, 1].forEach(j => LVSon.play('guitare', n + j === 0 || (bar0 && j === 0) ? seq[0] : seq[1 + (n + j - 1) % 5], T(j * 0.5), Math.min(left - j * 0.5 * bl, bl * 2), j ? 0.5 : 0.64, tu)); }
    else { const pat = GRY[W.bpb] || GRY[4], hits = pat[p % pat.length]; hits.forEach(([o, f]) => { if (left > o * bl) strum(c, T(o), Math.min(left - o * bl, bl * 0.95), Math.abs(f) * 0.62, f < 0); }); if (first && !hits.some(h => h[0] === 0)) strum(c, T(0), Math.min(left, bl * 0.5), 0.55, false); }
  }
  if (PF.jb) {
    const b = bassMidi(c), fifth = c.bs == null && Q[cq(c)].includes(7) ? (b + 7 <= 47 ? b + 7 : b - 5) : b;
    if (st === 'plaque') { if (first || bar0) LVSon.play('basse', b, T(0), hold * 0.96, 0.72, tu); }
    else if (st === 'arpege') { if (first || bar0) LVSon.play('basse', b, T(0), Math.min(hold, bl * 1.9), 0.72, tu); else if (W.bpb > 2 && p === Math.floor(W.bpb / 2)) LVSon.play('basse', fifth, T(0), Math.min(left, bl * 1.6), 0.6, tu); }
    else { if (first || bar0) LVSon.play('basse', b, T(0), Math.min(left, bl * 0.95), 0.76, tu); else if (p === Math.floor(W.bpb / 2) && W.bpb > 2) LVSon.play('basse', b, T(0), Math.min(left, bl * 0.9), 0.66, tu); if (p % 2 === 1 && W.bpb !== 6 && left > bl * 0.6) LVSon.play('basse', p === W.bpb - 1 ? fifth : b, T(0.5), bl * 0.42, 0.5, tu); }
  }
}
function hearChord(c) {
  if (!c || c.q === 'N') return;
  ac(); const t = actx.currentTime + 0.03, tu = cents(), any = PF.jp || PF.jg || PF.jb;
  if (PF.jp || !any) voice(cpcs(c), null).forEach((m, i) => LVSon.play('piano', m, t + i * 0.004, 1.5, 0.6, tu));
  if (PF.jg) strum(c, t, 1.5, 0.6, false);
  if (PF.jb || !any) LVSon.play('basse', bassMidi(c), t, 1.4, 0.7, tu);
}
// prépare les notes du chant par petits morceaux, quand le navigateur est libre
let WARM = 0;
function warmNotes() {
  if (!W || !actx || !PF.syn) return;
  const me = ++WARM, todo = new Map(), add = (i, m) => todo.set(i + m, [i, m]); let pv = null;
  CH().forEach(c => { if (c.q === 'N') return; pv = voice(cpcs(c), pv); if (PF.jp) { pv.forEach(m => add('piano', m)); add('piano', pv[0] + 12); } if (PF.jb) { const b = bassMidi(c); add('basse', b); add('basse', b + 7 <= 47 ? b + 7 : b - 5); } if (PF.jg) guitarNotes(c).forEach(m => add('guitare', m)); });
  const list = Array.from(todo.values()), idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 400 }) : f => setTimeout(f, 30);
  const step = () => { if (me !== WARM) return; while (list.length) { const [i, m] = list.shift(); if (LVSon.warm(i, m)) break; } if (list.length) idle(step); };
  idle(step);
}

/* ---------- repères de temps ---------- */
function bIdx(t) { const b = W.beats; if (t < b[0]) return 0; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m] <= t) lo = m; else hi = m - 1; } return lo; }
function cAtBeat(k) { const ch = W.chords; let lo = 0, hi = ch.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ch[m].b <= k) { r = m; lo = m + 1; } else hi = m - 1; } return (r >= 0 && ch[r].e > k) ? r : -1; }
function cStartAt(k) { const i = cAtBeat(k); return (i >= 0 && W.chords[i].b === k) ? i : -1; }
/* ---------- niveaux de grille ----------
   3 Avancé = la grille enregistrée (référence, telle quelle). 2 Intermédiaire et 1 Débutant en sont déduits, pour l'affichage
   et les sons seulement. On corrige toujours la référence : chaque accord affiché garde « src », l'accord de référence dessous.
   Champ « lv » d'un accord (1 par défaut) : niveau minimal où il apparaît (un accord de passage : lv 3). */
const NIV = { 1: 'Débutant', 2: 'Intermédiaire', 3: 'Avancé' };
const lvlOf = () => (PF.niv === 1 || PF.niv === 2) ? PF.niv : 3;
const Q2 = { '9': '7', m9: 'm7', maj9: 'maj7', '13': '7', add9: '', '6': '', m6: 'm' };
const q1 = q => q === 'N' ? 'N' : ['m', 'm7', 'm9', 'm6'].includes(q) ? 'm' : ['dim', 'dim7', 'm7b5'].includes(q) ? 'dim' : q === 'aug' ? 'aug' : '';
let CHV = null;
function CH() {
  if (!W) return [];
  const L = lvlOf(); if (L === 3) return W.chords;
  if (!CHV || CHV.L !== L || CHV.src !== W.chords || CHV.n !== W.chords.length) CHV = { L, src: W.chords, n: W.chords.length, list: reduceChords(W.chords, L) };
  return CHV.list;
}
function reduceChords(src, L) {
  let out = [], gap = null;
  src.forEach((c, i) => {
    if ((c.lv || 1) > L) { const p = out[out.length - 1]; if (p && p.e === c.b) p.e = c.e; else if (gap == null) gap = c.b; return; } // caché : le précédent le couvre
    const o = Object.assign({}, c, { src: i, q: L === 1 ? q1(c.q) : (Q2[c.q] != null ? Q2[c.q] : c.q) });
    if (L === 1) delete o.bs;
    if (gap != null) { o.b = Math.min(o.b, gap); gap = null; }
    out.push(o);
  });
  if (L === 1 && out.length) { // au plus un changement par demi-mesure : l'accord qui y dure le plus l'emporte
    const h = W.bpb % 2 === 0 ? W.bpb / 2 : W.bpb, last = W.beats.length - 1, wins = [], res = [];
    if (W.down > 0) wins.push([0, W.down]);
    for (let a = W.down; a < last; a += h) wins.push([a, Math.min(last, a + h)]);
    let j0 = 0;
    wins.forEach(([a, z]) => {
      let best = null, bo = 0;
      while (j0 < out.length && out[j0].e <= a) j0++;
      for (let j = j0; j < out.length && out[j].b < z; j++) { const ov = Math.min(out[j].e, z) - Math.max(out[j].b, a); if (ov > bo) { bo = ov; best = out[j]; } }
      if (!best) return;
      const p = res[res.length - 1];
      if (p && p.e === a && p.src === best.src) { p.e = z; return; }
      res.push(Object.assign({}, best, { b: p && p.e === a ? a : Math.max(a, best.b), e: z }));
    });
    out = res;
  }
  const m = []; // accords pareils qui se suivent : un seul
  out.forEach(c => { const p = m[m.length - 1]; if (p && p.e === c.b && p.r === c.r && p.q === c.q && (p.bs == null ? -1 : p.bs) === (c.bs == null ? -1 : c.bs)) { p.e = c.e; if (c.cf != null && (p.cf == null || c.cf < p.cf)) p.cf = c.cf; } else m.push(Object.assign({}, c)); });
  return m;
}
function vAtBeat(k) { const ch = CH(); let lo = 0, hi = ch.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ch[m].b <= k) { r = m; lo = m + 1; } else hi = m - 1; } return (r >= 0 && ch[r].e > k) ? r : -1; }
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
new MutationObserver(() => { const b = $('#sheet').firstElementChild; if (b && !$('#sheet').hidden) { anim(b, [{ transform: isPhone() ? 'translateY(40px)' : 'translateY(10px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220); anim($('#sheet'), [{ backgroundColor: 'rgba(10,13,18,0)' }, {}], 180); } }).observe($('#sheet'), { attributes: true, attributeFilter: ['hidden'] });
/* Toutes les fenêtres : un ✕ toujours visible en haut (le bouton du bas pouvait être hors de l'écran),
   et sur téléphone, glisser la fenêtre vers le bas la ferme. Les deux font comme toucher le fond : rien n'est validé. */
function sheetX() {
  const b = $('#sheet').firstElementChild; if (!b || $('#sheet').hidden || b.querySelector(':scope > .shx')) return;
  b.insertAdjacentHTML('afterbegin', '<button type="button" class="ic sm shx" aria-label="Fermer" title="Fermer (Échap)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>');
}
new MutationObserver(sheetX).observe($('#sheet'), { attributes: true, attributeFilter: ['hidden'], childList: true });
$('#sheet').addEventListener('click', e => { if (e.target.closest('.shx')) closeSheet(); });
(() => {
  let y0 = null, dy = 0, box = null;
  const sh = $('#sheet');
  sh.addEventListener('touchstart', e => {
    box = sh.firstElementChild; y0 = null;
    if (!isPhone() || !box || e.touches.length > 1 || box.scrollTop > 0 || e.target.closest('input,textarea,select,[contenteditable]')) return;
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  sh.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0 || box.scrollTop > 0) { if (dy < 0) y0 = null; box.style.transform = ''; return; }
    e.preventDefault(); box.style.transition = 'none'; box.style.transform = `translateY(${dy}px)`;
  }, { passive: false });
  const end = () => {
    if (y0 == null || !box) return; y0 = null;
    box.style.transition = '';
    if (dy > 110) { const b = box, a = anim(b, [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(110%)' }], 180); b.style.transform = 'translateY(110%)'; Promise.resolve(a && a.finished).catch(() => {}).then(() => { if (b.isConnected) closeSheet(); }); }
    else if (dy > 0) { anim(box, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], 260, SPRING); box.style.transform = ''; }
    dy = 0;
  };
  sh.addEventListener('touchend', end); sh.addEventListener('touchcancel', end);
})();
function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; if (sheetResolve) { const r = sheetResolve; sheetResolve = null; r(false); } }
function askConfirm(msg, ok, items, safe) {
  return new Promise(res => {
    const s = $('#sheet');
    s.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h2>Confirmer</h2><p class="mute" style="margin-top:10px">${esc(msg)}</p>${items && items.length ? `<ul class="cfl">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<div class="acts"><button type="button" class="btn" data-x>Annuler</button><button type="button" class="btn ${safe ? 'pri' : 'red'}" data-ok>${esc(ok)}</button></div></div>`;
    s.hidden = false; sheetResolve = res;
    s.querySelector('[data-ok]').addEventListener('click', () => { sheetResolve = null; closeSheet(); res(true); });
    s.querySelector('[data-x]').addEventListener('click', closeSheet);
    s.querySelector('[data-x]').focus(); // Entrée ou Espace par mégarde = ne rien faire
  });
}
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

/* ---------- studio : rendu ---------- */
const TL = { pps: PF.zoom, view: 0, sel: -1, w: 0, h: 0, need: true, hold: false, ez: null, over: 0, ov: 0 };
const ROW = { rh: 24, wy: 28, wh: 70, cy: 106, ch: 80 };
const LOOP = { on: false, a: 0, b: 0, in: false };
const NOW = { ci: -2, bi: -1, li: -2, ln: -2 };
const IV = { prev: null, keys: null };
const SCH = { last: -1, mt: -1, pv: null };
function schReset(t) { SCH.last = W ? bIdx(t) - 1 : -1; SCH.mt = t - 0.03; SCH.pv = null; SCH.off = null; LVSon.hush(); }
const tl = $('#tl'), g = tl.getContext('2d');

// canOwn : supprimer, lancer l'IA (la personne qui a ajouté le chant, ou l'admin) ; canWrite : corriger, vérifier, enregistrer
function canOwn() { if (!W) return false; if (!W.id) return true; return K.on && (W.uid === K.uid || K.owner); }
function canWrite() { return canOwn() || !!(W && K.on && K.partage); }
/* ---------- modes : « Travailler » (jouer et répéter, rien ne peut changer le chant) ou « Modifier » (le studio complet) ----------
   Les droits (canOwn / canWrite) ne bougent pas : ils disent qui peut enregistrer. Le mode Travailler ajoute un verrou
   par-dessus : pas de correction (editing() reste faux), pas de structure, de paroles, d'IA, d'enregistrement, d'annulation. */
let MODE = 'edit';
const travail = () => MODE === 'play';
// changements faits par la personne (en Travailler, seule la grille posée automatiquement par l'IA peut être « non enregistrée »)
const userDirty = () => !!(W && W.dirty && (!travail() || hasUndo()));
const whoName = id => { if (id && id === K.uid) return 'toi'; const p = id ? PROF[id] : null; return (p && p.name) || 'un membre'; };
// demande les noms qui manquent, puis rappelle fn
function needNames(ids, fn) {
  const miss = Array.from(new Set(ids.filter(x => x && x !== K.uid && !(x in PROF)))); if (!miss.length || !K.on) return;
  miss.forEach(id => { PROF[id] = null; });
  LV.profiles(miss).then(ps => { Object.assign(PROF, ps || {}); fn(); }).catch(() => { miss.forEach(id => { delete PROF[id]; }); });
}
function markDirty() { if (!W) return; W.dirty = true; renderHead(); }
const snap = ch => JSON.stringify({ beats: W.beats, down: W.down, bpb: W.bpb, bpm: W.bpm, chords: ch || W.chords, key: W.key, keys: W.keys, sections: W.sections, lyrics: W.lyrics });
/* Chaque page annule seulement ce qui a été fait sur elle : « Annuler » de la grille ne touche jamais aux paroles, et l'inverse.
   Une entrée garde les champs concernés et les temps du moment (_b) : les paroles sont posées sur des temps, donc si les temps
   ont changé entre-temps (tempo ×2, ré-analyse), on les recale à la même seconde au lieu de les déplacer. */
const HF = { g: ['beats', 'down', 'bpb', 'bpm', 'chords', 'key', 'keys', 'sections'], l: ['lyrics'] };
const sameBeats = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));
function snapOf(f, over) { const o = { _b: W.beats }; f.forEach(k => { o[k] = over && k in over ? over[k] : W[k]; }); return JSON.stringify(o); }
function remapLyr(from) { if (!from) return; lyrLines().forEach(l => { if (l.b != null && from[l.b] != null) l.b = nearestBeat(from[l.b]); }); }
function histRestore(e) {
  const o = JSON.parse(e.s), before = W.beats;
  e.f.forEach(k => { W[k] = o[k]; });
  if (e.f.includes('lyrics')) { if (!sameBeats(o._b, W.beats)) remapLyr(o._b); }
  else if (!sameBeats(before, W.beats)) remapLyr(before);
}
function histPush(sc, e) { const h = H[sc]; h.u.push(e); if (h.u.length > 200) h.u.shift(); h.r = []; }
function pushUndo(sc, f) { sc = sc || 'g'; if (sc === 'g') pendDrop(true); f = f || HF[sc]; histPush(sc, { f, s: snapOf(f) }); }
const undoScope = () => W && $('#sbody').dataset.tab === 'lyr' ? 'l' : 'g';
const UNAME = { g: 'Grille', l: 'Paroles' };
function histStep(sc, back) {
  if (!W || travail()) return; sc = sc || undoScope();
  if (sc === 'g') { if (PEND || secDirty()) { pendDrop(true); return; } if (SECM) secClose(); }
  const h = H[sc], from = back ? h.u : h.r, to = back ? h.r : h.u; if (!from.length) { toast(`${UNAME[sc]} : rien à ${back ? 'annuler' : 'rétablir'}.`, 1500); return; }
  const e = from.pop(); to.push({ f: e.f, s: snapOf(e.f) }); histRestore(e);
  TL.sel = -1; if (sc === 'l') LY.sel = -1; markDirty(); syncDirty(); refreshAll(); toast(`${UNAME[sc]} : modification ${back ? 'annulée' : 'rétablie'}`, 1500);
}
const undo = sc => histStep(sc, true), redo = sc => histStep(sc, false);

/* ---------- garde-fous : rien n'est gardé sans « Appliquer » ---------- */
let PEND = null; // changement d'accord en préparation : { base, sel }
function pendBegin() { if (!PEND) { PEND = { base: JSON.stringify(W.chords), sel: TL.sel }; ED.t = performance.now(); } }
function pendShow() { ED.t = performance.now(); if (PEND && JSON.stringify(W.chords) === PEND.base) PEND = null; preview(true); }
function pendDrop(say) {
  if (SECM) secClose(say);
  if (!PEND) return; const p = PEND; PEND = null; ED.all = null;
  W.chords = JSON.parse(p.base); if (TL.sel >= 0) TL.sel = p.sel; preview(false);
  if (say) toast("Changement non appliqué : l'accord est resté comme avant.", 3000);
}
function pendBlock() { toast("Ce changement n'est pas encore gardé : touche « Appliquer » ou « Ne pas garder ».", 3500); const b = $('#ed .ed-pend'); if (b) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); } }
async function pendApply() {
  if (!PEND) return;
  const base = JSON.parse(PEND.base), key = c => [c.b, c.e, c.r, c.q, c.bs == null ? '' : c.bs].join(), had = new Set(base.map(key)), n = W.chords.filter(c => !had.has(key(c))).length;
  const c = W.chords[TL.sel], o = base[PEND.sel], lab = o && clab(o) !== clab(c) ? `${clab(o)} → ${clab(c)}` : o && (o.lv || 1) !== (c.lv || 1) ? `Visible dès : ${NIV[c.lv || 1]}` : 'Durée modifiée';
  if (ED.all && n > 1 && !(await askConfirm(`Changer ${n} accords d'un coup (${lab}) ?`, `Changer les ${n}`, null, true))) return;
  if (!PEND) return;
  histPush('g', { f: HF.g, s: snapOf(HF.g, { chords: base }) }); PEND = null; ED.all = null; ED.t = performance.now();
  markDirty(); preview(false); $$('#gridv .sel').forEach(x => okPop(x)); toast(`${lab}${n > 1 && !/^Dur/.test(lab) ? ` (${n} accords)` : ''} : appliqué.`, 2000);
}
// point de départ de la séance (ouverture ou dernier enregistrement)
function markStart(auto) { if (W) W.start = { s: snap(), dirty: !!W.dirty, auto: !!auto, ok: W.ok, okBy: W.okBy, okAt: W.okAt, av: W.auto, tuning: W.tuning, inf: infOf(W) }; }
const infOf = S => [S.title, S.artist, S.style, S.levelSrc === 'manual' ? S.level : ''].join('|');
const plur = (n, a, b) => `${n} ${n > 1 ? b : a}`;
// ce qui a changé depuis l'ouverture, en clair
function changesOf() {
  if (!W || !W.start) return [];
  const p = JSON.parse(W.start.s), out = [], key = c => [c.b, c.e, c.r, c.q, c.bs == null ? '' : c.bs, c.lv || 1].join(), J = JSON.stringify;
  if (W.start.auto) out.push("Nouvelle grille de l'IA");
  if (J(p.beats) !== J(W.beats) || p.bpb !== W.bpb || p.down !== W.down) out.push('Tempo ou mesures modifiés');
  const had = new Map(p.chords.map(c => [key(c), c])), n = W.chords.filter(c => !had.has(key(c))).length, v = W.chords.filter(c => { const o = had.get(key(c)); return o && o.cf != null && o.cf < DOUBT && c.cf === 1; }).length;
  if (n) out.push(plur(n, 'accord changé', 'accords changés')); else if (p.chords.length !== W.chords.length) out.push('Accords changés');
  if (v) out.push(plur(v, 'accord validé', 'accords validés'));
  if (J(p.keys) !== J(W.keys)) out.push('Tonalité modifiée');
  if (J(p.sections) !== J(W.sections)) out.push('Sections modifiées');
  const lk = l => l.t + '|' + (l.b == null ? '' : l.b), a = ((p.lyrics && p.lyrics.lines) || []).filter(l => l.t), b = lyrLines().filter(l => l.t), la = new Set(a.map(lk)), lb = new Set(b.map(lk)), m = b.filter(l => !la.has(lk(l))).length, d = Math.max(0, a.length - b.length);
  if (m) out.push(plur(m, 'ligne de paroles changée', 'lignes de paroles changées'));
  if (d) out.push(plur(d, 'ligne de paroles retirée', 'lignes de paroles retirées'));
  if (!!W.ok !== !!W.start.ok) out.push(W.ok ? 'Grille marquée vérifiée' : "Grille qui n'est plus marquée vérifiée");
  if (W.start.inf !== infOf(W)) out.push('Infos du chant');
  return out;
}
// revenu exactement à l'ouverture (ou au dernier enregistrement) : plus « Modifié »
function syncDirty() { if (W && W.start && !changesOf().filter(x => !/^Nouvelle grille/.test(x)).length && W.dirty !== W.start.dirty) { W.dirty = W.start.dirty; renderHead(); } }
async function abandon() {
  if (!W || !W.start) return; pendDrop(false);
  const ch = changesOf().filter(x => !/^Nouvelle grille/.test(x));
  if (!ch.length) { syncDirty(); toast("Tu n'as rien changé depuis l'ouverture ou le dernier enregistrement.", 3000); return; }
  if (!(await askConfirm("Abandonner tes corrections et revenir à l'ouverture du chant (ou au dernier enregistrement) ?", 'Abandonner', ch))) return;
  const s = W.start; pushUndo(); pushUndo('l'); Object.assign(W, JSON.parse(s.s), { ok: s.ok, okBy: s.okBy, okAt: s.okAt, auto: s.av, tuning: s.tuning }); W.dirty = s.dirty; TL.sel = -1; LY.sel = -1; refreshAll(); toast('Corrections abandonnées. « Annuler » les remet.', 3500);
}
// versions du chant gardées sur cet appareil : à l'ouverture et à chaque enregistrement
const HIST = 'levilab-versions';
function readHist() { try { const h = JSON.parse(localStorage.getItem(HIST) || '{}'); return h && typeof h === 'object' ? h : {}; } catch (e) { return {}; } }
function keepVersion(id, detail, by) {
  if (!id || !detail) return;
  const h = readHist(), d = Object.assign({}, detail), at = +detail.updated || Date.now(); delete d.auto;
  h[id] = [{ at, by: by || null, d }].concat((h[id] || []).filter(x => x && x.at !== at)).sort((x, y) => y.at - x.at).slice(0, 5);
  for (let k = 0; k < 30; k++) {
    try { localStorage.setItem(HIST, JSON.stringify(h)); return; }
    catch (e) { const o = Object.keys(h).filter(x => x !== id).sort((x, y) => h[x][0].at - h[y][0].at)[0]; if (o) delete h[o]; else if (h[id].length > 1) h[id].pop(); else return; }
  }
}
function openVersions() {
  if (!W || !W.id) return; pendDrop(false);
  const L = readHist()[W.id] || [], s = $('#sheet');
  s.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="vsh"><h2 id="vsh">Versions précédentes</h2><p class="mute sm" style="margin:8px 0 12px">Versions de la bibliothèque vues sur cet appareil. En reprendre une ne change rien pour les autres tant que tu n'enregistres pas.</p>
    ${L.length ? `<ul class="vers">${L.map((v, i) => `<li><span><b>${esc(new Date(v.at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }))}</b><small>${v.by ? 'par ' + esc(whoName(v.by)) + ' · ' : ''}${plur((v.d.chords || []).length, 'accord', 'accords')} · ${plur(((v.d.lyrics && v.d.lyrics.lines) || []).filter(l => l.t).length, 'ligne', 'lignes')}${v.d.ok ? ' · vérifiée' : ''}</small></span><button type="button" class="btn sm" data-v="${i}">Reprendre</button></li>`).join('')}</ul>` : '<p>Aucune version gardée pour ce chant.</p>'}
    <div class="acts"><button type="button" class="btn pri" data-x>Fermer</button></div></div>`;
  s.hidden = false; s.querySelector('[data-x]').addEventListener('click', closeSheet); s.querySelector('[data-x]').focus();
  s.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', async () => {
    const v = L[+b.dataset.v]; closeSheet();
    if (!(await askConfirm("Reprendre cette version ? Elle remplace la grille et les paroles à l'écran (tu pourras annuler).", 'Reprendre', null, true))) return;
    try {
      const x = fromDetail(v.d, W.uid, W.id, W.audioPath, W.ia); pushUndo(); pushUndo('l');
      ['beats', 'down', 'bpb', 'bpm', 'chords', 'key', 'keys', 'sections', 'lyrics', 'tuning'].forEach(k => { W[k] = x[k]; });
      W.ok = false; TL.sel = -1; LY.sel = -1; loopOff(); markDirty(); refreshAll(); toast("Version reprise à l'écran. Enregistre pour la partager.", 4000);
    } catch (e) { toast('Cette version est illisible.'); }
  }));
}
window.addEventListener('beforeunload', e => { if (W && (PEND || secDirty() || (W.dirty && hasUndo()))) { e.preventDefault(); e.returnValue = ''; } });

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
  $('#sartist').textContent = W.artist || `${keyLabel(W.key)} · ${Math.round(W.bpm)} BPM`;
  $('#sinfo').innerHTML = (W.keys.length > 1 ? `<span data-ed="tools">Tonalités <b>${esc(W.keys.map(keyShort).join(' → '))}</b></span>` : `<span data-ed="tools">Tonalité <b>${esc(keyLabel(W.key))}</b></span>`) + `<span data-ed="tools"><b>${Math.round(W.bpm)}</b> BPM</span><span data-ed="tools"><b>${W.bpb}</b> temps par mesure</span><span data-ed="infos">${esc(W.style)}</span><button type="button" class="lvchip" data-lvl title="Voir comment le niveau est calculé">Niveau <b>${esc(W.level)}</b>${W.levelSrc === 'manual' ? '' : ' · auto'}</button>` + (W.tuning ? `<span title="L'enregistrement n'est pas accordé sur La 440 : le piano et les accords joués s'alignent dessus">Accordage <b>${W.tuning > 0 ? '+' : ''}${W.tuning}</b> centièmes</span>` : '');
  const st = $('#sstate'), b = $('#bsave'), vb = $('#bverif');
  if (W.id && K.on) {
    const ids = [W.uid, W.ok ? W.okBy : null, W.majPar], t = [];
    if (W.uid !== K.uid) t.push(`Ajouté par <b>${esc(whoName(W.uid))}</b>`);
    if (W.ok && W.okBy) t.push(`Vérifié par <b>${esc(whoName(W.okBy))}</b>`);
    if (W.majPar && !(W.majPar === W.uid && W.uid === K.uid)) t.push(`Dernière correction : <b>${esc(whoName(W.majPar))}</b>`);
    if (t.length) $('#sinfo').insertAdjacentHTML('beforeend', t.map(x => `<span>${x}</span>`).join(''));
    const S = W; needNames(ids, () => { if (W === S) renderHead(); });
  }
  vb.textContent = W.ok ? 'Grille vérifiée ✓ (annuler)' : 'Marquer la grille vérifiée'; vb.setAttribute('aria-pressed', String(!!W.ok)); vb.disabled = !canWrite();
  $('#bundo').disabled = !hasUndo(); $('#lyundo').disabled = !H.l.u.length; $('#bundo2').hidden = $('#bredo').hidden = travail(); /* toujours là en Modifier, grisés s'il n'y a rien */ $('#bundo2').disabled = !H.g.u.length; $('#bredo').disabled = !H.g.r.length; $('#bvers').disabled = !W.id;
  if (!canWrite()) { st.className = 'badge'; st.textContent = 'Lecture seule'; }
  else if (!W.id) { st.className = 'badge warn'; st.textContent = 'Pas encore enregistré'; }
  else if (W.dirty) { st.className = 'badge warn'; st.textContent = 'Modifié'; }
  else if (W.ok) { st.className = 'badge ok'; st.textContent = 'Grille vérifiée'; }
  else { st.className = 'badge'; st.textContent = 'Enregistré'; }
  b.hidden = !canWrite() || (!!W.id && !W.dirty); b.disabled = SAVING; b.textContent = SAVING ? 'Enregistrement…' : 'Enregistrer';
  if (!canWrite()) $('#sartist').textContent = 'Lecture seule · ' + (W.artist || "ajouté par quelqu'un d'autre");
  $('#resume').hidden = !W; $('#rtitle').textContent = (W.title || 'Sans titre') + (W.dirty ? ' · modifié' : '');
  syncModeSw(); syncQuick();
}
function renderTools() {
  if (!W) return;
  const keys = [];
  for (const mode of ['maj', 'min']) for (let p = 0; p < 12; p++) keys.push(`<option value="${p}|${mode}"${W.key.pc === p && W.key.mode === mode ? ' selected' : ''}>${esc(nm(p, mode === 'min' ? p + 3 : p))} ${mode === 'min' ? 'mineur' : 'majeur'}</option>`);
  $('#tools').innerHTML = `<div class="th"><b>Tempo, mesures et tonalité</b><button type="button" class="ic sm" data-t="close" aria-label="Fermer" title="Fermer (Échap)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
  <div class="g"><span>Tempo</span><b>${Math.round(W.bpm)} BPM</b><button type="button" class="btn sm" data-t="x2" title="Le tempo trouvé est deux fois trop lent">×2</button><button type="button" class="btn sm" data-t="d2" title="Le tempo trouvé est deux fois trop rapide">÷2</button></div>
  <div class="g"><span>Premier temps</span><button type="button" class="btn sm" data-t="dl" aria-label="Décaler le premier temps vers la gauche">←</button><button type="button" class="btn sm" data-t="dr" aria-label="Décaler le premier temps vers la droite">→</button></div>
  <div class="g"><label for="tbpb"><span>Temps par mesure</span></label><select id="tbpb">${[2,3,4,6].map(n => `<option${n === W.bpb ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
  <div class="g"><label for="tkey"><span>${W.keys.length > 1 ? 'Tonalité de départ' : 'Tonalité'}</span></label><select id="tkey">${keys.join('')}</select></div>
  <div class="g"><span>Modulations</span>${W.keys.length > 1 ? W.keys.slice(1).map((k, i) => `<button type="button" class="btn sm" data-t="kdel" data-i="${i + 1}" title="Supprimer cette modulation">Mesure ${barOf(k.b)} : ${esc(keyShort(k))} ×</button>`).join('') : '<span class="mute sm" style="font-weight:400">aucune (à ajouter depuis un accord, « Plus »)</span>'}</div>
  <div class="g"><span>Détection</span><button type="button" class="btn sm" data-t="reanalyse" title="Relance la détection avec la dernière version de l'analyse">Ré-analyser l'audio</button></div>`;
}
// all : accords pareils figés au moment où on coche, pour ne jamais emporter un accord déjà bon
const ED = { all: null, more: false, on: null, t: 0 };
const edList = c => { const l = ED.all && ED.all.includes(c) ? ED.all.filter(x => W.chords.includes(x)) : null; if (!l) ED.all = null; return l || [c]; };
const editing = () => !!W && !travail() && ED.on !== false; // en Modifier, toucher un accord ouvre sa correction ; jamais en Travailler
const sameCh = (a, b) => a.r === b.r && a.q === b.q && (a.bs == null ? a.r : a.bs) === (b.bs == null ? b.r : b.bs);
function renderEditor() {
  const ed = $('#ed'), open = !!W && TL.sel >= 0 && TL.sel < W.chords.length;
  $('#sbody').dataset.edit = open ? '1' : '0'; markSel();
  if (!open) { ed.hidden = true; ed.innerHTML = ''; return; }
  const keep = Array.from(ed.querySelectorAll('[data-keep]')).map(x => x.scrollLeft), top = ed.scrollTop;
  ed.hidden = false;
  const c = W.chords[TL.sel], sk = spellKey(c.b), ck = keyAt(c.b), kb0 = barStart(c.b), nb = edList(c).length > 1 ? edList(c).length : W.chords.filter(x => sameCh(x, c)).length, N = c.q === 'N';
  const lab = p => esc(PF.nota === 'deg' ? DEG[(p - ck.pc + 12) % 12] : nm(p + TR, sk));
  const notes = Array.from({ length: 12 }, (_, i) => (ck.pc + i) % 12).map(p => `<button type="button" class="pick${!N && c.r === p ? ' on' : ''}" aria-pressed="${!N && c.r === p}" data-r="${p}">${lab(p)}</button>`).join('');
  const quals = QLIST.map(q => `<button type="button" class="pick${c.q === q ? ' on' : ''}" aria-pressed="${c.q === q}" data-q="${q}">${esc(QNAME[q])}</button>`).join('') + `<button type="button" class="pick${N ? ' on' : ''}" aria-pressed="${N}" data-q="N">Aucun</button>`;
  // basse : d'abord les notes de l'accord, puis les autres
  const ps = N ? [] : Q[c.q].map(i => (c.r + i) % 12), rest = Array.from({ length: 12 }, (_, i) => (c.r + i) % 12).filter(p => !ps.includes(p)), cb = c.bs == null ? c.r : c.bs;
  const bass = ps.concat(rest).map(p => `<button type="button" class="pick${cb === p ? ' on' : ''}" aria-pressed="${cb === p}" data-bs="${p}">${lab(p)}</button>`).join('');
  const doubt = isDoubt(c), left = W.chords.filter(isDoubt).length;
  let pend = '';
  if (PEND) { const o = JSON.parse(PEND.base)[PEND.sel], k = edList(c).length; pend = (o && clab(o) !== clab(c) ? `${esc(clab(o))} → <b>${esc(clab(c))}</b>` : o && (o.lv || 1) !== (c.lv || 1) ? `<b>Visible dès : ${NIV[c.lv || 1]}</b>` : '<b>Durée modifiée</b>') + (k > 1 ? ` × ${k}` : ''); }
  ed.innerHTML = `<div class="ed-hd"><button type="button" class="ic ghost" data-op="prev" aria-label="Accord précédent"${TL.sel ? '' : ' disabled'}><svg class="i" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button><h3>${esc(clab(c))}<span>mes. ${barOf(c.b) || 'intro'}${barOf(c.e - 1) !== barOf(c.b) ? '–' + barOf(c.e - 1) : ''} · ${c.e - c.b} temps</span></h3>
    <button type="button" class="ic ghost" data-op="listen" aria-label="Écouter l'accord"><svg class="i" viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10zM17 9c1.500 1.800 1.500 4.200 0 6"/></svg></button><button type="button" class="ic ghost" data-op="loop" aria-label="Boucler ce passage"><svg class="i" viewBox="0 0 24 24"><path d="M4 12V9a3 3 0 0 1 3-3h12l-3-3M20 12v3a3 3 0 0 1-3 3H5l3 3"/></svg></button><button type="button" class="ic ghost" data-op="next" aria-label="Accord suivant"${TL.sel < W.chords.length - 1 ? '' : ' disabled'}><svg class="i" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button><button type="button" class="ic ghost" data-op="close" aria-label="Fermer la correction"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    ${doubt && (c.alt || []).length ? `<div class="ed-sug" data-keep><span class="sm mute" style="align-self:center;flex:none">Ou bien</span>${c.alt.map((a, i) => `<button type="button" class="pick" data-sug="${i}">${esc(clab({ r: a[0], q: a[1], b: c.b }))}</button>`).join('')}</div>` : ''}
    <div class="ed-notes" role="group" aria-label="Note">${notes}</div>
    <div class="ed-line" data-keep role="group" aria-label="Type">${quals}</div>
    ${N ? '' : `<div class="ed-line" data-keep role="group" aria-label="Basse"><span class="l">Basse</span>${bass}</div>`}
    <div class="ed-line" role="group" aria-label="Visible dès le niveau"><span class="l">Visible dès</span>${[1, 2, 3].map(n => `<button type="button" class="pick${(c.lv || 1) === n ? ' on' : ''}" aria-pressed="${(c.lv || 1) === n}" data-lv="${n}">${NIV[n]}</button>`).join('')}</div>
    <div class="ed-foot"><button type="button" class="btn sm" data-op="more" aria-expanded="${ED.more}">${ED.more ? 'Moins' : 'Plus'}</button>${nb > 1 ? `<button type="button" class="btn sm" data-op="all" aria-pressed="${!!ED.all}"${PEND ? ' disabled' : ''}>Les ${nb} pareils</button>` : ''}${doubt && !PEND ? `<button type="button" class="btn sm" data-op="okchord">C'est juste</button>` : ''}${left && !PEND ? `<button type="button" class="btn sm" data-op="nextdoubt">${doubt ? 'Passer' : 'Suivant'} (${left})</button>` : ''}</div>
    ${ED.more ? `<div class="ed-more">
      <div class="row"><span>Début</span><span class="acts"><button type="button" class="btn sm" data-op="b-">← 1 temps</button><button type="button" class="btn sm" data-op="b+">1 temps →</button></span></div>
      <div class="row"><span>Fin</span><span class="acts"><button type="button" class="btn sm" data-op="e-">← 1 temps</button><button type="button" class="btn sm" data-op="e+">1 temps →</button></span></div>
      <div class="row"><span>Accord</span><span class="acts"><button type="button" class="btn sm" data-op="split">Couper</button><button type="button" class="btn sm" data-op="merge">Fusionner →</button></span></div>
      <div class="row"><label for="edkey">Tonalité dès la mesure ${barOf(kb0) || 1}</label><select id="edkey">${['maj', 'min'].flatMap(m => Array.from({ length: 12 }, (_, p) => `<option value="${p}|${m}"${ck.pc === p && ck.mode === m ? ' selected' : ''}>${esc(nm(p + TR, m === 'min' ? p + TR + 3 : p + TR))} ${m === 'min' ? 'mineur' : 'majeur'}</option>`)).join('')}</select></div>
      <div class="row"><label for="edsec">Section à la mesure ${barOf(kb0) || 1}</label><select id="edsec"><option value="">Commencer ici…</option>${SECNAMES.map(n => `<option>${n}</option>`).join('')}</select></div></div>` : ''}${pend ? `<div class="ed-pend" role="status"><span>${pend}<small>Pas encore gardé</small></span><button type="button" class="btn sm" data-op="cancel">Ne pas garder</button><button type="button" class="btn sm pri" data-op="apply">Appliquer</button></div>` : ''}`;
  ed.querySelectorAll('[data-keep]').forEach((x, i) => { if (keep[i]) x.scrollLeft = keep[i]; }); ed.scrollTop = top;
}
// l'accord corrigé est entouré dans la grille et reste visible au-dessus du panneau
function markSel() {
  $$('#gridv .sel').forEach(x => x.classList.remove('sel'));
  if (!W || TL.sel < 0 || PF.view !== 'grid') return;
  const els = $$(`#gridv [data-ci="${TL.sel}"]`); els.forEach(x => { x.classList.add('sel'); x.classList.toggle('pend', !!PEND); });
  if (els[0] && TL.sel !== markSel.last) requestAnimationFrame(() => { if (els[0].isConnected) els[0].closest('.gbar').scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' }); });
  markSel.last = TL.sel;
}

// couleur de chaque note selon son rôle dans l'accord (la même sur les trois instruments)
const FNCOL = { r: '#4f74ff', t: '#f0ad3c', q: '#25b98a', x: '#c873dd' };
const fnKey = iv => iv === 0 ? 'r' : iv === 3 || iv === 4 ? 't' : iv >= 6 && iv <= 8 ? 'q' : 'x';
const fnInk = k => k === 'r' ? '#fff' : '#14181d';
// écran de l'instrument : accord, notes, degrés et schéma
function screenHTML(c, extra) {
  if (!c || c.q === 'N') return '<b class="scn">–</b><span class="scs">Pas d\'accord</span>';
  const sk = spellKey(c.b), root = (c.r + TR + 120) % 12, bp = bassPc(c);
  return `<b class="scn">${esc(clab(c))}</b><span class="scl">${cpcs(c).map(p => { const iv = (p - root + 12) % 12; return `<i style="--k:${FNCOL[fnKey(iv)]}"><b>${esc(tone12(c, p))}</b>${fnLabel(iv)}</i>`; }).join('')}</span>${bp !== root ? `<span class="scs">Basse : ${esc(tone12(c, bp))}</span>` : ''}${extra || ''}`;
}
function buildPiano() {
  const wh = []; for (let m = 36; m <= 84; m++) if (!isB(m)) wh.push(m);
  let h = `<div class="istage"><div class="iscr"></div><div class="kbw"><div class="kb" style="--n:${wh.length}">` + wh.map(m => `<div class="wk${m === 60 ? ' c4' : ''}" data-m="${m}"><span></span><em></em></div>`).join('');
  for (let m = 36; m <= 84; m++) if (isB(m)) h += `<div class="bk" data-m="${m}" style="--i:${wh.indexOf(m - 1) + 1}"><span></span><em></em></div>`;
  h += `</div></div></div><p class="mute sm fcap">Rayé : basse, à la main gauche. Le trait sous une touche marque le do central.</p>`;
  $('#iview').innerHTML = h; IV.keys = $$('#iview [data-m]');
}
function lightPiano(c) {
  if (!IV.keys || !IV.keys.length || !IV.keys[0].isConnected) buildPiano();
  const on = new Set(); let bs = -1, root = -1;
  if (c && c.q !== 'N') {
    const pcs = cpcs(c); root = (c.r + TR + 120) % 12;
    if (PF.oct) { for (let m = 36; m <= 84; m++) if (pcs.includes(m % 12)) on.add(m); }
    else { const v = voice(pcs, IV.prev); IV.prev = v; v.forEach(m => on.add(m)); bs = 36 + bassPc(c); if (bs < 40) bs += 12; }
  }
  const sk = spellKey(c ? c.b : undefined);
  $('#iview .iscr').innerHTML = screenHTML(c);
  IV.keys.forEach(el => {
    const m = +el.dataset.m, b = m === bs, show = on.has(m) || b, iv = root >= 0 ? (m % 12 - root + 12) % 12 : 0, k = fnKey(iv);
    el.classList.toggle('on', show); el.classList.toggle('bs', b && !on.has(m));
    if (show) { el.style.setProperty('--k', FNCOL[k]); el.style.setProperty('--ki', fnInk(k)); }
    el.children[0].textContent = show ? tone12(c, m) : '';
    el.children[1].textContent = show && root >= 0 ? fnLabel(iv) : '';
  });
  const w = $('#iview .kbw'), lit = IV.keys.filter(el => el.classList.contains('on') && !el.classList.contains('bs'));
  if (w && !PF.oct && lit.length && w.scrollWidth > w.clientWidth + 4) { const a = lit[0].offsetLeft, b = lit[lit.length - 1].offsetLeft + lit[lit.length - 1].offsetWidth; w.scrollTo({ left: Math.max(0, (a + b) / 2 - w.clientWidth / 2), behavior: RM ? 'auto' : 'smooth' }); }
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
// autres façons de jouer l'accord à la guitare : position de base, puis barrés en forme de Mi et de La
function guitarShapes(r, q, bass) {
  const out = [], add = x => { if (x && x.fr.every(f => f <= 16) && !out.some(y => y.fr.join() === x.fr.join())) out.push(x); };
  add(guitarShape(r, q, bass));
  for (const [tab, o] of [[GE, 4], [GA, 9]]) {
    if (!tab[q]) continue;
    const base = (r - o + 12) % 12 || 12, off = P(tab[q][0]), fg = P(tab[q][1]), sh = mk(off.map(f => f < 0 ? -1 : f + base), fg.map((g, k) => off[k] < 0 ? 0 : g));
    if (bass === r) add(sh); else { sh.need = QQ(r, q).filter(p => !(Q[q].length >= 4 && p === (r + 7) % 12)); try { add(withBass(sh, bass, GT)); } catch (e) {} }
  }
  return out;
}
// basse : la note de basse sur la corde choisie, avec les notes de l'accord à portée de main
function bassPositions(bass) {
  const fe = (bass - 4 + 12) % 12, fa = (bass - 9 + 12) % 12, up = fe <= fa ? [0, fe + 12] : [1, fa + 12];
  return [{ n: 'Mi', s: 0, f: fe }, { n: 'La', s: 1, f: fa }, { n: '+8', s: up[0], f: up[1] }].filter(p => p.f <= 17);
}
function bassBox(pcs, p) {
  const { s, f } = p, lo = Math.max(0, f - 1), hi = Math.min(FB.nf, f + 3), notes = [{ s, f, bass: true }];
  for (let k = s; k < 4; k++) for (let x = lo; x <= hi; x++) { if (k === s && x <= f) continue; if (x === 0 && f > 2) continue; if (pcs.includes((BT[k] + x) % 12)) notes.push({ s: k, f: x }); }
  const fr = notes.map(n => n.f).filter(x => x > 0), base = fr.length ? Math.min(...fr) : 0;
  notes.forEach(n => { n.g = n.f ? clamp(n.f - base + 1, 1, 4) : 0; });
  return notes;
}
// instrument entier, manche effilé et cases aux vraies proportions ; corde grave en bas, comme sur une tablature
const FB = { H: 360, T: 1324, N: 240, S: 950, nf: 20, mid: 180 };
FB.X = f => FB.N + FB.S * (1 - Math.pow(2, -f / 12));
FB.dot = f => f === 0 ? FB.N - 15 : (FB.X(f - 1) + FB.X(f)) / 2;
FB.half = (x, bass) => { const t = Math.max(0, x - FB.N) / FB.S; return bass ? 42 + 15 * t : 47 + 16 * t; };
FB.y = (k, x, bass) => FB.mid + FB.half(x, bass) * (1 - 2 * k / (bass ? 3 : 5));
const INS = { pos: 0, bpos: null, z: null };
const FDEFS = `<defs>
<linearGradient id="fwood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3622"/><stop offset=".12" stop-color="#3d2317"/><stop offset=".5" stop-color="#2c180f"/><stop offset=".88" stop-color="#3a2115"/><stop offset="1" stop-color="#4e2e1d"/></linearGradient>
<linearGradient id="fmaple" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0cf95"/><stop offset=".45" stop-color="#dcae6b"/><stop offset="1" stop-color="#9d6c35"/></linearGradient>
<radialGradient id="fblue" cx=".46" cy=".34" r=".78"><stop offset="0" stop-color="#7f9bff"/><stop offset=".3" stop-color="#3658df"/><stop offset=".68" stop-color="#182a86"/><stop offset="1" stop-color="#080d2c"/></radialGradient>
<radialGradient id="fburst" cx=".52" cy=".5" r=".56"><stop offset="0" stop-color="#f3b658"/><stop offset=".4" stop-color="#cf7a2e"/><stop offset=".68" stop-color="#8d3418"/><stop offset=".86" stop-color="#36110a"/><stop offset="1" stop-color="#100504"/></radialGradient>
<linearGradient id="fgloss" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".08"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="fedge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".4" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></linearGradient>
<linearGradient id="fguard" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfaf4"/><stop offset=".5" stop-color="#e2e0d6"/><stop offset="1" stop-color="#f4f2ea"/></linearGradient>
<linearGradient id="fbone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cfc4a6"/><stop offset=".5" stop-color="#f7f0dc"/><stop offset="1" stop-color="#bfb391"/></linearGradient>
<linearGradient id="ffret" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6f7178"/><stop offset=".4" stop-color="#fff"/><stop offset="1" stop-color="#5c5e64"/></linearGradient>
<linearGradient id="fsteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#c9ccd3"/><stop offset=".6" stop-color="#7d8189"/><stop offset="1" stop-color="#c2c5cb"/></linearGradient>
<radialGradient id="fknob" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#b7bac1"/><stop offset="1" stop-color="#54575e"/></radialGradient>
<radialGradient id="fpearl" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fffef6"/><stop offset=".6" stop-color="#e3dccb"/><stop offset="1" stop-color="#a99f8a"/></radialGradient>
<filter id="fsh" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="9" stdDeviation="9" flood-color="#000" flood-opacity=".7"/></filter>
<filter id="fss" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity=".55"/></filter>
<filter id="fds" x="-60%" y="-60%" width="220%" height="220%"><feDropShadow dx="0" dy="1.500" stdDeviation="1.800" flood-color="#000" flood-opacity=".75"/></filter>
</defs>`;
const knobS = (x, y, r) => `<g filter="url(#fss)"><circle cx="${x}" cy="${y}" r="${r}" fill="url(#fknob)" stroke="#2d2f34"/><circle cx="${x}" cy="${y}" r="${r * .62}" fill="url(#fsteel)"/><path d="M${x} ${y}V${y - r}" stroke="#222" stroke-width="1.6"/></g>`;
const screwS = (x, y) => `<circle cx="${x}" cy="${y}" r="2.6" fill="url(#fknob)" stroke="#555" stroke-width=".5"/>`;
function bodyShell(d, paint) {
  return `<g filter="url(#fsh)"><path d="${d}" fill="url(#${paint})"/></g><path d="${d}" fill="url(#fgloss)"/><path d="${d}" fill="none" stroke="url(#fedge)" stroke-width="4"/><path d="${d}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1"/>`;
}
function guitarBody() {
  const d = 'M804 114C798 84 780 66 744 47C716 33 720 12 750 13C806 15 842 45 888 45C938 45 968 17 1034 16C1156 12 1276 66 1284 180C1290 290 1172 349 1042 345C982 343 948 315 898 314C862 313 846 330 810 337C778 341 764 320 778 303C796 284 806 268 806 246Z';
  const coil = (x, t) => `<g transform="rotate(${t} ${x} 180)"><rect x="${x - 12}" y="116" width="24" height="128" rx="11" fill="#17191d" stroke="#000"/><rect x="${x - 9}" y="119" width="18" height="122" rx="9" fill="#24272d"/>` + [0, 1, 2, 3, 4, 5].map(k => `<circle cx="${x}" cy="${FB.y(k, x + 16, false)}" r="4" fill="url(#fsteel)"/>`).join('') + '</g>';
  return bodyShell(d, 'fblue') +
    '<path d="M868 116C902 100 962 92 1014 102C1080 112 1126 112 1130 156L1132 236C1150 266 1204 264 1212 290C1212 318 1150 328 1090 320C1018 310 958 288 902 284C874 280 862 264 866 246Z" fill="url(#fguard)" stroke="#8d8a80" stroke-width="1.2" filter="url(#fss)"/>' +
    [[880, 120], [960, 104], [1046, 110], [1120, 146], [1200, 292], [1120, 316], [1010, 300], [906, 276]].map(p => screwS(p[0], p[1])).join('') + coil(918, 0) + coil(996, 0) +
    '<rect x="1058" y="112" width="52" height="136" rx="5" fill="#111318" stroke="#000"/>' + [1072, 1096].map(x => [0, 1, 2, 3, 4, 5].map(k => `<circle cx="${x}" cy="${FB.y(k, x + 16, false)}" r="4.2" fill="url(#fsteel)"/>`).join('')).join('') +
    '<rect x="1146" y="108" width="46" height="144" rx="4" fill="url(#fsteel)" stroke="#44474d" filter="url(#fss)"/>' + [0, 1, 2, 3, 4, 5].map(k => `<rect x="1156" y="${FB.y(k, 1190, false) - 8}" width="30" height="16" rx="3" fill="#a3a7af" stroke="#4b4e55"/>`).join('') +
    '<path d="M1162 250C1150 286 1090 262 1040 268" fill="none" stroke="#34373d" stroke-width="7" stroke-linecap="round"/><path d="M1162 250C1150 286 1090 262 1040 268" fill="none" stroke="#d7dae0" stroke-width="4" stroke-linecap="round"/>' +
    knobS(1096, 296, 11) + knobS(1140, 302, 11) + knobS(1184, 294, 11) + '<path d="M1012 286l30 8" stroke="#222" stroke-width="5" stroke-linecap="round"/><circle cx="1036" cy="290" r="5" fill="#f1eee2" stroke="#555"/>';
}
function bassBody() {
  const d = 'M800 116C792 78 762 58 714 44C680 33 680 10 716 9C790 8 838 40 898 40C956 40 1000 12 1070 12C1186 14 1284 78 1284 180C1284 284 1196 342 1082 348C1010 352 962 316 908 314C858 312 828 334 786 340C746 344 734 320 752 302C782 284 800 268 802 246Z';
  const pu = (x, a, b) => `<rect x="${x}" y="${a}" width="30" height="${b - a}" rx="5" fill="#111318" stroke="#000" filter="url(#fss)"/>`;
  return bodyShell(d, 'fburst') +
    '<path d="M866 112C902 96 960 92 1000 106C1036 120 1060 108 1084 124L1086 244C1070 268 1090 292 1074 310C1040 334 980 292 918 288C884 284 866 270 864 248Z" fill="url(#fguard)" stroke="#8d8a80" stroke-width="1.2" filter="url(#fss)"/>' + [[880, 116], [984, 106], [1072, 130], [1066, 304], [980, 296], [892, 278]].map(p => screwS(p[0], p[1])).join('') +
    pu(962, 112, 182) + pu(996, 178, 250) + pu(1104, 116, 246) + [[977, 2], [977, 3], [1011, 0], [1011, 1], [1119, 0], [1119, 1], [1119, 2], [1119, 3]].map(([x, k]) => [-6, 6].map(q => `<circle cx="${x}" cy="${FB.y(k, x + 16, true) + q}" r="3.6" fill="url(#fsteel)"/>`).join('')).join('') +
    '<rect x="1160" y="108" width="54" height="144" rx="4" fill="url(#fsteel)" stroke="#44474d" filter="url(#fss)"/>' + [0, 1, 2, 3].map(k => `<rect x="1166" y="${FB.y(k, 1190, true) - 12}" width="38" height="24" rx="3" fill="#a3a7af" stroke="#4b4e55"/><path d="M1170 ${FB.y(k, 1190, true) - 6}h30M1170 ${FB.y(k, 1190, true) + 6}h30" stroke="#5d6067"/>`).join('') +
    '<path d="M1092 290C1120 262 1180 268 1226 252C1246 262 1240 282 1222 290C1180 306 1130 322 1104 316C1088 312 1084 300 1092 290Z" fill="url(#fsteel)" stroke="#55585f" filter="url(#fss)"/>' + knobS(1118, 296, 11) + knobS(1154, 287, 11) + knobS(1190, 278, 11) + '<circle cx="1220" cy="268" r="6" fill="#15171b" stroke="#777"/>';
}
function fretSvg(bass, marks) {
  const n = bass ? 4 : 6, X = FB.X, M = FB.mid, xe = X(FB.nf) + 12, e = x => FB.half(x, bass) + (bass ? 10 : 8), tune = bass ? BT : GT;
  let s = `<g transform="translate(16 0)">${bass ? bassBody() : guitarBody()}</g>`;
  // tête et mécaniques : la corde grave est la plus proche du sillet
  const post = k => bass ? [170 - k * 40, 226 - k * 19] : [176 - k * 28, 230 - k * 14.5];
  const hd = `M${FB.N} ${M - e(FB.N)}L198 ${M - e(FB.N) - 4}C150 106 70 100 30 116C6 127 8 152 26 160L38 176L188 256L${FB.N} ${M + e(FB.N)}Z`;
  for (let k = 0; k < n; k++) { const [x, y] = post(k); s += `<g filter="url(#fss)"><rect x="${x - 3.5}" y="${y}" width="7" height="34" fill="url(#fsteel)"/><ellipse cx="${x}" cy="${y + 44}" rx="${bass ? 14 : 11}" ry="${bass ? 11 : 9}" fill="url(#fknob)" stroke="#4a4d54"/></g>`; }
  s += `<g filter="url(#fsh)"><path d="${hd}" fill="url(#fmaple)"/></g><path d="${hd}" fill="none" stroke="#6d4519" stroke-width="1.4"/><path d="M34 122C80 106 150 110 196 ${M - e(FB.N) + 2}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>`;
  for (let k = 0; k < n; k++) { const [x, y] = post(k), r = bass ? 10 : 8; s += `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#fknob)" stroke="#3c3f45"/><circle cx="${x}" cy="${y}" r="${r * .42}" fill="#4d5057"/>`; }
  // manche
  const a = e(FB.N), z = e(xe), poly = (p, f) => `<path d="M${FB.N} ${M - a - p}L${xe} ${M - z - p}V${M + z + p}L${FB.N} ${M + a + p}Z" fill="${f}"/>`;
  s += `<g filter="url(#fsh)">${poly(3, 'url(#fmaple)')}</g>${poly(0, 'url(#fwood)')}`;
  for (let g = 0; g < 9; g++) { const t = -.86 + g * .215; s += `<path d="M${FB.N} ${M + a * t}C${FB.N + 200} ${M + a * t + (g % 3) * 2 - 3} ${xe - 240} ${M + z * t - (g % 2) * 4 + 2} ${xe} ${M + z * t + 1}" fill="none" stroke="${g % 2 ? '#150a05' : '#7d4d31'}" stroke-opacity=".35" stroke-width="${.7 + (g % 3) * .4}"/>`; }
  const inl = bass ? 6 : 5.5;
  for (const f of [3, 5, 7, 9, 15, 17, 19]) s += `<circle cx="${FB.dot(f)}" cy="${M}" r="${inl}" fill="url(#fpearl)"/>`;
  s += [-1, 1].map(q => `<circle cx="${FB.dot(12)}" cy="${M + q * (bass ? 33 : 24)}" r="${inl}" fill="url(#fpearl)"/>`).join('');
  for (let f = 1; f <= FB.nf; f++) { const x = X(f), h = e(x) - 1; s += `<rect x="${x - 1.700 + 1.8}" y="${M - h}" width="2.6" height="${2 * h}" fill="#000" opacity=".4"/><rect x="${x - 1.7}" y="${M - h}" width="3.4" height="${2 * h}" rx="1.2" fill="url(#ffret)"/>`; }
  s += `<rect x="${FB.N - 7}" y="${M - a}" width="8" height="${2 * a}" rx="2" fill="url(#fbone)" stroke="#6d6248" stroke-width=".6"/>`;
  // cordes
  const th = bass ? [5, 4.1, 3.300, 2.6] : [3.2, 2.6, 2.1, 1.6, 1.3, 1], xb = 1194;
  for (let k = 0; k < n; k++) {
    const y0 = FB.y(k, FB.N, bass), y1 = FB.y(k, xb, bass), [px, py] = post(k), col = !bass && k < 3 ? '#d9b271' : '#d5d8de';
    s += `<path d="M${px} ${py}L190 ${y0}L${FB.N} ${y0}" fill="none" stroke="#b9bcc3" stroke-width="${th[k]}"/><path d="M${FB.N} ${y0 + 3.500}L${xb} ${y1 + 4.500}" stroke="#000" stroke-opacity=".38" stroke-width="${th[k]}"/><path d="M${FB.N} ${y0}L${xb} ${y1}" stroke="${col}" stroke-width="${th[k]}"/><path d="M${FB.N} ${y0 - th[k] * .24}L${xb} ${y1 - th[k] * .24}" stroke="#fff" stroke-opacity=".65" stroke-width="${th[k] * .3}"/>`;
    s += `<rect x="184" y="${y0 - 8}" width="26" height="16" rx="5" fill="#0d0f12" fill-opacity=".82"/><text x="197" y="${y0 + 4}" text-anchor="middle" font-size="11.5" font-weight="600" font-family="Instrument Sans,sans-serif" fill="#fff">${esc(nm(tune[k] % 12, 0))}</text>`;
  }
  for (const f of [1, 2, 3, 4, 5, 7, 9, 12, 15]) s += `<text x="${FB.dot(f)}" y="${M + e(FB.dot(f)) + 20}" text-anchor="middle" font-size="13" font-weight="600" font-family="Instrument Sans,sans-serif" fill="#fff" fill-opacity="${f > 13 ? .8 : .62}">${f}</text>`;
  return s + marks((k, f) => FB.y(k, FB.dot(f), bass));
}
// petit schéma d'accord (guitare) et main aux doigts allumés (basse)
function chordBox(sh) {
  const fz = sh.fr.filter(f => f > 0), mn = fz.length ? Math.min(...fz) : 1, mx = fz.length ? Math.max(...fz) : 1, b = mx <= 4 ? 1 : mn, X = k => 20 + k * 13, Y = r => 16 + r * 15;
  let h = `<svg viewBox="0 0 100 84" class="scd" aria-hidden="true">` + [0, 1, 2, 3, 4].map(r => `<path d="M${X(0)} ${Y(r)}H${X(5)}" stroke="#7f8896" stroke-width="${r === 0 && b === 1 ? 3 : 1}"/>`).join('') + [0, 1, 2, 3, 4, 5].map(k => `<path d="M${X(k)} ${Y(0)}V${Y(4)}" stroke="#7f8896"/>`).join('');
  if (b > 1) h += `<text x="3" y="${Y(0) + 12}" font-size="10" fill="#c9d0da">${b}</text>`;
  if (sh.barre) { const r = sh.barre.f - b; h += `<rect x="${X(sh.barre.a) - 4}" y="${Y(r) + 4}" width="${X(sh.barre.z) - X(sh.barre.a) + 8}" height="8" rx="4" fill="#fff"/>`; }
  sh.fr.forEach((f, k) => { h += f < 0 ? `<path d="M${X(k) - 3} 5l6 6M${X(k) + 3} 5l-6 6" stroke="#ff7a70" stroke-width="1.6"/>` : f === 0 ? `<circle cx="${X(k)}" cy="8" r="3.200" fill="none" stroke="#fff" stroke-width="1.400"/>` : `<circle cx="${X(k)}" cy="${Y(f - b) + 8}" r="4.600" fill="#fff"/>`; });
  return h + '</svg>';
}
function handBox(on) {
  const F = [[16, 30, 44], [34, 14, 60], [52, 10, 64], [70, 22, 52]];
  return `<svg viewBox="0 0 110 110" class="scd" aria-hidden="true"><path d="M14 66Q14 60 22 60H78Q86 60 86 68V82Q84 106 56 106H44Q20 106 14 82Z" fill="#2c3440"/><path d="M84 76Q98 66 104 72Q108 78 96 88L82 98Z" fill="#2c3440"/>${F.map(([x, y, h], i) => { const a = on.includes(i + 1); return `<rect x="${x - 1}" y="${y}" width="16" height="${h + 8}" rx="8" fill="${a ? '#fff' : '#2c3440'}"/><text x="${x + 7}" y="${y + 13}" text-anchor="middle" font-size="11" font-weight="700" fill="${a ? '#14181d' : '#8b95a3'}">${i + 1}</text>`; }).join('')}</svg>`;
}
const insZoom = () => INS.z == null ? (isPhone() ? 3.2 : 1) : INS.z;
function renderFret(c, open) {
  const box = $('#iview'), bass = open.length === 4, n = open.length, tune = bass ? BT : GT, R = bass ? 12.5 : 9.6, phone = isPhone(), z = insZoom();
  const has = c && c.q !== 'N', root = has ? (c.r + TR + 120) % 12 : 0, pcs = has ? cpcs(c) : [], bpc = has ? bassPc(c) : 0, sk = has ? spellKey(c.b) : 0;
  const shapes = has && !bass ? guitarShapes(root, cq(c), bpc) : [], bps = has && bass ? bassPositions(bpc) : [];
  const gi = Math.min(INS.pos, Math.max(0, shapes.length - 1)), shape = shapes[gi] || null;
  let bi = INS.bpos == null ? -1 : bps.findIndex(p => p.n === INS.bpos); if (bi < 0) bi = bps.length > 1 && bps[0].f > 5 && bps[1].f <= 7 ? 1 : 0;
  const bb = bps[bi] ? bassBox(pcs, bps[bi]) : [], useAll = has && (PF.oct || (!bass && !shape)), xs = [];
  const marks = yOf => {
    const put = (k, f, fing) => {
      const x = FB.dot(f), y = yOf(k, f), pc = (tune[k] + f) % 12, iv = (pc - root + 12) % 12, key = fnKey(iv);
      const t = PF.lab === 'doigt' && !useAll ? (fing ? String(fing) : f === 0 ? '0' : '') : PF.lab === 'deg' ? fnLabel(iv) : tone12(c, pc); xs.push(x);
      return `<g filter="url(#fds)"><circle cx="${x}" cy="${y}" r="${R}" fill="${FNCOL[key]}" stroke="#fff" stroke-width="${iv === 0 ? 2.4 : 1.3}"/></g><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="${t.length > 3 ? 7.5 : t.length > 2 ? 9 : 11.5}" font-weight="700" font-family="Instrument Sans,sans-serif" fill="${fnInk(key)}">${esc(t)}</text>`;
    };
    let h = '';
    if (!has) return h;
    if (useAll) { for (let k = 0; k < n; k++) for (let f = 0; f <= FB.nf; f++) if (pcs.includes((tune[k] + f) % 12)) h += put(k, f, 0); }
    else if (bass) bb.forEach(x => { h += put(x.s, x.f, x.g); });
    else {
      const { fr, fing, barre: br } = shape;
      if (br) { const x = FB.dot(br.f), ya = yOf(br.z, br.f), yb = yOf(br.a, br.f); h += `<rect x="${x - R - 1}" y="${ya - R - 1}" width="${2 * R + 2}" height="${yb - ya + 2 * R + 2}" rx="${R + 1}" fill="#fff" fill-opacity=".82" filter="url(#fds)"/>`; }
      for (let k = 0; k < n; k++) {
        if (fr[k] < 0) { const x = FB.dot(0), y = yOf(k, 0); h += `<path d="M${x - 5} ${y - 5}l10 10M${x + 5} ${y - 5}l-10 10" stroke="#ff5d52" stroke-width="3.4" stroke-linecap="round"/>`; continue; }
        h += put(k, fr[k], fing[k]);
      }
    }
    return h;
  };
  const inner = FDEFS + fretSvg(bass, marks), vb = `viewBox="0 0 ${FB.T} ${FB.H}"`;
  if (!box.querySelector('.fretw')) box.innerHTML = '<div class="istage"><div class="iscr"></div><div class="fmini" aria-hidden="true"></div><div class="fretw" tabindex="0" aria-label="Manche : fais glisser pour te déplacer"></div></div><div class="ictl"></div>';
  box.querySelector('.iscr').innerHTML = screenHTML(c, !has || useAll ? '' : bass ? handBox(bb.map(x => x.g)) : shape ? chordBox(shape) : '');
  const pos = useAll ? [] : bass ? bps.map(p => ['b:' + p.n, p.n === '+8' ? 'Octave au-dessus' : 'Corde de ' + p.n]) : shapes.map((_, k) => ['g:' + k, 'Position ' + (k + 1)]), posV = useAll ? '' : bass ? 'b:' + (bps[bi] || {}).n : 'g:' + gi;
  const ictl = box.querySelector('.ictl'), ih = `<select class="sel" data-insel="l" aria-label="Ce qui est écrit sur les notes">${optsHTML([['l:note', 'Noms des notes'], ['l:doigt', 'Doigts'], ['l:deg', 'Degrés']], 'l:' + PF.lab)}</select>${pos.length > 1 ? `<select class="sel" data-insel="p" aria-label="${bass ? 'Corde de départ' : 'Position'}">${optsHTML(pos, posV)}</select>` : ''}<span class="sp"></span><span class="tg"><button type="button" class="ic sm" data-ins="z-" aria-label="Dézoomer l'instrument">−</button><span class="zv">${Math.round(z * 100)} %</span><button type="button" class="ic sm" data-ins="z+" aria-label="Zoomer l'instrument">+</button></span>`;
  if (ictl._h !== ih && !ictl.contains(document.activeElement && document.activeElement.tagName === 'SELECT' ? document.activeElement : null)) { ictl.innerHTML = ih; ictl._h = ih; }
  const w = box.querySelector('.fretw'); w.style.setProperty('--z', z); w.classList.toggle('zoomed', z > 1);
  w.innerHTML = `<svg ${vb} role="img" aria-label="${bass ? 'Basse' : 'Guitare'}, accord ${esc(has ? clab(c) : 'aucun')}">${inner}</svg>`;
  box.querySelector('.fmini').innerHTML = phone && z > 1 ? `<svg ${vb}>${inner}</svg>` : '';
  if (z > 1 && w.clientWidth) { const k = w.scrollWidth / FB.T, m = useAll ? FB.N + 60 : xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : FB.N + 80; w.scrollTop = Math.max(0, FB.mid * k - w.clientHeight / 2 + 8); w.scrollTo({ left: Math.max(0, m * k - w.clientWidth / 2), behavior: RM ? 'auto' : 'smooth' }); }
  IV.keys = null;
}
function insDo(code) {
  const [k, v] = code.split(':');
  if (k === 'l') { PF.lab = v; savePF(); } else if (k === 'g') INS.pos = +v; else if (k === 'b') INS.bpos = v;
  else { const st = [1, 1.5, 2, 2.6, 3.2, 4, 5], z = insZoom(), j = st.reduce((p, x, q) => Math.abs(x - z) < Math.abs(st[p] - z) ? q : p, 0); INS.z = st[clamp(j + (k === 'z+' ? 1 : -1), 0, st.length - 1)]; }
  renderInst();
}
$('#iview').addEventListener('click', e => { const b = e.target.closest('[data-ins]'); if (!b) return; insDo(b.dataset.ins); const nb = $(`#iview [data-ins="${b.dataset.ins}"]`); if (nb) nb.focus({ preventScroll: true }); });
$('#iview').addEventListener('change', e => { const m = e.target.closest('select[data-insel]'); if (!m) return; const w = m.dataset.insel; m.blur(); insDo(m.value); const nm2 = $(`#iview select[data-insel="${w}"]`); if (nm2) nm2.focus({ preventScroll: true }); });
// glisser le manche à la souris
let PAN = null;
$('#iview').addEventListener('pointerdown', e => { const w = e.target.closest('.fretw'); if (w && e.pointerType === 'mouse') PAN = { w, x: e.clientX, l: w.scrollLeft }; });
addEventListener('pointermove', e => { if (PAN) PAN.w.scrollLeft = PAN.l - (e.clientX - PAN.x); });
addEventListener('pointerup', () => { PAN = null; });
function renderInst() {
  if (!W) return;
  const c = NOW.ci >= 0 ? CH()[NOW.ci] : null;
  $$('#itab button').forEach(b => b.classList.toggle('on', b.dataset.i === PF.inst));
  $('#ioct').checked = PF.oct; $('.inst').dataset.off = !isPhone() && !PF.dock ? '1' : '0'; $('#idock').textContent = PF.dock ? 'Masquer' : 'Afficher';
  if (PF.inst === 'piano') lightPiano(c);
  else renderFret(c, PF.inst === 'basse' ? [43, 38, 33, 28] : [64, 59, 55, 50, 45, 40]);
}

function nextChordFrom(ci, k) {
  const V = CH(); let j = ci >= 0 ? ci + 1 : V.findIndex(x => x.b > k);
  if (j < 0) return -1;
  while (j < V.length && V[j].q === 'N') j++;
  return j < V.length ? j : -1;
}
function updateNow(force) {
  if (!W) return;
  const t = cur(), k = bIdx(t), ci = vAtBeat(k);
  if (force || ci !== NOW.ci) {
    NOW.ci = ci;
    const c = ci >= 0 ? CH()[ci] : null, col = ccol(c);
    $('#sbody').style.setProperty('--cc', col);
    $('#now').classList.toggle('nc', !c || c.q === 'N');
    const p = cparts(c);
    $('#nname').innerHTML = esc(p[0]) + (p[1] ? `<small>${esc(p[1])}</small>` : '');
    if (!audio.paused) anim($('#nname'), [{ transform: 'translateY(.14em) scale(.94)', opacity: 0.25 }, { transform: 'none', opacity: 1 }], 380, SPRING); // nouvel accord : il arrive avec un petit rebond
    $('#nsub').textContent = !c || c.q === 'N' ? "Pas d'accord" : PF.nota === 'deg' ? dsub(c) + ' en ' + keyLabel(keyAt(c.b)) : 'Degré ' + clab(c, 'deg');
    $('#nnotes').textContent = c && c.q !== 'N' ? 'Notes : ' + cpcs(c).map(pc => tone12(c, pc)).join(' · ') : '';
    renderInst(); markNowChord();
    TL.need = true;
  }
  if (force || k !== NOW.bi || force) {
    const changed = k !== NOW.bi;
    if (changed && !audio.paused && k === NOW.bi + 1) { beatPulse(k, ci); beatFlash(k >= W.down && posOf(k) === 0); if (PF.tr && !LOOP.on && k >= W.down && posOf(k) === 0 && barOf(k) > TRN.bar && (barOf(k) - TRN.bar) % 8 === 0) { TRN.rep = PF.trn; trainTick(); } }
    NOW.bi = k;
    const pos = posOf(k), dots = $('#nbeats');
    if (dots.children.length !== W.bpb) dots.innerHTML = '<i></i>'.repeat(W.bpb);
    Array.from(dots.children).forEach((d, i) => d.classList.toggle('on', i === pos && k >= W.down));
    const total = barOf(W.beats.length - 2);
    $('#nbar').textContent = k < W.down ? 'Intro' : `Mesure ${barOf(k)} / ${total}`;
    const j = nextChordFrom(ci, k);
    if (j >= 0) { const n = CH()[j]; $('#xname').innerHTML = `${esc(clab(n))}<i class="dg" style="--k:${ccol(n)}">${esc(dsub(n))}</i>`; const d = n.b - k; $('#xin').textContent = d > 0 ? `dans ${d} temps` : ''; }
    else { $('#xname').textContent = '—'; $('#xin').textContent = 'fin du chant'; }
    markGridBar(false); markStruct(k, force); showLyricNow(k);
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
  const Wd = TL.w, H = TL.h, pps = TL.pps, now = cur(), D = durOf();
  const v0 = TL.view - TL.over / pps, X = t => (t - v0) * pps, t1 = v0 + Wd / pps, b = W.beats;
  const F = '"Instrument Sans", sans-serif';
  g.clearRect(0, 0, Wd, H); g.fillStyle = TH.surf; g.fillRect(0, 0, Wd, H);
  if (LOOP.on && LOOP.b > LOOP.a) { g.fillStyle = TH.accbg; g.fillRect(X(LOOP.a), 0, X(LOOP.b) - X(LOOP.a), H); }
  // temps et mesures
  const barPx = pps * 60 / W.bpm * W.bpb;
  g.textBaseline = 'middle';
  for (let k = bIdx(Math.max(0, v0)); k < b.length && b[k] <= t1; k++) {
    const xx = Math.round(X(b[k])), down = k >= W.down && posOf(k) === 0;
    if (down) {
      g.fillStyle = TH.line; g.fillRect(xx, 0, 1, H);
      const bn = barOf(k);
      if (barPx > 34 || bn % 4 === 1) { g.fillStyle = TH.mute; g.font = '500 12px ' + F; g.fillText(String(bn), xx + 5, 13); }
    } else { g.fillStyle = TH.line; g.fillRect(xx, 17, 1, 6); }
  }
  const tag = (x, y, t, bg, fg) => { g.font = '600 12px ' + F; const tw = g.measureText(t).width + 14; g.fillStyle = bg; rr(x, y, tw, 20, 6); g.fill(); g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(t, x + 7, y + 10.5); };
  // forme d'onde
  if (W.peaks) {
    const pk = W.peaks, mid = ROW.wy + ROW.wh / 2, amp = ROW.wh / 2 - 3, step = 3;
    for (let px = 0; px < Wd; px += step) {
      const ta = v0 + px / pps, tb = v0 + (px + step) / pps;
      if (tb < 0 || ta > D) continue;
      const i0 = Math.max(0, Math.floor(ta * PEAKRATE)), i1 = Math.min(pk.length, Math.ceil(tb * PEAKRATE));
      let m = 0; for (let i = i0; i < i1; i++) if (pk[i] > m) m = pk[i];
      if (i1 <= i0 && i0 < pk.length) m = pk[i0];
      const h = Math.max(1, m * amp);
      g.fillStyle = ta < now ? TH.acc : TH.dim;
      g.fillRect(px, mid - h, step - 1, h * 2);
    }
  } else { g.fillStyle = TH.mute; g.font = '500 13px ' + F; g.fillText("Préparation de la forme d'onde…", 12, ROW.wy + ROW.wh / 2); }
  // sections et modulations
  if (W.sections && W.sections.length) for (const s of secRanges()) {
    const xa = X(bt(s.a)), xb = X(bt(s.z)); if (xb < 0 || xa > Wd) continue;
    g.fillStyle = TH[s.col]; g.fillRect(xa, 0, xb - xa - 1, 4);
    g.font = '600 12px ' + F; const tw = g.measureText(s.disp).width + 14; tag(Math.max(Math.min(Math.max(0, X(0)) + 22, xb - tw - 4), xa + 22), 6, s.disp, TH[s.col], TH.bg);
  }
  for (let i = 1; i < W.keys.length; i++) { const kx = X(bt(W.keys[i].b)); if (kx > -60 && kx < Wd) tag(kx + 3, ROW.wy + 3, '→ ' + keyShort(W.keys[i]), TH.accbg, TH.acc); }
  // accords
  const ch = CH(), y = ROW.cy, h = ROW.ch;
  let i0 = vAtBeat(bIdx(Math.max(0, v0))); if (i0 < 0) i0 = Math.max(0, ch.findIndex(c => bt(c.e) > v0));
  for (let i = i0; i < ch.length; i++) {
    const c = ch[i], xa = X(bt(c.b)), xb = X(bt(c.e));
    if (xa > Wd) break; if (xb < 0) continue;
    const bw = xb - xa - 3, cu = i === NOW.ci, db = isDoubt(c);
    rr(xa + 1.5, y + 4, bw, h - 8, 9);
    if (c.q === 'N') { g.strokeStyle = TH.line; g.setLineDash([4, 4]); g.stroke(); g.setLineDash([]); }
    else {
      g.fillStyle = cu ? TH.acc : db ? TH.warnbg : TH.surf2; g.fill();
      if (!cu && bw > 6) { g.fillStyle = ccol(c); rr(xa + 5, y + 8, bw - 7, 4, 2); g.fill(); rr(xa + 1.5, y + 4, bw, h - 8, 9); }
      if (db && !cu) { g.strokeStyle = TH.warnln; g.stroke(); }
      if (cu && !RM && !audio.paused) { const kb = bIdx(now), ph = clamp((now - b[kb]) / ((b[kb + 1] || b[kb] + 0.5) - b[kb]), 0, 1), al = (posOf(kb) === 0 ? 0.34 : 0.18) * (1 - ph) * (1 - ph); if (al > 0.01) { g.globalAlpha = al; g.fillStyle = '#fff'; rr(xa + 1.5, y + 4, bw, h - 8, 9); g.fill(); g.globalAlpha = 1; } }
      if (cu) { g.fillStyle = TH.onacc; g.globalAlpha = 0.45; const pw = clamp(X(now) - xa - 2, 0, bw); rr(xa + 1.5, y + h - 8, pw, 4, 2); g.fill(); g.globalAlpha = 1; }
      if (bw > 14) {
        g.save(); g.beginPath(); g.rect(xa + 2, y, bw - 2, h); g.clip();
        const p = cparts(c), big = bw > 70 && h > 54;
        g.fillStyle = cu ? TH.onacc : TH.ink; g.font = `600 ${big ? 24 : 16}px ${F}`; g.textBaseline = 'middle';
        const mw = g.measureText(p[0]).width; g.fillText(p[0], xa + 9, y + h / 2 + 1);
        if (p[1]) { g.font = `550 ${big ? 15 : 12}px ${F}`; g.fillText(p[1], xa + 10 + mw, y + h / 2 + (big ? 4 : 2)); }
        if (h > 62) { g.fillStyle = cu ? TH.onacc : ccol(c); g.font = `650 13px ${F}`; g.fillText(dsub(c), xa + 10, y + h - 20); }
        g.restore();
      }
    }
    if (i === TL.sel) { g.strokeStyle = TH.ink; g.lineWidth = 2.5; rr(xa + 1.5, y + 4, bw, h - 8, 9); g.stroke(); g.lineWidth = 1; }
  }
  // hors du chant : zone grisée, trait épais et mot « Début » ou « Fin »
  const edge = (x0, x1, lab, side) => {
    if (x1 <= x0) return;
    g.fillStyle = TH.surf2; g.fillRect(x0, 0, x1 - x0, H);
    g.fillStyle = TH.ink; g.fillRect(side > 0 ? x0 : x1 - 3, 0, 3, H);
    g.save(); g.translate(side > 0 ? x0 + 16 : x1 - 15, H / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = TH.mute; g.font = '600 12px ' + F; g.fillText(lab, 0, 0); g.restore();
  };
  edge(0, X(0), 'Début', -1); edge(X(D), Wd, 'Fin', 1);
  // poignées de la boucle
  if (LOOP.on && LOOP.b > LOOP.a) [['a', LOOP.a, -1], ['b', LOOP.b, 1]].forEach(([, t, sd]) => {
    const x = X(t); if (x < -30 || x > Wd + 30) return;
    g.fillStyle = TH.acc; g.fillRect(x - 1.5, 0, 3, H);
    rr(sd < 0 ? x - 18 : x, H / 2 - 24, 18, 48, 6); g.fill();
    g.strokeStyle = TH.onacc; g.lineWidth = 2; g.beginPath(); const cx = x + sd * 9; g.moveTo(cx - 2.5, H / 2 - 7); g.lineTo(cx - 2.5, H / 2 + 7); g.moveTo(cx + 2.5, H / 2 - 7); g.lineTo(cx + 2.5, H / 2 + 7); g.stroke(); g.lineWidth = 1;
  });
  // tête de lecture
  const px = Math.round(X(now));
  g.fillStyle = TH.ink; g.fillRect(px - 1, 0, 2, H); rr(px - 5, 0, 10, 8, 3); g.fill();
}

/* ---------- lecture ---------- */
function seek(t) {
  if (!W) return;
  if (SCR.on) SCR.on = false;
  t = clamp(t, 0, Math.max(0, durOf() - 0.05));
  try { audio.currentTime = t; } catch (e) {}
  countStop(); schReset(t); LOOP.in = false;
  glide(); TL.need = true; updateNow(false);
}
// pour interface.js : pas de son d'interface pendant un chant ou un décompte
window.LVA = { playing: () => !audio.paused || !!CNT, mode: () => MODE, setMode: m => setMode(m) };
function setPlayIcon() {
  const p = !audio.paused || (SCR.on && SCR.resume) || !!CNT;
  $('#tplayi').innerHTML = p ? '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>' : '<path d="M7 4l13 8-13 8z" fill="currentColor"/>';
  if ($('#tplay').getAttribute('aria-label') !== (p ? 'Pause' : 'Lecture')) anim($('#tplayi'), [{ transform: 'scale(.6)', opacity: 0.3 }, { transform: 'scale(1)', opacity: 1 }], 220, SPRING);
  $('#tplay').setAttribute('aria-label', p ? 'Pause' : 'Lecture');
}
function togglePlay() {
  if (!W) return;
  if (SCR.on) { SCR.resume = !SCR.resume; setPlayIcon(); return; }
  if (CNT) { countStop(); return; }
  if (audio.paused) {
    ac();
    if (audio.ended || audio.currentTime >= durOf() - 0.1) audio.currentTime = LOOP.on ? LOOP.a : 0;
    trainStart(); warmNotes();
    if (PF.count) return countIn();
    startPlay();
  } else audio.pause();
}
const lyrLive = () => { const on = !audio.paused && NOW.li >= 0; $('#lyread').classList.toggle('live', on); const p = on && ($('#sbody').dataset.tab === 'lyr' || sideLyr()) && $('#lyread p.on'); if (p && p.offsetParent) lyrGlide(p); };
audio.addEventListener('play', () => { if (SWAP) return; setPlayIcon(); lyrLive(); });
audio.addEventListener('pause', () => { if (SWAP) return; setPlayIcon(); lyrLive(); if (!CNT) LVSon.hush(); });
audio.addEventListener('ended', () => { setPlayIcon(); TL.need = true; });
audio.addEventListener('loadedmetadata', () => { if (W && !W.dur && isFinite(audio.duration)) { W.dur = audio.duration; renderHead(); } });
function startPlay() { schReset(audio.currentTime || 0); audio.play().then(() => { UNLOCK = true; }, () => toast('Lecture impossible pour ce fichier.')); }
/* décompte : on repart du début de la mesure, après une ou deux mesures de clics */
let CNT = null, UNLOCK = false;
function countIn() {
  const c = ac(), k = barStart(bIdx(audio.currentTime || 0)), t0 = Math.max(0, bt(k));
  try { audio.currentTime = t0; } catch (e) {}
  if (!UNLOCK && !MX.on) { // iPhone : la lecture doit être autorisée pendant le toucher
    audio.muted = true;
    audio.play().then(() => { UNLOCK = true; if (CNT) { audio.pause(); try { audio.currentTime = t0; } catch (e) {} } applyMute(); }, () => applyMute());
  }
  const kb = Math.max(k, W.down), spb = Math.max(0.15, (bt(kb + 1) - bt(kb)) || 60 / W.bpm) / PF.speed, n = PF.count * W.bpb;
  const me = CNT = { n, spb, t0, start: 0, tm: 0, shown: -1 }; setPlayIcon();
  c.resume().then(() => {
    if (CNT !== me) return;
    me.start = c.currentTime + 0.1;
    for (let i = 0; i < n; i++) LVSon.click(me.start + i * spb, PF.mets, i % W.bpb === 0 && PF.meta ? 2 : 1);
    me.tm = setTimeout(() => { if (CNT !== me) return; CNT = null; $('#count').hidden = true; try { audio.currentTime = t0; } catch (e) {} startPlay(); }, (0.1 + n * spb - 0.03) * 1000);
  });
}
function countStop() { if (!CNT) return; clearTimeout(CNT.tm); CNT = null; LVSon.cancel(); $('#count').hidden = true; setPlayIcon(); }
function countShow() {
  if (!CNT || !CNT.start) return;
  const i = Math.floor((actx.currentTime - CNT.start) / CNT.spb); if (i < 0 || i >= CNT.n || i === CNT.shown) return;
  CNT.shown = i; const b = $('#count'); b.hidden = false; b.innerHTML = `<b>${i % W.bpb + 1}</b>${CNT.n > W.bpb ? `<span>mesure ${Math.floor(i / W.bpb) + 1} sur ${CNT.n / W.bpb}</span>` : ''}`;
  if (!RM) b.firstElementChild.animate([{ transform: 'scale(1.25)', opacity: 1 }, { transform: 'scale(1)', opacity: 0.75 }], { duration: Math.min(380, CNT.spb * 900), easing: 'cubic-bezier(.2,.8,.2,1)' });
  beatFlash(i % W.bpb === 0);
}
// l'accord respire sur le temps : un peu plus sur le premier
function beatPulse(k, ci) {
  if (RM) return; const st = k >= W.down && posOf(k) === 0, ms = Math.min(420, (bt(k + 1) - bt(k)) * 700 / PF.speed || 300);
  if (CH()[ci] && CH()[ci].b !== k) anim($('#nname'), [{ transform: `scale(${st ? 1.06 : 1.03})` }, { transform: 'scale(1)' }], ms);
  if (PF.view === 'grid' && $('#sbody').dataset.tab === 'grid') $$('#gridv .cur').forEach(x => { const r = x.closest('.gbar'); if (r && r.classList.contains('on')) anim(x, [{ transform: `scale(${st ? 1.07 : 1.035})` }, { transform: 'scale(1)' }], ms); });
  const d = $('#nbeats').children[posOf(k)]; if (d && k >= W.down) anim(d, [{ transform: 'scaleY(2.2)' }, { transform: 'scaleY(1)' }], ms);
}
function beatFlash(strong) {
  if (!PF.metf) return;
  const b = $('#bflash'); b.classList.toggle('st', strong);
  b.animate([{ opacity: 1 }, { opacity: strong ? 0.75 : 0.5, offset: 0.25 }, { opacity: 0 }], { duration: strong ? 360 : 240, easing: 'ease-out' });
}
const applyMute = () => { audio.muted = PF.met && PF.metseul; };
/* entraînement : un palier de vitesse toutes les N répétitions de la boucle (ou toutes les 8 mesures sans boucle) */
const TRN = { rep: 0, bar: 0, done: false };
function setSpeed(v) { PF.speed = Math.round(clamp(v, 0.4, 1.3) * 100) / 100; audio.playbackRate = PF.speed; schReset(audio.currentTime || 0); savePF(); showSpeed(); }
function showSpeed() { const p = Math.round(PF.speed * 100) + ' %'; $('#tspeed').value = PF.speed; $('#tspv').textContent = p; const b = $('#tspd'); b.hidden = PF.speed === 1; if (b.textContent !== p) pop(b, 1.3); b.textContent = p; }
function trainStart() { if (!PF.tr) return; TRN.rep = 0; TRN.bar = barOf(bIdx(audio.currentTime || 0)); if (TRN.done || PF.speed >= PF.trz || PF.speed < PF.tra) { TRN.done = false; setSpeed(PF.tra); } }
function trainTick() {
  if (!PF.tr || TRN.done) return;
  if (++TRN.rep < PF.trn) return;
  TRN.rep = 0; const v = Math.min(PF.trz, Math.round((PF.speed + PF.trs) * 100) / 100); setSpeed(v);
  if (v >= PF.trz) { TRN.done = true; toast(`Objectif atteint : ${Math.round(v * 100)} % du tempo. Bravo !`, 3000); } else toast(`Tempo : ${Math.round(v * 100)} %`, 1300);
}
function schedRun() {
  if (!W || audio.paused || !actx || (!PF.met && !PF.syn)) { if (W && !audio.paused) { SCH.last = Math.max(SCH.last, bIdx(audio.currentTime)); SCH.mt = Math.max(SCH.mt, audio.currentTime); } return; }
  const now = audio.currentTime, rate = audio.playbackRate || 1, look = 0.18 * rate, b = W.beats, stopAt = LOOP.on && LOOP.in ? LOOP.b - 0.01 : Infinity;
  // écart entre les deux horloges, lissé : la position lue tremble de quelques millièmes, pas le clic
  const raw = actx.currentTime - now / rate;
  if (SCH.off == null || Math.abs(raw - SCH.off) > 0.06) SCH.off = raw; else SCH.off += (raw - SCH.off) * 0.06;
  const at = t => Math.max(actx.currentTime, SCH.off + t / rate);
  if (PF.met) {
    outer: for (let k = Math.max(0, bIdx(now) - 1); k < b.length; k++) {
      const len = k + 1 < b.length ? b[k + 1] - b[k] : 60 / W.bpm;
      for (let j = 0; j < PF.metb; j++) {
        const tt = b[k] + len * j / PF.metb; if (tt > now + look || tt >= stopAt) break outer;
        if (tt <= SCH.mt + 0.001 || tt < now - 0.03) continue;
        SCH.mt = tt;
        const p = posOf(k), a = j ? 0 : PF.meta && k >= W.down && p === 0 ? 2 : 1;
        LVSon.click(at(tt), PF.mets, a);
      }
    }
  }
  for (let k = SCH.last + 1; k < b.length && b[k] <= now + look && b[k] < stopAt; k++) {
    SCH.last = k;
    if (b[k] < now - 0.04) continue;
    if (PF.syn) playBeat(k, at, rate);
  }
}
setInterval(schedRun, 30);
let lastTime = -1, SEEKING = false;
$('#tseek').addEventListener('input', e => { if (!W) return; SEEKING = true; $('#ttime').textContent = fmt(e.target.value / 1000 * W.dur) + ' / ' + fmt(W.dur); });
$('#tseek').addEventListener('change', e => { SEEKING = false; lastTime = -1; if (W) seek(e.target.value / 1000 * W.dur); });
// la boucle ne ramène au début que si la lecture y est entrée : on peut aller écouter ailleurs sans la perdre
function loopCheck() {
  if (!LOOP.on || LOOP.b <= LOOP.a || audio.paused || SCR.on) return;
  const t = audio.currentTime;
  if (MX.on) { LOOP.in = t >= LOOP.a - 0.05 && t < LOOP.b; return; } // le mixeur boucle lui-même, à l'échantillon près
  if (t >= LOOP.b - 0.01) { if (LOOP.in) { audio.currentTime = LOOP.a; trainTick(); schReset(LOOP.a); glide(); } }
  else LOOP.in = t >= LOOP.a - 0.05;
}
setInterval(loopCheck, 40);
let lastFrame = 0;
function frame(ts) {
  const dt = Math.min(0.034, Math.max(0.001, (ts - lastFrame) / 1000 || 0.016)); lastFrame = ts;
  if (W && !$('#v-studio').hidden) {
    loopCheck(); moveView(dt); countShow(); mixMeters();
    if ((!audio.paused || TL.need) && tlShown()) { draw(); TL.need = false; }
    drawMini();
    updateNow(false);
    const tt = Math.floor(cur() * 4);
    if (tt !== lastTime) { lastTime = tt; $('#ttime').textContent = fmt(cur()) + ' / ' + fmt(W.dur); if (!SEEKING) { const r = $('#tseek'); r.value = Math.round(W.dur ? clamp(cur() / W.dur, 0, 1) * 1000 : 0); r.setAttribute('aria-valuetext', fmt(cur()) + ' sur ' + fmt(W.dur)); } }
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
const barNext = k => k < W.down ? W.down : barStart(k) + W.bpb;
function loopBar(k0, k1) { const s = barStart(k0); loopBeats(s, Math.max(s + 1, Math.min(W.beats.length - 1, barNext(k1)))); }
function loopBeats(a, z) { setLoop(bt(a), bt(z)); seek(LOOP.a); }
function setLoop(a, b) { a = Math.max(0, a); b = Math.min(b, durOf() || b); LOOP.a = a; LOOP.b = b; LOOP.on = b > a; LOOP.in = false; loopChanged(); }
function loopOff() { LOOP.on = false; loopChanged(); }
function loopChanged() { MX.setLoop(LOOP.on && LOOP.b > LOOP.a, LOOP.a, LOOP.b); $('#tloop').checked = LOOP.on; if (LOOP.on && $('#bloop').getAttribute('aria-pressed') !== 'true') anim($('#bloop svg'), [{ transform: 'rotate(-180deg)' }, { transform: 'none' }], 380, EASE); $('#bloop').setAttribute('aria-pressed', String(LOOP.on)); TL.need = MINI.need = true; markLoopBars(); }
function loopName() { const a = barOf(nearestBeat(LOOP.a)) || 1, z = Math.max(a, barOf(nearestBeat(LOOP.b) - 1) || 1); return a === z ? `mesure ${a}` : `mesures ${a} à ${z}`; }
// un seul geste : la section où l'on est, ou la mesure si le chant n'est pas découpé
function loopHere() {
  if (!W) return;
  const t = cur(), k = bIdx(t);
  if (LOOP.b > LOOP.a && t >= LOOP.a - 0.1 && t < LOOP.b) { LOOP.on = true; LOOP.in = false; loopChanged(); toast(`Boucle sur les ${loopName()}`.replace('les mesure ', 'la mesure '), 2200); return; }
  const s = secAt(k);
  if (s) { setLoop(bt(s.a), bt(s.z)); toast(`Boucle sur « ${s.disp} ». Déplace ses poignées pour l'ajuster.`, 3500); }
  else { setLoop(bt(barStart(k)), bt(Math.min(W.beats.length - 1, barNext(k)))); toast("Boucle sur cette mesure. Déplace ses poignées, ou appuie longtemps sur une mesure de la grille.", 4500); }
}
$('#bloop').addEventListener('click', () => { if (!W) return; if (LOOP.on) { loopOff(); toast('Boucle arrêtée', 1400); } else loopHere(); });
// les poignées se calent sur les mesures, ou sur les temps quand on a beaucoup zoomé
function loopEdge(which, t, fine) {
  let k = nearestBeat(t);
  if (!fine) { const s = barStart(k), n = Math.min(W.beats.length - 1, barNext(k)); k = Math.abs(bt(s) - t) <= Math.abs(bt(n) - t) ? s : n; }
  const x = clamp(bt(k), 0, durOf()), old = LOOP[which];
  if (x === old || (which === 'a' ? x >= LOOP.b : x <= LOOP.a)) return;
  LOOP[which] = x; LOOP.in = false; loopChanged();
  if (navigator.vibrate && MQ_TOUCH.matches) try { navigator.vibrate(6); } catch (e) {}
}

/* ---------- déplacement dans l'onde ----------
   La vue se déduit de la position : au début le trait de lecture part du bord gauche, au milieu il se tient à 35 % de
   la largeur, à la fin il rejoint le bord droit. L'onde suit le doigt et ne dépasse jamais le début ni la fin. */
const SCR = { on: false, t: 0, v: 0, vel: 0, resume: false, mode: '', tm: 0 };
const PADX = 26, ANC = 0.35;
function vRange() {
  const S = TL.w / TL.pps, p = PADX / TL.pps, lo = -p, hi = Math.max(lo, durOf() + p - S), R = Math.min(S, (hi - lo) / 2);
  return { S, lo, hi, R, D: durOf() };
}
function viewFor(t) {
  const { S, lo, hi, R, D } = vRange(); if (hi - lo < 1e-6) return lo;
  const t0 = lo + R + ANC * S, t1 = hi - R + ANC * S;
  if (t <= t0) return lo + R * clamp(t / t0, 0, 1);
  if (t >= t1) return hi - R * clamp((D - t) / (D - t1), 0, 1);
  return t - ANC * S;
}
function timeFor(v) {
  const { S, lo, hi, R, D } = vRange();
  const t0 = lo + R + ANC * S, t1 = hi - R + ANC * S;
  if (v <= lo + R) return t0 * clamp((v - lo) / R, 0, 1);
  if (v >= hi - R) return D - (D - t1) * clamp((hi - v) / R, 0, 1);
  return v + ANC * S;
}
const rubber = (d, w) => (1 - 1 / (Math.abs(d) * 0.55 / w + 1)) * w * 0.6 * Math.sign(d);
const tlShown = () => PF.view === 'tl' && $('#sbody').dataset.tab === 'grid' && TL.w > 0;
function glide() { if (!RM && W && tlShown()) TL.ez = { from: TL.view, p: 0 }; }
function moveView(dt) {
  if (SCR.mode === 'fling') {
    SCR.v += SCR.vel * dt; SCR.vel *= Math.exp(-dt / 0.325);
    const { lo, hi } = vRange(), v = clamp(SCR.v, lo, hi);
    if (v !== SCR.v) { TL.ov = -SCR.vel * TL.pps * 0.35; SCR.v = v; SCR.vel = 0; }
    SCR.t = timeFor(v); TL.view = v; TL.need = true;
    if (Math.abs(SCR.vel * TL.pps) < 12) scrubEnd();
  }
  if (SCR.mode !== 'drag' && (TL.over || TL.ov)) { // retour élastique au bord
    TL.ov += (-420 * TL.over - 38 * TL.ov) * dt; TL.over += TL.ov * dt; TL.need = true;
    if (Math.abs(TL.over) < 0.4 && Math.abs(TL.ov) < 8) TL.over = TL.ov = 0;
  }
  if (TL.hold || SCR.mode === 'drag' || SCR.mode === 'fling') { if (TL.hold) edgeScroll(dt); return; }
  const to = viewFor(cur());
  if (TL.ez) { TL.ez.p = Math.min(1, TL.ez.p + dt / 0.28); TL.view = TL.ez.from + (to - TL.ez.from) * (1 - Math.pow(1 - TL.ez.p, 3)); TL.need = true; if (TL.ez.p >= 1) TL.ez = null; }
  else if (to !== TL.view) { TL.view = to; TL.need = true; }
}
function scrubStart(mode) {
  countStop();
  if (!SCR.on) { SCR.resume = !audio.paused; SCR.t = audio.currentTime || 0; SCR.on = true; if (SCR.resume) audio.pause(); }
  SCR.mode = mode; SCR.vel = 0; TL.ez = null; MINI.need = true;
}
function scrubTo(t) { SCR.t = clamp(t, 0, Math.max(0, durOf() - 0.05)); TL.need = MINI.need = true; updateNow(false); }
function scrubEnd() {
  if (!SCR.on) { SCR.mode = ''; return; }
  const t = SCR.t, play = SCR.resume; SCR.mode = ''; SCR.on = false; SCR.resume = false;
  try { audio.currentTime = clamp(t, 0, Math.max(0, durOf() - 0.05)); } catch (e) {}
  schReset(t); LOOP.in = false; TL.need = MINI.need = true;
  if (play) audio.play().catch(() => {}); else setPlayIcon();
}

/* doigt ou souris sur l'onde : glisser = se déplacer, pincer = zoomer, poignées = boucle */
let PD = null; const PTS = new Map();
const tlX = t => (t - TL.view) * TL.pps;
function handleAt(x, X, out, inn) {
  if (!LOOP.on || LOOP.b <= LOOP.a) return '';
  const da = x - X(LOOP.a), db = x - X(LOOP.b);
  if (db >= -inn && db <= out) return 'b';
  if (da >= -out && da <= inn) return 'a';
  return '';
}
const tlPos = e => { const r = tl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
tl.addEventListener('pointerdown', e => {
  if (!W || e.button > 0) return;
  const p = tlPos(e); PTS.set(e.pointerId, p.x);
  if (PTS.size === 2) { const [a, b] = [...PTS.values()]; if (SCR.on) scrubEnd(); PD = { pinch: Math.max(20, Math.abs(a - b)), pps: TL.pps }; TL.hold = false; return; }
  if (PTS.size > 2) return;
  const moving = SCR.mode === 'fling'; if (moving) { SCR.mode = 'drag'; SCR.vel = 0; }
  const touch = e.pointerType !== 'mouse';
  PD = { id: e.pointerId, x: p.x, y: p.y, sx: e.clientX, mode: '', stop: moving, v: TL.view, t: cur(), h: handleAt(p.x, tlX, touch ? 30 : 20, touch ? 12 : 6), tr: [] };
});
tl.addEventListener('pointermove', e => {
  if (PTS.has(e.pointerId)) PTS.set(e.pointerId, tlPos(e).x);
  if (!W) return;
  if (!PD) { if (e.pointerType === 'mouse') tl.style.cursor = handleAt(tlPos(e).x, tlX, 20, 6) ? 'ew-resize' : ''; return; }
  if (PD.pinch) { if (PTS.size === 2) { const [a, b] = [...PTS.values()]; setZoom(PD.pps * Math.max(20, Math.abs(a - b)) / PD.pinch); } return; }
  if (e.pointerId !== PD.id) return;
  const dx = e.clientX - PD.sx;
  if (!PD.mode && Math.abs(dx) > 6) {
    PD.mode = PD.h ? 'handle' : 'drag'; try { tl.setPointerCapture(PD.id); } catch (er) {}
    if (PD.mode === 'drag') { PD.sx = e.clientX; scrubStart('drag'); tl.classList.add('drag'); } else TL.hold = true;
  }
  if (PD.mode === 'drag') dragView(e.clientX, e.timeStamp);
  else if (PD.mode === 'handle') { PD.cx = tlPos(e).x; loopEdge(PD.h, TL.view + PD.cx / TL.pps, barWide()); }
});
const barWide = () => TL.pps * 60 / W.bpm * W.bpb > TL.w * 0.6;
function dragView(cx, ts) {
  const { lo, hi } = vRange(), raw = PD.v - (cx - PD.sx) / TL.pps;
  if (hi - lo < 1e-6) { scrubTo(PD.t + (cx - PD.sx) / TL.pps); return; } // chant plus court que l'écran
  const v = clamp(raw, lo, hi);
  TL.view = v; TL.over = raw === v ? 0 : -rubber((raw - v) * TL.pps, TL.w); TL.ov = 0; SCR.v = v;
  PD.tr.push([ts, cx]); while (PD.tr.length > 2 && ts - PD.tr[0][0] > 90) PD.tr.shift();
  scrubTo(timeFor(v));
}
// poignée tenue près du bord : l'onde défile toute seule
function edgeScroll(dt) {
  if (!PD || PD.mode !== 'handle' || PD.cx == null) return;
  const m = 36, d = PD.cx < m ? PD.cx - m : PD.cx > TL.w - m ? PD.cx - (TL.w - m) : 0; if (!d) return;
  const { lo, hi } = vRange(); TL.view = clamp(TL.view + d * 9 * dt / TL.pps, lo, hi); TL.need = true; loopEdge(PD.h, TL.view + PD.cx / TL.pps, barWide());
}
function tlUp(e, cancel) {
  PTS.delete(e.pointerId);
  if (!PD) return;
  if (PD.pinch) { if (!PTS.size) { PD = null; savePF(); } return; }
  if (e.pointerId !== PD.id) return;
  const p = PD; PD = null; tl.classList.remove('drag');
  if (p.mode === 'handle') { TL.hold = false; TL.ez = RM ? null : { from: TL.view, p: 0 }; return; }
  if (p.mode === 'drag') {
    const a = p.tr[0], b = p.tr[p.tr.length - 1], vel = a && b && b[0] > a[0] && e.timeStamp - b[0] < 60 ? -(b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0;
    if (!cancel && !RM && Math.abs(vel) > 120 && !TL.over) { SCR.vel = clamp(vel, -4000, 4000) / TL.pps; SCR.mode = 'fling'; } else scrubEnd();
    return;
  }
  if (p.stop) { scrubEnd(); return; } // toucher arrête l'élan
  if (cancel || !W) return;
  const t = TL.view + p.x / TL.pps;
  if (p.y >= ROW.cy) {
    const ci = cAtBeat(bIdx(t));
    if (ci >= 0 && editing()) { selectChord(ci); return; }
  }
  seek(t);
}
tl.addEventListener('pointerup', e => tlUp(e, false));
tl.addEventListener('pointercancel', e => tlUp(e, true));
tl.addEventListener('wheel', e => {
  if (!W) return;
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }
  else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    e.preventDefault(); const { lo, hi } = vRange(), d = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX;
    if (SCR.mode !== 'wheel') { scrubStart('wheel'); SCR.v = viewFor(SCR.t); }
    SCR.v = clamp(SCR.v + d / TL.pps, lo, hi); scrubTo(timeFor(SCR.v));
    clearTimeout(SCR.tm); SCR.tm = setTimeout(() => { if (SCR.mode === 'wheel') scrubEnd(); }, 160);
  }
}, { passive: false });
function setZoom(p) { TL.pps = clamp(p, 20, 400); PF.zoom = TL.pps; TL.ez = null; TL.need = true; }
function zoom(f) { if (!W) return; setZoom(TL.pps * f); savePF(); }

/* ---------- vue d'ensemble ---------- */
const mini = $('#mini'), mc = $('#minic'), mg = mc.getContext('2d');
const MINI = { w: 0, h: 0, need: true, lay: null, key: '', px: -1 };
function sizeMini() {
  const r = mini.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  MINI.w = r.width; MINI.h = r.height; MINI.dpr = dpr; mc.width = Math.round(r.width * dpr); mc.height = Math.round(r.height * dpr); MINI.lay = null; MINI.need = true;
}
new ResizeObserver(sizeMini).observe(mini);
const miX = t => t / (durOf() || 1) * MINI.w;
function miniLayers() { // l'onde n'est dessinée qu'une fois, en deux couleurs ; ensuite on recopie
  const key = [W.id, W.url, MINI.w, MINI.h, TH.acc, TH.dim, W.peaks ? 1 : 0].join('|');
  if (MINI.lay && MINI.key === key) return MINI.lay;
  MINI.key = key;
  const mk = col => {
    const c = document.createElement('canvas'); c.width = mc.width; c.height = mc.height;
    const x = c.getContext('2d'); x.scale(MINI.dpr, MINI.dpr); x.fillStyle = col;
    const pk = W.peaks, top = 5, h = MINI.h - 10, n = Math.floor(MINI.w / 3);
    if (!pk) { x.fillRect(0, MINI.h / 2 - 2, MINI.w, 4); return c; }
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i / n * pk.length), b = Math.max(a + 1, Math.floor((i + 1) / n * pk.length)); let m = 0;
      for (let j = a; j < b; j++) m += pk[j];
      const bh = Math.max(2, Math.min(1, m / (b - a) * 1.7) * h); x.fillRect(i * 3, top + (h - bh) / 2, 2, bh);
    }
    return c;
  };
  return (MINI.lay = [mk(TH.dim), mk(TH.acc)]);
}
function drawMini() {
  if (!MINI.w) return;
  const x = miX(cur()), q = Math.round(x * MINI.dpr);
  const vx = tlShown() ? Math.round(miX(TL.view) * 2) : -1;
  if (!MINI.need && q === MINI.px && vx === MINI.vx) return;
  MINI.need = false; MINI.px = q; MINI.vx = vx;
  const [dim, acc] = miniLayers(), w = MINI.w, h = MINI.h;
  mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, mc.width, mc.height);
  mg.globalAlpha = 0.55; mg.drawImage(dim, 0, 0); mg.globalAlpha = 1;
  if (q > 0) mg.drawImage(acc, 0, 0, q, mc.height, 0, 0, q, mc.height);
  mg.setTransform(MINI.dpr, 0, 0, MINI.dpr, 0, 0);
  if (vx >= 0 || vx < -1) { // partie visible dans l'onde
    const a = clamp(miX(TL.view), 0, w), b = clamp(miX(TL.view + TL.w / TL.pps), 0, w);
    if (b - a < w - 2) { mg.strokeStyle = TH.mute; mg.lineWidth = 1.5; mg.beginPath(); mg.roundRect ? mg.roundRect(a + 0.75, 1, Math.max(6, b - a - 1.5), h - 2, 5) : mg.rect(a + 0.75, 1, Math.max(6, b - a - 1.5), h - 2); mg.stroke(); }
  }
  if (LOOP.b > LOOP.a && LOOP.on) {
    const a = miX(LOOP.a), b = miX(LOOP.b);
    mg.fillStyle = TH.acc; mg.globalAlpha = 0.18; mg.fillRect(a, 0, b - a, h); mg.globalAlpha = 1;
    mg.fillRect(a - 1, 0, 2, h); mg.fillRect(b - 1, 0, 2, h); mg.fillRect(a - 7, h / 2 - 8, 7, 16); mg.fillRect(b, h / 2 - 8, 7, 16);
  }
  if (W.sections && W.sections.length) secRanges().forEach(s => { mg.fillStyle = TH[s.col]; const a = miX(bt(s.a)); mg.fillRect(a, h - 4, Math.max(1, miX(bt(s.z)) - a - 1), 4); });
  mg.fillStyle = TH.ink; mg.fillRect(clamp(x - 1.25, 0, w - 2.5), 0, 2.5, h);
}
let MD = null;
function miniBubble(show) {
  const b = $('#mbub'); b.hidden = !show; if (!show) return;
  const k = bIdx(cur()), s = secAt(k);
  const txt = MD && MD.mode === 'handle' ? `Boucle : ${loopName()}` : fmt(cur()) + (s ? ' · ' + s.disp : '') + ' · mesure ' + (barOf(k) || 1);
  if (b.textContent !== txt) b.textContent = txt;
  const x = MD && MD.mode === 'handle' ? miX(LOOP[MD.h]) : miX(cur()), w = b.offsetWidth; b.style.transform = `translateX(${clamp(x - w / 2, 0, Math.max(0, MINI.w - w)).toFixed(1)}px)`;
}
const miT = e => clamp((e.clientX - mini.getBoundingClientRect().left) / (MINI.w || 1), 0, 1) * durOf();
mini.addEventListener('pointerdown', e => {
  if (!W || e.button > 0 || MD) return;
  const x = e.clientX - mini.getBoundingClientRect().left;
  MD = { id: e.pointerId, sx: e.clientX, mode: '', h: handleAt(x, miX, e.pointerType === 'mouse' ? 12 : 22, 2) };
  try { mini.setPointerCapture(e.pointerId); } catch (er) {}
  if (!MD.h) { MD.mode = 'seek'; scrubStart('mini'); scrubTo(miT(e)); miniBubble(true); }
});
mini.addEventListener('pointermove', e => {
  if (!MD || e.pointerId !== MD.id || !W) return;
  if (!MD.mode && Math.abs(e.clientX - MD.sx) > 4) MD.mode = 'handle';
  if (MD.mode === 'seek') scrubTo(miT(e)); else if (MD.mode === 'handle') loopEdge(MD.h, miT(e), false); else return;
  miniBubble(true);
});
const miUp = (e, cancel) => {
  if (!MD || e.pointerId !== MD.id) return;
  const m = MD; MD = null; miniBubble(false);
  if (m.mode === 'seek') { scrubEnd(); glide(); } else if (!m.mode && !cancel) seek(miT(e));
};
mini.addEventListener('pointerup', e => miUp(e, false));
mini.addEventListener('pointercancel', e => miUp(e, true));
const tlObs = new ResizeObserver(() => { if (W) sizeTL(); });
tlObs.observe(tl);
const ivObs = new ResizeObserver(() => { if (W && PF.inst !== 'piano') renderInst(); });
ivObs.observe($('#iview'));

/* ---------- édition ---------- */
$('#ed').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !W || TL.sel < 0) return;
  const i = TL.sel, ch = W.chords, c = ch[i];
  // « Les N pareils » : la même correction partout où cet accord a été noté
  const change = fn => {
    pendBegin(); const list = edList(c);
    list.forEach(x => { fn(x); x.cf = 1; if (x.q === 'N' || x.bs === x.r) delete x.bs; });
    return pendShow();
  };
  if (t.dataset.r != null) return change(x => { const d = x.bs == null ? null : x.bs - x.r; x.r = +t.dataset.r; if (x.q === 'N') x.q = ''; if (d != null) { const p = (x.r + d + 24) % 12; if (Q[x.q].some(i => (x.r + i) % 12 === p)) x.bs = p; else delete x.bs; } });
  if (t.dataset.q != null) return change(x => { x.q = t.dataset.q; });
  if (t.dataset.bs != null) return change(x => { x.bs = +t.dataset.bs; });
  if (t.dataset.lv != null) return change(x => { const n = +t.dataset.lv; if (n > 1) x.lv = n; else delete x.lv; });
  if (t.dataset.sug != null) { const a = c.alt[+t.dataset.sug]; return change(x => { x.r = a[0]; x.q = a[1]; delete x.bs; }); }
  if (t.dataset.op === 'okchord') {
    if (performance.now() - ED.t < 600) return; // double clic : le second ne valide pas l'accord suivant
    const list = edList(c), go = () => {
      pushUndo(); list.forEach(x => { x.cf = 1; }); ED.all = null; ED.t = performance.now();
      markDirty(); updateDoubt(); renderGrid(); renderEditor(); TL.need = true; list.slice(0, 24).forEach(x => $$(`#gridv [data-ci="${W.chords.indexOf(x)}"]`).forEach(okPop));
      if (!W.chords.some(isDoubt)) toast('Tous les accords hésitants sont vérifiés. Réécoute le chant, puis marque la grille vérifiée (menu ⋯).', 6000);
      else toast(list.length > 1 ? `${list.length} accords validés.` : `${clab(c)} validé.`, 1800);
    };
    if (list.length > 1) askConfirm(`Valider ${list.length} accords ${clab(c)} d'un coup ?`, `Valider les ${list.length}`, null, true).then(y => { if (y) go(); }); else go();
    return;
  }
  const op = t.dataset.op; if (!op) return;
  const prev = ch[i - 1], next = ch[i + 1], last = W.beats.length - 1;
  if (op === 'apply') { if (performance.now() - ED.t > 450) pendApply(); return; }
  if (op === 'cancel') { pendDrop(false); return; }
  if (PEND && ['prev', 'next', 'nextdoubt', 'all'].includes(op)) return pendBlock();
  if (op === 'close') { pendDrop(true); TL.sel = -1; renderEditor(); TL.need = true; return; }
  if (op === 'listen') return hearChord(c);
  if (op === 'nextdoubt') return nextDoubt();
  if (op === 'prev' || op === 'next') { const j = i + (op === 'prev' ? -1 : 1); if (ch[j]) selectChord(j); return; }
  if (op === 'all') { ED.all = ED.all ? null : ch.filter(x => sameCh(x, c)); return renderEditor(); }
  if (op === 'more') { ED.more = !ED.more; return renderEditor(); }
  if (op === 'loop') return loopBar(c.b, c.e - 1);
  pendBegin();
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
  if (!ok) toast('Impossible ici : il faut au moins un temps de chaque côté.', 2500);
  pendShow();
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
  if (e.target.id === 'edkey' && W && TL.sel >= 0) { const [p, m] = e.target.value.split('|'), sel = TL.sel, b0 = barStart(W.chords[sel].b), txt = e.target.selectedOptions[0].textContent;
    askConfirm(`Passer en ${txt} à partir de la mesure ${barOf(b0) || 1} ?`, 'Changer la tonalité', null, true).then(y => { if (y) { setKeyFrom(b0, +p, m === 'min' ? 'min' : 'maj'); TL.sel = sel; } renderEditor(); }); return; }
});
function selectChord(i) {
  const c = W.chords[i]; if (!c) return;
  if (PEND && i !== TL.sel) return pendBlock();
  if (SECM) { if (secDirty()) return secBlock(); secClose(); }
  if (i !== TL.sel) { ED.all = null; ED.t = performance.now(); }
  TL.sel = i; renderEditor(); seek(bt(c.b)); if (audio.paused) hearChord(c); TL.need = true;
}
function nextDoubt() {
  const list = W.chords.map((c, i) => i).filter(i => isDoubt(W.chords[i])); if (!list.length) return;
  const from = TL.sel >= 0 ? TL.sel : cAtBeat(bIdx(audio.currentTime || 0)) - 1;
  const j = list.find(i => i > from); audio.pause(); selectChord(j == null ? list[0] : j);
}
function setEdit(on) { if (on && travail()) return; if (on && W && !canWrite()) toast(K.on ? "Ce chant a été ajouté par quelqu'un d'autre : tu peux t'entraîner, mais tes corrections ne seront pas enregistrées." : needAccount(), 6000); if (!on) pendDrop(true); ED.on = on; if (!on && TL.sel >= 0) { TL.sel = -1; } renderEditor(); syncEdit(); }
function syncEdit() { const on = editing(); $('#bedit').setAttribute('aria-pressed', String(on)); $('#gridv').classList.toggle('edit', on); }
$('#bedit').addEventListener('click', () => setEdit(!editing()));
function preview(hear) { autoLevel(W); renderHead(); updateDoubt(); renderGrid(); NOW.ci = -2; renderEditor(); renderTools(); updateNow(true); TL.need = true; const c = W.chords[TL.sel]; if (hear && audio.paused && c) hearChord(c); }
function retime(fn) { pushUndo(); fn(); TL.sel = -1; markDirty(); refreshAll(); }
$('#tools').addEventListener('click', e => {
  const t = e.target.closest('[data-t]'); if (!t || !W) return;
  const a = t.dataset.t;
  if (a === 'close') return setTools(false, true);
  if (a === 'undo') return undo('g');
  if (a === 'kdel') { const i = +t.dataset.i; if (i > 0) askConfirm('Supprimer cette modulation ?', 'Supprimer').then(y => { if (y && W.keys[i]) retime(() => { W.keys.splice(i, 1); normKeys(); }); }); return; }
  if (a === 'reanalyse') return reanalyse('');
  const all = { x2: 'Doubler le tempo de toute la grille ?', d2: 'Diviser par deux le tempo de toute la grille ?', dl: 'Avancer le premier temps de toutes les mesures ?', dr: 'Reculer le premier temps de toutes les mesures ?' }[a];
  if (all) askConfirm(all, 'Oui, toute la grille', null, true).then(y => { if (y) toolAll(a); });
});
function toolAll(a) {
  const b = W.beats;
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
}
$('#tools').addEventListener('change', e => {
  if (!W) return;
  const v = e.target.value, txt = e.target.selectedOptions ? e.target.selectedOptions[0].textContent : v;
  if (e.target.id === 'tbpb') askConfirm(`Passer toute la grille à ${v} temps par mesure ?`, 'Changer', null, true).then(y => { if (y) retime(() => { W.bpb = +v; W.down = W.down % W.bpb; }); else renderTools(); });
  if (e.target.id === 'tkey') { const [p, m] = v.split('|'); askConfirm(`Passer la tonalité ${W.keys.length > 1 ? 'de départ ' : ''}en ${txt} ?`, 'Changer', null, true).then(y => { if (y) retime(() => { W.keys[0].pc = +p; W.keys[0].mode = m === 'min' ? 'min' : 'maj'; normKeys(); }); else renderTools(); }); }
});

/* ---------- paroles ---------- */
const LY = { mode: 'read', ptr: 0, sel: -1, tap: false, more: false, src: '', stop: null };
const SECRE = /^\s*(?:[\[(]\s*(?:intro|couplet|verse|refrain|chorus|pr[ée][- ]?refrain|pre[- ]?chorus|pont|bridge|fin|outro|tag|instrumental)\b[^\])]*[\])]|(?:intro|couplet|verse|refrain|chorus|pr[ée][- ]?refrain|pre[- ]?chorus|pont|bridge|fin|outro|tag|instrumental)\s*\d*\s*(?:x\s*\d+)?\s*:?)\s*$/i;
function secLabel(s) { s = s.toLowerCase(); if (/^\W*intro/.test(s)) return 'Intro'; if (/pr[ée][- ]?refrain|pre[- ]?chorus/.test(s)) return 'Pré-refrain'; if (/couplet|verse/.test(s)) return 'Couplet'; if (/refrain|chorus|tag/.test(s)) return 'Refrain'; if (/pont|bridge/.test(s)) return 'Pont'; if (/instrumental/.test(s)) return 'Instrumental'; return 'Fin'; }
const lyrLines = () => (W && W.lyrics && Array.isArray(W.lyrics.lines)) ? W.lyrics.lines : [];
const isSung = l => l && l.t && !SECRE.test(l.t);
function lcsPairs(A, B) {
  const n = A.length, m = B.length; if (!n || !m || n * m > 2e7) return [];
  const T = new Uint16Array((n + 1) * (m + 1)), w = m + 1, out = [];
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i * w + j] = A[i] === B[j] ? T[(i + 1) * w + j + 1] + 1 : Math.max(T[(i + 1) * w + j], T[i * w + j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) { if (A[i] === B[j]) out.push([i++, j++]); else if (T[(i + 1) * w + j] >= T[i * w + j + 1]) i++; else j++; }
  return out;
}
const wordsOf = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
// fin d'une ligne calée : début de la suivante, quatre mesures au plus
function lyrEnd(l, lines) {
  let z = l.b + W.bpb * 4; lines.forEach(x => { if (isSung(x) && x.b != null && x.b > l.b && x.b < z) z = x.b; });
  return Math.min(z, W.beats.length - 1);
}
// place d'un mot à l'intérieur d'une ligne calée, d'après les syllabes qui le précèdent
function lyrCut(l, lines, before, after) {
  const x = sylOf(before), y = sylOf(after), z = lyrEnd(l, lines);
  return clamp(l.b + Math.round((z - l.b) * 0.9 * x / (x + y)), Math.min(l.b + 1, z), Math.max(l.b, z));
}
// reporte le calage de `src` sur un nouveau texte : une ligne corrigée, coupée ou fusionnée garde sa place
function carryTiming(src, rows) {
  const O = src.filter(isSung), N = []; rows.forEach((t, i) => { if (t && !SECRE.test(t)) N.push({ t, i }); });
  const out = rows.map(() => null), key = t => wordsOf(t).join(' ');
  const give = (j, o) => { if (o.b != null) out[N[j].i] = { b: o.b, a: o.a }; };
  const hunk = (a, z, p, q) => {
    if (a >= z || p >= q) return;
    const OW = [], NW = [], got = new Array(q - p).fill(null), used = new Set();
    for (let i = a; i < z; i++) wordsOf(O[i].t).forEach((x, k) => OW.push({ x, i, k }));
    for (let j = p; j < q; j++) wordsOf(N[j].t).forEach((x, k) => NW.push({ x, j, k }));
    const by = {}; lcsPairs(OW.map(o => o.x), NW.map(o => o.x)).forEach(([u, v]) => { (by[NW[v].j] = by[NW[v].j] || []).push([OW[u], NW[v].k]); });
    for (let j = p; j < q; j++) {
      const ms = by[j] || []; if (!ms.length || ms.length < 0.4 * wordsOf(N[j].t).length) continue;
      const [ow, k] = ms[0], o = O[ow.i], shared = used.has(ow.i); got[j - p] = ow.i; ms.forEach(m => used.add(m[0].i));
      if (!shared) { give(j, o); continue; } // sinon, une ligne précédente a pris le début : coupure
      if (o.b == null) continue;
      const ws = o.t.split(/\s+/), tot = wordsOf(o.t).length, at = clamp(Math.round(ws.length * Math.max(1, ow.k - k) / tot), 1, Math.max(1, ws.length - 1));
      out[N[j].i] = { b: lyrCut(o, src, ws.slice(0, at).join(' '), ws.slice(at).join(' ') || 'a'), a: 1 };
    }
    // lignes entièrement réécrites : s'il y en a autant d'un côté que de l'autre, elles se remplacent une à une
    for (let j = 0, po = a; j < got.length;) {
      if (got[j] != null) { po = got[j] + 1; j++; continue; }
      let e = j; while (e < got.length && got[e] == null) e++;
      const no = e < got.length ? got[e] : z, free = []; for (let i = po; i < no; i++) if (!used.has(i)) free.push(i);
      if (free.length === e - j) free.forEach((i, x) => give(p + j + x, O[i]));
      j = e;
    }
  };
  let oi = 0, ni = 0;
  lcsPairs(O.map(l => key(l.t)), N.map(x => key(x.t))).concat([[O.length, N.length]]).forEach(([i, j]) => { hunk(oi, i, ni, j); if (i < O.length) give(j, O[i]); oi = i + 1; ni = j + 1; });
  return out;
}
/* Texte complet (collé ou d'internet) calé sur les lignes entendues par l'IA, sans rien fusionner ni réordonner.
   Programmation dynamique dans l'ordre (un refrain répété garde ses deux places) : chaque ligne de l'IA couvre
   0 à 3 lignes du texte, quand leurs mots se ressemblent assez ; les lignes non entendues sont placées entre leurs voisines,
   au prorata des mots. Renvoie, pour chaque ligne du texte, { s: secondes } ou null. */
function iaTimes(rows) {
  const P = (W && W.ia && Array.isArray(W.ia.paroles) ? W.ia.paroles : []).filter(p => p && typeof p.t === 'string' && p.t.trim() && isFinite(+p.s)).map(p => ({ s: +p.s, e: isFinite(+p.e) ? Math.max(+p.s, +p.e) : +p.s, h: lrcNz(p.t) })).filter(p => p.h);
  const N = []; rows.forEach((t, i) => { if (t && isSung({ t })) N.push({ i, w: lrcNz(t) }); });
  const out = rows.map(() => null);
  if (P.length < 2 || !N.length) return out;
  P.forEach(p => { p.g = lrcTri(p.h); });
  const win = (j, k) => { const w = N.slice(j, j + k).map(x => x.w).join(' '); return { w, g: lrcTri(w) }; };
  const W3 = N.map((_, j) => [1, 2, 3].map(k => j + k <= N.length ? win(j, k) : null));
  const sim = (pi, j, k) => { const p = P[pi], f = W3[j][k - 1]; if (!f || !f.w) return 0; if (lrcDice(p.g, f.g, p.h.length, f.w.length) < 0.3) return 0; return lrcRatio(p.h, f.w); };
  const n = P.length, m = N.length, NEG = -1e9;
  // D[i][j] : meilleur score avec les i premières lignes de l'IA et les j premières lignes du texte
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(NEG)), B = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
  D[0].fill(0);
  for (let i = 1; i <= n; i++) {
    D[i][0] = 0;
    for (let j = 1; j <= m; j++) {
      let best = D[i - 1][j], bk = 0; // ligne de l'IA ignorée (mal entendue, ou ad-lib)
      if (D[i][j - 1] > best) { best = D[i][j - 1]; bk = -1; } // ligne du texte non entendue
      for (let k = 1; k <= 3 && k <= j; k++) { const r = sim(i - 1, j - k, k); if (r < 0.5) continue; const v = D[i - 1][j - k] + (r - 0.45) * (1 + 0.15 * (k - 1)); if (v > best) { best = v; bk = k; } }
      D[i][j] = best; B[i][j] = bk;
    }
  }
  for (let i = n, j = m; i > 0 && j > 0;) {
    const k = B[i][j];
    if (k === 0) { i--; continue; }
    if (k === -1) { j--; continue; }
    const p = P[i - 1], parts = N.slice(j - k, j), tot = parts.reduce((a, x) => a + x.w.length, 0) || 1; let acc = 0;
    parts.forEach(x => { out[x.i] = { s: p.s + (p.e - p.s) * acc / tot }; acc += x.w.length; });
    i--; j -= k;
  }
  // lignes non entendues : entre leurs voisines placées, au prorata des mots
  const words = x => Math.max(1, x.w.split(' ').length);
  for (let a = 0; a < N.length;) {
    if (out[N[a].i]) { a++; continue; }
    let z = a; while (z < N.length && !out[N[z].i]) z++;
    const prev = a > 0 ? out[N[a - 1].i] : null, next = z < N.length ? out[N[z].i] : null;
    if (prev && next && next.s > prev.s) {
      const seg = N.slice(a - 1, z), tot = seg.reduce((x, y) => x + words(y), 0); let acc = words(N[a - 1]);
      for (let q = a; q < z; q++) { out[N[q].i] = { s: prev.s + (next.s - prev.s) * acc / tot, guess: 1 }; acc += words(N[q]); }
    }
    a = z;
  }
  return out;
}
// renvoie le nombre de lignes chantées qui n'ont pas de place dans la musique
function setLyricsText(txt) {
  const rows = []; txt.replace(/\r/g, '').split('\n').map(s => s.trim().slice(0, 160)).slice(0, 400).forEach(t => { if (t || (rows.length && rows[rows.length - 1])) rows.push(t); });
  while (rows.length && !rows[rows.length - 1]) rows.pop();
  const at = carryTiming(lyrLines(), rows), ia = iaTimes(rows);
  W.lyrics = { lines: rows.map((t, i) => {
    if (at[i] && !at[i].a) return { t, b: at[i].b }; // placée à la main : on n'y touche pas
    if (ia[i]) return { t, b: nearestBeat(ia[i].s + 0.05), a: 1 };
    const o = { t, b: at[i] ? at[i].b : null }; if (at[i] && at[i].a) o.a = 1; return o;
  }) };
  LY.ptr = 0; LY.sel = -1; markDirty();
  return lyrLines().filter(l => isSung(l) && l.b == null).length;
}
// paroles telles qu'elles sont dans la bibliothèque, en secondes (la grille peut changer entre-temps)
function lyrSnap(S) { return S.lyrics && Array.isArray(S.lyrics.lines) ? S.lyrics.lines.map(l => ({ t: l.t, s: l.b == null ? null : S.beats[clamp(l.b, 0, S.beats.length - 1)], a: l.a })) : null; }
const lyrFromSnap = P => P.map(p => { const o = { t: p.t, b: p.s == null ? null : nearestBeat(p.s) }; if (p.a && o.b != null) o.a = 1; return o; });
function lineAt(k) { const L = lyrLines(); let cur = -1; for (let i = 0; i < L.length; i++) if (isSung(L[i]) && L[i].b != null && L[i].b <= k && (cur < 0 || L[i].b >= L[cur].b)) cur = i; return cur; }
function nextSynced(i) { const L = lyrLines(); let best = -1; for (let q = 0; q < L.length; q++) if (isSung(L[q]) && L[q].b != null && (i < 0 || L[q].b > L[i].b) && (best < 0 || L[q].b < L[best].b)) best = q; return best; }
// les paroles glissent en douceur ; si on fait défiler à la main, on laisse la main quelques secondes
let LYG = 0, LYHAND = 0;
['wheel', 'touchmove'].forEach(n => $('#panes').addEventListener(n, () => { LYHAND = performance.now(); LYG++; }, { passive: true }));
function lyrGlide(li) {
  if (performance.now() - LYHAND < 3500) return;
  const p = li.closest('.p-lyr.side') || $('#panes'), pr = p.getBoundingClientRect(), r = li.getBoundingClientRect(), to = clamp(p.scrollTop + r.top - pr.top - p.clientHeight * 0.36 + r.height / 2, 0, p.scrollHeight - p.clientHeight), from = p.scrollTop, me = ++LYG, t0 = performance.now();
  if (RM) { p.scrollTop = to; return; }
  const ms = clamp(Math.abs(to - from) * 2.2, 260, 620), step = now => { if (me !== LYG) return; const x = Math.min(1, (now - t0) / ms); p.scrollTop = from + (to - from) * (1 - Math.pow(1 - x, 4)); if (x < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function showLyricNow(k) {
  const box = $('#nlyr'), L = lyrLines();
  if (LY.stop != null && !audio.paused && k >= LY.stop) { if (k < LY.stop + 4) audio.pause(); LY.stop = null; }
  if (!L.some(l => isSung(l) && l.b != null)) { box.hidden = true; return; }
  const i = lineAt(k), n = nextSynced(i);
  if (i === NOW.li && n === NOW.ln) return; NOW.li = i; NOW.ln = n;
  box.hidden = false;
  { const t1 = i >= 0 ? L[i].t : n >= 0 ? L[n].t : ''; if ($('#nly1').textContent !== t1) { $('#nly1').textContent = t1; if (!audio.paused) anim($('#nly1'), [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260); } $('#nly1').classList.toggle('soon', i < 0); }
  $('#nly2').textContent = i >= 0 && n >= 0 ? L[n].t : '';
  if (!$('#lyr').hidden && LY.mode !== 'text') $$('#lylist [data-i], #lyread [data-i]').forEach(li => { const on = +li.dataset.i === i; if (on !== li.classList.contains('on')) { li.classList.toggle('on', on); if (on && !audio.paused && li.offsetParent && !(LY.mode === 'fix' && (LY.sel >= 0 || LY.tap))) lyrGlide(li); } });
  $('#lyread').classList.toggle('live', i >= 0 && !audio.paused);
}
const lyrPlace = l => l.b == null ? 'à placer' : 'Mesure ' + (barOf(l.b) || 1) + (posOf(l.b) ? ', temps ' + (posOf(l.b) + 1) : '');
function renderLyrPanel() {
  if (travail() && LY.mode !== 'read') { LY.mode = 'read'; LY.tap = false; }
  else if (!travail() && LY.mode === 'read') LY.mode = 'fix'; // Modifier : on vient pour corriger (« Lire » est dans Travailler)
  if (!W) return;
  const L = lyrLines();
  $('#sbody').dataset.lym = LY.mode; $$('#lymode button').forEach(b => b.classList.toggle('on', b.dataset.m === LY.mode));
  $('#lyread').hidden = LY.mode !== 'read'; $('#lytext').hidden = LY.mode !== 'text'; $('#lyfix').hidden = LY.mode !== 'fix';
  if (LY.mode === 'read') { renderRead(); return; }
  if (LY.mode === 'text') { if (document.activeElement !== $('#lyta')) { LY.src = L.map(l => l.t).join('\n'); $('#lyta').value = LY.src; } return; }
  if (!L[LY.sel] || !L[LY.sel].t) LY.sel = -1;
  const free = L.filter(l => isSung(l) && l.b == null).length, ia = iaLines(W).length, sv = W.lyrSaved;
  $('#lytapon').setAttribute('aria-pressed', String(LY.tap)); $('#lytapon').textContent = LY.tap ? 'Arrêter le calage' : 'Caler en écoutant'; $('#lytapbar').hidden = !LY.tap; $('#lytapon').disabled = !L.some(isSung);
  $('#lymorebtn').setAttribute('aria-expanded', String(LY.more)); $('#lymore').hidden = !LY.more;
  $('#lyauto').hidden = !free; $('#lymot').hidden = !L.some(isSung); $('#lyauto').textContent = `Placer ${free > 1 ? 'les ' + free + ' lignes' : 'la ligne'} sans repère`;
  $('#lyback').hidden = !(sv && sv.some(l => l.t) && JSON.stringify(lyrFromSnap(sv)) !== JSON.stringify(L.map(l => { const o = { t: l.t, b: l.b }; if (l.a && l.b != null) o.a = 1; return o; })));
  $('#lyhint').textContent = LY.tap ? 'Lance la lecture et touche le bouton au moment où chaque ligne commence. Touche une ligne pour repartir de là.' : 'Touche une ligne pour corriger ses mots ou sa place. Les autres lignes ne bougent pas.';
  if (!L.some(l => l.t)) { $('#lylist').innerHTML = '<li class="none">Pas encore de paroles.<div class="acts" style="margin-top:10px"><button type="button" class="btn pri" data-lynet>Chercher sur internet</button><button type="button" class="btn" data-goto="text">Écrire ou coller le texte</button></div></li>'; return; }
  if ($('#lyinp')) $('#lyinp').id = ''; // zone remplacée : elle ne doit plus rien enregistrer en disparaissant
  let pb = -1;
  $('#lylist').innerHTML = L.map((l, i) => {
    if (!l.t) return '<li class="br" aria-hidden="true"></li>';
    const sung = isSung(l), late = sung && l.b != null && l.b < pb; if (sung && l.b != null) pb = Math.max(pb, l.b);
    if (i === LY.sel && !LY.tap) return lyrEditor(l, i, sung);
    if (!sung) return `<li class="hd" data-i="${i}">${esc(l.t)}</li>`;
    return `<li data-i="${i}" class="${LY.tap && i === LY.ptr ? 'ptr' : ''}${l.b == null || late ? ' todo' : ''}"><span class="lt">${lyrPlace(l)}${late ? ' · ordre ?' : ''}</span><span class="tx">${esc(l.t)}</span></li>`;
  }).join('');
  if (LY.tap) { const p = L[LY.ptr] && isSung(L[LY.ptr]) ? L[LY.ptr] : null; $('#lytapt').textContent = p ? p.t : 'Toutes les lignes sont passées.'; $('#lytap').disabled = !p; }
  const p = $(LY.tap ? `#lylist li[data-i="${LY.ptr}"]` : '#lylist li.sel'); if (p) p.scrollIntoView({ block: 'nearest' });
}
function lyrEditor(l, i, sung) {
  const b = (a, t, x) => `<button type="button" class="btn sm" data-ly="${a}"${x || ''}>${t}</button>`;
  return `<li class="sel" data-i="${i}"><textarea id="lyinp" data-i="${i}" rows="2" maxlength="160" spellcheck="false" aria-label="Texte de la ligne">${esc(l.t)}</textarea>`
    + (sung ? `<div class="lyrow"><b class="lt">${lyrPlace(l)}${l.a ? ' · auto' : ''}</b>${l.b != null ? b('-', '−', ' aria-label="Un temps plus tôt"') + b('+', '+', ' aria-label="Un temps plus tard"') + b('play', 'Écouter') : ''}${b('here', 'Commence ici')}</div>` : '')
    + `<div class="lyrow">${sung ? b('cut', 'Couper au curseur') + b('join', 'Joindre la suivante') : ''}${b('gap', i > 0 && !lyrLines()[i - 1].t ? 'Coller à la strophe' : 'Nouvelle strophe', i ? '' : ' hidden')}${b('add', 'Ajouter dessous')}${b('del', 'Supprimer')}</div>`
    + `<div class="lyrow end">${b('ok', 'Terminé')}<button type="button" class="btn sm pri" data-ly="next">Ligne suivante</button></div></li>`;
}
// lecture : les accords au-dessus de chaque ligne chantée
function renderRead() {
  const L = lyrLines();
  if (!L.some(l => l.t)) { $('#lyread').innerHTML = `<div class="empty" style="font-size:16px"><h2>Pas encore de paroles</h2><p>${W.id ? "L'IA les écrit depuis l'onglet Pistes. Tu peux aussi les coller ou les dicter." : "Enregistre le chant pour que l'IA les écrive, ou colle-les."}</p><div class="acts" style="justify-content:center"><button type="button" class="btn pri" data-lynet>Chercher sur internet</button><button type="button" class="btn" data-goto="text">Écrire les paroles</button></div></div>`; return; }
  const syn = L.filter(l => isSung(l) && l.b != null).sort((p, q) => p.b - q.b), cur = lineAt(bIdx(audio.currentTime || 0));
  $('#lyread').innerHTML = L.map((l, i) => {
    if (!l.t) return '<div class="br"></div>';
    if (SECRE.test(l.t)) return `<p class="hd">${esc(l.t.replace(/^[\s[(]+|[\])\s:]+$/g, ''))}</p>`;
    let cs = [];
    if (l.b != null) { const nx = syn[syn.indexOf(l) + 1], z = nx ? Math.min(nx.b, l.b + W.bpb * 8) : l.b + W.bpb * 2; cs = CH().filter(c => c.q !== 'N' && c.e > l.b && c.b < z).map(c => clab(c)).filter((c, j, a) => !j || c !== a[j - 1]); }
    return `<p data-i="${i}"${i === cur ? ' class="on"' : ''}>${cs.length ? `<small>${cs.map(c => esc(c).replace(/ /g, '')).join(' ')}</small>` : ''}${esc(l.t)}</p>`;
  }).join('');
  NOW.li = -2;
}
$('#lyread').addEventListener('click', e => { if (!W) return; if (e.target.closest('[data-goto]')) { LY.mode = 'text'; renderLyrPanel(); return; } const p = e.target.closest('[data-i]'); if (!p) return; const l = lyrLines()[+p.dataset.i]; if (l && l.b != null) seek(bt(l.b)); });
// onglets du chant ; sur ordinateur, l'instrument reste affiché à droite
function tabLine() { const b = $(`#stabs [data-tab="${$('#sbody').dataset.tab}"]`), i = $('#stind'); if (!b || !b.offsetWidth) return; i.style.width = b.offsetWidth + 'px'; i.style.transform = `translateX(${b.offsetLeft}px)`; }
new ResizeObserver(tabLine).observe($('#stabs'));
function setTab(t) {
  if (t === 'inst' && !isPhone()) t = 'grid';
  if (t === 'lyr' && sideLyrOn()) t = 'grid';
  const old = $('#sbody').dataset.tab, ord = ['grid', 'lyr', 'inst', 'mix'], dir = Math.sign(ord.indexOf(t) - ord.indexOf(old));
  if (dir) requestAnimationFrame(() => anim($(`#panes .p-${t}`), [{ transform: `translateX(${dir * 28}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 420, SPRING));
  $('#sbody').dataset.tab = t; tabLine(); $$('#stabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
  if (t !== 'grid' && SECM) secClose(true);
  if (t !== 'grid' && TL.sel >= 0) { pendDrop(true); TL.sel = -1; renderEditor(); TL.need = true; }
  if (t === 'mix') { $('#stabs [data-tab=mix]').classList.remove('new'); if (W && W.iaFresh) { W.iaFresh = false; $$('#mixbox .mxr').forEach((r, i) => anim(r, [{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 320, EASE, { delay: i * 70, fill: 'backwards' })); } }
  commitLine(); commitText(); LY.tap = false; $('#lyr').hidden = t !== 'lyr' && !sideLyr(); if ((t === 'lyr' || sideLyr()) && W) renderLyrPanel();
  $('#panes').scrollTop = 0;
  if (W) requestAnimationFrame(() => { if (t === 'inst' || !isPhone()) renderInst(); if (t === 'grid') { sizeTL(); GRID.cur = null; markGridBar(true); } });
}
// Ordinateur : colonne de droite sous l'accord en cours, la grille garde toute la hauteur.
// Travailler : « Paroles | Instrument » ; Modifier : l'instrument seul (les paroles ont leur onglet), caché pendant la correction d'un accord.
const sideOn = () => !isPhone() && !!W;
const sideLyrOn = () => sideOn() && travail();
const sideLyr = () => sideLyrOn() && PF.side !== 'inst';
function placeLyr() {
  const p = $('.p-lyr'), on = sideOn(), lyrIn = sideLyrOn(); if (!p) return;
  let box = $('#sidep');
  if (on && !box) {
    box = document.createElement('div'); box.id = 'sidep'; box.className = 'sidep';
    box.innerHTML = '<div class="seg sidetab" role="group" aria-label="Panneau de droite"><button type="button" data-st="lyr">Paroles</button><button type="button" data-st="inst">Instrument</button></div>';
    box.addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (!b || b.dataset.st === PF.side) return; PF.side = b.dataset.st; savePF(); placeLyr(); });
    $('#sbody').appendChild(box);
  }
  if (box) box.hidden = !on;
  if (lyrIn && p.parentElement !== box) box.appendChild(p);
  if (!lyrIn && p.parentElement !== $('#panes')) $('#panes .p-grid').after(p);
  p.classList.toggle('side', lyrIn);
  if (box) { box.dataset.st = lyrIn && PF.side !== 'inst' ? 'lyr' : 'inst'; box.classList.toggle('instonly', !lyrIn); box.querySelectorAll('[data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === box.dataset.st)); }
  placeInst();
  if (lyrIn && $('#sbody').dataset.tab === 'lyr') setTab('grid');
  $('#lyr').hidden = !(sideLyr() || $('#sbody').dataset.tab === 'lyr');
  if (!$('#lyr').hidden && W) renderLyrPanel();
  if (on && box && box.dataset.st === 'inst' && W) requestAnimationFrame(renderInst);
}
function placeInst() { const p = $('.p-inst'), to = isPhone() ? $('#panes') : sideOn() && $('#sidep') ? $('#sidep') : $('#aside'); if (p.parentElement !== to) to.appendChild(p); if (!isPhone() && $('#sbody').dataset.tab === 'inst') setTab('grid'); }
$('#stabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
$('#lymode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; commitLine(); commitText(); LY.mode = b.dataset.m; LY.tap = false; renderLyrPanel(); });
// le texte tapé est gardé dès qu'on quitte la zone (bouton, onglet, Enregistrer…), toujours annulable
function commitText() {
  if (!W || LY.mode !== 'text') return -1;
  const v = $('#lyta').value; if (v.trim() === LY.src.trim()) return -1;
  pushUndo('l'); LY.src = v; const n = setLyricsText(v); lyrShow();
  return n;
}
function commitLine() {
  const ta = $('#lyinp'); if (!ta || !W) return;
  const l = lyrLines()[+ta.dataset.i], t = ta.value.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!l || LY.sel !== +ta.dataset.i || l.t === t) return;
  if (!t) { ta.value = l.t; return; } // une ligne se retire avec « Supprimer »
  pushUndo('l'); l.t = t; markDirty(); lyrShow();
}
function lyrShow() { NOW.li = -2; renderGrid(); updateNow(true); TL.need = true; }
function lyrDo(fn) { pushUndo('l'); fn(lyrLines()); markDirty(); lyrShow(); renderLyrPanel(); }
$('#lyta').addEventListener('change', commitText);
$('#lysave').addEventListener('click', () => {
  if (!W) return; commitText(); const n = lyrLines().filter(l => isSung(l) && l.b == null).length;
  toast(!lyrLines().length ? 'Aucune parole.' : n ? `Texte validé. ${n} ligne${n > 1 ? 's' : ''} à placer : touche « Plus », puis « Caler mot à mot sur la voix ».` : 'Texte validé et calé. Pour un calage précis au mot près : « Plus », puis « Caler mot à mot sur la voix ».', 5500);
  LY.mode = 'fix'; LY.more = !!n; renderLyrPanel();
});
$('#lylist').addEventListener('focusout', e => { if (e.target.id === 'lyinp') commitLine(); });
$('#lylist').addEventListener('mousedown', e => { if (e.target.closest('[data-ly]')) e.preventDefault(); }); // garde le curseur dans le texte
$('#lylist').addEventListener('keydown', e => {
  if (e.target.id !== 'lyinp') return;
  if (e.key === 'Enter') { e.preventDefault(); lyrAct('next'); const t = $('#lyinp'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
  else if (e.key === 'Escape') { e.stopPropagation(); lyrAct('ok'); }
});
$('#lylist').addEventListener('click', e => {
  if (!W) return;
  const a = e.target.closest('[data-ly]'); if (a) { lyrAct(a.dataset.ly); return; }
  const li = e.target.closest('li[data-i]'); if (!li || li.classList.contains('sel')) return;
  commitLine(); lyrPick(+li.dataset.i);
});
function lyrPick(i) {
  const l = lyrLines()[i]; LY.stop = null; LY.sel = i; if (l && isSung(l)) LY.ptr = i;
  if (l && l.b != null && !(LY.tap && !audio.paused)) seek(bt(l.b));
  renderLyrPanel();
}
function lyrAct(a) {
  if (travail()) return;
  const ta = $('#lyinp'), cur = ta ? ta.selectionStart : 0, raw = ta ? ta.value : '';
  commitLine();
  const L = lyrLines(), i = LY.sel, l = L[i]; if (!l) return;
  const nxt = j => { j++; while (j < L.length && !L[j].t) j++; return j < L.length ? j : -1; };
  if (a === 'ok') { LY.sel = -1; renderLyrPanel(); }
  else if (a === 'next') { const j = nxt(i); if (j < 0) { LY.sel = -1; renderLyrPanel(); } else lyrPick(j); }
  else if (a === '-' || a === '+') { lyrDo(() => { l.b = clamp(l.b + (a === '+' ? 1 : -1), 0, W.beats.length - 1); delete l.a; }); seek(bt(l.b)); }
  else if (a === 'here') {
    const k = nearestBeat(Math.max(0, (audio.currentTime || 0) - (audio.paused ? 0 : 0.12))), go = () => lyrDo(() => { l.b = k; delete l.a; });
    if (l.b != null && Math.abs(k - l.b) > W.bpb * 2) askConfirm(`Déplacer cette ligne de la mesure ${barOf(l.b) || 1} à la mesure ${barOf(k) || 1} ?`, 'Déplacer', null, true).then(y => { if (y && lyrLines().includes(l)) go(); }); else go();
  }
  else if (a === 'play') { if (!audio.paused) audio.pause(); seek(bt(l.b)); LY.stop = lyrEnd(l, L); togglePlay(); }
  else if (a === 'cut') {
    const lo = raw.lastIndexOf(' ', cur - 1) + 1, hi = raw.indexOf(' ', cur), at = cur === 0 || cur >= raw.length ? cur : cur - lo <= (hi < 0 ? raw.length : hi) - cur ? lo : hi < 0 ? raw.length : hi; // jamais au milieu d'un mot
    const x = raw.slice(0, at).replace(/\s+/g, ' ').trim(), y = raw.slice(at).replace(/\s+/g, ' ').trim();
    if (!x || !y) { toast('Place le curseur dans le texte, là où la ligne doit être coupée.', 3500); if (ta) ta.focus(); return; }
    lyrDo(() => { const n = { t: y[0].toUpperCase() + y.slice(1), b: l.b == null ? null : lyrCut(l, L, x, y) }; if (n.b != null) n.a = 1; l.t = x; L.splice(i + 1, 0, n); LY.sel = i + 1; LY.ptr = i + 1; });
  }
  else if (a === 'join') {
    const j = nxt(i); if (j < 0 || !isSung(L[j])) { toast("Il n'y a pas de ligne chantée juste après."); return; }
    const t = l.t + ' ' + L[j].t; if (t.length > 160) { toast('Les deux lignes ensemble sont trop longues (160 caractères maximum).', 3500); return; }
    lyrDo(() => { l.t = t; if (l.b == null && L[j].b != null) { l.b = L[j].b; if (L[j].a) l.a = 1; } L.splice(i + 1, j - i); });
  }
  else if (a === 'gap') lyrDo(() => { if (!L[i - 1].t) { L.splice(i - 1, 1); LY.sel = i - 1; } else { L.splice(i, 0, { t: '', b: null }); LY.sel = i + 1; } LY.ptr = LY.sel; });
  else if (a === 'add') { lyrDo(() => { L.splice(i + 1, 0, { t: 'Nouvelle ligne', b: null }); LY.sel = LY.ptr = i + 1; }); const t = $('#lyinp'); if (t) { t.focus(); t.select(); } }
  else if (a === 'del') askConfirm(`Supprimer la ligne « ${l.t.slice(0, 60)} » ?`, 'Supprimer').then(y => {
    if (!y || L !== lyrLines() || L[i] !== l) return;
    lyrDo(() => {
      L.splice(i, 1); // et pas deux lignes vides de suite
      for (let q = L.length - 1; q >= 0; q--) if (!L[q].t && (q === 0 || q === L.length - 1 || !L[q - 1].t)) L.splice(q, 1);
      LY.sel = -1; LY.ptr = 0;
    }); toast('Ligne supprimée. « Annuler » la remet.', 3000);
  });
}
$('#lyundo').addEventListener('click', () => { commitLine(); undo('l'); });
$('#lymorebtn').addEventListener('click', () => { LY.more = !LY.more; renderLyrPanel(); });
$('#lytapx').addEventListener('click', () => { if (LY.tap) $('#lytapon').click(); });
$('#lytapon').addEventListener('click', () => {
  if (!W) return; commitLine(); LY.tap = !LY.tap;
  if (LY.tap) { const L = lyrLines(); let i = LY.sel >= 0 && isSung(L[LY.sel]) ? LY.sel : L.findIndex(l => isSung(l) && l.b == null); if (i < 0) i = L.findIndex(isSung); LY.ptr = i; LY.sel = -1; const p = L.slice(0, i).filter(l => isSung(l) && l.b != null).pop(); seek(p ? bt(p.b) : L[i].b != null ? bt(Math.max(0, L[i].b - W.bpb)) : 0); }
  renderLyrPanel();
});
$('#lyback').addEventListener('click', async () => {
  if (!W || !W.lyrSaved || !(await askConfirm('Revenir aux paroles enregistrées dans la bibliothèque ? Tes changements de paroles non enregistrés seront retirés (tu pourras annuler).', 'Revenir'))) return;
  lyrDo(() => { W.lyrics = { lines: lyrFromSnap(W.lyrSaved) }; LY.sel = -1; LY.ptr = 0; LY.tap = false; }); toast('Paroles enregistrées remises.', 2500);
});
function lyrTap() {
  if (!W || !LY.tap) return; const L = lyrLines();
  let i = LY.ptr; while (i < L.length && !isSung(L[i])) i++;
  if (i >= L.length) return;
  if (audio.paused) { toast('Lance la lecture, puis touche le bouton quand la ligne commence.', 3000); return; }
  let n = i + 1; while (n < L.length && !isSung(L[n])) n++;
  LY.ptr = n; lyrDo(() => { L[i].b = nearestBeat(Math.max(0, (audio.currentTime || 0) - 0.12)); delete L[i].a; });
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
$('#lyauto').addEventListener('click', () => autoSync(false));
$('#lymot').addEventListener('click', async () => {
  if (!W || travail()) return;
  if (!canAlign()) { toast(W && !W.id ? "Enregistre d'abord le chant : le calage mot à mot se fait sur le serveur." : "Le calage mot à mot n'est pas disponible pour ce chant.", 5000); return; }
  if (!lyrLines().some(isSung)) { toast("Ajoute d'abord les paroles dans « Tout le texte ».", 3000); return; }
  if (!(await askConfirm("Caler chaque ligne mot à mot sur la voix ? Le serveur d'analyse (payant) travaille quelques secondes (jusqu'à une minute s'il dormait), pour moins d'un centime. Les lignes que tu as placées à la main ne bougent pas (tu pourras annuler).", 'Caler', null, true))) return;
  autoSync(true);
});
// le serveur cale chaque mot sur la piste voix (alignement forcé MMS de Meta, créole compris) : le plus précis
const canAlign = () => !!(W && W.id && K.on && LV.modalReady && LV.caler && canWrite());
async function serverAlign(L, idx, all) {
  const S = W; AUTOSYNC = true; audio.pause(); showLoading("Calage mot à mot sur la voix… (jusqu'à une minute si le serveur dormait)");
  try {
    const r = await LV.caler(S.id, L.map(l => (isSung(l) ? l.t : '')));
    const res = r && Array.isArray(r.lignes) && r.lignes.length === L.length ? r.lignes : null;
    if (W !== S || !res || !res.some(Boolean)) return null;
    pushUndo('l'); let n = 0;
    // « all » : toutes les lignes sauf celles placées à la main ; sinon seulement les lignes sans place
    idx.forEach(i => { const o = res[i], l = L[i]; if (!o || !isFinite(+o.s)) return; if (l.b != null && (!all || !l.a)) return; l.b = nearestBeat(+o.s + 0.02); l.a = 1; n++; });
    LY.ptr = 0; markDirty(); lyrShow(); renderLyrPanel();
    return n;
  } catch (e) { if (W === S) toast((e && e.u ? e.u : "Le calage sur le serveur n'a pas marché.") + ' Calage approché à la place.', 5000); return null; }
  finally { AUTOSYNC = false; hideLoading(); }
}
// place sur la voix les lignes sans repère (ou toutes) ; les lignes déjà placées ne bougent pas
async function autoSync(all) {
  if (!W || AUTOSYNC) return;
  const L = lyrLines(), idx = []; L.forEach((l, i) => { if (isSung(l)) idx.push(i); });
  if (!idx.length) { toast("Ajoute d'abord les paroles dans « Tout le texte ».", 3000); return; }
  if (canAlign()) {
    const n = await serverAlign(L, idx, all);
    if (n != null) {
      const left = idx.filter(i => L[i].b == null).length;
      if (!left) { toast(`${n} ligne${n > 1 ? 's' : ''} calée${n > 1 ? 's' : ''} mot à mot sur la voix : écoute pour vérifier.`, 5000); return; }
      all = false; // le reste : d'après l'IA puis la voix
    }
  }
  // d'abord d'après les lignes entendues par l'IA : bien plus sûr que la voix seule (qui prenait l'intro pour du chant)
  const T = iaTimes(L.map(l => (l && l.t) || '')), todo = idx.filter(i => all || L[i].b == null);
  if (todo.some(i => T[i])) {
    pushUndo('l'); let n = 0;
    todo.forEach(i => { if (!T[i]) return; L[i].b = nearestBeat(T[i].s + 0.05); L[i].a = 1; n++; });
    LY.ptr = 0; markDirty(); lyrShow(); renderLyrPanel();
    const left = idx.filter(i => L[i].b == null).length;
    if (!left) { toast(`${n} ligne${n > 1 ? 's' : ''} placée${n > 1 ? 's' : ''} d'après ce que l'IA a entendu : écoute pour vérifier.`, 5000); return; }
    toast(`${n} ligne${n > 1 ? 's' : ''} placée${n > 1 ? 's' : ''} d'après l'IA ; ${left} d'après la voix.`, 4000);
    all = false;
  }
  if (!W.file) { toast("L'audio de ce chant n'est pas encore chargé.", 3000); return; }
  AUTOSYNC = true; audio.pause(); showLoading('Repérage de la voix…');
  try {
    const v = await voiceOf(W);
    const lines = idx.map((i, k) => { const l = L[i], nx = L[i + 1]; return { syl: sylOf(l.t), brk: !nx || !nx.t || SECRE.test(nx.t), at: (l.b != null && !all) ? bt(l.b) : null }; });
    const path = window.KadansAlign(v.cands, lines, { dur: W.dur || audio.duration || 0, act: v.act, fps: v.fps });
    if (!path || path.every(x => x == null)) { toast("Je n'ai pas réussi à repérer la voix sur ce chant : cale les lignes à la main.", 5000); return; }
    pushUndo('l');
    let n = 0; idx.forEach((i, k) => { const l = L[i]; if (lines[k].at != null || path[k] == null) return; l.b = nearestBeat(path[k] + 0.1); l.a = 1; n++; });
    LY.ptr = 0; markDirty(); lyrShow(); renderLyrPanel();
    toast(`${n} ligne${n > 1 ? 's' : ''} placée${n > 1 ? 's' : ''} d'après la voix : écoute pour vérifier.`, 5000);
  } catch (e) { toast(e && e.u ? e.u : 'Le repérage de la voix a échoué.', 4000); }
  finally { AUTOSYNC = false; hideLoading(); }
}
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
  DICT.onState(({ state }) => { DICTON = state === 'listening'; $('#lydict').textContent = DICTON ? 'Arrêter la dictée' : 'Dicter au micro'; $('#lydict').classList.toggle('pri', DICTON); if (!DICTON) commitText(); });
})();
$('#lydict').addEventListener('click', () => {
  if (!DICT) return;
  if (DICTON) { DICT.stop().catch(() => {}); return; }
  DICT.start().catch(err => { const c = err && (err.code || err.message || ''); if (/not_granted/.test(c)) { $('#lydict').hidden = true; toast("Micro refusé : tu peux toujours coller ou taper le texte.", 4000); } });
  toast('Lis une ligne, fais une petite pause : chaque phrase devient une ligne. Laisse une ligne vide entre les strophes.', 5000);
});
$('#lyclear').addEventListener('click', async () => { if (!W || !(await askConfirm('Effacer le calage de toutes les lignes ? Le texte est conservé.', 'Effacer'))) return; lyrDo(L => L.forEach(l => { l.b = null; delete l.a; })); LY.ptr = 0; });
function wordsSim(a, b) { const A = new Set(a.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)), B = new Set(b.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)); let n = 0; A.forEach(w => { if (B.has(w)) n++; }); return n / (Math.max(A.size, B.size) || 1); }
$('#lystruct').addEventListener('click', async () => {
  if (!W || (W.sections.length > 1 && !(await askConfirm('Remplacer les sections actuelles par celles des paroles ?', 'Remplacer', null, true)))) return;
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
  pushUndo('l', ['sections']); /* fait depuis la page Paroles : s'annule depuis la page Paroles */ W.sections = secs.filter((s, i, a) => i === 0 || s.b > a[i - 1].b);
  markDirty(); renderGrid(); TL.need = true; toast(`${W.sections.length} sections créées à partir des paroles`, 2500);
});
$('#lycopy').addEventListener('click', () => {
  if (!W) return;
  const L = lyrLines().filter(l => l.t), out = [], synced = L.filter(l => isSung(l) && l.b != null).sort((p, q) => p.b - q.b);
  const chordsIn = (a, z) => CH().filter(c => c.q !== 'N' && c.e > a && c.b < z).map(c => clab(c));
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
const SECT = [['intro', 'Intro', 's0', /^intro/i], ['couplet', 'Couplet', 's1', /^(couplet|verse|strophe)/i], ['pre', 'Pré-refrain', 's2', /^pr[ée][- ]/i], ['refrain', 'Refrain', 's3', /^(refrain|chorus)/i], ['pont', 'Pont', 's4', /^(pont|bridge)/i], ['instru', 'Instrumental', 's5', /^(instru|solo|inter)/i], ['fin', 'Fin', 's6', /^(fin|outro|coda)/i], ['autre', 'Autre', 's7', /^$/]];
const secType = s => s.t || (SECT.find(x => x[3].test(s.name)) || SECT[7])[0];
const secCol = t => (SECT.find(x => x[0] === t) || SECT[7])[2];
function secRanges() {
  const end = W.beats.length - 1, ss = (W.sections && W.sections.length) ? W.sections : [{ b: 0, name: 'Chant' }], tot = {}, seen = {};
  ss.forEach(s => { tot[s.name] = (tot[s.name] || 0) + 1; });
  return ss.map((s, i) => {
    seen[s.name] = (seen[s.name] || 0) + 1; const t = secType(s), num = t === 'couplet' && tot[s.name] > 1 ? ' ' + seen[s.name] : '';
    return { i, name: s.name, t, col: secCol(t), x: s.x || 1, disp: s.name + num + (s.x > 1 ? ' ×' + s.x : ''), full: s.name + (tot[s.name] > 1 ? ' ' + seen[s.name] : ''), a: s.b, z: i + 1 < ss.length ? ss[i + 1].b : end };
  });
}
const secAt = k => W.sections && W.sections.length > 1 ? secRanges().find(x => k >= x.a && k < x.z) : null;
function barsIn(a, z) {
  const out = []; let k = a;
  if (k < W.down) { out.push({ no: 0, a: 0, z: Math.min(W.down, z) }); k = W.down; }
  for (; k < z; k += W.bpb) out.push({ no: barOf(k), a: k, z: Math.min(k + W.bpb, z) });
  return out.filter(b => b.z > b.a);
}
const GRID = { cells: {} };
function renderGrid() {
  renderStruct(); MINI.need = true;
  CHV = null; syncNiv(); // les accords ont pu changer : la vue du niveau est recalculée
  const box = $('#gridv'); if (!W || PF.view !== 'grid') { box.hidden = true; return; }
  box.hidden = false; GRID.cells = {}; const V = CH();
  const rs0 = secRanges();
  // deux mesures par ligne sur téléphone quand les accords changent souvent, quatre sinon
  const cols = isPhone() && V.length / Math.max(1, (W.beats.length - 1) / W.bpb) > 1.35 ? 2 : W.bpb > 4 && isPhone() ? 2 : 4;
  box.innerHTML = rs0.map(s => {
    const disp = s.disp;
    const bars = barsIn(s.a, s.z);
    const cells = bars.map(bar => {
      const parts = [];
      V.forEach((c, vi) => { const o = Math.min(c.e, bar.z) - Math.max(c.b, bar.a); if (o > 0) parts.push([c, o, c.src != null ? c.src : vi, c.b < bar.a, vi]); });
      const mod = W.keys.find(k => k.b > 0 && k.b >= bar.a && k.b < bar.z);
      const lys = lyrLines().filter(l => isSung(l) && l.b != null && l.b >= bar.a && l.b < bar.z).map(l => l.t);
      return `<div class="gbar" data-bar="${bar.no}" data-k="${bar.a}"><span class="gn">${bar.no || 'Intro'}</span><div class="gch">${parts.map(([c, o, ci, , vi]) => { const p = cparts(c), len = p.join('').length; return `<button type="button" data-ci="${ci}" data-vi="${vi}" data-k="${Math.max(c.b, bar.a)}" class="${PF.dcol ? 'dc ' : ''}${c.q === 'N' ? 'nc' : ''}${isDoubt(c) ? ' db' : ''}${len > (parts.length > 1 ? 2 : 6) ? ' many' : ''}" style="--w:${o};--k:${ccol(c)}" aria-label="Mesure ${bar.no || 'intro'}, ${c.q === 'N' ? "pas d'accord" : esc(clab(c))}${isDoubt(c) ? ', à vérifier' : ''}">${c.q === 'N' ? '–' : `<span>${esc(p[0])}${p[1] ? `<small>${esc(p[1])}</small>` : ''}</span><i class="dg">${esc(dsub(c))}</i>`}</button>`; }).join('')}</div>${mod ? `<em>→ ${esc(keyShort(mod))}</em>` : ''}${lys.length ? `<span class="gly">${esc(lys.join(' / '))}</span>` : ''}</div>`;
    }).join('');
    const nA = bars.length ? (bars[0].no || 1) : 1, nZ = bars.length ? bars[bars.length - 1].no : 1;
    return `<section class="gsec" style="--k:var(--${s.col})"><div class="gsh"><button type="button" class="gname" data-sec="${s.i}" title="Modifier cette section">${esc(disp)}</button><span class="mute sm sp">${nA}–${nZ}</span><button type="button" class="ic ghost" data-gplay="${s.i}" aria-label="Jouer ${esc(disp)}"><svg class="i" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></button><button type="button" class="ic ghost" data-gloop="${s.i}" aria-label="Boucler ${esc(disp)}"><svg class="i" viewBox="0 0 24 24"><path d="M4 12V9a3 3 0 0 1 3-3h12l-3-3M20 12v3a3 3 0 0 1-3 3H5l3 3"/></svg></button></div><div class="gbars" style="--cols:${cols}">${cells}</div></section>`;
  }).join('');
  $$('#gridv .gbar').forEach(el => { GRID.cells[el.dataset.bar] = el; });
  markGridBar(true); markNowChord(); markLoopBars(); markSel.last = -1; markSel();
}
function markNowChord() { $$('#gridv .cur').forEach(x => x.classList.remove('cur')); if (NOW.ci >= 0) $$(`#gridv [data-vi="${NOW.ci}"]`).forEach(x => x.classList.add('cur')); }
function markGridBar(force) {
  if (PF.view !== 'grid' || !W) return;
  const no = barOf(bIdx(cur()));
  if (!force && GRID.cur === no) return;
  if (GRID.cur != null && GRID.cells[GRID.cur]) GRID.cells[GRID.cur].classList.remove('on');
  GRID.cur = no; const el = GRID.cells[no];
  if (el) { el.classList.add('on'); if (!audio.paused && TL.sel < 0 && el.offsetParent) { const r = el.getBoundingClientRect(), p = $('#panes').getBoundingClientRect(); if (r.top < p.top + 8 || r.bottom > p.bottom - 70) el.scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' }); } }
}
function setView(v) {
  PF.view = v; savePF();
  $$('#tview button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('.tlw').hidden = v !== 'tl'; $('.tlh').hidden = v !== 'tl';
  renderGrid(); if (v === 'tl') requestAnimationFrame(() => { sizeTL(); TL.need = true; });
}
$('#tview').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); });
function markLoopBars() {
  const ka = LOOP.on ? nearestBeat(LOOP.a) : 0, kz = LOOP.on ? nearestBeat(LOOP.b) : 0;
  Object.values(GRID.cells).forEach(el => { const k = +el.dataset.k; el.classList.toggle('inl', LOOP.on && k >= ka && k < kz); });
}
/* appui long sur une mesure, puis glisser jusqu'à la dernière : boucle */
let GS = null, GSUP = 0;
function gsPaint() { const a = Math.min(GS.a, GS.z), z = Math.max(GS.a, GS.z); $$('#gridv .gbar').forEach(el => { const n = +el.dataset.bar; el.classList.toggle('pk', n >= a && n <= z); }); }
function gsStop() { clearTimeout(GS && GS.tm); if (GS && GS.on) { $$('#gridv .gbar.pk').forEach(el => el.classList.remove('pk')); $('#gridv').classList.remove('picking'); $('#toast').classList.remove('on'); } GS = null; }
$('#gridv').addEventListener('pointerdown', e => {
  if (!W || e.button > 0) return;
  gsStop(); const el = e.target.closest('.gbar'); if (!el) return;
  GS = { id: e.pointerId, x: e.clientX, y: e.clientY, a: +el.dataset.bar, z: +el.dataset.bar, on: false };
  GS.tm = setTimeout(() => { GS.on = true; $('#gridv').classList.add('picking'); toast("Glisse jusqu'à la dernière mesure, puis lâche.", 60000); if (navigator.vibrate) try { navigator.vibrate(18); } catch (er) {} gsPaint(); }, 420);
});
window.addEventListener('pointermove', e => {
  if (!GS || e.pointerId !== GS.id) return;
  if (!GS.on) { if (Math.hypot(e.clientX - GS.x, e.clientY - GS.y) > 10) gsStop(); return; }
  const el = document.elementFromPoint(e.clientX, e.clientY), bar = el && el.closest('#gridv .gbar');
  if (bar) { GS.z = +bar.dataset.bar; gsPaint(); }
  const p = $('#panes'), r = p.getBoundingClientRect(); if (e.clientY > r.bottom - 50 && e.clientY > GS.y + 24) p.scrollTop += 9; else if (e.clientY < r.top + 50 && e.clientY < GS.y - 24) p.scrollTop -= 9;
});
window.addEventListener('pointerup', e => {
  if (!GS || e.pointerId !== GS.id) return;
  if (!GS.on) return gsStop();
  const a = Math.min(GS.a, GS.z), z = Math.max(GS.a, GS.z); gsStop(); GSUP = performance.now();
  const last = W.beats.length - 1, kb = n => n <= 0 ? 0 : W.down + (n - 1) * W.bpb;
  loopBeats(kb(a), Math.min(last, W.down + z * W.bpb)); toast('Boucle : ' + loopName(), 1800);
});
window.addEventListener('pointercancel', e => { if (GS && e.pointerId === GS.id) gsStop(); });
$('#gridv').addEventListener('touchmove', e => { if (GS && GS.on) e.preventDefault(); }, { passive: false });
$('#gridv').addEventListener('contextmenu', e => { if (e.pointerType !== 'mouse' && e.target.closest('.gbar')) e.preventDefault(); });
$('#gridv').addEventListener('click', e => { if (performance.now() - GSUP < 400) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
$('#gridv').addEventListener('click', e => {
  if (!W) return;
  const t = e.target.closest('button'); if (!t) return;
  const rs = secRanges();
  if (t.dataset.gplay != null) { const s = rs[+t.dataset.gplay]; seek(bt(s.a)); if (audio.paused) togglePlay(); return; }
  if (t.dataset.gloop != null) { const s = rs[+t.dataset.gloop]; loopBeats(s.a, s.z); toast(`Boucle sur « ${s.disp} »`, 1800); return; }
  if (t.dataset.sec != null) {
    secOpen(+t.dataset.sec); return;
  }
  if (t.dataset.ci != null) { if (editing()) selectChord(+t.dataset.ci); else seek(bt(+t.dataset.k)); }
});
/* ---------- structure : la ligne de blocs ----------
   Toucher un bloc = y aller ; appui long = le boucler. Rien ne se modifie sans « Modifier », puis « Appliquer ». */
let SECM = null; // modification en préparation : { base, sel }
const secDirty = () => !!SECM && JSON.stringify(W.sections) !== SECM.base;
function secBlock() { toast("La structure n'est pas encore gardée : touche « Appliquer » ou « Ne pas garder ».", 3500); const b = $('#stpan .ed-pend'); if (b) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); b.scrollIntoView({ block: 'nearest' }); } }
function secOpen(i) {
  if (!W || travail()) return; if (PEND) return pendBlock();
  if (!SECM) {
    if (!canWrite()) toast(K.on ? "Ce chant a été ajouté par quelqu'un d'autre : tes changements ne seront pas enregistrés." : needAccount(), 5000);
    if (TL.sel >= 0) { TL.sel = -1; renderEditor(); }
    SECM = { base: JSON.stringify(W.sections), sel: 0 };
    if (!W.sections.length) W.sections = [{ b: 0, name: 'Chant', t: 'autre' }], SECM.base = JSON.stringify(W.sections), SECM.was0 = true;
  }
  SECM.sel = clamp(i == null ? secRanges().findIndex(x => bIdx(cur()) < x.z) : i, 0, W.sections.length - 1);
  renderGrid(); TL.need = true;
  const st = $('#struct'); if (st.getBoundingClientRect().top < $('#panes').getBoundingClientRect().top) st.scrollIntoView({ block: 'start' });
}
function secClose(say) {
  if (!SECM) return; const d = secDirty(), was0 = SECM.was0, base = SECM.base; SECM = null;
  W.sections = was0 ? [] : JSON.parse(base);
  renderGrid(); TL.need = true; if (d && say) toast('Changements de structure non gardés.', 2600);
}
function secApply() {
  if (!SECM) return; if (!secDirty()) return secClose();
  const now = W.sections; W.sections = SECM.was0 ? [] : JSON.parse(SECM.base); SECM = null;
  pushUndo(); W.sections = now; markDirty(); renderGrid(); TL.need = true; toast('Structure appliquée', 1600);
}
const bars = n => plur(n, 'mesure', 'mesures');
const nBars = s => Math.max(1, Math.round((s.z - Math.max(s.a, Math.min(W.down, s.z - 1))) / W.bpb));
function renderStruct() {
  const box = $('#struct'); if (!W) { box.hidden = true; return; }
  const rs = secRanges(), end = W.beats.length - 1, tot = barOf(end - 1) || 1; box.hidden = false; box.classList.toggle('edit', !!SECM);
  $('#stedit').hidden = !!SECM; $('#sbody').dataset.sec = SECM ? '1' : '0';
  const L = $('#stl'), keep = L.scrollLeft;
  L.innerHTML = `<div class="stin" style="${SECM ? `width:max(100%,${tot * 16}px)` : ''}">` + rs.map(s => {
    const pos = SECM ? `left:${s.a / end * 100}%;width:${(s.z - s.a) / end * 100}%` : `flex-grow:${s.z - s.a}`;
    return `<button type="button" class="stb${SECM && SECM.sel === s.i ? ' sel' : ''}" data-st="${s.i}" style="--k:var(--${s.col});${pos}" aria-label="${esc(s.disp)}, ${bars(nBars(s))}" title="${SECM ? 'Choisir cette section' : 'Aller à cette section (appui long : boucle)'}"><b>${esc(s.disp)}</b><small>${nBars(s)} mes.</small><i></i></button>`;
  }).join('') + (SECM ? rs.slice(1).map(s => `<span class="sth" data-h="${s.i}" style="left:${s.a / end * 100}%" aria-hidden="true"></span>`).join('') : '') + '</div>';
  L.scrollLeft = keep;
  renderSecPanel(); STN.i = -1; if (NOW.bi >= 0) markStruct(NOW.bi, true);
  if (SECM) { const el = L.querySelector('.stb.sel'); if (el && !STD) showIn(L, el); }
}
function layStruct() { // pendant le glisser : on déplace les blocs sans les recréer
  const end = W.beats.length - 1, pc = x => x / end * 100 + '%';
  secRanges().forEach(s => {
    const b = $(`#stl .stb[data-st="${s.i}"]`), h = $(`#stl .sth[data-h="${s.i}"]`); if (!b) return;
    b.style.left = pc(s.a); b.style.width = pc(s.z - s.a); b.querySelector('small').textContent = nBars(s) + ' mes.'; if (h) h.style.left = pc(s.a);
  });
}
function showIn(L, el) { const a = el.offsetLeft, z = a + el.offsetWidth; if (a < L.scrollLeft + 10 || z > L.scrollLeft + L.clientWidth - 10) L.scrollTo({ left: Math.max(0, a - 24), behavior: RM ? 'auto' : 'smooth' }); }
const STN = { i: -1, el: null };
function markStruct(k, force) {
  const rs = secRanges(), s = rs.find(x => k >= x.a && k < x.z); if (!s) return;
  if (s.i !== STN.i || force) {
    $$('#stl .stb').forEach(b => b.classList.toggle('on', +b.dataset.st === s.i)); STN.i = s.i; STN.el = $(`#stl .stb[data-st="${s.i}"]`);
    if (STN.el && !SECM && STN.el.offsetParent) showIn($('#stl'), STN.el);
  }
  if (SECM) { const sp = $('#stpan [data-so=split]'); if (sp) sp.textContent = `Couper à la mesure ${barOf(k) || 1}`; }
  if (STN.el) STN.el.style.setProperty('--p', ((k - s.a) / Math.max(1, s.z - s.a) * 100).toFixed(1) + '%');
}
function renderSecPanel() {
  const p = $('#stpan'); p.hidden = !SECM; if (!SECM) { p.innerHTML = ''; return; }
  const rs = secRanges(), s = rs[SECM.sel], i = s.i, first = i === 0, lastS = i === rs.length - 1, step = (w, a, dis, lab) => `<button type="button" class="ic sm" data-so="${w}${a}" ${dis ? 'disabled' : ''} aria-label="${lab}">${a === '-' ? '−' : '+'}</button>`;
  const same = rs.filter(x => x.i !== i && x.name === s.name && x.t === s.t);
  p.innerHTML = `<div class="strows"><label class="row"><span>Type</span><select class="sel sttype" id="sttype" style="--k:var(--${(SECT.find(x => x[0] === s.t) || SECT[SECT.length - 1])[2]})">${optsHTML(SECT.map(x => [x[0], x[1]]), s.t)}</select></label>
  <label class="row"><span>Nom</span><input type="text" id="stname" maxlength="24" value="${esc(s.name)}" autocomplete="off"></label>
  <div class="row"><span>Début : mesure ${barOf(s.a) || 1}</span><span class="tg">${step('a', '-', first, 'Commencer une mesure plus tôt')}${step('a', '+', first, 'Commencer une mesure plus tard')}</span></div>
  <div class="row"><span>Fin : mesure ${Math.max(1, barOf(s.z - 1))}</span><span class="tg">${step('z', '-', lastS, 'Finir une mesure plus tôt')}${step('z', '+', lastS, 'Finir une mesure plus tard')}</span></div>
  <div class="row"><span>Répétée</span><span class="tg">${step('x', '-', s.x < 2, 'Une répétition de moins')}<b>×${s.x}</b>${step('x', '+', s.x >= 8, 'Une répétition de plus')}</span></div></div>
  <div class="acts stacts"><button type="button" class="btn sm" data-so="split">Couper à la mesure ${barOf(bIdx(cur())) || 1}</button><button type="button" class="btn sm" data-so="dup" ${lastS ? 'disabled' : ''}>Dupliquer à la suite</button>${same.length ? `<button type="button" class="btn sm" data-so="copy">Recopier ses accords…</button>` : ''}<button type="button" class="btn sm" data-so="loop">Boucler</button><button type="button" class="btn sm red" data-so="del" ${rs.length < 2 ? 'disabled' : ''}>Supprimer</button></div>
  <div class="ed-pend"><span>${secDirty() ? 'Pas encore gardé' : 'Glisse les limites, ou choisis un bloc'}</span>${secDirty() ? '<button type="button" class="btn sm" data-so="cancel">Ne pas garder</button><button type="button" class="btn sm pri" data-so="apply">Appliquer</button>' : '<button type="button" class="btn sm" data-so="cancel">Fermer</button>'}</div>`;
  chipIn();
}
function chipIn() { const c = $('#stpan .stch'), o = c && c.querySelector('.on'); if (o) c.scrollLeft = Math.max(0, o.offsetLeft - c.offsetLeft - 40); }
const barShift = (k, d) => { const n = barOf(k) + d; return n < 1 ? (k > W.down && n === 0 ? W.down : 0) : W.down + (n - 1) * W.bpb; };
function secMove(i, k) { // la limite entre i-1 et i ; chaque section garde au moins une mesure
  const ss = W.sections, end = W.beats.length - 1; if (i < 1 || i >= ss.length) return false;
  const lo = ss[i - 1].b < W.down ? Math.max(W.down, ss[i - 1].b + 1) : ss[i - 1].b + W.bpb, hi = (i + 1 < ss.length ? ss[i + 1].b : end) - (i + 1 < ss.length ? W.bpb : 1);
  if (hi < lo || k < lo || k > hi || k === ss[i].b) return false;
  ss[i].b = k; return true;
}
function secDo(fn) { fn(); renderGrid(); TL.need = true; }
$('#stedit').addEventListener('click', () => secOpen(null));
$('#stpan').addEventListener('change', e => {
  if (e.target.id !== 'sttype' || !SECM || !W) return; const v = e.target.value, S = W.sections[SECM.sel];
  secDo(() => { S.name = SECT.find(x => x[0] === v)[1]; delete S.t; if (v === 'autre') S.t = 'autre'; });
});
$('#stpan').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t || !SECM || !W) return;
  const i = SECM.sel, ss = W.sections, S = ss[i], rs = secRanges(), R = rs[i];
  const op = t.dataset.so; if (!op) return;
  if (op === 'apply') return secApply();
  if (op === 'cancel') return secClose(true);
  if (op === 'loop') { loopBeats(R.a, R.z); toast(`Boucle sur « ${R.disp} »`, 1800); return; }
  if (op === 'x-' || op === 'x+') return secDo(() => { const n = clamp((S.x || 1) + (op === 'x+' ? 1 : -1), 1, 8); if (n > 1) S.x = n; else delete S.x; });
  if (/^[az][-+]$/.test(op)) {
    const j = op[0] === 'a' ? i : i + 1; if (!ss[j]) return;
    if (!secMove(j, barShift(ss[j].b, op[1] === '+' ? 1 : -1))) { toast('Il faut au moins une mesure de chaque côté.', 2200); return; }
    return secDo(() => {});
  }
  if (op === 'split') {
    const k = barStart(bIdx(cur())), q = rs.find(x => k > x.a && k < x.z);
    if (!q) { toast("Place d'abord la lecture à l'intérieur d'une section, sur la mesure où la nouvelle commence.", 4000); return; }
    return secDo(() => { const o = Object.assign({}, ss[q.i], { b: k }); delete o.x; ss.splice(q.i + 1, 0, o); SECM.sel = q.i + 1; });
  }
  if (op === 'dup') {
    const len = R.z - R.a, z2 = Math.min(W.beats.length - 1, R.z + len);
    return secDo(() => {
      const out = []; ss.forEach((x, j) => { if (j <= i || x.b >= z2) out.push(x); });
      out.push(Object.assign({}, S, { b: R.z }));
      const cutS = rs.filter(x => x.i > i && x.a < z2 && x.z > z2).pop(); if (cutS && z2 < W.beats.length - 1) out.push(Object.assign({}, ss[cutS.i], { b: z2 }));
      out.sort((p, q) => p.b - q.b); W.sections = out; SECM.sel = out.findIndex(x => x.b === R.z);
    });
  }
  if (op === 'copy') {
    if (secDirty()) { toast("Applique d'abord les changements de structure.", 2800); return; }
    const to = rs.filter(x => x.i !== i && x.name === R.name && x.t === R.t);
    if (!(await askConfirm(`Remplacer les accords de ces sections par ceux de « ${R.full} » ?`, 'Recopier', to.map(x => `${x.full} : mesures ${barOf(x.a) || 1} à ${barOf(x.z - 1) || 1}`), true))) return;
    secClose(); pushUndo(); to.forEach(x => copyChords(R, x)); markDirty(); refreshAll(); toast(`Accords de « ${R.full} » recopiés. « Annuler » les remet.`, 3000);
    return;
  }
  if (op === 'del') return secDo(() => { ss.splice(i, 1); if (ss.length) ss[0].b = 0; SECM.sel = Math.max(0, i - 1); });
});
$('#stpan').addEventListener('input', e => {
  if (e.target.id !== 'stname' || !SECM) return;
  const S = W.sections[SECM.sel], t = secType(S), v = e.target.value.slice(0, 24); S.name = v.trim() || SECT.find(x => x[0] === t)[1]; S.t = t;
  const b = $(`#stl .stb[data-st="${SECM.sel}"] b`); if (b) b.textContent = secRanges()[SECM.sel].disp; TL.need = MINI.need = true;
  if (secDirty() && !$('#stpan [data-so=apply]')) { const pos = e.target.selectionStart; renderSecPanel(); const n = $('#stname'); n.value = v; n.focus(); n.setSelectionRange(pos, pos); }
});
$('#stpan').addEventListener('change', e => { if (e.target.id === 'stname' && SECM) setTimeout(() => { if (SECM) renderGrid(); }, 120); });
$('#stpan').addEventListener('keydown', e => { if (e.target.id === 'stname' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
// recopie les accords d'une section sur une autre, dans la tonalité de celle-ci
function copyChords(A, B) {
  const d = B.a - A.a, z = Math.min(B.z, A.z + d), tr = (keyAt(B.a).pc - keyAt(A.a).pc + 12) % 12, out = [];
  W.chords.forEach(c => {
    if (c.e <= B.a || c.b >= z) { out.push(c); return; }
    if (c.b < B.a) out.push(Object.assign({}, c, { e: B.a }));
    if (c.e > z) out.push(Object.assign({}, c, { b: z }));
  });
  W.chords.forEach(c => {
    const b = Math.max(c.b, A.a) + d, e = Math.min(c.e, A.z) + d; if (b >= Math.min(e, z)) return;
    const n = Object.assign({}, c, { b, e: Math.min(e, z) }); delete n.alt; if (n.q !== 'N') { n.r = (n.r + tr) % 12; if (n.bs != null) n.bs = (n.bs + tr) % 12; } out.push(n);
  });
  W.chords = out.sort((p, q) => p.b - q.b);
}
/* blocs : toucher, appui long ; limites : glisser */
let STD = null, STL = null;
$('#stl').addEventListener('pointerdown', e => {
  if (!W || e.button > 0) return;
  const h = e.target.closest('.sth');
  if (h && SECM) { e.preventDefault(); STD = { id: e.pointerId, i: +h.dataset.h, x: e.clientX, moved: false }; SECM.sel = STD.i; try { $('#stl').setPointerCapture(e.pointerId); } catch (er) {} return; }
  const b = e.target.closest('.stb'); if (!b || SECM) return;
  clearTimeout(STL && STL.tm); STL = { x: e.clientX, y: e.clientY, at: 0, tm: setTimeout(() => {
    STL.at = performance.now(); const r = secRanges()[+b.dataset.st]; if (!r) return;
    if (navigator.vibrate && MQ_TOUCH.matches) try { navigator.vibrate(18); } catch (er) {}
    loopBeats(r.a, r.z); toast(`Boucle sur « ${r.disp} »`, 1800);
  }, 460) };
});
$('#stl').addEventListener('pointermove', e => {
  if (STL && !STL.at && Math.hypot(e.clientX - STL.x, e.clientY - STL.y) > 8) clearTimeout(STL.tm);
  if (!STD || e.pointerId !== STD.id || !SECM) return;
  STD.cx = e.clientX; if (Math.abs(e.clientX - STD.x) > 3) STD.moved = true; if (STD.moved) stdMove();
});
function stdMove() {
  const L = $('#stl'), r = L.getBoundingClientRect(), inn = L.firstElementChild, end = W.beats.length - 1;
  const kf = clamp((STD.cx - r.left + L.scrollLeft) / inn.offsetWidth, 0, 1) * end, n = Math.round((kf - W.down) / W.bpb), k = n <= 0 ? W.down || W.bpb : W.down + n * W.bpb;
  if (STD.cx > r.right - 24) L.scrollLeft += 8; else if (STD.cx < r.left + 24) L.scrollLeft -= 8;
  if (secMove(STD.i, k)) { layStruct(); TL.need = MINI.need = true; toast(`« ${secRanges()[STD.i].disp} » commence à la mesure ${barOf(W.sections[STD.i].b)}`, 1200); }
}
const stUp = e => { clearTimeout(STL && STL.tm); if (STD && e.pointerId === STD.id) { STD = null; renderGrid(); } };
$('#stl').addEventListener('pointerup', stUp); $('#stl').addEventListener('pointercancel', stUp);
$('#stl').addEventListener('contextmenu', e => { if (e.pointerType !== 'mouse') e.preventDefault(); });
$('#stl').addEventListener('click', e => {
  const b = e.target.closest('.stb'); if (!b || !W) return;
  if (STL && STL.at && performance.now() - STL.at < 1500) { STL = null; return; }
  const r = secRanges()[+b.dataset.st]; if (!r) return;
  if (SECM) { SECM.sel = r.i; renderStruct(); } else seek(Math.max(0, bt(r.a)));
});
function addSection(b0, name) {
  pushUndo();
  if (!W.sections.length) W.sections = [{ b: 0, name: 'Intro' }];
  const ex = W.sections.find(s => s.b === b0);
  if (ex) ex.name = name; else W.sections.push({ b: b0, name });
  W.sections.sort((a, b) => a.b - b.b); W.sections[0].b = 0;
  markDirty(); renderGrid(); TL.need = true; toast(`Section « ${name} » à partir de la mesure ${barOf(b0) || 1}`, 2000);
}

const okPop = n => anim(n, [{ transform: 'scale(.9)', boxShadow: '0 0 0 3px ' + (getComputedStyle(document.documentElement).getPropertyValue('--ok') || '#0a0') }, { transform: 'scale(1.06)', offset: 0.5 }, { transform: 'none' }], 380);
// petite fête : une grille vérifiée, une analyse terminée. Une seconde, sans bloquer l'écran.
function celebrate(x, y, n) {
  if (RM) return;
  const c = document.createElement('canvas'), dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight, k = c.getContext('2d'); c.className = 'fete'; c.width = w * dpr; c.height = h * dpr; k.scale(dpr, dpr); document.body.appendChild(c);
  const cols = ['acc', 's2', 's3', 's4', 's5'].map(q => TH[q]), P = Array.from({ length: n || 56 }, () => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 260 + Math.random() * 420; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, w: (Math.random() - 0.5) * 14, s: 4 + Math.random() * 5, c: cols[Math.random() * cols.length | 0] }; });
  const t0 = performance.now(); let last = t0;
  const step = now => {
    const dt = Math.min(0.034, (now - last) / 1000), t = (now - t0) / 1100; last = now; k.clearRect(0, 0, w, h); if (t >= 1) { c.remove(); return; }
    k.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
    P.forEach(p => { p.vy += 900 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.w * dt; k.save(); k.translate(p.x, p.y); k.rotate(p.r); k.fillStyle = p.c; k.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66); k.restore(); });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function bigCheck(txt) {
  const d = document.createElement('div'); d.className = 'bigok'; d.setAttribute('role', 'status'); d.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29"/><path d="M19 33l9 9 18-20" pathLength="1"/></svg><b>${esc(txt)}</b>`; document.body.appendChild(d);
  celebrate(innerWidth / 2, innerHeight * 0.42); setTimeout(() => d.classList.add('out'), 1500); setTimeout(() => d.remove(), 1800);
}
function updateDoubt() {
  const b = $('#bdoubt'); if (!W) return;
  const n = W.chords.filter(isDoubt).length;
  b.hidden = !n; b.textContent = `À vérifier (${n})`;
}
$('#bdoubt').addEventListener('click', () => { if (!W) return; if (!editing()) setEdit(true); nextDoubt(); });
function refreshAll() { if (!W) return; syncKeys(); syncEdit(); NOW.li = -2; autoLevel(W); updateDoubt(); renderGrid(); NOW.ci = -2; NOW.bi = -1; IV.prev = null; renderHead(); renderTools(); renderEditor(); updateNow(true); TL.need = true; if (!$('#lyr').hidden) renderLyrPanel(); }
function renderStudio() {
  $('#sempty').hidden = !!W; $('#sbody').hidden = !W; syncSong(); placeInst(); placeLyr(); if (!W) $('#resume').hidden = true;
  if (!W) return;
  syncControls(); refreshAll(); renderIA();
  requestAnimationFrame(() => { sizeTL(); sizeMini(); draw(); });
}

/* ---------- contrôles ---------- */
function syncControls() {
  syncAnim(); syncMet(); $('#tmet').checked = PF.met; syncSyn(); $('#tdcol').checked = PF.dcol; { const bd = $('#bdeg'); bd.setAttribute('aria-pressed', String(PF.nota === 'deg')); bd.classList.toggle('on', PF.nota === 'deg'); } $('#tvol').value = PF.vol; loopChanged();
  $('#tnota').value = PF.nota;
  $$('#tview button').forEach(b => b.classList.toggle('on', b.dataset.v === PF.view));
  $('.tlw').hidden = PF.view !== 'tl'; $('.tlh').hidden = PF.view !== 'tl';
  syncKeys();
  audio.playbackRate = PF.speed; audio.volume = PF.vol;
}
$('#tplay').addEventListener('click', togglePlay);
$('#tprev').addEventListener('click', () => gotoBar(-1));
$('#tnext').addEventListener('click', () => gotoBar(1));
$('#tspeed').addEventListener('input', e => setSpeed(+e.target.value));
$('#tspd').addEventListener('click', () => { setSpeed(1); toast('Vitesse normale', 1200); });
$('#tmet').addEventListener('change', e => { PF.met = e.target.checked; if (PF.met) ac(); schReset(audio.currentTime || 0); savePF(); syncMet(); });
// réglages du métronome, du décompte et de l'entraînement
function syncAnim() { $('#tanim').value = PF.anim; $('#tanimh').hidden = !(PF.anim === 'auto' && MQ_RM.matches); }
$('#topen').addEventListener('change', e => { PF.open = e.target.value; savePF(); });
syncOpen();
$('#tanim').addEventListener('change', e => { PF.anim = e.target.value; savePF(); setRM(PF.anim); syncAnim(); });
function syncMet() {
  $('#metbox').hidden = !PF.met; $('#trbox').hidden = !PF.tr; $('#ttr').checked = PF.tr; $('#tmetv').value = PF.metv; $('#tmeta').checked = PF.meta; $('#tmetf').checked = PF.metf; $('#tmetseul').checked = PF.metseul;
  [['#tmets', PF.mets], ['#tmetb', PF.metb], ['#tcount', PF.count], ['#ttrs', PF.trs], ['#ttrn', PF.trn]].forEach(([id, v]) => { $(id).value = String(v); });
  $('#ttra').value = PF.tra; $('#ttrz').value = PF.trz; $('#ttrav').textContent = Math.round(PF.tra * 100) + ' %'; $('#ttrzv').textContent = Math.round(PF.trz * 100) + ' %';
  applyMute(); LVSon.metVol(PF.metv); showSpeed();
}
const segSet = (id, key, num2, after) => $(id).addEventListener('change', e => { const v = e.target.value; PF[key] = num2 ? +v : v; savePF(); syncMet(); if (after) after(); });
const testClick = () => { ac(); LVSon.metVol(PF.metv); if (audio.paused) { const t = actx.currentTime + 0.03; LVSon.click(t, PF.mets, PF.meta ? 2 : 1); LVSon.click(t + 0.28, PF.mets, 1); } };
segSet('#tmets', 'mets', false, testClick); segSet('#tmetb', 'metb', true, () => schReset(audio.currentTime || 0)); segSet('#tcount', 'count', true); segSet('#ttrs', 'trs', true); segSet('#ttrn', 'trn', true);
$('#tmetv').addEventListener('input', e => { PF.metv = +e.target.value; LVSon.metVol(PF.metv); savePF(); });
$('#tmetv').addEventListener('change', testClick);
[['#tmeta', 'meta'], ['#tmetf', 'metf'], ['#tmetseul', 'metseul']].forEach(([id, key]) => $(id).addEventListener('change', e => { PF[key] = e.target.checked; savePF(); syncMet(); }));
$('#ttr').addEventListener('change', e => { PF.tr = e.target.checked; TRN.done = false; TRN.rep = 0; if (W) TRN.bar = barOf(bIdx(audio.currentTime || 0)); setSpeed(PF.tr ? PF.tra : 1); syncMet(); if (PF.tr) toast(LOOP.on ? 'Le tempo montera à chaque palier de la boucle.' : 'Sans boucle, le tempo monte toutes les 8 mesures. Boucle un passage pour le répéter.', 4500); });
$('#ttra').addEventListener('input', e => { PF.tra = Math.min(+e.target.value, PF.trz - 0.05); TRN.done = false; if (PF.tr) setSpeed(PF.tra); savePF(); syncMet(); });
$('#ttrz').addEventListener('input', e => { PF.trz = Math.max(+e.target.value, PF.tra + 0.05); TRN.done = false; savePF(); syncMet(); });
$('#tsyn').addEventListener('change', e => { PF.syn = e.target.checked; if (PF.syn) { ac(); if (!PF.jp && !PF.jb && !PF.jg) PF.jp = true; warmNotes(); } savePF(); syncSyn(); schReset(audio.currentTime || 0); });
function syncSyn() {
  $('#synbox').hidden = !PF.syn; $('#tsyn').checked = PF.syn;
  [['piano', 'jp', 'vp'], ['basse', 'jb', 'vb'], ['guitare', 'jg', 'vg']].forEach(([i, j, v]) => { $('#j' + i).checked = PF[j]; $('#v' + i).value = PF[v]; $('#v' + i).disabled = !PF[j]; LVSon.vol(i, PF[v]); });
  $('#tsty').value = PF.sty; $('#tsnd').value = PF.real ? '1' : '0'; $('#sndcred').hidden = !PF.real;
}
const hearNow = () => { if (!W || !audio.paused) return; const V = CH(), ci = vAtBeat(bIdx(cur())), c = ci >= 0 && V[ci].q !== 'N' ? V[ci] : V.find(x => x.q !== 'N'); if (c) { LVSon.hush(); hearChord(c); } };
[['piano', 'jp', 'vp'], ['basse', 'jb', 'vb'], ['guitare', 'jg', 'vg']].forEach(([i, j, v]) => {
  $('#j' + i).addEventListener('change', e => { PF[j] = e.target.checked; savePF(); syncSyn(); ac(); warmNotes(); if (PF[j]) hearNow(); });
  $('#v' + i).addEventListener('input', e => { PF[v] = +e.target.value; LVSon.vol(i, PF[v]); savePF(); });
  $('#v' + i).addEventListener('change', hearNow);
});
$('#tsty').addEventListener('change', e => { PF.sty = e.target.value; savePF(); syncSyn(); schReset(audio.currentTime || 0); });
$('#tsnd').addEventListener('change', e => { PF.real = e.target.value === '1'; LVSon.real(PF.real); savePF(); syncSyn(); ac(); warmNotes(); if (audio.paused) hearNow(); else schReset(audio.currentTime || 0); });
$('#tdcol').addEventListener('change', e => { PF.dcol = e.target.checked; savePF(); refreshAll(); });
$('#bdeg').addEventListener('click', () => setNota(PF.nota === 'deg' ? PF.abc : 'deg'));
function setNota(n) { PF.nota = n; if (n !== 'deg') PF.abc = n; savePF(); syncControls(); refreshAll(); }
$('#gniv').addEventListener('click', e => { const b = e.target.closest('[data-niv]'); if (!b || !W) return; const n = +b.dataset.niv; if (n === lvlOf()) return; PF.niv = n; savePF(); CHV = null; refreshAll(); toast(`Grille : ${NIV[n]}`, 1200); });
function syncNiv() { const L = lvlOf(); $$('#gniv [data-niv]').forEach(b => { const on = +b.dataset.niv === L; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); }
$('#tvol').addEventListener('input', e => { PF.vol = +e.target.value; audio.volume = PF.vol; savePF(); });
$('#tloop').addEventListener('change', e => { if (!W) return; if (e.target.checked && !(LOOP.b > LOOP.a)) loopHere(); else { LOOP.on = e.target.checked; LOOP.in = false; loopChanged(); } });
$('#tloopbar').addEventListener('click', () => { if (!W) return; const k = bIdx(audio.currentTime || 0); loopBar(k, k); });
$('#tnota').addEventListener('change', e => setNota(e.target.value));
// tonalité choisie : on montre la note visée (Sol, La…) plutôt que « +2 » ; TR reste l'écart en demi-tons (−6 à +6)
const semiTxt = n => Math.abs(n) + ' demi-ton' + (Math.abs(n) > 1 ? 's' : '') + (n > 0 ? ' plus haut' : ' plus bas');
function syncKeys() {
  const sk = $('#ttkey'), k0 = W && W.keys && W.keys[0];
  $('#ttm').disabled = !k0 || TR <= -6; $('#ttp').disabled = !k0 || TR >= 6; sk.disabled = !k0;
  if (!k0) { setOpts(sk, '<option>—</option>'); $('#ttv').textContent = ''; return; }
  const org = (k0.pc % 12 + 12) % 12, cur = (org + TR + 120) % 12;
  // une option par tonalité d'arrivée (Do à Si) ; l'écart choisi reste entre −5 et +6 demi-tons
  const list = [0,1,2,3,4,5,6,7,8,9,10,11].map(p => { const d = ((p - org) % 12 + 12) % 12, tr = d > 6 ? d - 12 : d; return [p, keyLabel({ pc: k0.pc + tr - TR, mode: k0.mode }) + (p === org ? ' (origine)' : '')]; });
  setOpts(sk, optsHTML(list), cur);
  $('#ttv').textContent = (TR ? `À l'origine ${keyLabel({ pc: k0.pc - TR, mode: k0.mode })} · ${semiTxt(TR)}` : "Tonalité d'origine du chant") + (W.keys.length > 1 ? ' · les modulations suivent' : '');
}
function setTR(v) {
  const was = TR; TR = clamp(v, -6, 6); if (TR === was) return;
  syncControls(); refreshAll(); applyAudioShift();
  if (!was && TR && !$('#taudio').checked) toast("Les accords, le piano et les accords joués changent de tonalité. Coche « Transposer aussi l'audio » pour l'enregistrement.", 5000);
}
$('#ttm').addEventListener('click', () => setTR(TR - 1));
$('#ttp').addEventListener('click', () => setTR(TR + 1));
$('#ttkey').addEventListener('change', e => {
  if (!W) return; const d = ((+e.target.value - W.keys[0].pc) % 12 + 12) % 12; setTR(d > 6 ? d - 12 : d);
});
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
  audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = t; } catch (e) {} schReset(t); if (playing) audio.play().catch(() => {}); }, { once: true });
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
  MX.setSemi(want ? TR : 0); if (MX.on) return; // le mixeur transpose en direct
  if (!want) { setAudioSrc(W.url); return; }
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
$('#itab').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; PF.inst = b.dataset.i; INS.z = null; IV.keys = null; IV.prev = null; savePF(); renderInst(); });
$('#idock').addEventListener('click', () => { PF.dock = !PF.dock; savePF(); renderInst(); });
$('#ioct').addEventListener('change', e => { PF.oct = e.target.checked; savePF(); renderInst(); });
// en Travailler, ces commandes ne font rien, même si l'une restait visible par erreur
document.addEventListener('click', e => {
  if (!travail()) return;
  const t = e.target.closest('#bverif,#binfo,#btools,#bundo,#babandon,#bvers,#bundo2,#bredo,#bedit,#bdoubt,#stedit,#bsave,#lyia,#lyback,#lyauto,#lymot,#lyclear,#lystruct,#lytapon,#lytap,[data-lynet],[data-goto],[data-ia],#lymode [data-m="fix"],#lymode [data-m="text"],#ed button');
  if (t) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
// change de mode sans recharger le chant ni couper la lecture
function setMode(m) {
  m = m === 'play' ? 'play' : 'edit';
  if (m === MODE) return;
  if (m === 'play') { // ce qui était en préparation est retiré, comme en changeant d'onglet
    commitLine(); commitText(); pendDrop(true); if (SECM) secClose();
    ED.on = false; LY.tap = false; LY.mode = 'read'; TL.sel = -1; setMenu(false);
  }
  if (m === 'edit') ED.on = null; // Modifier : correction allumée d'office (rien n'est gardé sans « Appliquer »)
  MODE = m; document.body.dataset.mode = m; placeLyr();
  if (W) { refreshAll(); renderLyrPanel(); renderIA(); }
}
document.body.dataset.mode = MODE;
// bouton « Travailler | Modifier » du studio (caché si ce chant ne peut pas être modifié par cette personne)
function syncModeSw() {
  const sw = $('#smode'); if (!sw || !W) return;
  sw.hidden = !!W.id && !mayEdit(W.uid);
  sw.querySelectorAll('[data-mode]').forEach(b => { const on = b.dataset.mode === MODE; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
// trois choix quand on quitte Modifier avec des changements pas encore enregistrés
function askLeaveEdit() {
  return new Promise(res => {
    const s = $('#sheet');
    s.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="mlh"><h2 id="mlh">Changements pas encore enregistrés</h2>
      <p class="mute" style="margin-top:10px">« ${esc(W.title)} » a des changements que tu n'as pas enregistrés. En Travailler, tu ne pourras plus les modifier, mais tu les retrouveras en repassant en Modifier.</p>
      <div class="acts"><button type="button" class="btn" data-x>Rester en Modifier</button><button type="button" class="btn" data-r="keep">Garder sans enregistrer</button><button type="button" class="btn pri" data-r="save">Enregistrer</button></div></div>`;
    s.hidden = false; sheetResolve = res;
    s.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { sheetResolve = null; closeSheet(); res(b.dataset.r); }));
    s.querySelector('[data-x]').addEventListener('click', closeSheet);
    s.querySelector('[data-x]').focus(); // Entrée par mégarde = ne rien changer
  });
}
async function switchMode(m) {
  if (!W || m === MODE) return;
  if (m === 'edit' && W.id && !mayEdit(W.uid)) { toast(K.on ? "Ce chant a été ajouté par quelqu'un d'autre : tu peux le travailler, pas le modifier." : needAccount(), 5000); return; }
  if (m === 'play' && W.dirty && hasUndo()) {
    const r = await askLeaveEdit(); if (!r) return;
    if (r === 'save') { await doSave(false); if (W.dirty) return; } // enregistrement annulé ou refusé : on reste
  }
  setMode(m); syncModeSw();
}
$('#smode').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) switchMode(b.dataset.mode); });
/* ---------- Travailler : rangée de gros réglages sous le lecteur (boucle, vitesse, tonalité, métronome) ----------
   Ce sont des raccourcis : chacun pilote le vrai réglage (#bloop, #tspeed, #ttkey, #tmet), rien d'autre. */
const QSPD = [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.1, 1.2];
function syncQuick() {
  $('#qloop').setAttribute('aria-pressed', $('#bloop').getAttribute('aria-pressed') || 'false');
  $('#qmet').setAttribute('aria-pressed', String(!!PF.met));
  const v = Math.round(PF.speed * 100) / 100, list = QSPD.includes(v) ? QSPD : QSPD.concat(v).sort((a, b) => a - b);
  setOpts($('#qspd'), optsHTML(list.map(x => [x, Math.round(x * 100) + ' %'])), v);
  const k = $('#ttkey'); if (k) setOpts($('#qkey'), optsHTML(Array.from(k.options).map(o => [o.value, o.text.replace(' majeur', '').replace(' mineur', 'm').replace(' (origine)', ' · origine')])), k.value);
}
$('#qloop').addEventListener('click', () => { $('#bloop').click(); syncQuick(); });
$('#qmet').addEventListener('click', () => { const m = $('#tmet'); m.checked = !m.checked; m.dispatchEvent(new Event('change', { bubbles: true })); syncQuick(); });
$('#qspd').addEventListener('change', e => { const r = $('#tspeed'); r.value = e.target.value; r.dispatchEvent(new Event('input', { bubbles: true })); syncQuick(); });
$('#qkey').addEventListener('change', e => { const k = $('#ttkey'); k.value = e.target.value; k.dispatchEvent(new Event('change', { bubbles: true })); syncQuick(); });
new MutationObserver(syncQuick).observe($('#bloop'), { attributes: true, attributeFilter: ['aria-pressed'] });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#tpmore,#ttkey')) syncQuick(); });
document.addEventListener('input', e => { if (e.target.id === 'tspeed') syncQuick(); });
$('#binfo').addEventListener('click', () => openInfos(false));
// Modifier : toucher la tonalité, le tempo ou les mesures ouvre directement leur réglage ; le style, les infos du chant
$('#sinfo').addEventListener('click', e => {
  const s = e.target.closest('[data-ed]'); if (!s || !W || travail() || !canWrite()) return;
  if (s.dataset.ed === 'infos') { openInfos(false); return; }
  setTools($('#tools').hidden);
});
/* Panneau « Tempo, mesures et tonalité » : s'ouvre par une pastille de #sinfo ou le menu ⋯ ;
   se ferme par la même pastille, le bouton ✕, Échap, ou un toucher ailleurs dans le studio. */
function setTools(open, focusBack) {
  const p = $('#tools'); if (open === !p.hidden) return;
  if (open) { setTab('grid'); renderTools(); }
  p.hidden = !open;
  $$('#sinfo [data-ed="tools"]').forEach(x => x.setAttribute('aria-expanded', String(open)));
  if (open) { anim(p, [{ transform: 'translateY(-6px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200); p.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' }); }
  else if (focusBack) { const c = $('#sinfo [data-ed="tools"]'); if (c && c.offsetParent) c.focus({ preventScroll: true }); }
}
document.addEventListener('click', e => {
  if ($('#tools').hidden || !e.isTrusted) return;
  // pas pendant une confirmation, ni pour un clic dans le panneau, sur une pastille, dans le menu ⋯ ou le lecteur (on écoute en réglant le premier temps)
  if (!$('#sheet').hidden || e.target.closest('#tools, #sinfo [data-ed="tools"], .menuw, #sheet, #toast, .transport, #scrim') || !e.target.isConnected) return;
  setTools(false);
});
function setMore(open) { $('#tpmore').classList.toggle('open', open); $('.transport').classList.toggle('raise', open); $('#bmore').setAttribute('aria-expanded', String(open)); syncScrim(); if (open) anim($('#tpmore'), [{ transform: isPhone() ? 'translateY(60px)' : 'translateY(12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220); }
function syncScrim() { $('#scrim').hidden = !(isPhone() && $('#tpmore').classList.contains('open')); }
$('#scrim').addEventListener('click', () => setMore(false));
function setMenu(open) { if (open && $('#smenu').hidden) anim($('#smenu'), [{ transform: 'scale(.94) translateY(-6px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 160); $('#smenu').hidden = !open; $('#bmenu').setAttribute('aria-expanded', String(open)); }
$('#bmenu').addEventListener('click', e => { e.stopPropagation(); setMenu($('#smenu').hidden); });
$('#smenu').addEventListener('click', () => setMenu(false));
document.addEventListener('click', e => { if (!$('#smenu').hidden && !e.target.closest('.menuw')) setMenu(false); if (!isPhone() && $('#tpmore').classList.contains('open') && !e.target.closest('.transport')) setMore(false); });
$('#bundo').addEventListener('click', () => { if (undoScope() === 'l') commitLine(); undo(); }); $('#bundo2').addEventListener('click', () => undo('g')); $('#bredo').addEventListener('click', () => redo('g'));
$('#babandon').addEventListener('click', abandon); $('#bvers').addEventListener('click', openVersions);
$('#btools').addEventListener('click', () => setTools($('#tools').hidden));
$('#bmore').addEventListener('click', () => setMore(!$('#tpmore').classList.contains('open')));
$('#bmorex').addEventListener('click', () => setMore(false));
function onDeviceChange() { if (applyDevice()) { setMore(false); IV.keys = null; IV.prev = null; INS.z = null; placeInst(); placeLyr(); syncSong(); if (W) { syncEdit(); renderGrid(); renderEditor(); renderInst(); requestAnimationFrame(() => { sizeTL(); TL.need = true; }); } } }
MQ_PHONE.addEventListener('change', onDeviceChange);
MQ_TOUCH.addEventListener('change', onDeviceChange);
$('#bsave').addEventListener('click', () => doSave());
$('#bverif').addEventListener('click', async () => {
  if (!W || !canWrite()) return;
  if (PEND) return pendBlock();
  if (secDirty()) return secBlock();
  if (!(await askConfirm(W.ok ? 'Retirer la marque « vérifiée » et enregistrer ?' : 'Tu confirmes que toute la grille est juste (accords, mesures, tonalité) ? Le chant sera enregistré pour tous les membres ; les chants vérifiés servent à améliorer la détection.', W.ok ? 'Retirer' : 'Oui, elle est juste', changesOf(), true))) return;
  W.ok = !W.ok; if (W.ok) W.chords.forEach(c => { c.cf = 1; }); W.okBy = W.ok ? K.uid : null; W.okAt = W.ok ? Date.now() : 0; markDirty();
  if (W.id || W.named) { const S = W, ok = W.ok; Promise.resolve(doSave(true)).then(() => { if (W === S && ok && W.ok && !W.dirty) bigCheck('Grille vérifiée'); }); } else toast('Grille marquée vérifiée : enregistre le chant pour la partager.');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) { closeSheet(); return; }
  if (e.key === 'Escape' && !$('#smenu').hidden) { setMenu(false); $('#bmenu').focus(); return; }
  if (e.key === 'Escape' && $('#tpmore').classList.contains('open')) { setMore(false); return; }
  if (e.key === 'Escape' && !$('#tools').hidden && !(e.target.closest && e.target.closest('select'))) { setTools(false, true); return; }
  if ($('#v-studio').hidden || !W || !$('#sheet').hidden) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (['input', 'textarea', 'select'].includes(tag)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (e.key === 'Enter' && !$('#lyr').hidden && LY.mode === 'fix' && LY.tap && tag !== 'button') { e.preventDefault(); lyrTap(); return; }
  if (e.key === ' ' && tag !== 'button') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); gotoBar(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); gotoBar(1); }
  else if (e.key.toLowerCase() === 'l') { $('#bloop').click(); }
  else if (e.key === 'Escape') { if (PEND || SECM) pendDrop(true); else { TL.sel = -1; renderEditor(); TL.need = true; } }
});

/* ---------- infos, enregistrement, suppression ---------- */
function openInfos(saveAfter) {
  if (!W) return;
  const s = $('#sheet'), canDel = W.id && canOwn();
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
    if (saveAfter) doSave(true);
  });
}
function needAccount() {
  if (!CLOUD) return "LéviLab n'est pas encore relié à sa base (config.js à remplir) : impossible d'enregistrer pour l'instant.";
  if (!K.uid) return 'Connecte-toi (onglet Bibliothèque) pour enregistrer dans la bibliothèque.';
  if (!K.on) return "Ton compte n'est pas encore membre de LéviLab : demande à l'administrateur de t'ajouter.";
  return '';
}
async function doSave(sure) {
  if (travail()) return;
  commitLine(); commitText();
  if (!W || SAVING) return;
  if (!canWrite()) { toast(K.on ? "Ce chant a été ajouté par quelqu'un d'autre : tu peux le travailler, pas l'enregistrer." : needAccount(), 5000); return; }
  const na = needAccount(); if (na) { toast(na, 5000); return; }
  if (secDirty()) return secBlock();
  if (SECM) secClose();
  if (PEND) { if (TL.sel >= 0) pendBlock(); else pendDrop(true); return; }
  if (!W.id && !W.named) { openInfos(true); return; }
  if (W.id && sure !== true) { const ch = changesOf(), X = W; if (!(await askConfirm('Enregistrer pour tous les membres ?', 'Enregistrer', ch.length ? ch : ['Aucun changement depuis le dernier enregistrement'], true)) || W !== X || SAVING) return; }
  if (!W.id && !lyrLines().length && W.title) { showLoading('Recherche des paroles sur internet…'); try { await autoLyrics(W, true); } finally { hideLoading(); } }
  SAVING = true; renderHead();
  const S = W;
  try {
    let r;
    try { r = await persistSong(S, showLoading); }
    catch (e) {
      if (!e || !e.conflict) throw e;
      // quelqu'un a enregistré pendant ce temps : jamais d'écrasement sans le demander
      hideLoading();
      let nom = 'Un autre membre';
      try { if (e.par === K.uid) nom = 'Tu (sur un autre appareil)'; else { const p = e.par ? (await LV.profiles([e.par]))[e.par] : null; if (p && p.name) nom = p.name; } } catch (x) {}
      const verbe = e.par === K.uid ? 'as' : 'a';
      if (!(await askConfirm(`${nom} ${verbe} enregistré « ${S.title} » pendant que tu le corrigeais. Remplacer cette version par la tienne effacera ses corrections. Pour garder les siennes, annule puis rouvre le chant depuis la liste.`, 'Remplacer par la mienne'))) { toast("Rien n'a été enregistré. Tes corrections sont encore à l'écran.", 5000); return; }
      r = await persistSong(S, showLoading, e.version);
    }
    toast('Chant enregistré dans la bibliothèque');
    if (r.fresh && LV.modalReady) startIA(S, true);
    fetchLib(true);
  }
  catch (e) { toast(e && e.u ? e.u : "L'enregistrement a échoué, réessaie.", 6000); }
  finally { SAVING = false; hideLoading(); renderHead(); renderIA(); }
}
const extOf = (name, mime) => { const m = /\.([a-z0-9]{2,5})$/i.exec(name || ''); if (m) return m[1].toLowerCase(); return ({ 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/aac': 'aac' })[mime] || 'mp3'; };
// enregistre un chant dans la bibliothèque : audio dans le stockage, grille dans la base
async function persistSong(S, say, force) {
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
    chords: S.chords.map(c => { const o = { b: c.b, e: c.e, r: c.r, q: c.q }; if (c.bs != null) o.s = c.bs; if (c.lv > 1) o.l = c.lv; if (c.cf != null && c.cf < 1) o.c = c.cf; if (Array.isArray(c.alt) && c.cf != null && c.cf < 1) o.a = c.alt; return o; }),
    sections: (S.sections || []).map(s => { const o = { b: s.b, name: s.name }; if (s.t) o.t = s.t; if (s.x > 1) o.x = s.x; return o; }),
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
  else { const v = await LV.updateSong(sid, row, force || S.ver); if (v) { S.ver = v; S.majPar = K.uid; } }
  if (fresh && K.partage) { S.ver = 1; S.majPar = K.uid; }
  S.remote = 0; keepVersion(sid, detail, K.uid);
  S.id = sid; S.pendingId = null; S.uid = owner; S.created = detail.created; S.by = detail.by; S.dirty = false; S.lyrSaved = lyrSnap(S); if (W === S) markStart();
  return { fresh };
}
async function doDelete() {
  if (!W || !W.id || !K.on) return;
  showLoading('Suppression…');
  try {
    await LV.deleteSong(W.id, W.uid);
    audio.pause(); MX.free(); clearTimeout(IA.timer); dropMedia(W); W = null;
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
  $('#taudio').checked = false; LY.ptr = 0; LY.sel = -1; LY.tap = LY.more = false; LY.stop = null; LY.mode = 'read'; ED.all = null; ED.more = false; ED.on = null; $('#tools').hidden = true; setMenu(false);
  if (!Array.isArray(song.sections)) song.sections = [];
  W = song; W.file = W.file || blob; W.url = URL.createObjectURL(blob);
  W.shift = {}; W.stems = {}; W.stemBlob = {}; W.mx = null; MX.free(); MX.setSemi(0);
  audio.src = W.url; audio.playbackRate = PF.speed; audio.volume = PF.vol;
  try { el.preservesPitch = true; } catch (e) {}
  histReset(); PEND = null; SECM = null; TL.sel = -1; TL.view = 0; TL.ez = null; TL.over = TL.ov = 0; TL.hold = false; SCR.on = false; SCR.mode = ''; PD = MD = null; TL.pps = (innerWidth < 640 && PF.zoom === 90) ? 55 : PF.zoom; LOOP.on = LOOP.in = false; LOOP.a = LOOP.b = 0; MINI.need = true; TR = 0;
  NOW.ci = -2; NOW.bi = -1; IV.prev = null; countStop(); SCH.last = -1; SCH.mt = -1; SCH.pv = null; LVSon.cancel(); if (PF.tr && TRN.done) { TRN.done = false; PF.speed = PF.tra; }
  if (!W.peaks) { try { const ab = await blob.arrayBuffer(); const buf = await ac().decodeAudioData(ab); W.peaks = peaksOf(buf); if (!W.dur) W.dur = buf.duration; } catch (e) {} }
  W.iaSeen = iaState(W.ia); W.detSeen = iaState(iaDet(W)); W.lyrSaved = W.id ? lyrSnap(W) : null;
  if (W.iaSeen === 'fini' && !lyrLines().length) autoLyrics(W);
  setTab('grid'); renderStudio(); pollIA(); markStart(); autoStems(W); autoDet(W);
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
  const chords = x.chords.map(c => { const o = { b: clamp(Math.round(num(c.b, 0)), 0, last), e: clamp(Math.round(num(c.e, 0)), 0, last), r: ((Math.round(num(c.r, 0)) % 12) + 12) % 12, q: (c.q === 'N' || Q[c.q]) ? c.q : '' }; if (c.s != null && isFinite(+c.s)) o.bs = ((Math.round(+c.s) % 12) + 12) % 12; if (isFinite(+c.c) && c.c != null) o.cf = clamp(+c.c, 0, 1); if (+c.l === 2 || +c.l === 3) o.lv = +c.l; if (Array.isArray(c.a)) o.alt = c.a.slice(0, 3).filter(a => Array.isArray(a) && isFinite(+a[0])).map(a => [((Math.round(+a[0]) % 12) + 12) % 12, a[1] === 'm' ? 'm' : '']); return o; })
    .filter(c => c.e > c.b).sort((a, b) => a.b - b.b);
  for (let i = 1; i < chords.length; i++) if (chords[i].b < chords[i - 1].e) chords[i].b = chords[i - 1].e;
  const bpb = [2, 3, 4, 6].includes(+x.bpb) ? +x.bpb : 4;
  return {
    id, uid, title: String(x.title || 'Sans titre').slice(0, 90), artist: String(x.artist || '').slice(0, 90),
    style: STYLES.includes(x.style) ? x.style : 'Autre', level: LEVELS.includes(x.level) ? x.level : 'Débutant', levelSrc: x.levelSrc === 'manual' ? 'manual' : 'auto',
    key: { pc: ((Math.round(num(x.key && x.key.pc, 0)) % 12) + 12) % 12, mode: x.key && x.key.mode === 'min' ? 'min' : 'maj' },
    keys: parseKeys(x, last),
    lyrics: x.lyrics && Array.isArray(x.lyrics.lines) ? { lines: x.lyrics.lines.slice(0, 400).filter(l => l && typeof l.t === 'string').map(l => { const o = { t: l.t.slice(0, 160), b: (l.b == null || !isFinite(+l.b)) ? null : clamp(Math.round(+l.b), 0, last) }; if (l.a && o.b != null) o.a = 1; return o; }) } : null,
    sections: Array.isArray(x.sections) ? x.sections.slice(0, 60).filter(s => s && isFinite(+s.b) && typeof s.name === 'string').map(s => { const o = { b: clamp(Math.round(+s.b), 0, last), name: s.name.slice(0, 24) }; if (SECT.some(y => y[0] === s.t)) o.t = s.t; if (s.x > 1 && s.x <= 8) o.x = Math.round(s.x); return o; }).sort((a, b) => a.b - b.b) : [],
    bpm: clamp(num(x.bpm, 100), 20, 400), bpb, down: clamp(Math.round(num(x.down, 0)), 0, bpb - 1),
    beats, chords: chords.filter(c => c.e > c.b), audioPath: typeof audioPath === 'string' && audioPath ? audioPath : null, ia: ia && typeof ia === 'object' ? ia : null, ok: x.ok === true, okBy: typeof x.okBy === 'string' ? x.okBy : null, okAt: num(x.okAt, 0),
    auto: x.auto && typeof x.auto === 'object' && Array.isArray(x.auto.chords) ? Object.assign({}, x.auto, { beats: Array.isArray(x.auto.beats) ? x.auto.beats : beats.slice() }) : null, mime: typeof x.mime === 'string' && /^audio\/[\w.+-]+$/.test(x.mime) ? x.mime : 'audio/mpeg',
    dur: num(x.dur, 0), tuning: clamp(Math.round(num(x.tuning, 0)), -50, 50), created: num(x.created, 0), by: typeof x.by === 'string' ? x.by : null, dirty: false, named: true, file: null, peaks: null
  };
}
/* ---------- ouvrir un chant : « Travailler » ou « Modifier » ----------
   Deux grandes cartes, sauf si le choix est retenu (PF.open) ou si la personne ne peut pas modifier ce chant. */
const mayEdit = uid => !!(K.on && (uid === K.uid || K.owner || K.partage));
const MICO = {
  play: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
  edit: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>'
};
function askMode(s) {
  return new Promise(res => {
    const sh = $('#sheet'), kl = s ? nm(s.key.pc, s.key.mode === 'min' ? s.key.pc + 3 : s.key.pc) + (s.key.mode === 'min' ? 'm' : '') : '';
    sh.innerHTML = `<div class="box mch" role="dialog" aria-modal="true" aria-labelledby="mchh">
      <div class="mch-hd">${s ? `<span class="skey" aria-hidden="true"><b>${esc(kl)}</b><span>${Math.round(s.bpm)}</span></span>` : ''}<div><h2 id="mchh">${esc(s ? s.title : 'Ouvrir le chant')}</h2>${s ? `<p class="mute sm">${esc([s.artist, `${kl.replace(/m$/, '')} ${s.key.mode === 'min' ? 'mineur' : 'majeur'}`, Math.round(s.bpm) + ' BPM'].filter(Boolean).join(' · '))}</p>` : ''}</div></div>
      <div class="mcards">
        <button type="button" class="mcard mplay" data-m="play"><span class="mico">${MICO.play}</span><b>Travailler</b><span class="mdesc">Jouer et répéter. Rien ne peut être modifié par erreur.</span><span class="mtags"><i>Grille</i><i>Paroles</i><i>Boucle</i><i>Vitesse</i><i>Pistes</i></span></button>
        <button type="button" class="mcard medit" data-m="edit"><span class="mico">${MICO.edit}</span><b>Modifier</b><span class="mdesc">Corriger les accords, la structure et les paroles, lancer l'IA, enregistrer.</span></button>
      </div>
      <label class="row sw mrem"><span>Retenir mon choix<small>Modifiable ensuite dans Pistes › Affichage › Ouverture des chants</small></span><input type="checkbox" id="mrem"></label>
    </div>`;
    sh.hidden = false; sheetResolve = res;
    const k = sh.querySelector('.skey'); if (k && window.LVUI && LVUI.keyColor) LVUI.keyColor(k);
    sh.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
      const m = b.dataset.m;
      if ($('#mrem').checked) { PF.open = m; savePF(); syncOpen(); toast(`Les chants s'ouvriront en « ${m === 'play' ? 'Travailler' : 'Modifier'} ». Pour changer : Pistes › Affichage.`, 4500); }
      sheetResolve = null; closeSheet(); res(m);
    }));
    sh.querySelector('.mplay').focus();
  });
}
async function openAsk(uid, id) {
  if (!K.on) return;
  const s = LIB.find(x => x.id === id);
  const m = !mayEdit(uid) ? 'play' : PF.open === 'play' || PF.open === 'edit' ? PF.open : await askMode(s);
  if (m) openFromLib(uid, id, m);
}
function syncOpen() { const o = $('#topen'); if (o) o.value = PF.open; }
async function openFromLib(uid, id, mode) {
  if (!K.on) return;
  if (W && userDirty() && !(await askConfirm(`« ${W.title} » a des modifications non enregistrées. Les abandonner pour ouvrir un autre chant ?`, 'Abandonner'))) return;
  showLoading('Chargement du chant…');
  try {
    const row = await LV.getSong(id);
    if (!row) throw { u: "Ce chant n'existe plus." };
    const song = fromDetail(row.detail, row.owner || uid, row.id, row.audio_path, row.ia);
    keepVersion(row.id, row.detail, row.maj_par);
    song.ver = num(row.version, 0); song.majPar = typeof row.maj_par === 'string' ? row.maj_par : null;
    if (!song.audioPath) throw { u: "L'audio de ce chant est introuvable." };
    $('#loadmsg').textContent = "Chargement de l'audio…";
    let blob = await LV.download(song.audioPath);
    if (!/^audio\//.test(blob.type)) blob = new Blob([blob], { type: song.mime });
    const was = MODE; MODE = mode === 'play' || !mayEdit(song.uid) ? 'play' : 'edit'; document.body.dataset.mode = MODE; // avant le premier affichage
    try { await setWorking(song, blob); } catch (x) { MODE = was; document.body.dataset.mode = MODE; throw x; }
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
// grille écrite par le serveur (modèles d'accords et de temps) : on ne garde que ce qui est lisible
function iaGrid(S) {
  const g = S && iaState(S.ia) === 'fini' ? S.ia.grille : null;
  if (!g || !Array.isArray(g.beats) || !Array.isArray(g.chords) || typeof g.ver !== 'string') return null;
  try {
    const d = fromDetail(Object.assign({}, g, { chords: g.chords.map(c => { const o = { b: c.b, e: c.e, r: c.r, q: c.q }; if (c.bs != null) o.s = c.bs; if (c.cf != null) o.c = c.cf; if (c.alt) o.a = c.alt; return o; }) }), null, null, null, null);
    return d.chords.length ? { ver: g.ver, bpm: d.bpm, bpb: d.bpb, down: d.down, beats: d.beats, chords: d.chords, keys: d.keys, key: { pc: d.keys[0].pc, mode: d.keys[0].mode } } : null;
  } catch (e) { return null; }
}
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
// garde les sections (couplet, refrain…) à la même seconde, ramenées au début de mesure le plus proche
function secsAt(secs, old, res) {
  const bars = res.beats.map((t, i) => i).filter(i => i >= res.down && (i - res.down) % res.bpb === 0), out = [];
  secs.forEach(s => {
    const t = old[clamp(s.b, 0, old.length - 1)]; let b = 0;
    if (s.b > 0 && bars.length) b = bars.reduce((p, i) => Math.abs(res.beats[i] - t) < Math.abs(res.beats[p] - t) ? i : p, bars[0]);
    if (!out.length) b = 0;
    if (out.length && out[out.length - 1].b >= b) return;
    out.push(Object.assign({}, s, { b }));
  });
  return out;
}
// remplace la grille par une nouvelle détection, en gardant les paroles à la même seconde
function applyDetection(S, res) {
  pushUndo();
  const old = S.beats, secs = lyrLines().map(l => l.b == null ? null : old[clamp(l.b, 0, old.length - 1)]);
  Object.assign(S, { tuning: res.tuning == null ? S.tuning || 0 : res.tuning, key: res.key, keys: keysOf(res), sections: res.sections || secsAt(S.sections || [], old, res), bpm: res.bpm, bpb: res.bpb, down: res.down, beats: res.beats, chords: res.chords, auto: autoOf(res), ok: false });
  lyrLines().forEach((l, i) => { if (secs[i] != null) l.b = nearestBeat(secs[i]); });
  TL.sel = -1; loopOff(); NOW.li = -2; markDirty(); refreshAll();
}
// mode : '' = audio d'origine, 'pistes' = pistes séparées de l'IA, 'musique' = piste musique seule (chants analysés avant ia-1.3)
async function reanalyse(mode) {
  if (mode === 'ia') {
    const g = iaGrid(W); if (!g || IMPORTING) return;
    if (!(await askConfirm("Reprendre la grille de l'IA remplace le tempo, les mesures, la tonalité et les accords de ce chant (tu pourras annuler). Les paroles et les sections restent à la même seconde.", 'Reprendre'))) return;
    applyDetection(W, g); toast("Grille de l'IA reprise : vérifie-la, puis enregistre.", 4000); return;
  }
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
// grille posée toute seule : elle devient le point de départ, « Annuler » ne la retire jamais par mégarde
function autoApply(S, res) { const clean = !hasUndo() && !PEND; applyDetection(S, res); if (clean) { histReset(); markStart(true); renderHead(); } }
async function autoStems(S) {
  const g = iaGrid(S);
  if (g) { // le serveur a fait la grille : rien à calculer ici
    if (W !== S || S.stemTried || IMPORTING || SAVING || !K.on || !canOwn() || (S.auto && S.auto.ver === g.ver) || !untouched(S)) return;
    S.stemTried = true; autoApply(S, g); renderIA();
    toast("Accords, mesures et tonalité refaits par l'IA. Écoute, puis enregistre. L'ancienne grille reste dans le menu ⋯, « Versions précédentes ».", 7000);
    return;
  }
  if (!S || W !== S || S.stemTried || IMPORTING || !S.file || !K.on || !canOwn() || !hasStems(S) || /\+pistes/.test((S.auto && S.auto.ver) || '') || !untouched(S)) return;
  S.stemTried = true; S.stemBusy = true; renderIA();
  try {
    const res = await detectStems(S.file, t => stemBlob(S, t), () => {});
    if (W !== S || IMPORTING || SAVING || !untouched(S)) return; // retouchée entre-temps : on n'y touche pas
    autoApply(S, res);
    toast("Accords et temps refaits sur les pistes séparées. Écoute, puis enregistre. L'ancienne grille reste dans le menu ⋯, « Versions précédentes ».", 7000);
  } catch (e) { if (W === S) toast("La grille n'a pas pu être refaite sur les pistes séparées : l'ancienne est gardée.", 4500); }
  finally { S.stemBusy = false; if (W === S) renderIA(); }
}
/* ---------- analyse IA (voix / musique / paroles) ---------- */
const IA = { timer: null };
const IASTEP = { telechargement: "Récupération de l'audio", separation: 'Séparation de la voix et de la musique', accords: 'Écoute des temps et des accords', paroles: 'Écriture des paroles', envoi: 'Envoi des pistes' };
function iaState(ia) {
  if (!ia || typeof ia !== 'object') return '';
  const e = ia.etat;
  if ((e === 'en_attente' || e === 'en_cours') && Date.now() - num(ia.debut, 0) > 15 * 60 * 1000) return 'bloque';
  return typeof e === 'string' ? e : '';
}
// piano et guitare (séparation à la demande) : rangés à part dans ia.detail, avec « reste » = les autres instruments sans eux
const DETT = ['piano', 'guitare', 'reste'];
const iaDet = S => S && iaState(S.ia) === 'fini' && S.ia.detail && typeof S.ia.detail === 'object' ? S.ia.detail : null;
function stemPath(S, t) {
  if (!S || iaState(S.ia) !== 'fini') return null;
  const d = DETT.includes(t) ? iaDet(S) : null, P = d ? (iaState(d) === 'fini' ? d.pistes : null) : S.ia.pistes;
  return P && typeof P[t] === 'string' ? P[t] : null;
}
const hasStem = (S, t) => !!stemPath(S, t);
const hasDet = S => DETT.every(t => hasStem(S, t));
// part d'un instrument dans le chant (mesurée par le serveur) : en dessous de 4 %, il n'y en a pas vraiment (You Say : guitare 1 %)
const DETMIN = 0.04, DETX = ['piano', 'guitare'];
const detHeard = (S, t) => { const p = (iaDet(S) || {}).part; return !p || typeof p[t] !== 'number' || p[t] >= DETMIN; };
async function stemBlob(S, t) {
  if (S.stemBlob[t]) return S.stemBlob[t];
  let b = await LV.download(stemPath(S, t));
  if (!/^audio\//.test(b.type)) b = new Blob([b], { type: 'audio/mp4' });
  S.stemBlob[t] = b; S.stems[t] = URL.createObjectURL(b);
  return b;
}
/* ---------- mixeur ---------- */
let SWAP = false; // passage d'un lecteur à l'autre : pas d'effet de pause
const MIXN = { voix: ['Voix', 's2'], batterie: ['Batterie', 's3'], basse: ['Basse', 's1'], autres: ['Autres instruments', 's4'], musique: ['Musique', 's4'], piano: ['Piano', 's5'], guitare: ['Guitare', 'd6'], reste: ['Autres instruments', 's4'] };
const mixTracks = S => hasStems(S) && hasStem(S, 'voix') ? (hasDet(S) ? ['voix', 'batterie', 'basse', 'piano', 'guitare', 'reste'] : ['voix', 'batterie', 'basse', 'autres']) : hasStem(S, 'voix') && hasStem(S, 'musique') ? ['voix', 'musique'] : [];
const MIXP = [['orig', 'Original'], ['novox', 'Sans voix'], ['vox', 'Voix seule'], ['nodrum', 'Sans batterie'], ['nobass', 'Sans basse'], ['nopiano', 'Sans piano'], ['noguit', 'Sans guitare'], ['piano', 'Piano seul'], ['guit', 'Guitare seule']];
// pistes montrées : un instrument absent n'a ni curseur ni réglage rapide, sa piste suit « Autres instruments » (rien ne se perd)
const mixShown = S => mixTracks(S).filter(t => !DETX.includes(t) || detHeard(S, t));
const mixLead = (S, t) => DETX.includes(t) && !detHeard(S, t) ? 'reste' : t;
const MIXDO = { novox: ['m', 'voix'], vox: ['s', 'voix'], nodrum: ['m', 'batterie'], nobass: ['m', 'basse'], nopiano: ['m', 'piano'], noguit: ['m', 'guitare'], piano: ['s', 'piano'], guit: ['s', 'guitare'] };
function mixState() { if (!W.mx) { W.mx = { v: {}, m: {}, s: {}, p: 'orig', load: '' }; mixTracks(W).forEach(t => { W.mx.v[t] = 1; }); } return W.mx; }
function mixGains() { const M = mixState(), ts = MX.names, solo = mixShown(W).some(t => M.s[t]); MX.gains(ts.map(t => { const k = mixLead(W, t); return (solo ? !M.s[k] : M.m[k]) ? 0 : M.v[k] * M.v[k]; })); }
async function mixOn() {
  const S = W, M = mixState(); if (M.load) return;
  if (MX.on && MX.names.join() === mixTracks(S).join()) { mixGains(); return; }
  if (MX.on) mixOff(); // piano et guitare arrivés entre-temps : on recharge les pistes
  if (!MX.supported()) { toast('Ce navigateur ne sait pas lire les pistes séparées. Essaie avec Chrome ou Safari à jour.', 4000); return mixReset(); }
  const ts = mixTracks(S);
  try {
    if (MX.names.join() !== ts.join()) {
      const ok = await MX.load(ac(), ts.map(t => ({ name: t, get: () => stemBlob(S, t) })), (i, n) => { M.load = `Chargement des pistes : ${i + 1} sur ${n}`; if (W === S) renderMix(); });
      M.load = ''; if (!ok || W !== S) return;
    }
  } catch (e) { M.load = ''; if (W === S) { toast(e && e.u ? e.u : "Les pistes n'ont pas pu être chargées.", 3500); mixReset(); } return; }
  if (M.p === 'orig') { renderMix(); return; } // revenu à l'original pendant le chargement
  const t = cur(), play = !el.paused;
  SWAP = true; el.pause(); SWAP = false;
  MX.setRate(PF.speed); MX.setVol(PF.vol); MX.setSemi($('#taudio').checked ? TR : 0); MX.setLoop(LOOP.on && LOOP.b > LOOP.a, LOOP.a, LOOP.b);
  mixGains(); MX.seek(t); MX.on = true; schReset(t);
  if (play) { SWAP = true; MX.play(); SWAP = false; }
  setPlayIcon(); renderMix();
}
function mixOff() {
  if (!MX.on) return; const t = MX.time(), play = MX.playing;
  SWAP = true; MX.pause(); MX.on = false; SWAP = false;
  try { el.currentTime = t; } catch (e) {} schReset(t); el.playbackRate = PF.speed; applyAudioShift();
  if (play) el.play().catch(() => {}); setPlayIcon();
}
function mixReset() { const M = mixState(); M.p = 'orig'; M.m = {}; M.s = {}; Object.keys(M.v).forEach(t => { M.v[t] = 1; }); mixOff(); renderMix(); }
function mixPreset(p) {
  if (p === 'orig') return mixReset();
  const M = mixState(); M.p = p; M.s = {}; M.m = {}; Object.keys(M.v).forEach(t => { if (!M.v[t]) M.v[t] = 1; });
  const a = MIXDO[p]; if (a) M[a[0]][a[1]] = true;
  renderMix(); mixOn();
}
function mixTouch(fn) { const M = mixState(); fn(M); M.p = 'perso'; renderMix(); mixOn(); }
function renderMix() {
  const box = $('#mixbox'), ts = W && W.id && CLOUD ? mixShown(W) : []; box.hidden = !ts.length; if (!ts.length) { box.innerHTML = ''; return; }
  const M = mixState(), solo = ts.some(t => M.s[t]); ts.forEach(t => { if (M.v[t] == null) M.v[t] = 1; });
  if (document.activeElement && document.activeElement.matches('#mixbox input[type=range], #mixbox select') && box.children.length) { // pendant qu'on tire un curseur, on ne recrée pas la liste
    $$('#mixbox .mxr').forEach(r => { const t = r.dataset.tk; r.classList.toggle('off', solo ? !M.s[t] : !!M.m[t]); }); { const mp = $('#mxp'); if (mp && document.activeElement !== mp) mp.value = M.p; }
    const l = $('#mixload'); l.hidden = !M.load; l.querySelector('span:last-child').textContent = M.load; return;
  }
  const det = hasDet(W), dts = ts.filter(t => DETX.includes(t)), mts = ts.filter(t => !DETX.includes(t));
  const pre = MIXP.filter(([k]) => k === 'orig' || ts.includes(MIXDO[k][1])), preM = pre.filter(([k]) => !MIXDO[k] || !DETX.includes(MIXDO[k][1])), preD = pre.filter(([k]) => MIXDO[k] && DETX.includes(MIXDO[k][1]));
  const row = t => `<div class="mxr${(solo ? !M.s[t] : M.m[t]) ? ' off' : ''}" data-tk="${t}" style="--k:var(--${MIXN[t][1]})"><span class="mxn">${MIXN[t][0]}</span><button type="button" class="mxb" data-mm aria-pressed="${!!M.m[t]}" aria-label="Couper : ${MIXN[t][0]}">Muet</button><button type="button" class="mxb" data-ms aria-pressed="${!!M.s[t]}" aria-label="Écouter seul : ${MIXN[t][0]}">Solo</button><input type="range" min="0" max="1.25" step="0.01" value="${M.v[t]}" aria-label="Volume : ${MIXN[t][0]}"><i class="mxl"><b></b></i></div>`;
  const gone = DETX.filter(t => !detHeard(W, t)), goneTxt = gone.length === 2 ? 'Ni piano ni guitare entendus' : gone[0] === 'guitare' ? 'Pas de guitare entendue' : 'Pas de piano entendu';
  box.innerHTML = `<div class="mxhd"><h3>Mixeur</h3><select class="sel" id="mxp" aria-label="Réglages rapides du mixeur">${optsHTML(preM, M.p)}${preD.length ? `<optgroup label="Piano et guitare">${optsHTML(preD, M.p)}</optgroup>` : ''}${M.p === 'perso' ? optsHTML([['perso', 'Réglage perso']], M.p) : ''}</select></div>
  <div class="iahd" id="mixload"${M.load ? '' : ' hidden'}><span class="iaspin" aria-hidden="true"></span><span>${esc(M.load)}</span></div>
  ${mts.map(row).join('')}
  ${det ? `<section class="mxgrp" aria-label="Piano et guitare"><div class="mxgh"><b>Piano et guitare</b><span>Séparés des autres instruments</span></div>${dts.map(row).join('')}${gone.length ? `<p class="mxno">${goneTxt} dans ce chant : le peu qu'il en reste est dans « Autres instruments ».</p>` : ''}</section>` : ''}`;
}
$('#mixbox').addEventListener('click', e => {
  const b = e.target.closest('.mxr button'); if (!b || !W) return; // (le menu des réglages a aussi un bouton : celui de la liste déroulante)
  const t = b.closest('.mxr').dataset.tk; mixTouch(M => { const k = 'mm' in b.dataset ? 'm' : 's'; M[k][t] = !M[k][t]; if (k === 's' && M.s[t]) M.m[t] = false; });
  const again = $(`#mixbox .mxr[data-tk="${t}"] [${'mm' in b.dataset ? 'data-mm' : 'data-ms'}]`); if (again) again.focus();
});
$('#mixbox').addEventListener('change', e => { if (e.target.id === 'mxp' && W && e.target.value !== 'perso') mixPreset(e.target.value); });
$('#mixbox').addEventListener('input', e => { const r = e.target.closest('.mxr'); if (r && W) mixTouch(M => { let v = +e.target.value; if (Math.abs(v - 1) < 0.03) v = 1; M.v[r.dataset.tk] = v; }); });
$('#mixbox').addEventListener('change', e => { if (e.target.type === 'range') e.target.blur(); });
function mixMeters() {
  if (!MX.on || $('#sbody').dataset.tab !== 'mix') return;
  MX.names.forEach((t, i) => { const b = $(`#mixbox .mxr[data-tk="${t}"] .mxl b`); if (b) b.style.transform = `scaleX(${MX.playing ? Math.min(1, (MX.levels[i] || 0) * 4).toFixed(3) : 0})`; });
}
MX.onEvent = n => {
  if (n === 'wrap') { if (LOOP.on) { trainTick(); schReset(LOOP.a); glide(); } }
  else el.dispatchEvent(new Event(n));
};
const IALANGS = [['', 'Langue : automatique'], ['fr', 'Français'], ['ht', 'Créole haïtien'], ['en', 'Anglais'], ['es', 'Espagnol'], ['pt', 'Portugais']];
const IALNAME = { fr: 'français', ht: 'créole', en: 'anglais', es: 'espagnol', pt: 'portugais', de: 'allemand', it: 'italien' };
// la détection automatique de Whisper confond parfois le créole avec l'anglais ou le français : on laisse choisir
const langSel = cur => `<select id="ialang" aria-label="Langue des paroles pour l'analyse IA" title="Langue des paroles">${IALANGS.map(([v, l]) => `<option value="${v}"${v === (cur || '') ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
async function startIA(S, quiet, langue) {
  if (!S || !S.id || travail()) return;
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
function busy(st) { return st === 'en_attente' || st === 'en_cours'; }
// piano et guitare : séparation automatique après l'IA (≈ une minute, environ un centime), « Réessayer » seulement après une erreur
async function startDet(S, auto) {
  if (!S || !S.id || !LV.separer || (!auto && travail())) return;
  const prev = S.ia && S.ia.detail;
  S.ia = Object.assign({}, S.ia, { detail: { etat: 'en_attente', debut: Date.now() } }); S.detSeen = 'en_attente'; renderIA();
  try {
    await LV.separer(S.id);
    if (W === S) pollIA();
    if (!auto) toast('Séparation du piano et de la guitare relancée : environ une minute.', 3000);
  } catch (e) {
    S.ia = Object.assign({}, S.ia, { detail: prev && iaState(prev) === 'fini' ? prev : { etat: 'erreur', message: e && e.u ? e.u : "La séparation n'a pas pu démarrer." } });
    if (W === S) renderIA(); if (prev && iaState(prev) === 'fini') toast(e && e.u ? e.u : "La séparation n'a pas pu démarrer.", 4000);
  }
}
// lancée une seule fois par ouverture, par le propriétaire (ou l'admin), quand l'IA est finie et que le chant n'a encore aucune séparation
// (en cours, finie ou en erreur : on n'y touche pas ; une erreur se relance avec « Réessayer »)
function autoDet(S) {
  if (!S || W !== S || S.detAuto || !S.id || !K.on || !canOwn() || !LV.modalReady || !LV.separer) return;
  if (iaState(S.ia) !== 'fini' || !hasStems(S) || !hasStem(S, 'voix') || iaDet(S)) return;
  S.detAuto = true; startDet(S, true);
}
const DETSTEP = { telechargement: "Récupération de l'audio", separation: 'Séparation du piano et de la guitare', envoi: 'Envoi des pistes' };
function detHTML(can) {
  const d = iaDet(W), st = iaState(d);
  if (!hasStems(W) || !hasStem(W, 'voix')) return '';
  const btn = t => can && LV.modalReady && LV.separer ? `<button type="button" class="btn" data-ia="det">${t}</button>` : '';
  if (st === 'fini' && hasDet(W)) { const hp = detHeard(W, 'piano'), hg = detHeard(W, 'guitare');
    return `<div class="iadet"><span class="mute sm">${hp && hg ? 'Piano et guitare séparés' : hp ? 'Piano séparé (pas de guitare entendue)' : hg ? 'Guitare séparée (pas de piano entendu)' : 'Ni piano ni guitare entendus dans ce chant'}${hp || hg ? ' : à régler dans le mixeur, onglet Pistes.' : '.'}${hp ? ' Le piano reste approximatif.' : ''}</span></div>`; }
  if (busy(st)) {
    const at = st === 'en_attente' ? 0 : Math.max(0, Object.keys(DETSTEP).indexOf(d.etape)) + 1;
    return `<div class="iadet"><div class="iahd"><span class="iaspin" aria-hidden="true"></span><span>${esc(st === 'en_attente' ? 'Démarrage du serveur (jusqu\'à une minute)' : (DETSTEP[d.etape] || 'Séparation en cours'))}…</span></div><div class="iaprog" aria-hidden="true">${Object.keys(DETSTEP).map((x, i) => `<i class="${i + 1 < at ? 'ok' : i + 1 === at ? 'on' : ''}"></i>`).join('')}</div></div>`;
  }
  if (st === 'erreur' || st === 'bloque') return `<div class="iadet"><span class="ier">${esc(st === 'bloque' ? 'La séparation du piano et de la guitare est bloquée depuis plus de 15 minutes.' : (d.message || 'La séparation du piano et de la guitare a échoué.'))}</span>${btn('Réessayer')}</div>`;
  return ''; // pas encore séparé : la séparation part toute seule (autoDet)
}
function pollIA() {
  clearTimeout(IA.timer);
  if (!W || !W.id || !K.on) return;
  if (!busy(iaState(W.ia)) && !busy(iaState(iaDet(W)))) return;
  const S = W;
  IA.timer = setTimeout(async () => {
    try { const ia = await LV.getIA(S.id); if (W !== S) return; S.ia = ia || S.ia; onIA(); } catch (e) {}
    if (W === S) pollIA();
  }, 4000);
}
function onIA() {
  const st = iaState(W.ia), was = W.iaSeen; W.iaSeen = st;
  const dst = iaState(iaDet(W)), dwas = W.detSeen; W.detSeen = dst;
  if (st === 'fini' && was === 'fini' && dst === 'fini' && busy(dwas)) {
    mixReset(); { const hp = detHeard(W, 'piano'), hg = detHeard(W, 'guitare'); toast(hp && hg ? 'Piano et guitare séparés : ils sont dans le mixeur.' : hp ? 'Piano séparé, dans le mixeur. Pas de guitare entendue dans ce chant.' : hg ? 'Guitare séparée, dans le mixeur. Pas de piano entendu dans ce chant.' : 'Ni piano ni guitare entendus dans ce chant.', 4500); }
    const b = $('#stabs [data-tab=mix]'); if (b) b.classList.add('new');
  }
  if (st === 'fini') setTimeout(() => autoDet(W), 0);
  if (st === 'fini' && was !== 'fini') {
    const n = iaLines(W).filter(l => l.t).length;
    if (!lyrLines().length) autoLyrics(W).then(r => { if (!r) toast(n ? 'Analyse IA terminée.' : 'Analyse IA terminée : pas de paroles trouvées (ni sur internet, ni par l\'IA).', 4000); });
    else toast('Analyse IA terminée : les pistes voix et musique sont prêtes.', 4000);
    W.stemBlob = {}; W.stemTried = false; W.detAuto = false; autoStems(W); W.iaFresh = true; { const b = $('#stabs [data-tab=mix]'), r = b.getBoundingClientRect(); b.classList.add('new'); if (r.width) celebrate(r.left + r.width / 2, r.top + r.height / 2, 26); }
  }
  renderIA();
}
function renderIA() {
  const box = $('#sia'); renderMix();
  if (W && !W.id && CLOUD) { box.innerHTML = '<h3>Analyse IA</h3><span class="mute sm">Enregistre le chant pour séparer les pistes et écrire les paroles.</span>'; box.hidden = false; $('#lyia').hidden = true; return; }
  if (!W || !W.id || !CLOUD) { box.hidden = true; box.innerHTML = ''; $('#lyia').hidden = true; return; }
  const st = iaState(W.ia), ia = W.ia || {}, can = canOwn() && K.on;
  let h = '';
  const lg0 = IALANGS.some(([v]) => v && v === ia.langue) ? ia.langue : ''; // relancer garde la langue de la dernière analyse (sinon le créole repartait en anglais)
  const run = (t, cls) => can && LV.modalReady ? `<div class="iarun">${langSel(lg0)}<button type="button" class="btn${cls || ''}" data-ia="run">${t}</button></div>` : '';
  if (st === 'fini') {
    const n = iaLines(W).filter(l => l.t).length;
    h = `<h3>Analyse IA</h3>
      <span class="mute sm">${n ? `${n} ligne${n > 1 ? 's' : ''} de paroles${ia.langue ? ' en ' + esc(IALNAME[ia.langue] || String(ia.langue)) : ''}` : 'Pas de paroles détectées'}${hasStems(W) ? '' : " · relance l'IA pour avoir la basse et la batterie séparées"}${iaGrid(W) ? '' : " · relance l'IA pour avoir les nouveaux accords"}</span>
      ${W.stemBusy ? '<span class="iahd"><span class="iaspin" aria-hidden="true"></span><span>Accords refaits sur les pistes séparées…</span></span>' : can && iaGrid(W) ? '<button type="button" class="btn" data-ia="grille">Reprendre la grille de l\'IA</button>' : can && hasStem(W, 'musique') ? '<button type="button" class="btn" data-ia="chords">Refaire la grille sans la voix</button>' : ''}
      ${detHTML(can)}
      ${busy(iaState(iaDet(W))) ? '' : run("Relancer l'IA")}`;
  } else if (st === 'en_attente' || st === 'en_cours') {
    const step = st === 'en_attente' ? 'Démarrage du serveur (jusqu\'à une minute)' : (IASTEP[ia.etape] || 'Analyse en cours');
    const at = st === 'en_attente' ? 0 : Math.max(0, Object.keys(IASTEP).indexOf(ia.etape)) + 1;
    h = `<div class="iahd"><span class="iaspin" aria-hidden="true"></span><h3>${esc(step)}…</h3></div><div class="iaprog" aria-hidden="true">${Object.keys(IASTEP).map((x, i) => `<i class="${i + 1 < at ? 'ok' : i + 1 === at ? 'on' : ''}"></i>`).join('')}</div><span class="mute sm">Tu peux continuer à travailler.</span>`;
  } else if (st === 'erreur' || st === 'bloque') {
    h = `<h3>Analyse IA</h3><span class="ier">${esc(st === 'bloque' ? "L'analyse est bloquée depuis plus de 15 minutes." : (ia.message || "L'analyse IA a échoué."))}</span>${run('Relancer')}`;
  } else {
    if (!can || !LV.modalReady) { box.hidden = true; box.innerHTML = ''; $('#lyia').hidden = true; return; }
    h = `<h3>Analyse IA</h3><span class="mute sm">Sépare la voix et les instruments (puis le piano et la guitare), et écrit les paroles. Environ une minute.</span>${run("Lancer l'IA", ' pri')}`;
  }
  box.innerHTML = h; box.hidden = false;
  $('#lyia').hidden = !(st === 'fini' && iaLines(W).length);
}
$('#sia').addEventListener('click', e => {
  const b = e.target.closest('[data-ia]'); if (!b || !W) return;
  if (b.dataset.ia === 'run') {
    const S = W, lg = $('#ialang') ? $('#ialang').value : '', again = !!iaState(S.ia);
    const lgTxt = lg ? `, paroles en ${IALNAME[lg] || lg}` : '', cost = 'environ un centime';
    b.disabled = true;
    askConfirm(`${again ? 'Relancer' : 'Lancer'} l'IA sur « ${S.title || 'ce chant'} »${lgTxt} ? Le serveur d'analyse (payant) travaille environ une minute, pour ${cost}, puis sépare le piano et la guitare s'ils ne le sont pas encore. ${again ? "Les paroles et la grille proposées par l'IA sont refaites ; tes corrections enregistrées ne changent pas." : ''}`.trim(), again ? 'Relancer' : 'Lancer', null, true)
      .then(y => { if (y && W === S) startIA(S, false, lg); else if (b.isConnected) b.disabled = false; });
  }
  else if (b.dataset.ia === 'grille') reanalyse('ia');
  else if (b.dataset.ia === 'chords') reanalyse(hasStems(W) ? 'pistes' : 'musique');
  else if (b.dataset.ia === 'det') {
    const S = W; b.disabled = true;
    askConfirm(`Réessayer de séparer le piano et la guitare de « ${S.title || 'ce chant'} » ? Le serveur d'analyse (payant) travaille environ une minute, pour environ un centime. Les pistes arrivent ensuite dans le mixeur.`, 'Réessayer', null, true)
      .then(y => { if (y && W === S && !travail()) startDet(S); else if (b.isConnected) b.disabled = false; });
  }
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
  if (!auto) pushUndo('l');
  W.lyrics = { lines }; LY.ptr = 0; LY.sel = -1; LY.tap = false; NOW.li = -2;
  if (canOwn()) W.dirty = true; // chant d'un autre : les paroles s'affichent sans rien à enregistrer
  renderHead(); renderGrid(); updateNow(true); TL.need = true; if (!$('#lyr').hidden) { if (LY.mode === 'text' && auto) LY.mode = 'read'; renderLyrPanel(); }
  return true;
}
$('#lyia').addEventListener('click', async () => {
  if (!W) return;
  if (lyrLines().some(l => l.t) && !(await askConfirm("Remplacer les paroles actuelles (et leur calage) par celles de l'IA ? Tu pourras annuler avec Ctrl+Z.", 'Remplacer'))) return;
  if (applyIALyrics(false)) toast("Paroles de l'IA reprises : vérifie le texte et le calage.", 3500);
});

/* ---------- paroles trouvées sur internet (LRCLIB : base libre de paroles synchronisées) ----------
   Les lignes arrivent avec leur temps ; s'il y a des paroles de l'IA, on mesure le décalage entre les deux versions
   (même ligne chantée des deux côtés) pour suivre l'audio du chant. */
const LRC = { busy: false, url: 'https://lrclib.net/api/', ovh: 'https://api.lyrics.ovh/v1/' };
const noAcc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// 2e source : lyrics.ovh (texte seul, sans calage ; accepte les demandes du site). Il lui faut l'artiste.
async function ovhGet(title, artist) {
  if (!title || !artist) return null;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(LRC.ovh + encodeURIComponent(artist) + '/' + encodeURIComponent(title), { cache: 'no-store', signal: ctl.signal }); clearTimeout(t);
    if (!r.ok) return null;
    const d = await r.json(), txt = String(d && d.lyrics || '').replace(/^Paroles de la chanson[^\n]*\n/i, '').trim();
    return txt.split(/\n/).filter(x => x.trim()).length >= 4 ? { trackName: title, artistName: artist, plainLyrics: txt, src: 'lyrics.ovh' } : null;
  } catch (e) { return null; }
}
const lrcClean = t => String(t || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[([][^)\]]*[)\]]/g, ' ').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
async function lrcGet(params) {
  const r = await fetch(LRC.url + 'search?' + new URLSearchParams(params), { cache: 'no-store' });
  if (!r.ok) throw new Error('lrclib ' + r.status);
  const d = await r.json(); return Array.isArray(d) ? d : [];
}
async function lrcSearch(title, artist) {
  const full = String(title || '').replace(/\.[a-z0-9]{2,4}$/i, '').trim(), short = lrcClean(title), seen = new Map();
  const tries = [];
  if (artist) tries.push({ track_name: short || full, artist_name: artist });
  tries.push({ q: ((short || full) + ' ' + (artist || '')).trim() });
  if (full && full !== short) tries.push({ q: full });
  // plus tenace : sans accents (Mèsi → Mesi), puis le titre seul
  const base = short || full;
  if (noAcc(base + (artist || '')) !== base + (artist || '')) tries.push({ q: noAcc((base + ' ' + (artist || '')).trim()) });
  if (artist) tries.push({ track_name: base }, { q: noAcc(base) });
  const add = x => { const k = x && (x.syncedLyrics || x.plainLyrics || '').replace(/\s+/g, ' ').trim(); if (k && !seen.has(k) && !x.instrumental) seen.set(k, x); }; // même texte = même version (compilations)
  for (const p of tries) {
    try { (await lrcGet(p)).forEach(x => add(Object.assign(x, { src: 'LRCLIB' }))); } catch (e) {}
    if (seen.size >= 3) break;
  }
  if (seen.size < 3) { const o = await ovhGet(base, artist) || (noAcc(base) !== base ? await ovhGet(noAcc(base), noAcc(artist)) : null); if (o) add(o); }
  const d = durOf();
  return Array.from(seen.values()).sort((a, b) => (!!b.syncedLyrics - !!a.syncedLyrics) || Math.abs((a.duration || 0) - d) - Math.abs((b.duration || 0) - d)).slice(0, 8);
}
function lrcParse(s) {
  const out = [];
  for (const ln of String(s || '').split(/\r?\n/)) {
    const m = [...ln.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]; if (!m.length) continue;
    const t = ln.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    for (const x of m) out.push({ s: +x[1] * 60 + +x[2], t });
  }
  return out.sort((a, b) => a.s - b.s);
}
const lrcWords = t => norm(t).split(/[^a-z0-9']+/).filter(w => w.length > 1);
// décalage (secondes) entre la version trouvée et notre audio, d'après les lignes que l'IA a entendues
function lrcOffset(P) {
  const ia = W.ia && Array.isArray(W.ia.paroles) ? W.ia.paroles.filter(p => p && typeof p.t === 'string' && isFinite(+p.s)).map(p => ({ s: +p.s, w: lrcWords(p.t) })) : [];
  if (ia.length < 3) return 0;
  const d = [];
  for (const p of P) {
    const a = new Set(lrcWords(p.t)); if (a.size < 3) continue;
    let best = 0, bs = null;
    for (const q of ia) {
      let k = 0; for (const w of q.w) if (a.has(w)) k++;
      const sc = k / Math.max(a.size, q.w.length);
      if (sc > best + 1e-9 || (Math.abs(sc - best) < 1e-9 && bs != null && Math.abs(q.s - p.s) < Math.abs(bs - p.s))) { best = sc; bs = q.s; }
    }
    if (best >= 0.6) d.push(bs - p.s);
  }
  if (d.length < 3) return 0;
  d.sort((x, y) => x - y); const med = d[d.length >> 1];
  return d.filter(x => Math.abs(x - med) < 1.5).length >= 3 && Math.abs(med) < 30 ? Math.round(med * 100) / 100 : 0;
}
function lrcLines(P, off) {
  const out = [], end = durOf() + 1; let gap = null;
  for (const p of P) {
    if (!p.t) { gap = p.s; continue; } // ligne vide de LRC : la voix s'arrête ici
    const s = p.s + off; if (s > end) break;
    if (gap != null && p.s - gap > 2.5 && out.length && out[out.length - 1].t) out.push({ t: '', b: null });
    gap = null;
    out.push({ t: p.t.slice(0, 160), b: nearestBeat(Math.max(0, s)), a: 1 });
    if (out.length >= 400) break;
  }
  return out;
}
const plainLines = s => String(s || '').split(/\r?\n/).map(t => t.replace(/\s+/g, ' ').trim()).reduce((o, t) => { if (t || (o.length && o[o.length - 1].t)) o.push({ t: t.slice(0, 160), b: null }); return o; }, []).slice(0, 400);
/* Texte d'internet posé sur le calage de l'IA : quand la version trouvée n'a pas la même durée (remix, live)
   ou n'est pas synchronisée. Chaque ligne entendue par l'IA reçoit le texte exact de 1 à 3 lignes consécutives
   qui lui ressemblent (lettres communes, ≥ 0,6 : mesuré sur « Mèsi bokou », 80 % des lignes reconnues, toutes justes) ;
   les autres gardent le texte de l'IA. */
const lrcNz = t => norm(t).split(/[^a-z0-9']+/).filter(Boolean).join(' ');
const lrcTri = s => { const m = new Map(), t = ` ${s} `; for (let i = 0; i + 3 <= t.length; i++) { const k = t.substr(i, 3); m.set(k, (m.get(k) || 0) + 1); } return m; };
const lrcDice = (A, B, na, nb) => { let x = 0; for (const [k, v] of A) { const w = B.get(k); if (w) x += Math.min(v, w); } return 2 * x / Math.max(1, na + nb); };
function lrcRatio(a, b) { // 2 × (plus longue sous-suite commune) / longueurs
  if (!a || !b) return 0;
  let prev = new Uint16Array(b.length + 1), cur = new Uint16Array(b.length + 1);
  for (let i = 0; i < a.length; i++) {
    const ca = a.charCodeAt(i); cur[0] = 0;
    for (let j = 0; j < b.length; j++) cur[j + 1] = ca === b.charCodeAt(j) ? prev[j] + 1 : Math.max(prev[j + 1], cur[j]);
    const x = prev; prev = cur; cur = x;
  }
  return 2 * prev[b.length] / (a.length + b.length);
}
function textOntoIA(ref) {
  const P = (W.ia && Array.isArray(W.ia.paroles) ? W.ia.paroles : []).filter(p => p && typeof p.t === 'string' && p.t.trim() && isFinite(+p.s));
  const R = ref.map(t => String(t || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!P.length || !R.length) return null;
  const win = [];
  for (let k = 1; k <= 3; k++) for (let i = 0; i + k <= R.length; i++) { const w = lrcNz(R.slice(i, i + k).join(' ')); win.push({ i, k, w, g: lrcTri(w) }); }
  const out = []; let prevE = null, hit = 0;
  for (const p of P) {
    const s = +p.s, e = isFinite(+p.e) ? Math.max(s, +p.e) : s, h = lrcNz(p.t), gh = lrcTri(h);
    let best = 0, bw = null;
    for (const [, f] of win.map(f => [lrcDice(gh, f.g, h.length, f.w.length), f]).sort((a, b) => b[0] - a[0]).slice(0, 8)) { const r = lrcRatio(h, f.w); if (r > best) { best = r; bw = f; } }
    if (prevE != null && s - prevE > 2.5 && out.length && out[out.length - 1].t) out.push({ t: '', b: null });
    if (best >= 0.6) {
      hit++;
      const parts = R.slice(bw.i, bw.i + bw.k), tot = parts.reduce((a, t) => a + t.length, 0) || 1; let acc = 0;
      for (const t of parts) {
        const b = nearestBeat(s + (e - s) * acc / tot), last = out[out.length - 1]; acc += t.length;
        if (last && last.t === t.slice(0, 160) && last.b != null && b - last.b <= 2 * W.bpb) continue; // même ligne entendue deux fois de suite
        out.push({ t: t.slice(0, 160), b, a: 1 });
      }
    } else out.push({ t: p.t.trim().replace(/\s+/g, ' ').slice(0, 160), b: nearestBeat(s), a: 1 });
    prevE = e;
    if (out.length >= 400) break;
  }
  return { lines: out, hit, n: P.length };
}
const lrcRef = it => (it.syncedLyrics ? lrcParse(it.syncedLyrics).map(p => p.t) : String(it.plainLyrics || '').split(/\r?\n/)).filter(t => t && t.trim());
// mode : 'sync' (lignes et temps d'internet), 'ia' (texte d'internet sur le calage de l'IA), 'plain' (texte seul)
function netMode(it) {
  const sameDur = it.duration && Math.abs(it.duration - durOf()) <= 3;
  return it.syncedLyrics && sameDur ? 'sync' : iaLines(W).length ? 'ia' : it.syncedLyrics ? 'sync' : 'plain';
}
function applyNetLyrics(it, auto, mode) {
  mode = mode || netMode(it);
  let lines, r = { mode };
  if (mode === 'ia') {
    const x = textOntoIA(lrcRef(it));
    if (!x || x.hit < Math.max(2, x.n * 0.3)) return auto ? null : applyNetLyrics(it, false, it.syncedLyrics ? 'sync' : 'plain'); // trop peu de lignes reconnues : autre chanson ?
    lines = x.lines; r.hit = x.hit; r.n = x.n;
  } else if (mode === 'sync') { const P = lrcParse(it.syncedLyrics); r.off = lrcOffset(P); lines = lrcLines(P, r.off); }
  else lines = plainLines(it.plainLyrics);
  if (!lines.some(l => l.t)) return null;
  if (!auto) pushUndo('l');
  W.lyrics = { lines }; LY.ptr = 0; LY.sel = -1; LY.tap = false; NOW.li = -2;
  if (auto ? canOwn() : canWrite()) W.dirty = true;
  renderHead(); renderGrid(); updateNow(true); TL.need = true; if (!$('#lyr').hidden) { if (LY.mode === 'text') LY.mode = mode === 'plain' ? 'fix' : 'read'; renderLyrPanel(); }
  r.lines = lines; return r;
}
const lrcDelta = it => { const x = (it.duration || 0) - durOf(); return !it.duration ? '' : Math.abs(x) <= 2 ? 'même durée' : `${x > 0 ? '+' : '−'}${fmt(Math.abs(x))}`; };
function pickLyrics(list) {
  return new Promise(res => {
    const s = $('#sheet');
    s.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="lrch"><h2 id="lrch">Paroles trouvées</h2>
      <p class="mute sm" style="margin-top:6px">Choisis la version qui correspond à ton audio : de préférence synchronisée et de même durée (${fmt(durOf())}). ${iaLines(W).length ? "Pour une autre version (remix, live), le texte est posé sur le calage de l'IA." : ''}</p>
      <ul class="lrcl">${list.map((x, i) => { const P = lrcParse(x.syncedLyrics), first = (P.find(p => p.t) || {}).t || String(x.plainLyrics || '').split(/\n/).find(t => t.trim()) || '';
        return `<li><button type="button" class="lrci" data-i="${i}"><span class="lrct"><b>${esc(x.trackName || '?')}</b><span>${esc(x.artistName || '')}${x.albumName ? ' · ' + esc(x.albumName) : ''} · ${esc(x.src || 'LRCLIB')}</span></span><span class="lrcm"><span class="sst ${x.syncedLyrics ? 'ok' : ''}">${x.syncedLyrics ? 'Synchronisées' : 'Texte seul'}</span>${x.duration ? `<span>${fmt(x.duration)} · ${esc(lrcDelta(x))}</span>` : ''}</span><span class="lrcp">${esc(first.slice(0, 90))}</span></button></li>`; }).join('')}</ul>
      <p class="mute sm" style="margin:10px 0 0">Sources : ${esc(Array.from(new Set(list.map(x => x.src || 'LRCLIB'))).join(', '))}.</p>
      <div class="acts"><button type="button" class="btn" data-x>Annuler</button></div></div>`;
    s.hidden = false; sheetResolve = res;
    s.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { sheetResolve = null; closeSheet(); res(list[+b.dataset.i]); }));
    s.querySelector('[data-x]').addEventListener('click', closeSheet);
  });
}
async function netLyrics() {
  if (!W || LRC.busy || travail()) return; const S = W;
  LRC.busy = true; showLoading('Recherche des paroles…');
  let list = null; try { list = await lrcSearch(S.title, S.artist); } catch (e) { list = null; } finally { LRC.busy = false; hideLoading(); }
  if (W !== S) return;
  if (!list) { toast('La recherche de paroles ne répond pas. Vérifie ta connexion, puis réessaie.', 4500); return; }
  if (!list.length) { toast(`Aucune parole trouvée pour « ${lrcClean(S.title) || S.title} »${S.artist ? ` de ${S.artist}` : ''}. Vérifie le titre et l'artiste dans « Infos du chant ».`, 6000); return; }
  const it = await pickLyrics(list); if (!it || W !== S) return;
  if (lyrLines().some(l => l.t) && !(await askConfirm("Remplacer les paroles actuelles (et leur calage) par celles d'internet ? Tu pourras annuler avec Ctrl+Z.", 'Remplacer'))) return;
  const r = applyNetLyrics(it, false); if (!r) { toast('Ces paroles sont vides.', 3000); return; }
  toast(r.mode === 'ia' ? `Texte d'internet posé sur le calage de l'IA : ${r.hit} ligne${r.hit > 1 ? 's' : ''} sur ${r.n} reconnue${r.hit > 1 ? 's' : ''}${r.hit < r.n ? ", les autres gardent le texte de l'IA" : ''}. Vérifie-les.`
    : r.mode === 'sync' ? `Paroles reprises d'internet${r.off ? `, décalées de ${r.off > 0 ? '+' : '−'}${Math.abs(r.off).toFixed(1).replace('.', ',')} s pour suivre ton audio` : ''}. Vérifie le calage.`
    : 'Texte repris d\'internet, sans calage : dans « Corriger », touche « Plus », puis « Placer les lignes sans repère ».', 7000);
}
document.addEventListener('click', e => { if (e.target.closest('[data-lynet]')) netLyrics(); else if (e.target.closest('#lylist [data-goto]')) { LY.mode = 'text'; renderLyrPanel(); } });
// après les paroles posées par l'IA : si internet a la même chanson (synchronisée, même durée à 3 s près), on la préfère
/* Paroles d'un chant qui n'en a pas : internet d'abord (paroles synchronisées de même durée, à 3 s près),
   sinon celles de l'IA, dont le texte est corrigé par internet si la plupart des lignes sont reconnues.
   atSave : premier enregistrement (l'IA n'a pas encore tourné) : seulement internet. */
async function autoLyrics(S, atSave) {
  if (!S || W !== S || lyrLines().length || S.lyrBusy) return null;
  S.lyrBusy = true;
  try {
    let list = []; if (S.title) { try { list = await lrcSearch(S.title, S.artist); } catch (e) {} }
    if (W !== S || lyrLines().length) return null;
    const d = durOf(), same = list.find(x => x.syncedLyrics && x.duration && Math.abs(x.duration - d) <= 3);
    if (same && applyNetLyrics(same, true, 'sync')) {
      toast(`Paroles trouvées sur internet et calées sur ton audio (« ${same.trackName} », ${same.artistName}).${atSave ? '' : " Celles de l'IA restent dans Paroles › Tout le texte."}`, 8000);
      return 'net';
    }
    if (atSave || !iaLines(S).length || !applyIALyrics(true)) return null;
    for (const it of list.slice(0, 3)) {
      const x = textOntoIA(lrcRef(it));
      if (!x || x.n < 5 || x.hit < 0.5 * x.n) continue;
      const r = applyNetLyrics(it, true, 'ia');
      if (r) { toast(`Paroles de l'IA corrigées avec le texte d'internet (« ${it.trackName} », ${it.artistName}) : ${r.hit} ligne${r.hit > 1 ? 's' : ''} sur ${r.n}.`, 8000); return 'ia+net'; }
    }
    const n = lyrLines().filter(l => l.t).length;
    toast(`Pas de paroles trouvées sur internet : ${n} ligne${n > 1 ? 's' : ''} écrite${n > 1 ? 's' : ''} par l'IA. Vérifie-les, puis enregistre.`, 6000);
    return 'ia';
  } finally { S.lyrBusy = false; }
}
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
  if (W && userDirty() && !(await askConfirm(`« ${W.title} » a des modifications non enregistrées. Les abandonner pour importer un nouveau chant ?`, 'Abandonner'))) return;
  IMPORTING = true; $('#isteps').hidden = false; $('#ibar').hidden = false; setStep(0, 0.02); msg('');
  try {
    const ab = await file.arrayBuffer();
    let buf;
    try { buf = await ac().decodeAudioData(ab.slice(0)); } catch (e) { throw { u: "Impossible de lire ce fichier. Essaie de le convertir en MP3." }; }
    const peaks = peaksOf(buf); setStep(0, 0.06);
    const mono = await toMono(buf);
    const res = await runAnalysis(mono.samples, mono.sr, p => setStep(p < 0.32 ? 1 : p < 0.8 ? 2 : 3, 0.06 + 0.94 * p));
    setStep(4, 1);
    MODE = 'edit'; document.body.dataset.mode = MODE; ED.on = null; // un chant importé s'ouvre en Modifier (sinon, après un chant ouvert en Travailler, pas de bouton Enregistrer)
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
const LF = { q: '', style: '', level: '', sort: 'new', stat: '' };
$('#llevel').innerHTML += LEVELS.map(l => `<option>${l}</option>`).join('');
$('#lstyle').innerHTML += STYLES.map(x => `<option>${x}</option>`).join('');
$('#lstyle').addEventListener('change', e => { LF.style = e.target.value; renderLib(); });
$('#lfil').addEventListener('click', () => { const o = $('#lmore').hidden; $('#lmore').hidden = !o; $('#lfil').setAttribute('aria-expanded', String(o)); });
const STATS = [['', 'Tous', () => true], ['todo', 'À vérifier', s => !s.ok], ['ok', 'Vérifiés', s => s.ok], ['me', 'Mes chants', s => s.uid === K.uid]];
$('#lstat').addEventListener('change', e => { LF.stat = e.target.value; renderLib(); });
$('#lq').addEventListener('input', e => { LF.q = e.target.value; renderLib(); });
$('#llevel').addEventListener('change', e => { LF.level = e.target.value; renderLib(); });
$('#lsort').addEventListener('change', e => { LF.sort = e.target.value; renderLib(); });
$('#lgrid').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) openAsk(c.dataset.uid, c.dataset.id); });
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
  const okN = LIB.filter(s => s.ok).length;
  $('#lstats').innerHTML = LIB.length ? `<div class="prog"><i aria-hidden="true"><b style="width:${Math.round(okN / LIB.length * 100)}%"></b></i><span>${okN} sur ${LIB.length} vérifié${okN > 1 ? 's' : ''}</span></div>` : '';
  setOpts($('#lstat'), optsHTML(STATS.map(([k, l, f]) => [k, `${l} (${LIB.filter(f).length})`])), LF.stat);
  $('.filters').hidden = !LIBREADY; $('.lstatw').hidden = !LIBREADY || !LIB.length; $('#lstats').hidden = !LIBREADY; $('.lib-hd').hidden = !LIBREADY && LIBERR === 'login';
  if (!LIBREADY) $('#lmore').hidden = true;
  if (!LIBREADY) {
    if (LIBERR === 'login') { if (!grid.querySelector('#fauth')) grid.innerHTML = authHTML(); return; }
    grid.innerHTML = LIBERR === 'nocfg'
      ? `<div class="empty"><h2>LéviLab n'est pas encore relié à sa base</h2><p>Il manque l'adresse Supabase et la clé publique dans <b>config.js</b>. En attendant, tu peux importer un audio et le travailler, sans l'enregistrer.</p><a class="btn pri" href="#importer">Importer un audio</a></div>`
      : LIBERR === 'notmember'
      ? `<div class="empty"><h2>Compte en attente</h2><p>Tu es connecté avec <b>${esc(K.email)}</b>, mais cette adresse n'est pas encore dans la liste des membres de LéviLab. Demande à l'administrateur de l'ajouter, puis touche « Réessayer ».</p><div class="acts" style="justify-content:center"><button type="button" class="btn pri" data-lib="reload">Réessayer</button><button type="button" class="btn" data-lib="logout">Changer de compte</button></div></div>`
      : LIBERR === 'nodb'
      ? `<div class="empty"><h2>Bibliothèque injoignable</h2><p>La bibliothèque n'a pas répondu. Vérifie ta connexion, puis réessaie. Tu peux quand même importer un audio et le travailler.</p><div class="acts" style="justify-content:center"><button type="button" class="btn pri" data-lib="retry">Réessayer</button><a class="btn" href="#importer">Importer un audio</a></div></div>`
      : LIBERR === 'slow'
      ? `<div class="empty"><h2>Chargement de la bibliothèque…</h2><p>La bibliothèque met du temps à répondre. Vérifie ta connexion.</p></div>`
      : `<div class="songs skel" role="status"><span class="vh">Chargement de la bibliothèque…</span>${[0, 1, 2, 3, 4].map(i => `<div class="song" aria-hidden="true" style="--i:${i}"><span class="skey"></span><span class="skt"><i></i><i></i></span><span class="sks"></span></div>`).join('')}</div>`;
    return;
  }
  const q = norm(LF.q);
  let list = LIB.filter(s => (!q || norm(s.title + ' ' + s.artist).includes(q)) && (!LF.style || s.style === LF.style) && (!LF.level || s.level === LF.level) && STATS.find(x => x[0] === LF.stat)[2](s));
  list.sort(LF.sort === 'title' ? (a, b) => a.title.localeCompare(b.title, 'fr') : LF.sort === 'bpm' ? (a, b) => a.bpm - b.bpm : (a, b) => b.created - a.created);
  if (!LIB.length) { grid.innerHTML = `<div class="empty"><h2>La bibliothèque est vide</h2><p>Importe le premier chant : il sera analysé, tu corriges la grille, puis il rejoint la base de toute l'équipe.</p><a class="btn pri" href="#importer">Importer le premier chant</a></div>`; return; }
  if (!list.length) { grid.innerHTML = `<div class="empty"><h2>Aucun chant trouvé</h2><p>Essaie un autre mot ou enlève un filtre.</p></div>`; return; }
  const firstLib = !renderLib.seen && list.length; if (firstLib) { renderLib.seen = true; setTimeout(() => { const x = $('#lgrid .songs.first'); if (x) x.classList.remove('first'); }, 1400); } // sinon l'entrée en cascade rejouait à chaque retour sur la page
  grid.innerHTML = `<div class="songs${firstLib ? ' first' : ''}">` + list.map((s, si) => {
    const kl = nm(s.key.pc, s.key.mode === 'min' ? s.key.pc + 3 : s.key.pc), run = s.etat === 'en_cours' || s.etat === 'en_attente';
    return `<button type="button" style="--i:${Math.min(si, 12)}" class="song" data-id="${esc(s.id)}" data-uid="${esc(s.uid)}"><span class="skey" aria-label="${esc(kl)} ${s.key.mode === 'min' ? 'mineur' : 'majeur'}, ${Math.round(s.bpm)} BPM"><b>${esc(kl)}${s.key.mode === 'min' ? 'm' : ''}</b><span>${Math.round(s.bpm)}</span></span><span><h3>${esc(s.title)}</h3><span class="sub" style="display:block">${s.artist ? esc(s.artist) + ' · ' : ''}${fmt(s.dur)} · <span data-who="${esc(s.uid)}"></span></span></span><span class="sst ${s.ok ? 'ok' : run ? 'run' : ''}">${s.ok ? 'Vérifié' : run ? 'IA…' : 'À vérifier'}</span></button>`;
  }).join('') + '</div>';
  fillNames();
}
function fillNames() {
  const put = () => $$('#lgrid [data-who]').forEach(el => { el.textContent = whoName(el.dataset.who); });
  put();
  if (!K.on) return;
  const miss = Array.from(new Set(LIB.map(s => s.uid))).filter(id => !(id in PROF));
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
/* Garde-fou en deux temps : le premier toucher change le bouton en « Confirmer… », le second agit.
   Un second toucher trop rapide (double-clic) est ignoré ; sans réponse en 5 s, le bouton revient. */
function twoStepReset(b) { clearTimeout(b._t); if (b.dataset.c === '1') { b.dataset.c = ''; b.textContent = b.dataset.t0; b.classList.remove('red', 'confirm'); } }
function twoStep(b, label, act, danger) {
  if (b.disabled) return;
  if (b.dataset.c !== '1') {
    b.dataset.c = '1'; b.dataset.t0 = b.textContent; b.textContent = label; b.classList.add(danger ? 'red' : 'confirm'); b._at = performance.now();
    clearTimeout(b._t); b._t = setTimeout(() => twoStepReset(b), 5000); return;
  }
  if (performance.now() - b._at < 600) return;
  twoStepReset(b); b.disabled = true;
  Promise.resolve().then(act).finally(() => { if (b.isConnected) b.disabled = false; });
}
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
function openAccount() {
  if (!K.uid) return;
  const s = $('#sheet');
  s.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="ach"><h2 id="ach">Mon compte</h2>
    <p class="mute sm" style="margin-top:6px">${esc(K.email)} · ${K.owner ? 'administrateur' : K.on ? 'membre' : 'pas encore membre'}</p>
    <form id="fname"><label class="lab" for="anm">Nom affiché</label><div class="acts" style="margin:0;flex-wrap:nowrap"><input type="text" id="anm" maxlength="40" value="${esc(K.nom)}" style="flex:1" autocomplete="given-name"><button class="btn" id="anmb" disabled>Changer</button></div></form>
    ${K.owner ? `<h3 style="margin-top:22px">Membres</h3><p class="mute sm" style="margin:6px 0 10px">Seules ces adresses peuvent voir et remplir la bibliothèque. Ajoute l'adresse avant que la personne crée son compte.</p>
      <ul class="mlist" id="mlist"><li class="mute sm">Chargement…</li></ul>
      <form id="fmem"><label class="lab" for="amem">Ajouter un membre</label><div class="acts" style="margin:0;flex-wrap:nowrap"><input type="email" id="amem" placeholder="adresse e-mail" autocomplete="off" style="flex:1"><button class="btn pri" id="amemb" disabled>Ajouter</button></div></form>` : ''}
    <p class="sm" id="aer" role="alert" style="margin:10px 0 0;color:var(--d1)"></p>
    <div class="acts"><button type="button" class="btn" data-out style="margin-right:auto">Se déconnecter</button>${K.on ? '<button type="button" class="btn" data-score>Fiabilité</button>' : ''}<button type="button" class="btn pri" data-x>Fermer</button></div></div>`;
  s.hidden = false;
  const say = (m, ok) => { const p = $('#aer'); p.style.color = ok ? 'var(--ok)' : 'var(--bad)'; p.textContent = m; };
  s.querySelector('[data-x]').addEventListener('click', closeSheet);
  if (s.querySelector('[data-score]')) s.querySelector('[data-score]').addEventListener('click', () => { closeSheet(); openScore(); });
  const out = s.querySelector('[data-out]');
  out.addEventListener('click', () => twoStep(out, 'Confirmer la déconnexion', async () => { closeSheet(); await LV.signOut(); toast('Tu es déconnecté.', 2500); }, true));
  // nom : le bouton ne s'allume que si le nom a vraiment changé, puis demande confirmation
  const nb = $('#anmb'), nIn = $('#anm');
  const nSync = () => { twoStepReset(nb); const v = nIn.value.trim(); nb.disabled = !v || v === (K.nom || '').trim(); };
  nIn.addEventListener('input', nSync);
  $('#fname').addEventListener('submit', e => {
    e.preventDefault(); const v = nIn.value.trim(); if (!v || v === (K.nom || '').trim()) return;
    twoStep(nb, `Confirmer « ${v.length > 14 ? v.slice(0, 13) + '…' : v} »`, async () => {
      try { await LV.setName(v); say('Nom changé.', true); Object.keys(PROF).forEach(k => delete PROF[k]); fillNames(); nb.disabled = true; } catch (x) { say(x && x.u ? x.u : "Le nom n'a pas pu être changé."); }
    });
  });
  // pas de focus sur un champ : sur téléphone, ça ouvrait le clavier à chaque ouverture
  if (!K.owner) { s.querySelector('[data-x]').focus({ preventScroll: true }); return; }
  const loadM = async () => {
    try {
      const ms = await LV.listMembers(), me = String(K.email || '').toLowerCase();
      $('#mlist').innerHTML = ms.map(m => `<li><span>${esc(m.email)}${m.role === 'admin' ? ' <b class="sm">admin</b>' : ''}</span>${m.email.toLowerCase() === me ? '<span class="mute sm">toi</span>' : `<button type="button" class="btn sm" data-rm="${esc(m.email)}">Retirer</button>`}</li>`).join('') || '<li class="mute sm">Aucun membre.</li>';
    } catch (x) { $('#mlist').innerHTML = `<li class="mute sm">${esc(x && x.u ? x.u : 'Liste illisible.')}</li>`; }
  };
  loadM();
  $('#mlist').addEventListener('click', async e => {
    const b = e.target.closest('#mlist button[data-rm]'); if (!b) return; // pas <html data-rm> (réglage des animations) !
    twoStep(b, 'Confirmer le retrait', async () => {
      try { await LV.removeMember(b.dataset.rm); say(b.dataset.rm + ' ne fait plus partie des membres.', true); loadM(); } catch (x) { say(x && x.u ? x.u : 'Le retrait a échoué.'); }
    }, true);
  });
  // membre : adresse valide obligatoire, puis confirmation
  const mb = $('#amemb'), mIn = $('#amem');
  mIn.addEventListener('input', () => { twoStepReset(mb); mb.disabled = !emailOk(mIn.value.trim()); });
  $('#fmem').addEventListener('submit', e => {
    e.preventDefault(); const v = mIn.value.trim(); if (!emailOk(v)) { say("Cette adresse e-mail n'est pas valide."); return; }
    twoStep(mb, "Confirmer l'ajout", async () => {
      try { await LV.addMember(v); mIn.value = ''; mb.disabled = true; say(v + ' peut maintenant créer son compte et utiliser LéviLab.', true); loadM(); } catch (x) { say(x && x.u ? x.u : "L'ajout a échoué."); }
    });
  });
  s.querySelector('[data-x]').focus({ preventScroll: true }); // pas de clavier qui s'ouvre tout seul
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
    const mix = [], mixP = [], pis = [], mixG = [], gri = []; let fail = 0;
    try {
      for (let i = 0; i < ids.length; i++) {
        if (!alive()) return;
        msg(`Chant ${i + 1} sur ${ids.length} : ${ids[i].title}…`);
        try {
          const S = await load(ids[i].id), ref = gridOf(S), o = await LV.download(S.audioPath), m = await monoOf(o);
          const a = LVScore.compare(ref, gridOf(await runAnalysis(m.samples, m.sr, () => {})));
          mix.push(a);
          const ig = iaGrid(S); if (ig) { gri.push(LVScore.compare(ref, gridOf(ig))); mixG.push(a); }
          if (hasStems(S)) { const b = LVScore.compare(ref, gridOf(await detectStems(o, t => LV.download(S.ia.pistes[t]), () => {}))); pis.push(b); mixP.push(a); }
        } catch (e) { fail++; }
      }
      if (!alive()) return;
      if (!mix.length) { msg("Aucun audio n'a pu être rejoué."); return; }
      const cols = [{ name: 'Mélange', t: LVScore.total(mix) }];
      // comparaison juste : les mêmes chants dans les deux colonnes
      if (pis.length) { if (mixP.length !== mix.length) cols.push({ name: 'Mélange (mêmes chants)', t: LVScore.total(mixP) }); cols.push({ name: 'Pistes séparées', t: LVScore.total(pis) }); }
      if (gri.length) { if (mixG.length !== mix.length) cols.push({ name: 'Mélange (chants avec IA)', t: LVScore.total(mixG) }); cols.push({ name: "Grille de l'IA", t: LVScore.total(gri) }); }
      $('#scout').innerHTML = scoreTable(cols);
      msg((fail ? `${fail} chant${fail > 1 ? 's' : ''} en échec. ` : '') + (pis.length ? '' : "Aucun chant vérifié n'a encore les pistes séparées : relance l'IA sur ces chants pour comparer."));
    } finally { SCORING = false; if (alive() && $('#scgo')) $('#scgo').disabled = false; }
  });
}
// quelqu'un enregistre le chant que j'ai sous les yeux : on prévient une fois par version
function onRemote(p) {
  const n = p && p.new; if (!n || !W || n.id !== W.id || !K.partage || !n.version || !W.ver) return;
  if (n.version <= W.ver || n.maj_par === K.uid || n.version <= (W.remote || 0)) return;
  W.remote = n.version;
  const S = W, show = () => { if (W === S) toast(`${whoName(n.maj_par) === 'un membre' ? 'Un membre' : whoName(n.maj_par)} vient d'enregistrer ce chant. ${W.dirty ? 'Tes corrections sont gardées à l’écran ; on te demandera avant de remplacer.' : 'Rouvre-le depuis la liste pour voir sa version.'}`, 7000); };
  if (n.maj_par in PROF || !n.maj_par) show(); else needNames([n.maj_par], show);
}
function initCaps() {
  if (!CLOUD) { LIBERR = 'nocfg'; LIBREADY = false; renderLib(); renderWho(); return; }
  LV.onAuth(st => {
    const was = K.uid;
    K.uid = st.uid; K.email = st.email || ''; K.role = st.role; K.owner = st.role === 'admin'; K.partage = !!st.partage; K.nom = st.nom || ''; K.on = !!(st.uid && st.role);
    if (K.unwatch) { K.unwatch(); K.unwatch = null; }
    if (was !== K.uid) { LIB = []; LIBREADY = false; Object.keys(PROF).forEach(k => delete PROF[k]); }
    if (!K.uid) { LIBREADY = false; LIBERR = 'login'; renderLib(); }
    else if (!K.on) { LIBREADY = false; LIBERR = 'notmember'; renderLib(); }
    else { if (!LIBREADY) { LIBERR = ''; renderLib(); } fetchLib(); K.unwatch = LV.watch(p => { fetchLib(true); onRemote(p); }); }
    renderWho();
    if (W) { renderHead(); renderIA(); }
  });
}

/* ---------- navigation ---------- */
const VIEWS = ['bibliotheque', 'importer', 'studio', 'academy'];
function route() {
  let v = location.hash.slice(1); if (!VIEWS.includes(v)) v = 'bibliotheque';
  const was = VIEWS.find(x => !$('#v-' + x).hidden);
  VIEWS.forEach(x => { $('#v-' + x).hidden = x !== v; });
  if (was && was !== v) {
    const kf = v === 'studio' && isPhone() ? [{ transform: 'translateX(48px)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }];
    // sur téléphone, « Reprendre » est fixé en bas de l'écran : s'il glissait avec la page, il se plaçait le temps du glissement
    // par rapport à la page (sous la liste) puis sautait en place ; la page glisse donc sans lui, et il a sa propre entrée
    if (v === 'bibliotheque' && isPhone()) $$('#v-bibliotheque .wrap > :not(#resume)').forEach(el => anim(el, kf, 220));
    else anim($('#v-' + v), kf, 220);
  }
  $$('.nav a, .tabbar a').forEach(a => { const on = a.dataset.v === v; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v !== 'studio' && !audio.paused) audio.pause();
  if (was === 'studio' && v !== 'studio') { clearTimeout(toast.t); $('#toast').classList.remove('on'); } // le message du chant ne reste pas sur la bibliothèque
  setMore(false); setMenu(false); syncSong(); window.scrollTo(0, 0);
  if (v === 'bibliotheque') {
    const r = $('#resume'), show = !!W;
    r.hidden = !show;
    if (show && was === 'studio' && isPhone()) anim(r, [{ transform: 'translateY(28px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], 460, SPRING);
  }
  if (v === 'studio') renderStudio();
}
// sur téléphone, un chant ouvert occupe tout l'écran
function syncSong() { document.body.dataset.song = W && !$('#v-studio').hidden ? '1' : '0'; }
addEventListener('hashchange', route);
syncControls(); placeInst(); setPlayIcon(); renderLib(); route();
requestAnimationFrame(frame);
initCaps();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { TL.need = true; });
})();
