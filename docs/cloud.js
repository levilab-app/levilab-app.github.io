// LéviLab : connexion à Supabase (comptes, bibliothèque, audios) et à Modal (analyse IA).
(function () {
  'use strict';
  const CFG = window.LEVILAB_CONFIG || {};
  const filled = v => typeof v === 'string' && v && !/XXXX|COLLE_ICI|TON-COMPTE/.test(v);
  const ready = filled(CFG.supabaseUrl) && filled(CFG.supabaseKey) && !!(window.supabase && window.supabase.createClient);
  const sb = ready ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;
  const modalUrl = filled(CFG.modalUrl) ? CFG.modalUrl.replace(/\/+$/, '') : '';
  const BUCKET = 'audio';

  const state = { known: false, uid: null, email: null, role: null, nom: null, partage: false };
  const subs = [];
  const emit = () => subs.forEach(f => { try { f(Object.assign({}, state)); } catch (e) { console.error(e); } });

  async function load(session) {
    const u = session && session.user;
    state.uid = u ? u.id : null; state.email = u ? u.email : null; state.role = null; state.nom = null; state.partage = false;
    if (u) {
      try {
        // corrections_partagees n'existe pas tant que corrections-partagees.sql n'a pas été lancé : on garde alors l'ancien fonctionnement
        const [r, p, cp] = await Promise.all([sb.rpc('mon_role'), sb.from('profils').select('nom').eq('id', u.id).maybeSingle(), sb.rpc('corrections_partagees')]);
        state.partage = !!(cp && !cp.error && cp.data === true);
        state.role = r && !r.error ? (r.data || null) : null;
        state.nom = (p && p.data && p.data.nom) || (u.user_metadata && u.user_metadata.nom) || String(u.email || '').split('@')[0];
      } catch (e) { console.error(e); }
    }
    state.known = true; emit();
  }
  let lastUid;
  if (sb) {
    sb.auth.onAuthStateChange((ev, session) => {
      const id = session && session.user ? session.user.id : null;
      if (id === lastUid && ev !== 'INITIAL_SESSION' && ev !== 'USER_UPDATED') return;
      lastUid = id;
      setTimeout(() => load(session), 0); // pas d'appel Supabase directement dans ce rappel
    });
  }

  const err = (e, fallback) => {
    const m = String((e && (e.message || e.error_description || e.msg)) || '');
    if (/invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
    if (/already registered|already exists/i.test(m)) return 'Un compte existe déjà avec cet e-mail : connecte-toi.';
    if (/password should be at least|weak password/i.test(m)) return 'Mot de passe trop court : 8 caractères minimum.';
    if (/email not confirmed/i.test(m)) return "Ton e-mail n'est pas encore confirmé.";
    if (/rate limit|too many/i.test(m)) return 'Trop de tentatives, réessaie dans quelques minutes.';
    if (/invalid.*email|unable to validate email/i.test(m)) return 'Cette adresse e-mail ne semble pas valide.';
    if (/payload too large|exceeded the maximum allowed size|entity too large/i.test(m)) return 'Fichier trop lourd (50 Mo maximum) : convertis-le en MP3.';
    if (/row-level security|permission denied|not authorized|unauthorized/i.test(m)) return "Ton accès ne permet pas de faire ça.";
    if (/failed to fetch|network/i.test(m)) return 'Connexion impossible : vérifie ton réseau.';
    return fallback || 'Une erreur est survenue, réessaie.';
  };
  const chk = (r, fallback) => { if (r && r.error) { const x = new Error(r.error.message); x.u = err(r.error, fallback); x.raw = r.error; throw x; } return r ? r.data : null; };

  const LV = {
    ready, sb, state, modalReady: !!modalUrl,
    onAuth(fn) { subs.push(fn); if (state.known) fn(Object.assign({}, state)); },

    async signIn(email, password) {
      const r = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (r.error) throw { u: err(r.error, 'Connexion impossible.') };
    },
    async signUp(email, password, nom) {
      const r = await sb.auth.signUp({ email: email.trim(), password, options: { data: { nom: nom.trim().slice(0, 40) } } });
      if (r.error) throw { u: err(r.error, 'Création du compte impossible.') };
      return { needsConfirm: !r.data.session };
    },
    async signOut() { await sb.auth.signOut(); },
    async setName(nom) {
      nom = String(nom || '').trim().slice(0, 40); if (!nom || !state.uid) return;
      chk(await sb.from('profils').upsert({ id: state.uid, nom }), "Le nom n'a pas pu être changé.");
      state.nom = nom; emit();
    },
    async setPassword(pw) { const r = await sb.auth.updateUser({ password: pw }); if (r.error) throw { u: err(r.error, 'Mot de passe non modifié.') }; },

    // ---- bibliothèque ----
    async listSongs() { return chk(await sb.from('chants').select('id,owner,resume,etat:ia->>etat').order('cree_le', { ascending: false }).limit(2000), 'Bibliothèque illisible.') || []; },
    async getSong(id) { return chk(await sb.from('chants').select('id,owner,detail,audio_path,ia' + (state.partage ? ',version,maj_par' : '')).eq('id', id).maybeSingle(), 'Chant illisible.'); },
    async getIA(id) { const d = chk(await sb.from('chants').select('ia').eq('id', id).maybeSingle()); return d ? d.ia : null; },
    async insertSong(row) { chk(await sb.from('chants').insert(row), "L'enregistrement a échoué."); },
    // version : celle que la personne a ouverte. Si quelqu'un a enregistré entre-temps, rien n'est écrit et on renvoie { conflict }
    async updateSong(id, row, version) {
      if (state.partage && version) {
        const r = chk(await sb.from('chants').update(row).eq('id', id).eq('version', version).select('version'), "L'enregistrement a échoué.");
        if (r && r.length) return r[0].version;
        const now = chk(await sb.from('chants').select('version,maj_par').eq('id', id).maybeSingle(), "L'enregistrement a échoué.");
        if (now && now.version !== version) throw { conflict: true, version: now.version, par: now.maj_par, u: "Quelqu'un d'autre a enregistré ce chant entre-temps." };
        throw { u: now ? "Enregistrement refusé : ton accès ne permet pas de modifier ce chant." : 'Ce chant a été supprimé.' };
      }
      const d = chk(await sb.from('chants').update(row).eq('id', id).select('id'), "L'enregistrement a échoué.");
      if (!d || !d.length) throw { u: "Enregistrement refusé : ce chant n'est pas à toi, ou il a été supprimé." };
    },
    async deleteSong(id, owner) {
      chk(await sb.from('chants').delete().eq('id', id), 'La suppression a échoué.');
      try {
        const st = sb.storage.from(BUCKET), dir = `${owner}/${id}`;
        const l = await st.list(dir, { limit: 100 });
        if (l.data && l.data.length) await st.remove(l.data.map(f => `${dir}/${f.name}`));
      } catch (e) {}
    },
    async profiles(ids) {
      ids = Array.from(new Set(ids.filter(x => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x))));
      if (!ids.length) return {};
      const d = chk(await sb.from('profils').select('id,nom').in('id', ids)) || [];
      const o = {}; d.forEach(p => { o[p.id] = { name: p.nom, isMe: p.id === state.uid }; }); return o;
    },
    watch(fn) {
      let t = null;
      const ch = sb.channel('lib-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'chants' }, p => { clearTimeout(t); t = setTimeout(() => fn(p), 400); })
        .subscribe();
      return () => { try { sb.removeChannel(ch); } catch (e) {} };
    },

    // ---- audios ----
    async upload(path, blob, type) {
      chk(await sb.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: type || blob.type || 'audio/mpeg', cacheControl: '3600' }), "L'envoi de l'audio a échoué.");
    },
    async download(path) {
      const r = await sb.storage.from(BUCKET).download(path);
      if (r.error || !r.data) throw { u: "L'audio de ce chant est introuvable." };
      return r.data;
    },

    // ---- membres (administration) ----
    async listMembers() { return chk(await sb.from('membres').select('email,role,ajoute_le').order('ajoute_le')) || []; },
    async addMember(email) {
      email = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw { u: 'Adresse e-mail invalide.' };
      const r = await sb.from('membres').insert({ email });
      if (r.error && !/duplicate/i.test(r.error.message)) throw { u: err(r.error, "L'ajout a échoué.") };
    },
    async removeMember(email) { chk(await sb.from('membres').delete().eq('email', email), 'Le retrait a échoué.'); },

    // ---- analyse IA (Modal) ----
    analyse(id, langue) { return callModal('/analyse', { chant: id, langue: langue || null }); },
    // piano et guitare séparés, à la demande (résultat rangé dans ia.detail)
    separer(id) { return callModal('/separer', { chant: id }); },
    // calage des paroles mot à mot sur la piste voix (une ligne de texte par ligne de paroles, '' pour les autres)
    caler(id, lignes) { return callModal('/caler', { chant: id, lignes }); }
  };
  async function callModal(path, body) {
    if (!modalUrl) throw { u: "L'analyse IA n'est pas encore branchée (adresse Modal manquante dans config.js)." };
    const s = await sb.auth.getSession(), tok = s.data && s.data.session && s.data.session.access_token;
    if (!tok) throw { u: 'Connecte-toi pour lancer une analyse.' };
    let r;
    try {
      r = await fetch(modalUrl + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) });
    } catch (e) { throw { u: "Le serveur d'analyse ne répond pas. Réessaie dans un instant." }; }
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw { u: (j && typeof j.detail === 'string') ? j.detail : r.status === 404 ? "Le serveur d'analyse n'a pas encore cette fonction : il doit être mis à jour." : "Le serveur d'analyse a refusé la demande." };
    return j;
  }
  if (!ready) setTimeout(() => { state.known = true; emit(); }, 0);
  window.LV = LV;
})();
