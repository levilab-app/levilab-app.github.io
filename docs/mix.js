// LéviLab : mixeur des pistes séparées. Un seul lecteur Web Audio lit toutes les pistes au même échantillon près :
// elles ne peuvent pas se décaler. Vitesse sans changer la hauteur, transposition, boucle exacte.
(function (root) {
  'use strict';
  const SRC = 32000; // fréquence gardée en mémoire : 64 Ko par seconde et par piste
  const CODE = `
const SRC = ${SRC}, WIN = 2048, HOP = 1024, D = 384, TPL = 512, ST = 4, CS = 2;
const win = new Float32Array(WIN); for (let i = 0; i < WIN; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN);
class LvMix extends AudioWorkletProcessor {
  constructor() {
    super();
    this.tr = []; this.nm = []; this.g = []; this.len = 0; this.pos = 0; this.rate = 1; this.semi = 0; this.play = false; this.env = 0; this.seq = 0;
    this.block = new Float32Array(HOP); this.tail = new Float32Array(HOP); this.idx = HOP; this.q = -1; this.jump = true; this.loop = null; this.armed = false; this.lv = [];
    this.tp = new Float32Array(TPL / ST); this.cd = new Float32Array((2 * D + TPL) / CS + 2);
    this.port.onmessage = e => {
      const m = e.data;
      if (m.k === 'load') { this.tr = m.tr; this.nm = m.nm; this.g = m.nm.map(() => 1); this.lv = m.nm.map(() => 0); this.len = Math.max(...m.tr.map(x => x.length)); this.drop(); }
      else if (m.k === 'gain') this.g = m.g;
      else if (m.k === 'rate') this.rate = m.v;
      else if (m.k === 'semi') this.semi = m.v;
      else if (m.k === 'seek') { this.seq = m.seq; this.pos = m.t * SRC; this.armed = false; if (this.play) this.jump = true; else this.drop(); }
      else if (m.k === 'play') { this.seq = m.seq; this.play = true; }
      else if (m.k === 'pause') { this.seq = m.seq; this.play = false; }
      else if (m.k === 'loop') { this.loop = m.on ? [m.a * SRC, m.b * SRC] : null; this.armed = false; }
      else if (m.k === 'free') { this.tr = []; this.len = 0; this.play = false; this.drop(); }
      else if (m.k === 'end') { this.dead = true; }
    };
  }
  drop() { this.tail.fill(0); this.idx = HOP; this.q = -1; this.jump = true; }
  mixAt(i) { let s = 0; const T = this.tr, G = this.g; for (let k = 0; k < T.length; k++) if (G[k] > 0.001) { const v = T[k][i]; if (v !== undefined) s += v * G[k]; } return s; }
  make() {
    const r = SRC / sampleRate, pf = Math.pow(2, this.semi / 12), rr = r * pf;
    if (this.loop) {
      const [a, b] = this.loop;
      if (this.armed && this.pos >= b) { this.pos = a + ((this.pos - b) % Math.max(1, b - a)); this.jump = true; this.port.postMessage({ k: 'wrap' }); }
      this.armed = this.pos >= a - 0.05 * SRC && this.pos < b;
    }
    let q = this.pos;
    if (!this.jump) {
      const cont = this.q + HOP * rr;
      if (this.rate === 1 && pf === 1) { q = cont; this.pos = cont; }
      else { // cherche, autour de la position voulue, l'endroit qui prolonge le mieux ce qu'on vient d'entendre
        const c0 = Math.round(cont), p0 = Math.round(this.pos) - D, n = TPL / ST, nc = this.cd.length; let et = 1e-6;
        for (let i = 0; i < n; i++) { const v = this.mixAt(c0 + i * ST); this.tp[i] = v; et += v * v; }
        for (let i = 0; i < nc; i++) this.cd[i] = this.mixAt(p0 + i * CS);
        let best = -2, bd = D / CS; const step = ST / CS;
        for (let d = 0; d <= 2 * D / CS; d++) { let s = 0, e = 1e-6; for (let i = 0; i < n; i++) { const v = this.cd[d + i * step]; s += v * this.tp[i]; e += v * v; } s /= Math.sqrt(e * et); if (s > best) { best = s; bd = d; } }
        q = best > 0.05 ? p0 + bd * CS : this.pos;
      }
    }
    const b = this.block, t = this.tail, nt = new Float32Array(HOP), T = this.tr;
    b.set(t); nt.fill(0);
    for (let k = 0; k < T.length; k++) {
      const G = this.g[k], x = T[k], L = x.length - 3; if (G <= 0.001) { this.lv[k] *= 0.8; continue; }
      const st = this.nm[k] === 'batterie' ? r : rr, gk = G / 32768; let e = 0, p = q;
      for (let i = 0; i < WIN; i++, p += st) {
        const j = Math.floor(p); if (j < 1 || j > L) continue;
        const f = p - j, y0 = x[j - 1], y1 = x[j], y2 = x[j + 1], y3 = x[j + 2], c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
        const v = (((c3 * f + c2) * f + c1) * f + y1) * gk * win[i];
        if (i < HOP) b[i] += v; else nt[i - HOP] += v; e += v * v;
      }
      this.lv[k] = Math.max(Math.sqrt(e / WIN), this.lv[k] * 0.8);
    }
    this.tail = nt; this.q = q; this.jump = false; this.at = this.pos; this.pos += HOP * r * this.rate; this.idx = 0;
    this.port.postMessage({ k: 'pos', p: this.at / SRC, t: currentTime, seq: this.seq, lv: this.lv });
    if (this.at >= this.len) { this.play = false; this.drop(); this.port.postMessage({ k: 'ended' }); }
  }
  process(_, outs) {
    if (this.dead) return false;
    const o = outs[0][0], n = o.length;
    if (!this.tr.length || (!this.play && this.env <= 0)) { if (!this.play) this.env = 0; return true; }
    for (let i = 0; i < n; i++) {
      if (this.idx >= HOP) this.make();
      const to = this.play ? 1 : 0; this.env += Math.max(-1 / 256, Math.min(1 / 256, to - this.env));
      o[i] = this.block[this.idx++] * this.env;
      if (!this.play && this.env <= 0) { this.pos = this.at + this.idx * (SRC / sampleRate) * this.rate; this.drop(); break; }
    }
    for (let c = 1; c < outs[0].length; c++) outs[0][c].set(o);
    return true;
  }
}
registerProcessor('lv-mix', LvMix);`;
  const MX = { on: false, playing: false, names: [], dur: 0, levels: [], rate: 1, onEvent: null };
  let ctx = null, node = null, out = null, seq = 0, p0 = 0, t0 = 0, modP = null, vol = 1, muted = false, loadId = 0;
  MX.supported = () => !!(root.AudioWorkletNode && root.OfflineAudioContext);
  async function ready(c) {
    if (node && ctx === c) return;
    ctx = c;
    modP = modP || c.audioWorklet.addModule(URL.createObjectURL(new Blob([CODE], { type: 'text/javascript' })));
    await modP;
    node = new AudioWorkletNode(c, 'lv-mix', { numberOfInputs: 0, outputChannelCount: [2] });
    out = c.createGain(); gain(); node.connect(out); out.connect(c.destination);
    node.port.onmessage = e => {
      const m = e.data;
      if (m.k === 'pos') { if (m.seq === seq) { p0 = m.p; t0 = m.t; } MX.levels = m.lv; }
      else if (m.k === 'wrap') emit('wrap');
      else if (m.k === 'ended') { MX.playing = false; p0 = MX.dur; emit('ended'); }
    };
  }
  const emit = n => { if (MX.onEvent) MX.onEvent(n); };
  const post = m => { if (node) node.port.postMessage(m); };
  function gain() { if (out) out.gain.setTargetAtTime(muted ? 0 : vol, ctx.currentTime, 0.012); }
  // pistes : [{ name, blob }] ; décodées une par une pour ménager la mémoire du téléphone
  MX.load = async (c, list, prog) => {
    const id = ++loadId; await ready(c);
    const tr = [], nm = [];
    for (let i = 0; i < list.length; i++) {
      prog && prog(i, list.length);
      const ab = await (await list[i].get()).arrayBuffer(); if (id !== loadId) return false;
      const b = await new OfflineAudioContext(1, 1, SRC).decodeAudioData(ab); if (id !== loadId) return false;
      const n = b.length, x = new Int16Array(n + 4), l = b.getChannelData(0), rgt = b.numberOfChannels > 1 ? b.getChannelData(1) : null;
      for (let k = 0; k < n; k++) { const v = rgt ? (l[k] + rgt[k]) * 0.5 : l[k]; x[k] = v >= 1 ? 32767 : v <= -1 ? -32767 : Math.round(v * 32767); }
      tr.push(x); nm.push(list[i].name); MX.dur = Math.max(MX.dur && i ? MX.dur : 0, b.duration);
      await new Promise(r => setTimeout(r, 0));
    }
    MX.names = nm; node.port.postMessage({ k: 'load', tr, nm }, tr.map(x => x.buffer));
    post({ k: 'rate', v: MX.rate }); return true;
  };
  MX.free = () => { loadId++; MX.on = MX.playing = false; MX.names = []; MX.dur = 0; p0 = 0; post({ k: 'free' }); };
  MX.time = () => { const t = MX.playing ? p0 + Math.max(0, ctx.currentTime - t0) * MX.rate : p0; return Math.max(0, MX.dur ? Math.min(t, MX.dur) : t); };
  MX.seek = t => { p0 = t; t0 = ctx ? ctx.currentTime : 0; post({ k: 'seek', t, seq: ++seq }); };
  MX.play = async () => { await ctx.resume(); if (!MX.playing) { MX.playing = true; t0 = ctx.currentTime; post({ k: 'seek', t: p0, seq: ++seq }); post({ k: 'play', seq }); emit('play'); } };
  MX.pause = () => { if (!MX.playing) return; p0 = MX.time(); MX.playing = false; post({ k: 'pause', seq: ++seq }); emit('pause'); };
  MX.gains = g => post({ k: 'gain', g });
  MX.setRate = v => { if (MX.playing) { p0 = MX.time(); t0 = ctx.currentTime; } MX.rate = v; post({ k: 'rate', v }); };
  MX.setSemi = v => post({ k: 'semi', v });
  MX.setLoop = (on, a, b) => post({ k: 'loop', on, a, b });
  MX.setVol = v => { vol = v; gain(); };
  MX.setMuted = v => { muted = v; gain(); };
  MX.code = CODE;
  root.LVMix = MX;
})(typeof self !== 'undefined' ? self : globalThis);
