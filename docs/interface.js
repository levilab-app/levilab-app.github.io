// LéviLab : habillage « verre » (fond vivant, pastilles qui glissent, tuiles de lecture) et sons de l'interface.
// Ne touche à aucune donnée : il observe la page et ajoute seulement de l'apparence et du son.
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const root = document.documentElement;

  /* ---------- réglages propres à l'interface (cet appareil) ---------- */
  const UI = { snd: true, vol: 0.6 };
  try { Object.assign(UI, JSON.parse(localStorage.getItem('levilab-ui') || '{}')); } catch (e) {}
  const saveUI = () => { try { localStorage.setItem('levilab-ui', JSON.stringify(UI)); } catch (e) {} };

  /* ---------- fond vivant ---------- */
  const aura = document.createElement('div'); aura.className = 'aura'; aura.setAttribute('aria-hidden', 'true'); aura.innerHTML = '<i></i><i></i><i></i><i></i>';
  document.body.prepend(aura);
  // dégradé du logo
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true'); defs.style.position = 'absolute';
  defs.innerHTML = '<defs><linearGradient id="lvlogo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6a86ff"/><stop offset="1" stop-color="#2445e0"/></linearGradient></defs>';
  document.body.prepend(defs);

  /* ---------- pastille sous l'onglet choisi (barre du bas sur téléphone) ---------- */
  const tb = $('.tabbar');
  if (tb) { const p = document.createElement('i'); p.className = 'tbpill'; p.setAttribute('aria-hidden', 'true'); tb.prepend(p); }
  function tabPill() {
    if (!tb) return; const a = $('a.on', tb), p = $('.tbpill', tb); if (!p) return;
    if (!a || !a.offsetWidth) { p.style.width = '0'; return; }
    p.style.width = a.offsetWidth + 'px'; p.style.transform = `translateX(${a.offsetLeft}px)`;
  }
  if (tb) new MutationObserver(tabPill).observe(tb, { subtree: true, attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', tabPill); requestAnimationFrame(tabPill);

  /* ---------- réglages de lecture en tuiles ---------- */
  const more = $('#tpmore');
  if (more && !$('.tpg', more)) {
    const g = document.createElement('div'); g.className = 'tpg';
    Array.from(more.children).forEach(c => { if (!c.classList.contains('tp-more-hd')) g.appendChild(c); });
    more.appendChild(g);
  }
  // remplissage des curseurs (la partie à gauche du pouce)
  const fill = r => { const a = +r.min || 0, b = +r.max || 1, v = +r.value; r.style.setProperty('--p', ((v - a) / (b - a) * 100).toFixed(1) + '%'); };
  const fillAll = () => $$('input[type=range]:not(.seek)').forEach(fill);
  // les réglettes du mixeur aussi (reconstruites par app.js : on les suit)
  document.addEventListener('input', e => { if (e.target.type === 'range' && !e.target.classList.contains('seek')) fill(e.target); }, true);
  const mb = $('#mixbox'); if (mb) new MutationObserver(() => $$('.mxr input[type=range]', mb).forEach(fill)).observe(mb, { childList: true, subtree: true });
  if (more) {
    new MutationObserver(() => { if (more.classList.contains('open')) { fillAll(); setTimeout(fillAll, 60); } }).observe(more, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('change', fillAll, true);
  }

  /* ---------- listes déroulantes en verre (Chrome récent) ----------
     La valeur choisie est montrée dans <button><selectedcontent> : c'est ce qui permet de couper un nom long par « … »
     au lieu de le laisser passer sous la flèche. app.js réécrit parfois les choix d'une liste : on remet le bouton. */
  if (window.CSS && CSS.supports('appearance', 'base-select')) {
    const dress = sel => {
      if (sel.querySelector(':scope>button')) return;
      const b = document.createElement('button'); b.type = 'button'; /* sinon, dans un formulaire, toucher la liste l'envoyait (enregistrement immédiat) */ b.appendChild(document.createElement('selectedcontent')); sel.prepend(b);
    };
    $$('select').forEach(dress);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.target.tagName === 'SELECT') { dress(m.target); continue; }
        for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.tagName === 'SELECT') dress(n); else if (n.firstElementChild) for (const x of n.getElementsByTagName('select')) dress(x); }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  /* ---------- lecteur flottant : la place qu'il prend, pour que la grille ne passe pas dessous à la fin ---------- */
  const tp = $('.transport'), sb = $('#sbody');
  if (tp && sb && window.ResizeObserver) new ResizeObserver(() => root.style.setProperty('--tph', Math.ceil(tp.offsetHeight) + 'px')).observe(tp); // sur la page : app.js réécrit le style de #sbody

  /* ---------- vignettes de tonalité : une couleur par note, comme des pochettes ---------- */
  const PC = { Do: 0, 'Do♯': 1, 'Ré♭': 1, Ré: 2, 'Ré♯': 3, 'Mi♭': 3, Mi: 4, Fa: 5, 'Fa♯': 6, 'Sol♭': 6, Sol: 7, 'Sol♯': 8, 'La♭': 8, La: 9, 'La♯': 10, 'Si♭': 10, Si: 11,
    C: 0, 'C♯': 1, 'D♭': 1, D: 2, 'D♯': 3, 'E♭': 3, E: 4, F: 5, 'F♯': 6, 'G♭': 6, G: 7, 'G♯': 8, 'A♭': 8, A: 9, 'A♯': 10, 'B♭': 10, B: 11 };
  // teintes choisies à la main (dans l'ordre des quintes, deux tonalités voisines se ressemblent)
  const HUES = [228, 262, 200, 290, 168, 318, 150, 345, 24, 190, 40, 245];
  function keyColor(el) {
    const b = $('b', el); if (!b) return; const t = b.textContent.trim().replace(/m$/, ''), minor = /m$/.test(b.textContent.trim()), pc = PC[t];
    if (pc == null) return; const h = HUES[(pc * 7) % 12], s = minor ? 62 : 76, l1 = minor ? 52 : 64, l2 = minor ? 36 : 47;
    el.style.setProperty('--kc1', `hsl(${h} ${s}% ${l1}%)`); el.style.setProperty('--kc2', `hsl(${h + 8} ${s + 6}% ${l2}%)`);
  }
  const lg = $('#lgrid');
  if (lg) new MutationObserver(() => $$('.skey', lg).forEach(keyColor)).observe(lg, { childList: true, subtree: true });

  /* ---------- lecture en cours : le fond s'immobilise, les sons de l'interface se taisent ---------- */
  const pl = $('#tplay');
  const playing = () => !!(window.LVA && window.LVA.playing && window.LVA.playing());
  if (pl) new MutationObserver(() => { root.dataset.playing = playing() ? '1' : '0'; wake(root.dataset.playing === '1'); }).observe(pl, { attributes: true, attributeFilter: ['aria-label'] });

  /* ---------- écran allumé pendant la lecture (Wake Lock : Android, iPhone iOS 16.4+, ordinateurs) ----------
     Demandé à chaque lecture, rendu à la pause ; le système le reprend quand on change d'appli : on le redemande au retour. */
  let lock = null, want = false;
  const awake = () => { root.dataset.awake = lock ? '1' : '0'; };
  async function wake(on) {
    want = on;
    try {
      if (on && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        const l = await navigator.wakeLock.request('screen');
        if (!want) { l.release(); } else { lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; awake(); }); }
      } else if (!on && lock) { const l = lock; lock = null; await l.release(); }
    } catch (e) { lock = null; } // refusé (économie d'énergie, navigateur ancien) : rien ne change
    awake();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && want) wake(true); });

  /* ---------- sons de l'interface : fabriqués ici, très doux, jamais pendant un chant ---------- */
  let AC = null, OUT = null;
  function ac() {
    if (!AC) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
      AC = new A({ latencyHint: 'interactive' }); OUT = AC.createGain(); OUT.connect(AC.destination);
    }
    if (AC.state === 'suspended') AC.resume().catch(() => {});
    OUT.gain.value = UI.vol * UI.vol * 1.4; return AC;
  }
  function tone(f, t, dur, g, type, f2) {
    const c = AC, o = c.createOscillator(), a = c.createGain(), lp = c.createBiquadFilter();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur * 0.6);
    lp.type = 'lowpass'; lp.frequency.value = 5200;
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.004); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(a); a.connect(OUT); o.start(t); o.stop(t + dur + 0.02);
  }
  // petite cloche de verre : un fondamental et deux partiels inharmoniques qui s'éteignent vite
  function glass(f, t, g) { tone(f, t, 0.55, g); tone(f * 2.76, t, 0.18, g * 0.25); tone(f * 5.4, t, 0.07, g * 0.08); }
  const SOUNDS = {
    tap: t => tone(1900, t, 0.035, 0.03, 'sine', 1500),
    tab: t => tone(1300, t, 0.05, 0.026, 'triangle', 1100),
    open: t => { tone(420, t, 0.16, 0.03, 'sine', 760); tone(1500, t + 0.03, 0.05, 0.012); },
    close: t => tone(760, t, 0.14, 0.026, 'sine', 420),
    ok: t => { glass(1046.5, t, 0.04); glass(1568, t + 0.085, 0.035); },
    save: t => { glass(784, t, 0.035); glass(1174.7, t + 0.07, 0.03); glass(1568, t + 0.14, 0.026); },
    err: t => { tone(330, t, 0.12, 0.045, 'triangle'); tone(277, t + 0.13, 0.16, 0.045, 'triangle'); },
    done: t => [1046.5, 1318.5, 1568, 2093].forEach((f, i) => glass(f, t + i * 0.075, 0.028)),
    loop: t => { tone(1200, t, 0.04, 0.026); tone(1650, t + 0.07, 0.05, 0.026); },
  };
  const BUZZ = { tap: 6, tab: 6, ok: [8, 50, 12], save: [8, 50, 12], err: [12, 60, 12], done: [8, 40, 8, 40, 14], loop: 8, open: 5, close: 5 };
  let last = 0;
  function play(k) {
    if (!UI.snd || playing() || document.hidden) return;
    const now = performance.now(); if (now - last < 45) return; last = now;
    try { const c = ac(); if (c && SOUNDS[k]) SOUNDS[k](c.currentTime + 0.005); } catch (e) {}
    try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(BUZZ[k] || 6); } catch (e) {}
  }

  /* ---------- quand jouer quel son ---------- */
  const IMPORTANT = '.btn.pri,#bedit,#bdeg,#bdoubt,.stabs button,.tabbar a,.nav a,#bmenu,.chip,.seg button';
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('button,a,[role=tab]'); if (!b || b.disabled) return;
    if (b.closest('.stabs,.tabbar,.nav,.seg')) play('tab'); else if (b.matches(IMPORTANT)) play('tap');
  }, true);
  // ouverture et fermeture des panneaux
  const watchOpen = (el, isOpen) => { if (!el) return; let was = isOpen(); new MutationObserver(() => { const o = isOpen(); if (o !== was) { play(o ? 'open' : 'close'); if (o) pop(el); } was = o; }).observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] }); };
  watchOpen(more, () => more.classList.contains('open'));
  watchOpen($('#smenu'), () => !$('#smenu').hidden);
  watchOpen($('#sheet'), () => !$('#sheet').hidden);
  watchOpen($('#ed'), () => !$('#ed').hidden);
  // boucle activée
  const bl = $('#bloop'); if (bl) new MutationObserver(() => { if (bl.getAttribute('aria-pressed') === 'true') play('loop'); }).observe(bl, { attributes: true, attributeFilter: ['aria-pressed'] });
  // messages : validation, enregistrement, erreur, fin d'analyse
  function onToast(m) {
    const s = String(m || '').toLowerCase();
    if (/impossible|échou|n'a pas pu|ne répond pas|illisible|refusé|ne sait pas/.test(s)) play('err');
    else if (/^analyse (ia )?terminée|^nouvelle analyse prête|séparés/.test(s)) play('done');
    else if (/^chant enregistré|ajoutés? à la bibliothèque/.test(s)) play('save');
    else if (/validés?\.|validé\.|vérifiée|sont vérifiés|: appliqué\.|^structure appliquée/.test(s)) play('ok');
  }
  const ts = $('#toast'); if (ts) new MutationObserver(() => { if (ts.classList.contains('on')) onToast(ts.textContent); }).observe(ts, { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true });
  // grille vérifiée : la grande coche
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('bigok')) play('done'); }).observe(document.body, { childList: true });

  /* ---------- apparition à ressort des panneaux ---------- */
  function pop(el, cls) { cls = cls || 'lvin'; if (!el || root.dataset.rm === '1') return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 650); }
  // changement de page (Chants, Ajouter, Studio, Academy)
  // (le changement de page est animé une seule fois, par route() dans app.js : une deuxième animation ici faisait trembler l'affichage)
  // fin d'une analyse : le bloc IA rebondit
  const sia = $('#sia');
  if (sia) { let was = ''; new MutationObserver(() => { const t = sia.textContent; if (/terminée|séparés|prêtes/i.test(t) && !/terminée|séparés|prêtes/i.test(was)) pop(sia, 'lvpop'); was = t; }).observe(sia, { childList: true, subtree: true }); }

  /* ---------- réglage « Sons de l'interface » ---------- */
  const ts1 = $('#tuis'), tv = $('#tuiv');
  function syncUI() { if (ts1) ts1.checked = UI.snd; if (tv) { tv.value = UI.vol; tv.disabled = !UI.snd; fill(tv); } }
  if (ts1) ts1.addEventListener('change', () => { UI.snd = ts1.checked; saveUI(); syncUI(); if (UI.snd) play('ok'); });
  if (tv) { tv.addEventListener('input', () => { UI.vol = +tv.value; saveUI(); }); tv.addEventListener('change', () => play('ok')); }
  syncUI(); fillAll();

  window.LVUI = { play, toast: onToast, keyColor };
})();
