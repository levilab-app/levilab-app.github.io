/* Kadans — analyse audio : tempo, temps, mesures, accords, tonalité.
   Fonctionne dans un Web Worker (message {samples, sr}) ou en direct via KadansAnalyse(samples, sr, progress). */
(function (root) {
  'use strict';

  function fftInPlace(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, ang = -2 * Math.PI / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let j = 0; j < half; j++) {
          const a = i + j, b = a + half;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }

  const VERSION = 'a7-2026-11-30';
  const CFG = Object.assign({ bLo: 50, bHi: 160, tLo: 120, tHi: 2100, bw: 0.2, bTop: 0.45, bThr: 0.22, group: true, firstW: 1.5, penDown: 0.12, penMid: 0.5, comp: 0.75, minPen: 0.02, cfScale: 0.2, harmB: 0.25, stemTop: 0.1, stemBw: 0.05, invShare: 0.35, invRoot: 0.35 }, root.KACFG || {});
  function hann(n) {
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
    return w;
  }

  // Ramène le signal autour de 11 025 Hz
  function toRate(x, sr) {
    let s = x, r = sr;
    while (r > 16000) {
      const n = Math.floor(s.length / 2), y = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = s[2 * i - 1] || 0, b = s[2 * i], c = s[2 * i + 1] || 0;
        y[i] = (a + 2 * b + c) / 4;
      }
      s = y; r = r / 2;
    }
    return { x: s, sr: r };
  }

  function decimate2(x) {
    const n = Math.floor(x.length / 2), y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = x[2 * i - 2] || 0, b = x[2 * i - 1] || 0, c = x[2 * i], d = x[2 * i + 1] || 0, e = x[2 * i + 2] || 0;
      y[i] = (a + 4 * b + 6 * c + 4 * d + e) / 16;
    }
    return y;
  }

  // Enveloppe d'attaques (flux spectral)
  function onsetEnvelope(x, sr, prog) {
    const N = 1024, H = 256, win = hann(N);
    const nF = Math.max(1, Math.floor((x.length - N) / H) + 1);
    const re = new Float64Array(N), im = new Float64Array(N), prev = new Float64Array(N / 2);
    const o = new Float32Array(nF), rms = new Float32Array(nF);
    for (let f = 0; f < nF; f++) {
      const s = f * H;
      let e = 0;
      for (let i = 0; i < N; i++) { const v = x[s + i] || 0; re[i] = v * win[i]; im[i] = 0; e += v * v; }
      rms[f] = Math.sqrt(e / N);
      fftInPlace(re, im);
      let sum = 0;
      for (let k = 2; k < N / 2; k++) {
        const m = Math.log(1 + 1000 * Math.hypot(re[k], im[k]));
        const d = m - prev[k];
        if (d > 0) sum += d;
        prev[k] = m;
      }
      o[f] = sum;
      if (prog && f % 400 === 0) prog(0.05 + 0.25 * f / nF);
    }
    // retire la moyenne locale (~1 s), rectifie, normalise
    const fps = sr / H, w = Math.round(fps * 0.5), out = new Float32Array(nF);
    let acc = 0;
    const pre = new Float64Array(nF + 1);
    for (let i = 0; i < nF; i++) { acc += o[i]; pre[i + 1] = acc; }
    let sq = 0, cnt = 0;
    for (let i = 0; i < nF; i++) {
      const a = Math.max(0, i - w), b = Math.min(nF, i + w + 1);
      const m = (pre[b] - pre[a]) / (b - a);
      const v = Math.max(0, o[i] - m);
      out[i] = v; sq += v * v; cnt++;
    }
    const sd = Math.sqrt(sq / Math.max(1, cnt)) || 1;
    for (let i = 0; i < nF; i++) out[i] /= sd;
    return { o: out, fps, rms, offset: N / 2 / sr, hop: H / sr };
  }

  function estimateTempo(o, fps) {
    const n = o.length;
    const minL = Math.max(2, Math.floor(fps * 60 / 200)), maxL = Math.ceil(fps * 60 / 50);
    const ac = new Float64Array(maxL * 2 + 2);
    for (let L = minL; L <= Math.min(maxL * 2, n - 1); L++) {
      let s = 0;
      for (let i = L; i < n; i++) s += o[i] * o[i - L];
      ac[L] = s / (n - L);
    }
    let best = -1, bl = minL;
    for (let L = minL; L <= maxL; L++) {
      const bpm = 60 * fps / L;
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 100) / 0.9, 2));
      const sc = (ac[L] + 0.5 * (ac[2 * L] || 0) + 0.25 * ((ac[Math.round(L / 2)] || 0))) * prior;
      if (sc > best) { best = sc; bl = L; }
    }
    let lag = bl;
    if (bl > minL && bl < maxL) {
      const a = ac[bl - 1], b = ac[bl], c = ac[bl + 1], d = a - 2 * b + c;
      if (d < 0) lag = bl + 0.5 * (a - c) / d;
    }
    return 60 * fps / lag;
  }

  // Suivi des temps par programmation dynamique (Ellis 2007)
  function trackBeats(o, fps, bpm) {
    const n = o.length, P = 60 * fps / bpm, alpha = 100;
    const score = new Float64Array(n), back = new Int32Array(n).fill(-1);
    const lo = Math.max(1, Math.round(P / 2)), hi = Math.round(P * 2);
    for (let t = 0; t < n; t++) {
      let best = -Infinity, bi = -1;
      for (let d = lo; d <= hi; d++) {
        const p = t - d;
        if (p < 0) break;
        const lr = Math.log(d / P);
        const v = score[p] - alpha * lr * lr;
        if (v > best) { best = v; bi = p; }
      }
      if (bi >= 0 && best > 0) { score[t] = o[t] + best; back[t] = bi; }
      else score[t] = o[t];
    }
    let t = n - 1, m = -Infinity;
    for (let i = Math.max(0, n - Math.round(P)); i < n; i++) if (score[i] > m) { m = score[i]; t = i; }
    const beats = [];
    while (t >= 0) { beats.push(t); t = back[t]; }
    beats.reverse();
    return beats;
  }

  // Accordage : écart moyen des pics par rapport au La 440 (en demi-tons)
  function estimateTuning(x, sr) {
    const N = 4096, H = 2048, win = hann(N), re = new Float64Array(N), im = new Float64Array(N), half = N / 2;
    const nF = Math.max(1, Math.floor((x.length - N) / H) + 1), mag = new Float64Array(half);
    let sr2 = 0, si2 = 0;
    for (let f = 0; f < nF; f += 3) {
      const s = f * H;
      for (let i = 0; i < N; i++) { re[i] = (x[s + i] || 0) * win[i]; im[i] = 0; }
      fftInPlace(re, im);
      let mx = 0; for (let k = 1; k < half; k++) { mag[k] = Math.hypot(re[k], im[k]); if (mag[k] > mx) mx = mag[k]; }
      for (let k = 2; k < half - 1; k++) {
        const fr = k * sr / N; if (fr < 100 || fr > 1500) continue;
        const a = mag[k - 1], b = mag[k], c = mag[k + 1];
        if (b <= a || b < c || b < mx * 0.1) continue;
        const den = a - 2 * b + c, p = den ? 0.5 * (a - c) / den : 0;
        const midi = 69 + 12 * Math.log2((k + p) * sr / N / 440), d = midi - Math.round(midi);
        sr2 += b * Math.cos(2 * Math.PI * d); si2 += b * Math.sin(2 * Math.PI * d);
      }
    }
    const off = Math.atan2(si2, sr2) / (2 * Math.PI);
    return Math.abs(off) < 0.08 ? 0 : off; // moins de 8 centièmes : on garde 440
  }

  // Chroma (aigu et basse) à ~5 512 Hz, fenêtre 4096
  function chroma(x, sr, prog, tune) {
    const N = 4096, H = 512, win = hann(N);
    const nF = Math.max(1, Math.floor((x.length - N) / H) + 1);
    const half = N / 2;
    const tPc = new Int8Array(half).fill(-1), tW = new Float32Array(half);
    const bPc = new Int8Array(half).fill(-1), bW = new Float32Array(half);
    for (let k = 1; k < half; k++) {
      const f = k * sr / N, midi = 69 + 12 * Math.log2(f / 440) - (tune || 0), r = Math.round(midi), d = Math.abs(midi - r);
      const w = Math.cos(Math.PI * d) ** 2;
      if (f >= CFG.tLo && f <= CFG.tHi) { tPc[k] = ((r % 12) + 12) % 12; tW[k] = w; }
      if (f >= CFG.bLo && f <= CFG.bHi) { bPc[k] = ((r % 12) + 12) % 12; bW[k] = w; }
    }
    const re = new Float64Array(N), im = new Float64Array(N);
    const tre = new Float32Array(nF * 12), bas = new Float32Array(nF * 12), en = new Float32Array(nF), band = new Float32Array(nF * 4);
    const bEdge = [40, 150, 400, 1000, 1e9], bOf = new Int8Array(half).fill(-1);
    for (let k = 1; k < half; k++) { const fq = k * sr / N; for (let q = 0; q < 4; q++) if (fq >= bEdge[q] && fq < bEdge[q + 1]) bOf[k] = q; }
    const mag = new Float64Array(half);
    for (let f = 0; f < nF; f++) {
      const s = f * H;
      for (let i = 0; i < N; i++) { re[i] = (x[s + i] || 0) * win[i]; im[i] = 0; }
      fftInPlace(re, im);
      let e = 0;
      for (let k = 1; k < half; k++) { const m = Math.hypot(re[k], im[k]); mag[k] = m; e += m; if (bOf[k] >= 0) band[f * 4 + bOf[k]] += m * m; }
      en[f] = e;
      for (let k = 2; k < half - 1; k++) {
        const m = mag[k];
        if (m <= mag[k - 1] || m < mag[k + 1]) continue; // pics uniquement
        const v = Math.pow(m, CFG.comp);
        if (tPc[k] >= 0) tre[f * 12 + tPc[k]] += v * tW[k];
        if (bPc[k] >= 0) bas[f * 12 + bPc[k]] += v * bW[k];
      }
      if (prog && f % 150 === 0) prog(0.35 + 0.4 * f / nF);
    }
    return { tre, bas, en, band, nF, hop: H / sr, offset: N / 2 / sr };
  }

  const MAJ_P = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MIN_P = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  function corr(a, b) {
    let ma = 0, mb = 0;
    for (let i = 0; i < 12; i++) { ma += a[i]; mb += b[i]; }
    ma /= 12; mb /= 12;
    let s = 0, sa = 0, sb = 0;
    for (let i = 0; i < 12; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; sa += x * x; sb += y * y; }
    return s / (Math.sqrt(sa * sb) || 1);
  }

  // stems (facultatif) : { basse, batterie, autres } au même rythme d'échantillonnage que samples
  function analyse(samples, sampleRate, prog, stems) {
    prog = prog || function () {};
    prog(0.02);
    const base = toRate(samples, sampleRate);
    const x = base.x, sr = base.sr;
    const duration = samples.length / sampleRate;

    // 1. Tempo et temps
    const on = onsetEnvelope(x, sr, prog);
    const st = stems && stems.basse && stems.autres ? { basse: toRate(stems.basse, sampleRate).x, autres: toRate(stems.autres, sampleRate).x, batterie: stems.batterie ? toRate(stems.batterie, sampleRate).x : null } : null;
    if (st && st.batterie) {
      // la batterie seule donne des attaques plus nettes : elle guide les temps là où elle joue
      const od = onsetEnvelope(st.batterie, sr), mean = a => { let q = 0; for (let i = 0; i < a.length; i++) q += a[i]; return q / Math.max(1, a.length); };
      if (mean(od.rms) > 0.08 * mean(on.rms)) for (let i = 0; i < on.o.length; i++) on.o[i] = 0.5 * on.o[i] + (od.o[i] || 0);
    }
    let bpm = estimateTempo(on.o, on.fps);
    const bf = trackBeats(on.o, on.fps, bpm);
    let beats = bf.map(f => f * on.hop + on.offset);
    // tempo final = médiane des écarts
    if (beats.length > 4) {
      const d = [];
      for (let i = 1; i < beats.length; i++) d.push(beats[i] - beats[i - 1]);
      d.sort((a, b) => a - b);
      bpm = 60 / d[Math.floor(d.length / 2)];
    }
    const P = 60 / bpm;
    // complète début et fin pour couvrir tout le morceau
    if (!beats.length) beats = [0];
    while (beats[0] > P * 0.75) beats.unshift(beats[0] - P);
    if (beats[0] > 0.02) { if (beats[0] < P * 0.35) beats[0] = 0; else beats.unshift(0); }
    while (beats[beats.length - 1] < duration - 0.02) beats.push(beats[beats.length - 1] + P);
    prog(0.32);

    // 2. Chroma
    const x2 = decimate2(x), sr2 = sr / 2;
    const tune = estimateTuning(x2, sr2);
    const C = chroma(x2, sr2, prog, tune);
    const nB = beats.length - 1;
    let CH = null, CB = null;
    if (st) {
      const bs = decimate2(st.basse), au = decimate2(st.autres), harm = new Float32Array(x2.length);
      for (let i = 0; i < harm.length; i++) harm[i] = CFG.harmB * (bs[i] || 0) + (au[i] || 0);
      const bas = new Float32Array(x2.length); bas.set(bs.subarray(0, bas.length));
      CH = chroma(harm, sr2, null, tune); CB = chroma(bas, sr2, null, tune);
    }
    const segT = new Float64Array(nB * 12), segB = new Float64Array(nB * 12), segE = new Float64Array(nB), segBand = new Float64Array(nB * 4);
    for (let f = 0; f < C.nF; f++) {
      const t = f * C.hop + C.offset;
      // indice de temps (recherche binaire)
      let lo = 0, hi = nB - 1;
      if (t < beats[0] || t >= beats[nB]) continue;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (beats[mid] <= t) lo = mid; else hi = mid - 1; }
      for (let p = 0; p < 12; p++) { segT[lo * 12 + p] += C.tre[f * 12 + p]; segB[lo * 12 + p] += C.bas[f * 12 + p]; }
      segE[lo] += C.en[f];
      for (let q = 0; q < 4; q++) segBand[lo * 4 + q] += C.band[f * 4 + q];
    }
    const bassOn = st ? new Uint8Array(nB) : null;
    if (st) {
      // harmonie sans voix ni batterie ; là où ces pistes se taisent (a cappella), on garde le mélange
      const hT = new Float64Array(nB * 12), hB = new Float64Array(nB * 12), bB = new Float64Array(nB * 12), hE = new Float64Array(nB), bE = new Float64Array(nB);
      let lo = 0;
      for (let f = 0; f < C.nF; f++) {
        const t = f * C.hop + C.offset;
        if (t < beats[0] || t >= beats[nB]) continue;
        while (lo < nB - 1 && beats[lo + 1] <= t) lo++;
        for (let p = 0; p < 12; p++) { hT[lo * 12 + p] += CH.tre[f * 12 + p]; hB[lo * 12 + p] += CH.bas[f * 12 + p]; bB[lo * 12 + p] += CB.bas[f * 12 + p]; }
        hE[lo] += CH.en[f]; bE[lo] += CB.en[f];
      }
      for (let i = 0; i < nB; i++) {
        if (hE[i] < 0.08 * segE[i]) continue;
        bassOn[i] = bE[i] > 0.03 * segE[i] ? 1 : 0;
        for (let p = 0; p < 12; p++) { segT[i * 12 + p] = hT[i * 12 + p]; segB[i * 12 + p] = bassOn[i] ? bB[i * 12 + p] : hB[i * 12 + p]; }
      }
    }
    const eSorted = Array.from(segE).sort((a, b) => a - b);
    const eMed = eSorted[Math.floor(eSorted.length / 2)] || 1;
    prog(0.8);

    // 3. Émissions pour 24 accords + silence
    const S = 25;
    const tmpl = [];
    for (let r = 0; r < 12; r++) tmpl.push([r, (r + 4) % 12, (r + 7) % 12]);
    for (let r = 0; r < 12; r++) tmpl.push([r, (r + 3) % 12, (r + 7) % 12]);
    // v : chroma aigu, b : chroma basse, out : 25 scores
    function emit(v, b, quiet, out, o) {
      let nv = 0, sb = 0;
      for (let p = 0; p < 12; p++) { nv += v[p] * v[p]; sb += b[p]; }
      nv = Math.sqrt(nv) || 1; sb = sb || 1;
      let bTop = 0; for (let p = 1; p < 12; p++) if (b[p] > b[bTop]) bTop = p;
      const bConf = b[bTop] / sb;
      for (let c = 0; c < 24; c++) {
        const t = tmpl[c];
        let s = (v[t[0]] + v[t[1]] + v[t[2]]) / (nv * Math.sqrt(3));
        // la basse départage les accords voisins (Fa / La m, Si♭ / Ré m…)
        s += (st ? CFG.stemBw : CFG.bw) * (b[t[0]] / sb) + 0.05 * (b[t[2]] / sb) - (st ? 0 : 0.1) * (b[t[1]] / sb);
        if (bConf > CFG.bThr) s += bTop === t[0] ? (st ? CFG.stemTop : CFG.bTop) * bConf : (bTop === t[1] || bTop === t[2]) ? 0.03 : -0.2 * bConf;
        if (c >= 12) s -= CFG.minPen;
        out[o + c] = quiet ? s - 0.5 : s;
      }
      out[o + 24] = quiet ? 1 : -1;
      return nv;
    }
    const em = new Float64Array(nB * S), total = new Float64Array(12);
    for (let i = 0; i < nB; i++) {
      const v = segT.subarray(i * 12, i * 12 + 12), quiet = segE[i] < eMed * 0.08;
      const nv = emit(v, segB.subarray(i * 12, i * 12 + 12), quiet, em, i * S);
      if (!quiet) for (let p = 0; p < 12; p++) total[p] += v[p] / nv;
    }
    if (root.KADEBUG) Object.assign(root.KADEBUG, { segT, segB, em, segE, beats });

    function viterbi(E, n, pen) {
      const dp = new Float64Array(n * S), bk = new Int16Array(n * S);
      for (let c = 0; c < S; c++) dp[c] = E[c];
      for (let i = 1; i < n; i++) {
        const lam = pen(i);
        let bestPrev = -Infinity, bpIdx = 0;
        for (let c = 0; c < S; c++) if (dp[(i - 1) * S + c] > bestPrev) { bestPrev = dp[(i - 1) * S + c]; bpIdx = c; }
        for (let c = 0; c < S; c++) {
          const stay = dp[(i - 1) * S + c], change = bestPrev - lam;
          if (stay >= change) { dp[i * S + c] = stay + E[i * S + c]; bk[i * S + c] = c; }
          else { dp[i * S + c] = change + E[i * S + c]; bk[i * S + c] = bpIdx; }
        }
      }
      const path = new Int16Array(n);
      let bc = 0, bv = -Infinity;
      for (let c = 0; c < S; c++) if (dp[(n - 1) * S + c] > bv) { bv = dp[(n - 1) * S + c]; bc = c; }
      path[n - 1] = bc;
      for (let i = n - 1; i > 0; i--) path[i - 1] = bk[i * S + path[i]];
      return path;
    }

    let path = nB > 0 ? viterbi(em, nB, () => 0.18) : new Int16Array(0);
    // 4. Premier temps de la mesure : là où les accords changent le plus
    const bpb = 4, hits = [0, 0, 0, 0];
    for (let i = 1; i < nB; i++) if (path[i] !== path[i - 1]) hits[i % bpb] += 1;
    for (let i = 0; i < nB; i++) hits[i % bpb] += 0.15 * (on.o[Math.min(on.o.length - 1, Math.round((beats[i] - on.offset) / on.hop))] || 0) / nB * 10;
    let down = 0;
    for (let p = 1; p < bpb; p++) if (hits[p] > hits[down]) down = p;
    // 4b. Deuxième passe par demi-mesure : la basse jouée sur le temps fort compte pour toute la demi-mesure
    if (nB > 0 && CFG.group) {
      const groups = [];
      let g0 = 0;
      for (let i = 1; i <= nB; i++) {
        const pos = ((i - down) % bpb + bpb) % bpb;
        if (i === nB || (i >= down && (pos === 0 || pos === 2)) || (i < down && i - g0 >= 2)) { groups.push([g0, i]); g0 = i; }
      }
      const nG = groups.length, gem = new Float64Array(nG * S), gv = new Float64Array(12), gb = new Float64Array(12);
      groups.forEach(([a, z], gi) => {
        gv.fill(0); gb.fill(0); let e = 0;
        for (let i = a; i < z; i++) {
          const wB = i === a ? CFG.firstW : 1; // l'attaque de la basse est sur le premier temps
          for (let p = 0; p < 12; p++) { gv[p] += segT[i * 12 + p]; gb[p] += wB * segB[i * 12 + p]; }
          e += segE[i];
        }
        emit(gv, gb, e / (z - a) < eMed * 0.08, gem, gi * S);
        for (let c = 0; c < S; c++) gem[gi * S + c] *= (z - a);
      });
      const gpath = viterbi(gem, nG, gi => { const a = groups[gi][0], pos = ((a - down) % bpb + bpb) % bpb; return a < down ? 0.2 : pos === 0 ? CFG.penDown : CFG.penMid; });
      groups.forEach(([a, z], gi) => { for (let i = a; i < z; i++) path[i] = gpath[gi]; });
    }

    // 5. Segments d'accords
    const chords = [];
    for (let i = 0; i < nB; i++) {
      const c = path[i];
      const last = chords[chords.length - 1];
      if (last && last.c === c) last.e = i + 1;
      else chords.push({ b: i, e: i + 1, c });
    }
    const out = chords.map(s => {
      if (s.c === 24) return { b: s.b, e: s.e, r: 0, q: 'N' };
      // confiance : écart entre l'accord choisi et le meilleur concurrent, sur la durée de l'accord
      const tot = new Float64Array(24);
      for (let i = s.b; i < s.e; i++) for (let c = 0; c < 24; c++) tot[c] += em[i * S + c];
      const n = s.e - s.b, others = []; for (let c = 0; c < 24; c++) if (c !== s.c) others.push(c);
      others.sort((a, b) => tot[b] - tot[a]);
      const margin = (tot[s.c] - tot[others[0]]) / n;
      return { b: s.b, e: s.e, r: s.c % 12, q: s.c >= 12 ? 'm' : '', cf: Math.round(Math.max(0, Math.min(1, 0.5 + margin / CFG.cfScale)) * 100) / 100, alt: others.filter(c => c % 12 !== s.c % 12).slice(0, 3).map(c => [c % 12, c >= 12 ? 'm' : '']) };
    });

    // 5b. Renversements, mesure par mesure : la piste basse tient nettement la tierce ou la quinte et presque pas la fondamentale
    // (une basse qui alterne fondamentale et quinte dans la mesure n'est donc pas un renversement)
    if (st) {
      const cut = [];
      for (const s of out) {
        if (s.q === 'N') { cut.push(s); continue; }
        const third = (s.r + (s.q === 'm' ? 3 : 4)) % 12, fifth = (s.r + 7) % 12;
        for (let a = s.b; a < s.e;) {
          const z = Math.min(s.e, a + bpb - (((a - down) % bpb) + bpb) % bpb), b = new Float64Array(12);
          let tot = 0, n = 0, bs = null;
          for (let i = a; i < z; i++) if (bassOn[i]) { n++; for (let p = 0; p < 12; p++) { b[p] += segB[i * 12 + p]; tot += segB[i * 12 + p]; } }
          const top = b[third] >= b[fifth] ? third : fifth;
          if (z - a >= 2 && n * 2 >= z - a && tot && b[top] / tot >= CFG.invShare && b[s.r] < CFG.invRoot * b[top]) bs = top;
          const l = cut[cut.length - 1];
          if (l && a > s.b && (l.bs == null ? null : l.bs) === bs) l.e = z;
          else { const o = Object.assign({}, s, { b: a, e: z }); if (bs != null) o.bs = bs; cut.push(o); }
          a = z;
        }
      }
      out.length = 0; cut.forEach(o => out.push(o));
    }
    // 6. Tonalité : profils + accords présents
    const durMaj = new Float64Array(12), durMin = new Float64Array(12);
    for (const s of out) { if (s.q === 'N') continue; const d = s.e - s.b; if (s.q === 'm') durMin[s.r] += d; else durMaj[s.r] += d; }
    let bestK = { pc: 0, mode: 'maj', s: -Infinity };
    for (let k = 0; k < 12; k++) {
      const rot = i => total[(i + k) % 12];
      const arr = []; for (let i = 0; i < 12; i++) arr.push(rot(i));
      const cMaj = corr(arr, MAJ_P), cMin = corr(arr, MIN_P);
      const tot = out.reduce((a, s) => a + (s.q === 'N' ? 0 : s.e - s.b), 0) || 1;
      const dia = (1.3 * durMaj[k] + 1 * durMaj[(k + 5) % 12] + 1 * durMaj[(k + 7) % 12] + 0.8 * durMin[(k + 9) % 12] + 0.6 * durMin[(k + 2) % 12] + 0.4 * durMin[(k + 4) % 12]) / tot;
      const diaM = (1.3 * durMin[k] + 0.8 * durMin[(k + 5) % 12] + 0.8 * durMaj[(k + 7) % 12] + 0.5 * durMin[(k + 7) % 12] + 0.8 * durMaj[(k + 8) % 12] + 0.8 * durMaj[(k + 10) % 12] + 0.6 * durMaj[(k + 3) % 12]) / tot;
      const sMaj = cMaj + 1.2 * dia, sMin = cMin + 1.2 * diaM - 0.15;
      if (sMaj > bestK.s) bestK = { pc: k, mode: 'maj', s: sMaj };
      if (sMin > bestK.s) bestK = { pc: k, mode: 'min', s: sMin };
    }
    // 7. Modulations : tonalité par passage (mesure par mesure, changement seulement si plusieurs mesures le confirment)
    const keys = [{ b: 0, pc: bestK.pc, mode: bestK.mode }];
    if (nB > bpb * 12) {
      const nBar = Math.ceil((nB - down) / bpb) + 1, barOfBeat = i => i < down ? 0 : Math.floor((i - down) / bpb) + 1;
      const bMaj = Array.from({ length: nBar }, () => new Float64Array(12)), bMin = Array.from({ length: nBar }, () => new Float64Array(12));
      const bChr = Array.from({ length: nBar }, () => new Float64Array(12));
      for (const s of out) { if (s.q === 'N') continue; for (let i = s.b; i < s.e; i++) { const j = barOfBeat(i); (s.q === 'm' ? bMin : bMaj)[j][s.r] += 1; } }
      for (let i = 0; i < nB; i++) { const j = barOfBeat(i); let n = 0; for (let p = 0; p < 12; p++) n += segT[i * 12 + p]; if (n > 0) for (let p = 0; p < 12; p++) bChr[j][p] += segT[i * 12 + p] / n; }
      const keyScores = W2 => { const sc = Array.from({ length: nBar }, () => new Float64Array(12));
      for (let j = 0; j < nBar; j++) {
        const mj = new Float64Array(12), mn = new Float64Array(12), ch = new Float64Array(12);
        for (let t = Math.max(0, j - W2); t <= Math.min(nBar - 1, j + W2); t++) for (let p = 0; p < 12; p++) { mj[p] += bMaj[t][p]; mn[p] += bMin[t][p]; ch[p] += bChr[t][p]; }
        let tot = 0; for (let p = 0; p < 12; p++) tot += mj[p] + mn[p];
        for (let k = 0; k < 12; k++) {
          const arr = []; for (let i = 0; i < 12; i++) arr.push(ch[(i + k) % 12]);
          const dia = tot ? (1.2 * mj[k] + mj[(k + 5) % 12] + mj[(k + 7) % 12] + 0.9 * mn[(k + 9) % 12] + 0.7 * mn[(k + 2) % 12] + 0.5 * mn[(k + 4) % 12]) / tot : 0;
          let out2 = 0; for (let p = 0; p < 12; p++) { const r = (p - k + 12) % 12; if (![0, 5, 7].includes(r)) out2 += mj[p]; if (![9, 2, 4].includes(r)) out2 += mn[p]; }
          sc[j][k] = corr(arr, MAJ_P) + 1.5 * dia - 0.8 * (tot ? out2 / tot : 0);
        }
      }
      return sc; };
      const sc = keyScores(2), raw = keyScores(0);
      const SW = 2.5, SW5 = 6, dp = sc.map(() => new Float64Array(12)), bk = sc.map(() => new Int8Array(12));
      for (let k = 0; k < 12; k++) dp[0][k] = sc[0][k] + (k === (bestK.mode === 'min' ? (bestK.pc + 3) % 12 : bestK.pc) ? 0.5 : 0);
      for (let j = 1; j < nBar; j++) {
        let bp = 0; for (let k = 1; k < 12; k++) if (dp[j - 1][k] > dp[j - 1][bp]) bp = k;
        for (let k = 0; k < 12; k++) {
          // passer à une tonalité voisine (quarte/quinte) demande plus de preuves : souvent ce n'est qu'un accord emprunté
          let bq = 0, bvq = -Infinity;
          for (let q = 0; q < 12; q++) { if (q === k) continue; const d = (k - q + 12) % 12, pen = (d === 5 || d === 7) ? SW5 : SW; const v = dp[j - 1][q] - pen; if (v > bvq) { bvq = v; bq = q; } }
          const st = dp[j - 1][k], ch = bvq, bp2 = bq; if (st >= ch) { dp[j][k] = st + sc[j][k]; bk[j][k] = k; } else { dp[j][k] = ch + sc[j][k]; bk[j][k] = bp2; } }
      }
      const kp = new Int8Array(nBar); let bk2 = 0; for (let k = 1; k < 12; k++) if (dp[nBar - 1][k] > dp[nBar - 1][bk2]) bk2 = k;
      kp[nBar - 1] = bk2; for (let j = nBar - 1; j > 0; j--) kp[j - 1] = bk[j][kp[j]];
      // regroupe en passages, absorbe les passages trop courts (< 8 mesures)
      let segs = []; for (let j = 0; j < nBar; j++) { const l = segs[segs.length - 1]; if (l && l.k === kp[j]) l.e = j + 1; else segs.push({ k: kp[j], s: j, e: j + 1 }); }
      let changed = true;
      while (changed && segs.length > 1) {
        changed = false;
        for (let i = 0; i < segs.length; i++) if (segs[i].e - segs[i].s < 8) {
          const t = i > 0 ? i - 1 : i + 1; segs[t].s = Math.min(segs[t].s, segs[i].s); segs[t].e = Math.max(segs[t].e, segs[i].e); segs.splice(i, 1);
          const m = []; for (const g of segs) { const l = m[m.length - 1]; if (l && l.k === g.k) l.e = g.e; else m.push(g); } segs = m; changed = true; break;
        }
      }
      // ajuste chaque frontière à la mesure près (scores non lissés)
      for (let i = 1; i < segs.length; i++) {
        const A2 = segs[i - 1], B2 = segs[i]; let best = B2.s, bv = -Infinity;
        for (let s = Math.max(A2.s + 1, B2.s - 3); s <= Math.min(B2.e - 1, B2.s + 3); s++) {
          let v = 0; for (let j = Math.max(A2.s, B2.s - 4); j < Math.min(B2.e, B2.s + 4); j++) v += j < s ? raw[j][A2.k] : raw[j][B2.k];
          if (v > bv) { bv = v; best = s; }
        }
        A2.e = best; B2.s = best;
      }
      if (segs.length > 1) {
        keys.length = 0;
        for (const g of segs) {
          // mode du passage : majeur sur k, ou mineur relatif
          let tMaj = 0, tMin = 0; for (let j = g.s; j < g.e; j++) { tMaj += bMaj[j][g.k]; tMin += bMin[j][(g.k + 9) % 12]; }
          const minor = tMin > 1.4 * tMaj;
          keys.push({ b: g.s === 0 ? 0 : down + (g.s - 1) * bpb, pc: minor ? (g.k + 9) % 12 : g.k, mode: minor ? 'min' : 'maj' });
        }
      }
    }
    // 8. Structure : phrases de 4 mesures décrites par leur volume, leur timbre (graves, médiums, aigus),
    // la présence de la basse et l'harmonie ; nouvelle section quand une phrase change nettement des précédentes
    const sections = [];
    const nBarsS = Math.floor((nB - down) / bpb);
    if (nBarsS >= 8) {
      const PL = 4, nP = Math.ceil(nBarsS / PL), sc = [], ch = [], sig = [];
      for (let i = 0; i < nP; i++) {
        const c = new Float64Array(12), bd = new Float64Array(4), cnt = {}; let e = 0, lb = 0, lt = 0;
        const a0 = down + i * PL * bpb, z0 = Math.min(nB, down + (i + 1) * PL * bpb);
        for (let q = a0; q < z0; q++) {
          let n = 0; for (let p = 0; p < 12; p++) n += segT[q * 12 + p];
          if (n > 0) for (let p = 0; p < 12; p++) c[p] += segT[q * 12 + p] / n;
          for (let b = 0; b < 4; b++) bd[b] += segBand[q * 4 + b];
          for (let p = 0; p < 12; p++) { lb += segB[q * 12 + p]; lt += segT[q * 12 + p]; }
          e += segE[q]; cnt[path[q]] = (cnt[path[q]] || 0) + 1;
        }
        const tb = bd[0] + bd[1] + bd[2] + bd[3] || 1, len = Math.max(1, z0 - a0);
        sc.push([Math.log(e / len + 1e-9) * 2, Math.log(bd[0] / tb + 1e-6), Math.log(bd[1] / tb + 1e-6), Math.log(bd[3] / tb + 1e-6), Math.log((lb + 1e-9) / (lt + 1e-9))]);
        let nc = 0; for (let p = 0; p < 12; p++) nc += c[p] * c[p]; nc = Math.sqrt(nc) || 1; for (let p = 0; p < 12; p++) c[p] /= nc;
        ch.push(c);
        const bars = []; for (let j = i * PL; j < Math.min(nBarsS, (i + 1) * PL); j++) { const cc = {}; for (let q = down + j * bpb; q < down + (j + 1) * bpb; q++) cc[path[q]] = (cc[path[q]] || 0) + 1; bars.push(+Object.keys(cc).sort((x2, y2) => cc[y2] - cc[x2])[0]); }
        sig.push(bars);
      }
      const D = sc[0].length;
      for (let q = 0; q < D; q++) {
        let m = 0, v = 0; for (let i = 0; i < nP; i++) m += sc[i][q]; m /= nP;
        for (let i = 0; i < nP; i++) v += (sc[i][q] - m) ** 2; v = Math.sqrt(v / nP) || 1;
        for (let i = 0; i < nP; i++) sc[i][q] = (sc[i][q] - m) / v;
      }
      const cosC = (a1, b1) => { let s2 = 0; for (let p = 0; p < 12; p++) s2 += a1[p] * b1[p]; return s2; };
      const sigSim = (a1, b1) => { let m = 0; for (let t = 0; t < Math.min(a1.length, b1.length); t++) if (a1[t] === b1[t]) m++; return m / Math.max(a1.length, b1.length); };
      const dist = (i, j) => { let d = 0; for (let q = 0; q < D; q++) d += (sc[i][q] - sc[j][q]) ** 2; return Math.sqrt(d / D) + 3 * (1 - cosC(ch[i], ch[j])) + 0.4 * (1 - sigSim(sig[i], sig[j])); };
      const dAdj = []; for (let i = 1; i < nP; i++) dAdj.push(dist(i, i - 1));
      const srt = dAdj.slice().sort((p, q) => p - q), med = srt[Math.floor(srt.length / 2)];
      const thr = Math.max(0.55, med * 1.25);
      const groups = [[0]];
      for (let i = 1; i < nP; i++) {
        const g = groups[groups.length - 1];
        const dg = g.reduce((a1, q) => a1 + dist(i, q), 0) / g.length;
        if (dAdj[i - 1] > thr || dg > thr * 1.25) groups.push([i]); else g.push(i);
      }
      // étiquettes : le volume relatif départage couplets et refrains, les passages calmes et courts deviennent intro, pont ou fin
      const G = groups.map(g => ({ ps: g, s: g[0], e: g[g.length - 1] + 1, en: g.reduce((a1, q) => a1 + sc[q][0], 0) / g.length }));
      const eMin = Math.min.apply(null, G.map(g => g.en)), eMax = Math.max.apply(null, G.map(g => g.en));
      G.forEach((g, i) => {
        const ez = (g.en - eMin) / ((eMax - eMin) || 1);
        let name = ez >= 0.6 ? 'Refrain' : 'Couplet';
        const prevHi = G[i - 1] && (G[i - 1].en - eMin) / ((eMax - eMin) || 1) >= 0.6, nextHi = G[i + 1] && (G[i + 1].en - eMin) / ((eMax - eMin) || 1) >= 0.6;
        if (name === 'Couplet' && i > 1 && i < G.length - 1 && g.s / nP > 0.5 && g.ps.length <= 2 && prevHi && nextHi) name = 'Pont';
        if (i === 0 && g.ps.length <= 2 && ez < 0.4) name = 'Intro';
        if (i === G.length - 1 && i > 0 && g.ps.length <= 2 && ez < 0.4) name = 'Fin';
        sections.push({ b: i === 0 ? 0 : down + g.s * PL * bpb, name });
      });
    }
    prog(1);
    return {
      ver: VERSION + (st ? '+pistes' : ''),
      sections,
      tuning: Math.round(tune * 100),
      keys,
      bpm: Math.round(bpm * 10) / 10,
      beats: beats.map(t => Math.round(t * 1000) / 1000),
      down,
      bpb,
      chords: out,
      key: { pc: keys[0].pc, mode: keys[0].mode },
      duration
    };
  }

  // Transposition de l'audio sans changer la vitesse : vocodeur de phase à verrouillage de phase
  // (les harmoniques gardent leur cohérence, moins d'effet « métallique »), reset de phase sur les attaques,
  // puis rééchantillonnage par sinus cardinal fenêtré
  function pitchShift(x, semis, prog) {
    const a = Math.pow(2, semis / 12), N = 4096, Ha = 1024, Hs = Math.round(Ha * a), win = hann(N), half = N / 2;
    const nF = Math.max(1, Math.ceil((x.length - N) / Ha) + 1), outLen = nF * Hs + N;
    const y = new Float32Array(outLen), norm = new Float32Array(outLen);
    const re = new Float64Array(N), im = new Float64Array(N), mag = new Float64Array(half + 1), ph = new Float64Array(half + 1);
    const prevPh = new Float64Array(half + 1), outPh = new Float64Array(half + 1), prevMag = new Float64Array(half + 1);
    const peaks = new Int32Array(half + 1), owner = new Int32Array(half + 1);
    const TWO = 2 * Math.PI;
    for (let f = 0; f < nF; f++) {
      const s = f * Ha;
      for (let i = 0; i < N; i++) { re[i] = (x[s + i] || 0) * win[i]; im[i] = 0; }
      fftInPlace(re, im);
      let flux = 0, tot = 0;
      for (let k = 0; k <= half; k++) { mag[k] = Math.hypot(re[k], im[k]); ph[k] = Math.atan2(im[k], re[k]); const d = mag[k] - prevMag[k]; if (d > 0) flux += d; tot += mag[k]; }
      const transient = f > 0 && tot > 0 && flux / tot > 0.5;
      // pics du spectre et zone d'influence de chacun
      let np = 0;
      for (let k = 2; k < half - 1; k++) if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1] && mag[k] > mag[k - 2] && mag[k] >= mag[k + 2]) peaks[np++] = k;
      if (np === 0) { peaks[np++] = 1; }
      let p = 0;
      for (let k = 0; k <= half; k++) { while (p + 1 < np && Math.abs(peaks[p + 1] - k) < Math.abs(peaks[p] - k)) p++; owner[k] = peaks[p]; }
      // phase des pics : avancée selon leur vraie fréquence
      for (let q = 0; q < np; q++) {
        const k = peaks[q], om = TWO * k / N;
        if (f === 0 || transient) { outPh[k] = ph[k]; continue; }
        let d = ph[k] - prevPh[k] - om * Ha; d -= TWO * Math.round(d / TWO);
        outPh[k] = outPh[k] + (om + d / Ha) * Hs;
      }
      // les autres raies suivent leur pic (verrouillage de phase)
      for (let k = 0; k <= half; k++) {
        const pk = owner[k];
        const o = (f === 0 || transient) ? ph[k] : (k === pk ? outPh[k] : outPh[pk] + ph[k] - ph[pk]);
        re[k] = mag[k] * Math.cos(o); im[k] = mag[k] * Math.sin(o);
        if (k > 0 && k < half) { re[N - k] = re[k]; im[N - k] = -im[k]; }
      }
      for (let k = 0; k <= half; k++) { if (k !== owner[k] && !(f === 0 || transient)) outPh[k] = outPh[owner[k]] + ph[k] - ph[owner[k]]; else if (f === 0 || transient) outPh[k] = ph[k]; prevPh[k] = ph[k]; prevMag[k] = mag[k]; }
      for (let i = 0; i < N; i++) im[i] = -im[i];
      fftInPlace(re, im);
      const o = f * Hs;
      for (let i = 0; i < N; i++) { y[o + i] += re[i] / N * win[i]; norm[o + i] += win[i] * win[i]; }
      if (prog && f % 200 === 0) prog(0.9 * f / nF);
    }
    for (let i = 0; i < outLen; i++) if (norm[i] > 1e-3) y[i] /= norm[i];
    // rééchantillonnage (Lanczos, 4 lobes) : on relit le signal étiré à la bonne vitesse
    const out = new Float32Array(x.length), L = 4, cut = Math.min(1, 1 / a);
    const lz = t => { if (t === 0) return 1; if (t <= -L || t >= L) return 0; const pt = Math.PI * t; return L * Math.sin(pt) * Math.sin(pt / L) / (pt * pt); };
    const R = Math.ceil(L / cut);
    let ex = 0, eo = 0;
    for (let i = 0; i < out.length; i++) {
      const pos = i * a, j0 = Math.floor(pos); let s2 = 0, ws = 0;
      for (let j = j0 - R + 1; j <= j0 + R; j++) { const wv = lz((pos - j) * cut); s2 += wv * (y[j] || 0); ws += wv; }
      out[i] = ws ? s2 / ws : 0; ex += x[i] * x[i]; eo += out[i] * out[i];
      if (prog && i % 400000 === 0) prog(0.9 + 0.1 * i / out.length);
    }
    let gn = Math.min(2, Math.sqrt(ex / (eo || 1))), pk = 0;
    for (let i = 0; i < out.length; i++) pk = Math.max(pk, Math.abs(out[i] * gn));
    if (pk > 0.99) gn *= 0.99 / pk;
    for (let i = 0; i < out.length; i++) out[i] *= gn;
    return out;
  }
  root.KadansPitch = pitchShift;


  /* ---------- voix : présence du chant (centre stéréo, bande vocale, partiels harmoniques) ---------- */
  function voiceCurve(L, R, sr, prog) {
    const N = 1024, H = 256, w = hann(N), n = L.length, nF = Math.max(1, Math.floor((n - N) / H) + 1), fps = sr / H;
    const k0 = Math.max(2, Math.round(200 * N / sr)), k1 = Math.min(N / 2 - 2, Math.round(3600 * N / sr)), kp1 = Math.round(1800 * N / sr);
    let diff = 0, ref = 0; if (R) for (let i = 0; i < n; i += 97) { diff += Math.abs(L[i] - R[i]); ref += Math.abs(L[i]) + Math.abs(R[i]); }
    const stereo = !!R && diff > ref * 0.02;
    const re = new Float64Array(N), im = new Float64Array(N), cm = new Float64Array(N / 2 + 1);
    const e = new Float32Array(nF), mob = new Float32Array(nF);
    let prevP = [];
    for (let f = 0; f < nF; f++) {
      const o = f * H;
      for (let i = 0; i < N; i++) { const a = L[o + i] || 0, b = R ? (R[o + i] || 0) : a; re[i] = (a + b) * 0.5 * w[i]; im[i] = stereo ? (a - b) * 0.5 * w[i] : 0; }
      fftInPlace(re, im);
      let tot = 1e-12;
      for (let k = k0 - 1; k <= k1 + 1; k++) {
        const zr = re[k], zi = im[k], yr = re[N - k], yi = -im[N - k];
        const mr = (zr + yr) * 0.5, mi = (zi + yi) * 0.5, sr2 = (zi - yi) * 0.5, si = -(zr - yr) * 0.5;
        const m = Math.hypot(mr, mi), s = stereo ? Math.hypot(sr2, si) : 0;
        cm[k] = Math.max(0, m - 1.2 * s);
      }
      for (let k = k0; k <= k1; k++) tot += cm[k] * cm[k];
      e[f] = 10 * Math.log10(tot);
      // pics harmoniques et leur mouvement de hauteur (vibrato, glissés : propres à la voix)
      const pk = [];
      for (let k = k0; k <= kp1; k++) { const c = cm[k]; if (c > cm[k - 1] && c >= cm[k + 1] && c > 1.8 * (cm[k - 2] + cm[k + 2]) * 0.5) { const a1 = Math.log(cm[k - 1] + 1e-12), a2 = Math.log(c + 1e-12), a3 = Math.log(cm[k + 1] + 1e-12), d = 0.5 * (a1 - a3) / (a1 - 2 * a2 + a3 || 1e-9); pk.push({ f: (k + Math.max(-0.5, Math.min(0.5, d))) * sr / N, m: c }); } }
      pk.sort((x, y) => y.m - x.m); if (pk.length > 10) pk.length = 10;
      let sw = 0, sd = 0;
      for (const p of pk) { let best = null, bd = 1e9; for (const q of prevP) { const d = Math.abs(1200 * Math.log2(p.f / q.f)); if (d < bd) { bd = d; best = q; } } if (best && bd < 70) { const wt = Math.sqrt(p.m * best.m); sw += wt; sd += wt * Math.min(40, bd); } }
      mob[f] = sw ? sd / sw : 0; prevP = pk;
      if (prog && (f & 1023) === 0) prog(f / nF);
    }
    const smooth = (x, hw) => { const y = new Float32Array(nF); let acc = 0; const c = new Float64Array(nF + 1); for (let i = 0; i < nF; i++) c[i + 1] = c[i] + x[i]; for (let i = 0; i < nF; i++) { const a = Math.max(0, i - hw), b = Math.min(nF, i + hw + 1); y[i] = (c[b] - c[a]) / (b - a); } return y; };
    const open = (x, hw) => { const er = new Float32Array(nF), y = new Float32Array(nF); for (let f = 0; f < nF; f++) { let m = 1e9; for (let g = Math.max(0, f - hw); g <= Math.min(nF - 1, f + hw); g++) if (x[g] < m) m = x[g]; er[f] = m; } for (let f = 0; f < nF; f++) { let m = -1e9; for (let g = Math.max(0, f - hw); g <= Math.min(nF - 1, f + hw); g++) if (er[g] > m) m = er[g]; y[f] = m; } return y; };
    const es = open(smooth(e, 3), Math.round(0.1 * fps));
    const srt = Array.from(es).sort((a, b) => a - b), lo = srt[Math.floor(nF * 0.1)], hi = srt[Math.floor(nF * 0.95)];
    const ms = smooth(mob, Math.round(0.15 * fps));
    const A0 = new Float32Array(nF);
    for (let f = 0; f < nF; f++) { const en = Math.max(0, Math.min(1, (es[f] - lo) / Math.max(1e-6, hi - lo))), mv = Math.max(0, Math.min(1, (ms[f] - 4) / 10)); A0[f] = en * (0.15 + 0.85 * mv); }
    const act = open(smooth(A0, 2), Math.round(0.08 * fps));
    // départs de phrases : la voix revient après un silence vocal
    const back = Math.round(0.4 * fps), fw = Math.round(0.45 * fps), nb = Math.round(0.25 * fps);
    const rise = new Float32Array(nF);
    for (let f = back; f < nF - 1; f++) {
      let mn = 1e9, dip = 0; for (let g = f - back; g < f; g++) { if (act[g] < mn) mn = act[g]; dip += act[g]; } dip /= back;
      let af = 0, c = 0; for (let g = f; g < Math.min(nF, f + fw); g++) { af += act[g]; c++; } af /= c || 1;
      rise[f] = Math.max(0, af - mn) * Math.max(0, 1 - 1.6 * dip);
    }
    const cands = [];
    for (let f = nb; f < nF - nb; f++) {
      const r0 = rise[f]; if (r0 < 0.06) continue;
      let isMax = true; for (let g = f - nb; g <= f + nb; g++) if (rise[g] > r0 || (g < f && rise[g] === r0)) { isMax = false; break; }
      if (!isMax) continue;
      let st = f; while (st > 0 && act[st - 1] < act[st] - 0.01 && f - st < back) st--;
      const tt = (st * H + N / 2) / sr;
      if (cands.length && tt - cands[cands.length - 1].t < 0.25) { if (r0 > cands[cands.length - 1].s) cands[cands.length - 1] = { t: tt, s: r0 }; } else cands.push({ t: tt, s: r0 });
    }
    const actOut = new Float32Array(Math.ceil(nF / 2)); for (let f = 0; f < nF; f += 2) actOut[f >> 1] = act[f];
    return { cands, act: actOut, fps: fps / 2, stereo };
  }

  // place les lignes de paroles sur les départs détectés (programmation dynamique)
  function alignLines(cands, lines, opt) {
    opt = opt || {};
    const dur = opt.dur || 1e9, Nl = lines.length; if (!Nl) return [];
    let C = cands.slice().sort((a, b) => a.t - b.t);
    const ss = C.map(c => c.s).sort((a, b) => a - b), ref = ss.length ? ss[Math.floor(ss.length * 0.9)] || 1 : 1;
    C = C.map(c => ({ t: c.t, s: Math.min(1.6, c.s / ref) }));
    lines.forEach(l => { if (l.at != null) C.push({ t: l.at, s: 3, anchor: true }); });
    C.sort((a, b) => a.t - b.t);
    const M = C.length; if (!M) return lines.map(() => null);
    // voix déjà présente avant la première ligne : pénalité (le chant ne commence pas avant la 1re ligne)
    const pre = new Float64Array(M);
    if (opt.act && opt.fps) { const a = opt.act, fps = opt.fps, cum = new Float64Array(a.length + 1); for (let i = 0; i < a.length; i++) cum[i + 1] = cum[i] + Math.max(0, a[i] - 0.45) / fps; for (let j = 0; j < M; j++) pre[j] = cum[Math.max(0, Math.min(a.length, Math.floor(C[j].t * fps) - 2))]; }
    let best = null;
    const rates = opt.rates || [0.17, 0.22, 0.28, 0.35, 0.44, 0.56, 0.7];
    for (const sp of rates) {
      const NEG = -1e18, dp = new Float64Array(Nl * M).fill(NEG), bk = new Int32Array(Nl * M).fill(-1);
      const okAt = (i, j) => lines[i].at == null ? !C[j].anchor : (C[j].anchor && Math.abs(C[j].t - lines[i].at) < 1e-6);
      for (let j = 0; j < M; j++) if (okAt(0, j)) dp[j] = C[j].s - 1.5 * pre[j];
      for (let i = 1; i < Nl; i++) {
        const prev = lines[i - 1], e = Math.max(0.8, prev.syl * sp), brk = prev.brk;
        for (let j = 0; j < M; j++) {
          if (!okAt(i, j)) continue;
          let bv = NEG, bj = -1;
          for (let q = j - 1; q >= 0; q--) {
            const d = C[j].t - C[q].t; if (d <= 0.25) continue; if (d > 40) break;
            const pv = dp[(i - 1) * M + q]; if (pv <= NEG / 2) continue;
            const r = Math.log(d / e);
            const pen = r < 0 ? 5 * r * r : (brk ? 0.25 : 1.1) * r * r;
            const sc = pv + C[j].s - 2.2 * pen;
            if (sc > bv) { bv = sc; bj = q; }
          }
          dp[i * M + j] = bv; bk[i * M + j] = bj;
        }
      }
      let bj = -1, bv = -1e18;
      const lastE = Math.max(0.8, lines[Nl - 1].syl * sp);
      for (let j = 0; j < M; j++) { const v0 = dp[(Nl - 1) * M + j]; if (v0 <= -1e17) continue; const tail = dur - C[j].t, pen = tail < lastE ? 5 * Math.pow(Math.log(Math.max(0.05, tail) / lastE), 2) : 0; if (v0 - 2.2 * pen > bv) { bv = v0 - 2.2 * pen; bj = j; } }
      if (bj < 0) continue;
      if (!best || bv > best.v) { const path = new Array(Nl); let j = bj; for (let i = Nl - 1; i >= 0; i--) { path[i] = C[j].t; j = bk[i * M + j]; if (j < 0 && i > 0) { path.fill(null); break; } } best = { v: bv, path, sp }; }
    }
    return best ? best.path : lines.map(() => null);
  }
  root.KadansVoice = voiceCurve;
  root.KadansAlign = alignLines;

  analyse.version = VERSION;
  root.KadansAnalyse = analyse;

  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = function (e) {
      if (e.data && e.data.type === 'voice') {
        try { const r = voiceCurve(e.data.L, e.data.R, e.data.sr, p => root.postMessage({ type: 'progress', p })); root.postMessage({ type: 'done', res: r }, [r.act.buffer]); }
        catch (err) { root.postMessage({ type: 'error', message: String(err && err.message || err) }); }
        return;
      }
      if (e.data && e.data.type === 'pitch') {
        try {
          const chs = e.data.chs, n = chs.length, out = chs.map((c, i) => pitchShift(c, e.data.semis, p => root.postMessage({ type: 'progress', p: (i + p) / n })));
          root.postMessage({ type: 'done', chs: out }, out.map(c => c.buffer));
        } catch (err) { root.postMessage({ type: 'error', message: String(err && err.message || err) }); }
        return;
      }
      try {
        const res = analyse(e.data.samples, e.data.sr, p => root.postMessage({ type: 'progress', p }), e.data.stems);
        root.postMessage({ type: 'done', res });
      } catch (err) {
        root.postMessage({ type: 'error', message: String(err && err.message || err) });
      }
    };
  }
})(typeof self !== 'undefined' ? self : globalThis);
