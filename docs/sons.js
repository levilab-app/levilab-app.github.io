// LéviLab : sons fabriqués dans le navigateur (métronome et instruments). Aucun fichier à télécharger.
(function (root) {
  'use strict';
  let ctx = null, met = null, inst = null, noise = null;
  const CL = {}, live = new Set(), SR = 24000, NB = new Map();
  const BUS = { piano: { v: 0.8, p: -0.12, w: 0.22 }, guitare: { v: 0.8, p: 0.22, w: 0.16 }, basse: { v: 0.8, p: 0, w: 0.02 } };
  function init(c) {
    if (ctx === c) return;
    ctx = c;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 8; lim.attack.value = 0.002; lim.release.value = 0.12;
    lim.connect(c.destination);
    met = c.createGain(); met.gain.value = 0.8; met.connect(c.destination); // le métronome ne passe pas par le compresseur : il reste net
    inst = c.createGain(); inst.gain.value = 0.8; inst.connect(lim);
    // un peu d'air : petite pièce calculée une fois, dosée par instrument
    const n = Math.floor(c.sampleRate * 1.1), ir = c.createBuffer(2, n, c.sampleRate); let z = 777;
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { z = (Math.imul(z, 1103515245) + 12345 + ch) & 0x7fffffff; const x = z / 0x3fffffff - 1; y += (x - y) * (0.55 - 0.4 * i / n); d[i] = i < 300 ? 0 : y * Math.exp(-i / (c.sampleRate * 0.22)) * 0.12; } }
    const rv = c.createConvolver(); rv.buffer = ir; const rg = c.createGain(); rg.gain.value = 1; rv.connect(rg); rg.connect(inst);
    Object.keys(BUS).forEach(k => {
      const g = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), w = c.createGain(); g.gain.value = BUS[k].v;
      if (pan.pan) pan.pan.value = BUS[k].p; w.gain.value = BUS[k].w; g.connect(pan); pan.connect(inst); g.connect(w); w.connect(rv); BUS[k].g = g;
    });
    NB.clear();
    noise = new Float32Array(c.sampleRate); let s = 12345; for (let i = 0; i < noise.length; i++) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; noise[i] = s / 0x3fffffff - 1; }
    Object.keys(CL).forEach(k => delete CL[k]);
  }
  function buf(sec, fn) { const n = Math.ceil(sec * ctx.sampleRate), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = fn(i / ctx.sampleRate, i); return b; }
  const sin = (f, t) => Math.sin(2 * Math.PI * f * t), dec = (t, k) => Math.exp(-t / k), att = t => Math.min(1, t / 0.0008);
  // force : 2 = premier temps accentué, 1 = temps, 0 = subdivision
  const KINDS = {
    clic: a => { const f = a === 2 ? 2300 : a === 1 ? 1550 : 1150; return buf(0.07, t => att(t) * (0.8 * sin(f, t) + 0.25 * sin(f * 2.01, t)) * dec(t, 0.012)); },
    bois: a => { const f = a === 2 ? 1180 : a === 1 ? 830 : 640; return buf(0.12, (t, i) => att(t) * (0.75 * sin(f, t) * dec(t, 0.022) + 0.45 * sin(f * 2.42, t) * dec(t, 0.009) + 0.35 * noise[i] * dec(t, 0.0025))); },
    charley: a => { const k = a === 2 ? 0.085 : a === 1 ? 0.032 : 0.018; let y = 0, y2 = 0; return buf(a === 2 ? 0.4 : 0.16, (t, i) => { const x = noise[i % noise.length], h = x - y; y = x; const z = h - y2; y2 = h; return att(t) * 0.42 * (z + 0.25 * (sin(8350, t) > 0 ? 1 : -1)) * dec(t, k); }); },
    cloche: a => { const f = a === 2 ? 1 : a === 1 ? 0.8 : 0.67; return buf(0.3, t => att(t) * 0.42 * (Math.tanh(2 * sin(845 * f, t)) + Math.tanh(2 * sin(562 * f, t))) * (0.7 * dec(t, 0.03) + 0.3 * dec(t, 0.09))); },
  };
  function keep(n, t) { live.add(n); n.lvAt = t; n.onended = () => live.delete(n); }
  function click(t, kind, a) {
    if (!ctx) return;
    const key = kind + a, b = CL[key] || (CL[key] = (KINDS[kind] || KINDS.clic)(a)), s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = b; g.gain.value = a === 2 ? 1 : a === 1 ? 0.72 : 0.38; s.connect(g); g.connect(met); s.start(t); keep(s, t);
  }
  /* ---------- instruments : chaque note est calculée une fois, puis gardée ---------- */
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // piano : partiels légèrement inharmoniques, deux cordes à peine désaccordées, deux vitesses d'extinction, choc du marteau
  function piano(m) {
    const f = hz(m), sec = m < 48 ? 4 : m < 66 ? 3.2 : 2.4, n = Math.floor(sec * SR), d = new Float32Array(n), B = 0.00032 * Math.pow(f / 262, 1.35), T = 5.2 * Math.pow(262 / f, 0.55);
    for (let p = 1; p <= 18; p++) {
      const fp = p * f * Math.sqrt(1 + B * p * p); if (fp > SR * 0.46) break;
      const a = Math.abs(Math.sin(Math.PI * p / 7.7)) * Math.pow(p, -0.95) * Math.exp(-fp / 5200), tp = T / (1 + 0.36 * (p - 1) + 0.02 * p * p), det = 1 + (0.00024 + 0.0000006 * f);
      for (let q = 0; q < 2; q++) {
        const w = 2 * Math.PI * fp * (q ? det : 1) / SR, c2 = 2 * Math.cos(w), ph = p * 1.7 + q; let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w);
        const kf = Math.exp(-6.9 / (tp * 0.34 * SR)), ks = Math.exp(-6.9 / (tp * 1.15 * SR)); let ef = a * 0.32, es = a * 0.26;
        for (let i = 0; i < n; i++) { const y = c2 * y1 - y2; y2 = y1; y1 = y; d[i] += y * (ef + es); ef *= kf; es *= ks; }
      }
    }
    let y = 0, z = m * 7919 + 1; const kn = Math.exp(-1 / (0.006 * SR));
    for (let i = 0, e = 0.22; i < SR * 0.05; i++) { z = (Math.imul(z, 1103515245) + 12345) & 0x7fffffff; y += ((z / 0x3fffffff - 1) - y) * 0.16; d[i] += y * e; e *= kn; }
    const at = Math.floor(0.0016 * SR); for (let i = 0; i < at; i++) d[i] *= i / at;
    return fin(d, n);
  }
  // même volume ressenti pour toutes les notes (énergie des 350 premières ms), pointes adoucies
  function fin(d, n) {
    const k0 = Math.floor(0.35 * SR), fo = Math.floor(0.06 * SR); let e = 0; for (let i = 0; i < k0; i++) e += d[i] * d[i];
    const k = e ? 0.2 / Math.sqrt(e / k0) : 1;
    for (let i = 0; i < n; i++) { const v = d[i] * k; d[i] = (Math.abs(v) > 0.5 ? Math.sign(v) * (0.5 + 0.45 * Math.tanh((Math.abs(v) - 0.5) / 0.45)) : v) * (i > n - fo ? (n - i) / fo : 1); }
    return d;
  }
  // cordes pincées (Karplus-Strong) : attaque filtrée, point de pincement, accord fin, résonance de caisse
  function corde(m, o) {
    const f = hz(m), n = Math.floor(o.sec * SR), d = new Float32Array(n), per = SR / f, S = o.S, L = Math.max(2, Math.floor(per - S - 0.2)), fr = per - S - L, ap = (1 - fr) / (1 + fr), g = Math.pow(10, -3 / (f * o.t60(f)));
    const dl = new Float32Array(L); let z = m * 104729 + 17, lp = 0;
    for (let i = 0; i < L; i++) { z = (Math.imul(z, 1103515245) + 12345) & 0x7fffffff; lp += ((z / 0x3fffffff - 1) - lp) * o.br; dl[i] = lp; }
    const ex = dl.slice(), pk = Math.max(1, Math.round(L * o.pick)); for (let i = 0; i < L; i++) dl[i] = ex[i] - 0.85 * ex[(i - pk + L) % L];
    let x1 = 0, ai = 0, ao = 0, p = 0; let mean = 0; for (let i = 0; i < L; i++) mean += dl[i]; mean /= L; for (let i = 0; i < L; i++) dl[i] -= mean;
    for (let i = 0; i < n; i++) {
      const x = dl[p]; d[i] = x;
      const l = g * ((1 - S) * x + S * x1); x1 = x;
      const a = ap * l + ai - ap * ao; ai = l; ao = a; dl[p] = a; if (++p >= L) p = 0;
    }
    (o.body || []).forEach(([bf, bq, ba]) => { const w = 2 * Math.PI * bf / SR, r = 1 - w / (2 * bq), c1 = 2 * r * Math.cos(w); let a1 = 0, a2 = 0; for (let i = 0; i < n; i++) { const v = d[i] * (1 - r) + c1 * a1 - r * r * a2; a2 = a1; a1 = v; d[i] += v * ba; } });
    if (o.sub) { const w = 2 * Math.PI * f / SR; for (let i = 0; i < n; i++) d[i] = Math.tanh(1.5 * d[i]) + o.sub * Math.sin(w * i) * Math.exp(-i / (SR * 0.9)) * Math.min(1, i / 200); }
    return fin(d, n);
  }
  const GUI = { sec: 2.8, S: 0.3, br: 0.62, pick: 0.17, t60: f => 5.5 * Math.pow(196 / f, 0.35), body: [[104, 9, 1.6], [208, 8, 0.9], [410, 6, 0.35]] };
  const BAS = { sec: 2.6, S: 0.5, br: 0.2, pick: 0.24, t60: () => 3.2, sub: 0.5 };
  function note(inst_, m) {
    const k = inst_ + m; let b = NB.get(k); if (b) return b;
    const d = inst_ === 'piano' ? piano(m) : corde(m, inst_ === 'basse' ? BAS : GUI);
    b = ctx.createBuffer(1, d.length, SR); b.copyToChannel ? b.copyToChannel(d, 0) : b.getChannelData(0).set(d); NB.set(k, b); return b;
  }
  // joue une note : instrument, hauteur MIDI, instant, durée, force 0-1, désaccord en centièmes ; muet = étouffé
  function play(inst_, m, t, dur, vel, cents, mute) {
    if (!ctx || !BUS[inst_]) return;
    const s = ctx.createBufferSource(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    s.buffer = note(inst_, m); s.playbackRate.value = Math.pow(2, (cents || 0) / 1200);
    lp.type = 'lowpass'; lp.frequency.value = mute ? 900 : Math.min(11000, (inst_ === 'basse' ? 500 : 1600) + vel * (inst_ === 'basse' ? 2200 : 9000)); lp.Q.value = 0.3;
    const pk = vel * ({ piano: 0.55, guitare: 0.5, basse: 0.9 })[inst_], rel = mute ? 0.05 : inst_ === 'piano' ? 0.28 : 0.16, d = mute ? 0.07 : Math.max(0.12, dur);
    g.gain.setValueAtTime(pk, t); g.gain.setValueAtTime(pk, t + d); g.gain.setTargetAtTime(0, t + d, rel / 3);
    s.connect(lp); lp.connect(g); g.connect(BUS[inst_].g); s.start(t); s.stop(t + d + rel * 2.2); s.lvG = g; keep(s, t);
  }
  // coupe doucement les notes qui sonnent (pause, saut) et oublie celles à venir
  function hush() { if (!ctx) return; const now = ctx.currentTime; cancel(); live.forEach(n => { if (n.lvG) { n.lvG.gain.cancelScheduledValues(now); n.lvG.gain.setTargetAtTime(0, now, 0.04); try { n.stop(now + 0.25); } catch (e) {} } }); }
  // annule tout ce qui est programmé et pas encore entendu
  function cancel() { if (!ctx) return; const now = ctx.currentTime; live.forEach(n => { if (n.lvAt > now + 0.005) { try { n.stop(); n.disconnect(); } catch (e) {} live.delete(n); } }); }
  root.LVSon = { init, click, cancel, hush, play, warm(i, m) { if (ctx && !NB.has(i + m)) { note(i, m); return true; } return false; }, vol(i, v) { if (BUS[i]) { BUS[i].v = v * v * 1.5; if (BUS[i].g) BUS[i].g.gain.value = BUS[i].v; } }, metVol(v) { if (met) met.gain.value = v * v * 1.6; } };
})(typeof self !== 'undefined' ? self : globalThis);
