// LéviLab : mesure de la détection. Compare une grille détectée à une grille vérifiée, seconde par seconde.
// Une grille : { beats: [secondes], chords: [{b, e, r, q, bs}], bpb, down, key, keys: [{b, pc, mode}] }
(function (root) {
  'use strict';
  const MM = { '': 'M', '7': 'M', maj7: 'M', '6': 'M', add9: 'M', '9': 'M', maj9: 'M', '13': 'M', m: 'm', m7: 'm', m9: 'm', m6: 'm', N: 'N' }; // sus et dim : ni majeur ni mineur
  const clampB = (b, g) => Math.max(0, Math.min(g.beats.length - 1, b));
  const spans = g => g.chords.map(c => ({ s: g.beats[clampB(c.b, g)], e: g.beats[clampB(c.e, g)], c })).filter(x => x.e > x.s).sort((a, b) => a.s - b.s);
  const keySpans = g => {
    const ks = Array.isArray(g.keys) && g.keys.length ? g.keys : g.key ? [{ b: 0, pc: g.key.pc, mode: g.key.mode }] : [], end = g.beats[g.beats.length - 1];
    return ks.map((k, i) => ({ s: i ? g.beats[clampB(k.b, g)] : g.beats[0], e: i + 1 < ks.length ? g.beats[clampB(ks[i + 1].b, g)] : end, c: k })).filter(x => x.e > x.s);
  };
  // parcourt les deux suites et appelle fn(élément vérifié, élément détecté ou null, durée)
  function overlap(A, B, fn) {
    let j = 0;
    for (const a of A) {
      let t = a.s;
      while (j > 0 && B[j - 1].e > a.s) j--;
      while (t < a.e - 1e-9) {
        while (j < B.length && B[j].e <= t + 1e-9) j++;
        const b = B[j];
        if (!b || b.s >= a.e) { fn(a.c, null, a.e - t); break; }
        if (b.s > t) { fn(a.c, null, b.s - t); t = b.s; }
        const z = Math.min(a.e, b.e); fn(a.c, b.c, z - t); t = z;
      }
    }
  }
  // F-mesure : repères communs à 70 ms près, chacun utilisé une seule fois
  function fmes(ref, est, tol) {
    let i = 0, j = 0, hit = 0;
    while (i < ref.length && j < est.length) { const d = est[j] - ref[i]; if (Math.abs(d) <= tol) { hit++; i++; j++; } else if (d < 0) j++; else i++; }
    return ref.length + est.length ? 2 * hit / (ref.length + est.length) : 0;
  }
  const downs = g => g.beats.filter((t, i) => ((i - g.down) % g.bpb + g.bpb) % g.bpb === 0);
  function compare(ref, est) {
    const a = { dur: 0, root: 0, mm: 0, mmDur: 0, exact: 0, full: 0, rich: 0, inv: 0, invOk: 0 };
    overlap(spans(ref), spans(est), (r, e, d) => {
      const rN = r.q === 'N', eN = e && e.q === 'N', same = !!e && (rN ? eN : !eN && r.r === e.r), bassR = r.bs == null ? r.r : r.bs;
      a.dur += d; if (same) a.root += d;
      if (MM[r.q]) { a.mmDur += d; if (same && MM[r.q] === MM[e.q]) a.mm += d; }
      if (same && r.q === e.q) { a.exact += d; if (rN || bassR === (e.bs == null ? e.r : e.bs)) a.full += d; }
      if (!['', 'm', 'N'].includes(r.q)) a.rich += d;
      if (!rN && bassR !== r.r) { a.inv += d; if (same && bassR === (e.bs == null ? e.r : e.bs)) a.invOk += d; }
    });
    let kd = 0, kOk = 0;
    overlap(keySpans(ref), keySpans(est), (r, e, d) => { kd += d; if (e && r.pc === e.pc && r.mode === e.mode) kOk += d; });
    return Object.assign(a, { key: kOk, keyDur: kd, beatF: fmes(ref.beats, est.beats, 0.07), downF: fmes(downs(ref), downs(est), 0.07) });
  }
  // moyenne de plusieurs chants : les accords comptent à la durée, les temps chant par chant
  function total(list) {
    const S = k => list.reduce((x, r) => x + r[k], 0), pc = (n, d) => d > 0 ? n / d : null, n = list.length;
    return { n, dur: S('dur'), root: pc(S('root'), S('dur')), mm: pc(S('mm'), S('mmDur')), exact: pc(S('exact'), S('dur')), full: pc(S('full'), S('dur')),
      rich: pc(S('rich'), S('dur')), inv: pc(S('invOk'), S('inv')), key: pc(S('key'), S('keyDur')), beat: pc(S('beatF'), n), down: pc(S('downF'), n) };
  }
  root.LVScore = { compare, total };
})(typeof self !== 'undefined' ? self : globalThis);
