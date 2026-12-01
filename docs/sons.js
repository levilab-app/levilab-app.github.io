// LéviLab : sons fabriqués dans le navigateur (métronome et instruments). Aucun fichier à télécharger.
(function (root) {
  'use strict';
  let ctx = null, met = null, inst = null, noise = null;
  const CL = {}, live = new Set();
  function init(c) {
    if (ctx === c) return;
    ctx = c;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 8; lim.attack.value = 0.002; lim.release.value = 0.12;
    lim.connect(c.destination);
    met = c.createGain(); met.gain.value = 0.8; met.connect(c.destination); // le métronome ne passe pas par le compresseur : il reste net
    inst = c.createGain(); inst.gain.value = 0.9; inst.connect(lim);
    noise = new Float32Array(c.sampleRate); let s = 12345; for (let i = 0; i < noise.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; noise[i] = s / 0x3fffffff - 1; }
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
  // annule tout ce qui est programmé et pas encore entendu
  function cancel() { if (!ctx) return; const now = ctx.currentTime; live.forEach(n => { if (n.lvAt > now + 0.005) { try { n.stop(); n.disconnect(); } catch (e) {} live.delete(n); } }); }
  root.LVSon = { init, click, cancel, metVol(v) { if (met) met.gain.value = v * v * 1.6; } };
})(typeof self !== 'undefined' ? self : globalThis);
