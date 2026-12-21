// Version web de l'atlas, à charger avant app.js.
// Les fiches viennent des fichiers de data/ et se lisent seulement. Le suivi de lecture reste dans ce navigateur
// (localStorage) : rien n'en est envoyé. L'objet rendu a la même forme que la base d'un artefact Claude :
// collection(nom).onSnapshot(suite, erreur), doc(chemin).set(document) et doc(chemin).delete().
(() => {
  'use strict';
  // Même ordre que tools/corpus.js : une fiche présente dans deux fichiers est complétée champ par champ.
  const FICHIERS = ['economie', 'arts', 'politique'];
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

  /* ---------- Suivi de lecture ---------- */
  const lire = () => {
    const texte = localStorage.getItem(CLE);
    if (!texte) return {};
    const v = JSON.parse(texte);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  };
  const abonnes = new Set();
  const prevenir = () => setTimeout(() => abonnes.forEach((f) => f()), 0);
  // Un autre onglet a changé le suivi.
  addEventListener('storage', (e) => { if (e.key === CLE || e.key === null) prevenir(); });
  // Le suivi est relu juste avant d'être écrit : deux onglets ouverts ne s'effacent pas l'un l'autre.
  const ecrire = async (change) => {
    const m = lire();
    change(m);
    try { localStorage.setItem(CLE, JSON.stringify(m)); } catch (e) { throw erreur(e && e.name === 'QuotaExceededError' ? 'quota_exceeded' : 'unavailable'); }
    prevenir();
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
      const sur = async (change) => { if (nom !== 'lectures') throw erreur('permission_denied'); return ecrire(change); };
      return { id, path: chemin, set: (d) => sur((m) => { m[id] = d; }), delete: () => sur((m) => { delete m[id]; }) };
    },
  };
  window.ATLAS_WEB = Object.freeze({ use: async (nom) => (nom === 'db' ? db : null) });
})();
