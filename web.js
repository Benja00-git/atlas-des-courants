// Version web de l'atlas, à charger avant app.js.
// Les fiches viennent des fichiers de data/ et se lisent seulement. Le suivi de lecture est gardé dans ce navigateur
// (localStorage) ; si le visiteur se connecte avec GitHub, il est aussi copié dans un Gist secret de son compte, qui
// le suit d'un appareil à l'autre. L'objet rendu a la même forme que la base d'un artefact Claude :
// collection(nom).onSnapshot(suite, erreur), doc(chemin).set(document) et doc(chemin).delete().
(() => {
  'use strict';
  // Même ordre que tools/corpus.js : une fiche présente dans deux fichiers est complétée champ par champ.
  const FICHIERS = ['economie', 'arts', 'civilisations', 'philosophie', 'politique'];
  const COLLS = ['familles', 'courants', 'personnes', 'oeuvres', 'evenements'];
  const CLE = 'atlas-courants:lectures';
  const META = Object.freeze({ fromCache: false, hasPendingWrites: false });

  const erreur = (code) => Object.assign(new Error(code), { code });
  const instantane = (paires) => {
    const docs = paires.map(([id, d]) => ({ id, exists: true, data: () => d, metadata: META }));
    return { docs, size: docs.length, empty: !docs.length, metadata: META };
  };

  /* ---------- Fiches ---------- */
  const lireFichier = async (nom) => {
    const r = await fetch(`data/${nom}.json`);
    if (!r.ok) throw erreur(`http_${r.status}`);
    return r.json();
  };
  let corpus = null; // un seul chargement, partagé par les cinq collections
  const charger = () => {
    if (!corpus) {
      corpus = Promise.all(FICHIERS.map(lireFichier)).then((parts) => {
        const tout = Object.fromEntries(COLLS.map((c) => [c, new Map()]));
        for (const part of parts) for (const c of COLLS) for (const { id, ...reste } of part[c] || []) tout[c].set(id, { ...tout[c].get(id), ...reste });
        return tout;
      });
    }
    return corpus;
  };

  /* ---------- Suivi de lecture, dans ce navigateur ---------- */
  const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const lireCle = (cle) => {
    const texte = localStorage.getItem(cle);
    return texte ? objet(JSON.parse(texte)) : {};
  };
  const ecrireCle = (cle, v) => {
    try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) { throw erreur(e && e.name === 'QuotaExceededError' ? 'quota_exceeded' : 'unavailable'); }
  };
  const lire = () => lireCle(CLE);
  // Pour la synchronisation : quand chaque élément a été changé ou retiré ici (millisecondes).
  const CLE_SYNC = 'atlas-courants:lectures:sync';
  const lireSync = () => { const s = lireCle(CLE_SYNC); return { maj: objet(s.maj), sup: objet(s.sup) }; };

  const abonnes = new Set();
  const prevenir = () => setTimeout(() => abonnes.forEach((f) => f()), 0);
  // Un autre onglet a changé le suivi.
  addEventListener('storage', (e) => { if (e.key === CLE || e.key === null) prevenir(); });
  // Le suivi est relu juste avant d'être écrit : deux onglets ouverts ne s'effacent pas l'un l'autre.
  const ecrire = async (id, doc) => {
    const m = lire();
    const s = lireSync();
    const t = Date.now();
    if (doc === undefined) { delete m[id]; delete s.maj[id]; s.sup[id] = t; } else { m[id] = doc; s.maj[id] = t; delete s.sup[id]; }
    ecrireCle(CLE, m);
    ecrireCle(CLE_SYNC, s);
    prevenir();
    gh.aEnvoyer();
  };

  const db = {
    collection(nom) {
      return {
        onSnapshot(suite, echec) {
          const rate = (e) => { if (echec) echec(e); };
          if (nom !== 'lectures') {
            charger().then((tout) => suite(instantane([...tout[nom]])), rate);
            return () => {};
          }
          const envoyer = () => {
            let paires;
            try { paires = Object.entries(lire()); } catch (e) { rate(e); return; }
            suite(instantane(paires));
          };
          abonnes.add(envoyer);
          setTimeout(envoyer, 0);
          return () => abonnes.delete(envoyer);
        },
      };
    },
    doc(chemin) {
      const [nom, id] = chemin.split('/');
      const sur = async (d) => { if (nom !== 'lectures') throw erreur('permission_denied'); return ecrire(id, d); };
      return { id, path: chemin, set: (d) => sur(d), delete: () => sur(undefined) };
    },
  };

  /* ---------- Connexion avec GitHub : le suivi dans un Gist secret du visiteur ---------- */
  // Deux façons de se connecter, comme dans l'app Ascension :
  // - par défaut, le visiteur colle un jeton d'accès GitHub limité à ses Gists, qu'il crée lui-même sur github.com ;
  // - si tools/site.json donne une application OAuth et son relais (voir relais/README.md), un clic suffit.
  // Rempli par tools/site.js depuis tools/site.json.
  const GITHUB = { client: "", relais: "" };
  const OAUTH = !!(GITHUB.client && GITHUB.relais);
  const NOUVEAU_JETON = 'https://github.com/settings/tokens/new?scopes=gist&description=Atlas%20des%20courants';
  const API = 'https://api.github.com';
  const NOM_GIST = 'atlas-des-courants-lectures.json';
  const CLE_COMPTE = 'atlas-courants:github'; // { jeton, login, gist }
  const CLE_ETAT = 'atlas-courants:github:etat'; // sessionStorage, le temps de l'aller-retour sur github.com
  const OUBLI = 180 * 864e5; // une suppression est retenue six mois, le temps que tous les appareils l'apprennent

  const gh = (() => {
    const actif = true;
    let compte = actif ? lireCompte() : null;
    let statut = compte ? 'Connexion…' : '';
    let derniere = 0; // dernière synchronisation réussie
    let enCours = null;
    let encore = false;
    let minuterie = 0;
    let sale = false; // un changement d'ici n'est pas encore dans le Gist
    const ecouteurs = new Set();
    const annoncer = () => ecouteurs.forEach((f) => f());

    function lireCompte() {
      try { const c = lireCle(CLE_COMPTE); return c.jeton && c.login ? c : null; } catch { return null; }
    }
    const garderCompte = () => { if (compte) ecrireCle(CLE_COMPTE, compte); else localStorage.removeItem(CLE_COMPTE); };

    const appel = async (chemin, options = {}) => {
      const r = await fetch(`${API}${chemin}`, {
        ...options,
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${compte.jeton}`, 'X-GitHub-Api-Version': '2022-11-28', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
      });
      if (r.status === 401) throw erreur('github_401');
      if (!r.ok) throw erreur(`github_${r.status}`);
      return r.status === 204 ? null : r.json();
    };

    /* Fusion : pour chaque élément, la version la plus récente gagne, qu'elle soit un ajout, un changement ou un retrait. */
    const etatDe = (lectures, maj, sup, k) => {
      if (k in lectures) return { doc: lectures[k], t: Number(maj[k]) || 0 };
      if (k in sup) return { doc: undefined, t: Number(sup[k]) || 0 };
      return null;
    };
    const fusion = (a, b) => {
      const sortie = { lectures: {}, maj: {}, sup: {} };
      const cles = new Set([...Object.keys(a.lectures), ...Object.keys(a.sup), ...Object.keys(b.lectures), ...Object.keys(b.sup)]);
      const limite = Date.now() - OUBLI;
      for (const k of cles) {
        const x = etatDe(a.lectures, a.maj, a.sup, k);
        const y = etatDe(b.lectures, b.maj, b.sup, k);
        const g = !y || (x && x.t >= y.t) ? x : y; // à égalité, cet appareil l'emporte
        if (g.doc !== undefined) { sortie.lectures[k] = g.doc; if (g.t) sortie.maj[k] = g.t; } else if (g.t > limite) sortie.sup[k] = g.t;
      }
      return sortie;
    };
    const ici = () => { const s = lireSync(); return { lectures: lire(), maj: s.maj, sup: s.sup }; };
    const contenu = (v) => JSON.stringify({ atlas: 'Atlas des courants', version: 1, lectures: v.lectures, maj: v.maj, supprimes: v.sup }, null, 1);
    const stable = (v) => JSON.stringify(v, Object.keys(v).sort());
    const pareil = (a, b) => stable(a.lectures) === stable(b.lectures) && stable(a.maj) === stable(b.maj) && stable(a.sup) === stable(b.sup);

    const lireGist = async (g) => {
      const f = g.files && g.files[NOM_GIST];
      if (!f) return null;
      let texte = f.content;
      if (f.truncated || texte == null) texte = await (await fetch(f.raw_url)).text();
      const v = objet(JSON.parse(texte || '{}'));
      return { lectures: objet(v.lectures), maj: objet(v.maj), sup: objet(v.supprimes) };
    };
    const trouverGist = async () => {
      for (let page = 1; page <= 30; page++) {
        const liste = await appel(`/gists?per_page=100&page=${page}`);
        const g = liste.find((x) => x.files && x.files[NOM_GIST]);
        if (g) return g.id;
        if (liste.length < 100) return null;
      }
      return null;
    };

    // Lit le Gist, le fusionne avec ce navigateur, puis met à jour l'un et l'autre si besoin.
    const unPassage = async () => {
      let g = null;
      if (compte.gist) {
        try { g = await appel(`/gists/${compte.gist}`); } catch (e) { if (e.code !== 'github_404') throw e; }
      }
      if (!g) {
        const id = await trouverGist();
        if (id) g = await appel(`/gists/${id}`);
      }
      const distant = (g && (await lireGist(g))) || { lectures: {}, maj: {}, sup: {} };
      sale = false;
      const local = ici(); // relu après l'attente du réseau : rien de ce qui a été coché entre-temps ne se perd
      const tout = fusion(local, distant);
      if (!pareil(tout, local)) {
        ecrireCle(CLE, tout.lectures);
        ecrireCle(CLE_SYNC, { maj: tout.maj, sup: tout.sup });
        prevenir();
      }
      if (!g) {
        g = await appel('/gists', { method: 'POST', body: JSON.stringify({ description: 'Mon suivi de lecture de l’Atlas des courants', public: false, files: { [NOM_GIST]: { content: contenu(tout) } } }) });
      } else if (!pareil(tout, distant)) {
        await appel(`/gists/${g.id}`, { method: 'PATCH', body: JSON.stringify({ files: { [NOM_GIST]: { content: contenu(tout) } } }) });
      }
      if (compte && compte.gist !== g.id) { compte.gist = g.id; garderCompte(); }
    };

    const synchroniser = async () => {
      if (!compte) return;
      if (enCours) { encore = true; return enCours; }
      clearTimeout(minuterie);
      statut = 'Synchronisation…';
      annoncer();
      enCours = (async () => {
        try {
          do { encore = false; await unPassage(); } while (encore && compte);
          derniere = Date.now();
          statut = '';
        } catch (e) {
          sale = true;
          if (e.code === 'github_401') { compte = null; garderCompte(); statut = 'Votre connexion à GitHub a expiré ou a été retirée : reconnectez-vous. Votre suivi reste dans ce navigateur.'; } else statut = 'Synchronisation impossible pour le moment (réseau ou GitHub). Votre suivi est gardé ici et sera envoyé plus tard.';
        } finally { enCours = null; annoncer(); }
      })();
      return enCours;
    };
    const aEnvoyer = () => {
      if (!compte) return;
      sale = true;
      clearTimeout(minuterie);
      minuterie = setTimeout(synchroniser, 1500);
    };

    // Connexion par jeton collé : il est vérifié auprès de GitHub avant d'être gardé.
    const avecJeton = async (saisie) => {
      const jeton = String(saisie || '').trim();
      if (!/^[\w-]{20,255}$/.test(jeton)) return 'Ce texte ne ressemble pas à un jeton GitHub. Il commence d’habitude par « ghp_ » ou « github_pat_ ».';
      compte = { jeton, login: '', gist: null };
      statut = 'Connexion…';
      annoncer();
      try {
        compte.login = (await appel('/user')).login;
        await appel('/gists?per_page=1'); // le jeton peut-il lire les Gists ?
      } catch (e) {
        compte = null;
        statut = '';
        annoncer();
        if (e.code === 'github_401') return 'GitHub refuse ce jeton : il est faux, expiré ou révoqué.';
        if (e.code === 'github_403' || e.code === 'github_404') return 'Ce jeton n’a pas accès aux Gists. Créez-en un avec la case « gist » cochée.';
        return 'GitHub ne répond pas pour le moment. Réessayez dans un moment.';
      }
      garderCompte();
      await synchroniser();
      return '';
    };

    const connecter = () => {
      const etat = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem(CLE_ETAT, etat);
      const retour = location.origin + location.pathname;
      const q = new URLSearchParams({ client_id: GITHUB.client, scope: 'gist', state: etat, redirect_uri: retour, allow_signup: 'true' });
      location.assign(`https://github.com/login/oauth/authorize?${q}`);
    };
    // Retour de github.com : ?code=…&state=… dans l'adresse. Le relais échange le code contre un jeton d'accès.
    const retourDeGitHub = async () => {
      const q = new URLSearchParams(location.search);
      const code = q.get('code');
      if (!code && !q.get('error')) return;
      const attendu = sessionStorage.getItem(CLE_ETAT);
      sessionStorage.removeItem(CLE_ETAT);
      history.replaceState(history.state, '', location.pathname + location.hash);
      if (q.get('error')) { statut = q.get('error') === 'access_denied' ? 'Connexion annulée.' : 'GitHub a refusé la connexion.'; annoncer(); return; }
      if (!attendu || q.get('state') !== attendu) { statut = 'Connexion refusée : la réponse de GitHub ne correspond pas à cette demande. Réessayez.'; annoncer(); return; }
      statut = 'Connexion…';
      annoncer();
      try {
        const r = await fetch(GITHUB.relais, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.access_token) throw erreur(d.erreur || `relais_${r.status}`);
        compte = { jeton: d.access_token, login: '', gist: null };
        const moi = await appel('/user');
        compte.login = moi.login;
        garderCompte();
        await synchroniser();
      } catch (e) {
        compte = null;
        garderCompte();
        statut = 'La connexion n’a pas abouti. Réessayez dans un moment.';
        annoncer();
      }
    };

    const deconnecter = async () => {
      if (!compte) return;
      if (!confirm('Se déconnecter de GitHub ?\n\nVotre suivi reste dans votre compte GitHub et sera retiré de ce navigateur. Vous le retrouverez en vous reconnectant.')) return;
      if (sale || enCours) await synchroniser();
      if (sale) {
        if (!confirm('Vos derniers changements n’ont pas pu être envoyés sur GitHub. En vous déconnectant maintenant, ils seront perdus. Se déconnecter quand même ?')) return;
      }
      compte = null;
      garderCompte();
      localStorage.removeItem(CLE);
      localStorage.removeItem(CLE_SYNC);
      statut = 'Vous êtes déconnecté. Ce navigateur ne garde plus votre suivi.';
      prevenir();
      annoncer();
    };

    // Revenir sur l'onglet ou rouvrir la page reprend les changements faits sur un autre appareil.
    addEventListener('visibilitychange', () => {
      if (!compte) return;
      if (document.visibilityState === 'visible' && Date.now() - derniere > 20e3) synchroniser();
      if (document.visibilityState === 'hidden' && sale) synchroniser();
    });
    addEventListener('storage', (e) => { if (e.key === CLE_COMPTE) { compte = lireCompte(); annoncer(); } });

    const demarrer = () => {
      if (!actif) return;
      if (OAUTH && new URLSearchParams(location.search).has('state')) retourDeGitHub();
      else if (compte) synchroniser();
    };
    const etat = () => ({ actif, login: compte && compte.login, gist: compte && compte.gist, statut, derniere, occupe: !!enCours });
    return { actif, demarrer, connecter, avecJeton, deconnecter, synchroniser, aEnvoyer, etat, ecouter: (f) => ecouteurs.add(f) };
  })();

  /* ---------- Bouton de connexion, à côté de « Données » ---------- */
  const echap = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const LOGO = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.88.87 2.34.66.07-.52.28-.87.51-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></svg>';
  const heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  // Pour la fenêtre « Données » et la vue Parcours : où le suivi est gardé.
  const ou = () => {
    const e = gh.etat();
    if (e.login) return `il est enregistré dans ce navigateur et dans votre compte GitHub (@${e.login}), qui le garde d’un appareil à l’autre.`;
    return gh.actif ? 'il est enregistré dans ce navigateur, sur cet appareil seulement. Connectez-vous avec GitHub pour le retrouver sur vos autres appareils.' : 'il est enregistré dans ce navigateur, sur cet appareil seulement.';
  };

  const monter = () => {
    if (!gh.actif) return;
    const donnees = document.getElementById('dataBtn');
    if (!donnees) return;
    const boite = document.createElement('div');
    boite.className = 'wrap';
    boite.id = 'ghWrap';
    boite.innerHTML = `<button id="ghBtn" type="button" class="btn ghost" aria-haspopup="true" aria-expanded="false" aria-controls="ghMenu"></button>
<div id="ghMenu" class="pop menu ghm" hidden></div>
<p id="ghSay" class="ghsay" role="status" hidden></p>`;
    donnees.before(boite);
    const style = document.createElement('style');
    style.textContent = `.ghm{width:min(320px,calc(100vw - 32px))}.ghm p{margin:6px 12px 8px;color:var(--mute);font-size:13px;line-height:1.45}.ghm p b{color:var(--ink)}.ghm>a{display:flex;align-items:center;height:44px;padding:0 12px;border-radius:8px;color:var(--ink);text-decoration:none}.ghm>a:hover,.ghm>a:focus-visible{background:var(--soft);outline:0}
.ghsay{position:absolute;z-index:29;right:0;top:50px;width:min(320px,calc(100vw - 32px));margin:0;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--bg);box-shadow:0 14px 40px rgb(0 0 0/.12);font-size:13px}
.ghm .ghl{color:var(--ink);font-weight:600}.ghf{display:flex;gap:8px;margin:2px 12px 8px}.ghf input{flex:1;min-width:0;height:44px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font-size:15px}.ghf input:focus{border-color:var(--ink);outline:0}.ghm .ghf button{height:44px;padding:0 14px;border-radius:22px;background:var(--ink);color:var(--bg);font-weight:600;text-align:center}.ghm .ghf button:hover{background:var(--ink);opacity:.88}.ghm .ghf button:disabled{opacity:.5}.ghm .ghe{color:var(--warn)}
#ghBtn .who{max-width:12em;overflow:hidden;text-overflow:ellipsis}#ghBtn .dot{width:8px;height:8px;border-radius:50%;background:currentColor;opacity:.45}#ghBtn[data-busy] .dot{animation:ghp 1s infinite alternate}@keyframes ghp{to{opacity:1}}`;
    document.head.append(style);
    const bouton = boite.querySelector('#ghBtn');
    const menu = boite.querySelector('#ghMenu');
    const dire = boite.querySelector('#ghSay');
    let vuStatut = '';

    const ouvrir = (oui) => {
      menu.hidden = !oui;
      bouton.setAttribute('aria-expanded', String(oui));
      if (oui) { dire.hidden = true; const f = menu.querySelector('input,button,a'); if (f) f.focus(); }
    };
    const rendre = () => {
      const e = gh.etat();
      if (e.login) {
        bouton.innerHTML = `${LOGO}<span class="who">${echap(e.login)}</span>${e.occupe ? '<i class="dot"></i>' : ''}`;
        bouton.toggleAttribute('data-busy', e.occupe);
        bouton.setAttribute('aria-label', `Connecté à GitHub en tant que ${e.login}`);
        menu.innerHTML = `<p>Connecté en tant que <b>@${echap(e.login)}</b>. Votre suivi de lecture est gardé dans un Gist secret de votre compte, et vous suit sur tous les appareils où vous vous connectez.</p>
<p>${e.statut ? echap(e.statut) : e.derniere ? `Synchronisé à ${heure(e.derniere)}.` : ''} Un Gist secret n’est pas listé, mais toute personne qui en a l’adresse peut le lire.</p>
<button type="button" data-gh="sync">Synchroniser maintenant</button>
${e.gist ? `<a href="https://gist.github.com/${encodeURIComponent(e.login)}/${encodeURIComponent(e.gist)}" target="_blank" rel="noopener">Voir mon Gist sur GitHub</a>` : ''}
<button type="button" data-gh="out">Se déconnecter</button>`;
      } else {
        bouton.innerHTML = `${LOGO}<span>Se connecter</span>`;
        bouton.removeAttribute('data-busy');
        bouton.setAttribute('aria-label', 'Se connecter avec GitHub');
        menu.innerHTML = OAUTH ? `<p>Connectez-vous avec votre compte GitHub pour retrouver votre suivi de lecture sur tous vos appareils.</p>
<p>L’atlas le range dans un <b>Gist secret</b> de votre compte : il n’est pas listé, mais toute personne qui en a l’adresse peut le lire. L’atlas ne demande accès qu’à vos Gists. Ce que vous avez déjà coché ici est gardé.</p>
<button type="button" data-gh="in">Continuer avec GitHub</button>` : `<p>Pour retrouver votre suivi de lecture sur tous vos appareils, reliez l’atlas à votre compte GitHub avec un jeton qui n’ouvre que vos Gists.</p>
<p><b>1.</b> <a class="ghl" href="${NOUVEAU_JETON}" target="_blank" rel="noopener">Créer le jeton sur GitHub</a> : seule la case « gist » est cochée. Choisissez sa durée, puis « Generate token ».<br><b>2.</b> Copiez-le et collez-le ici.</p>
<form class="ghf" data-gh-form><input type="password" name="jeton" autocomplete="off" spellcheck="false" placeholder="ghp_…" aria-label="Jeton GitHub" required><button type="submit" class="btn">Se connecter</button></form>
<p class="ghe" role="alert" hidden></p>
<p>Votre suivi va dans un <b>Gist secret</b> de votre compte : il n’est pas listé, mais toute personne qui en a l’adresse peut le lire. Le jeton reste dans ce navigateur et n’est envoyé qu’à GitHub. Ce que vous avez déjà coché ici est gardé.</p>`;
      }
      const h = document.getElementById('webHint');
      if (h) h.textContent = `Votre suivi : ${ou()}`;
      if (e.statut && e.statut !== vuStatut && !/…$/.test(e.statut) && menu.hidden) { dire.textContent = e.statut; dire.hidden = false; setTimeout(() => { dire.hidden = true; }, 8000); }
      vuStatut = e.statut;
    };
    bouton.addEventListener('click', () => ouvrir(menu.hidden));
    menu.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target.closest('[data-gh-form]');
      if (!f) return;
      const b = f.querySelector('button');
      const msg = menu.querySelector('.ghe');
      b.disabled = true;
      msg.hidden = true;
      const pb = await gh.avecJeton(f.jeton.value);
      if (pb && menu.querySelector('.ghe')) { const m = menu.querySelector('.ghe'); m.textContent = pb; m.hidden = false; const bb = menu.querySelector('[data-gh-form] button'); if (bb) bb.disabled = false; }
    });
    menu.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-gh]');
      if (!b) return;
      const a = b.dataset.gh;
      if (a === 'in') gh.connecter();
      if (a === 'sync') gh.synchroniser();
      if (a === 'out') { ouvrir(false); gh.deconnecter(); }
    });
    document.addEventListener('click', (ev) => { if (!ev.target.closest('#ghWrap') && !menu.hidden) ouvrir(false); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !menu.hidden) { ouvrir(false); bouton.focus(); } });
    gh.ecouter(rendre);
    rendre();
  };

  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', monter, { once: true }); else monter();
  gh.demarrer();

  window.ATLAS_WEB = Object.freeze({ use: async (nom) => (nom === 'db' ? db : null), ou });
})();
