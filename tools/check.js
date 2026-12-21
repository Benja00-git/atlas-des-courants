// Vérifie le corpus réuni (tous les fichiers de data/, ou un seul fichier donné en argument) :
// identifiants uniques et valides, références existantes, dates cohérentes, couleurs par domaine.
const fs = require('fs');
const { loadCorpus } = require('./corpus');
const file = process.argv[2];
const d = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : loadCorpus().corpus;
const cols = ['familles', 'courants', 'personnes', 'oeuvres', 'evenements'];
const ids = {};
let errors = 0;
const err = (m) => { errors++; console.log('ERREUR', m); };
for (const c of cols) {
  ids[c] = new Set();
  for (const r of d[c] || []) {
    if (!r.id || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(r.id)) err(`${c}: id invalide ${r.id}`);
    if (ids[c].has(r.id)) err(`${c}: doublon ${r.id}`);
    ids[c].add(r.id);
  }
}
const famById = new Map((d.familles || []).map((f) => [f.id, f]));
const ref = (c, from, list, target) => (list || []).forEach((x) => { if (!ids[target].has(x)) err(`${c}/${from} -> ${target}/${x} introuvable`); });
// Deux familles d'un même domaine ne partagent ni couleur ni position.
const seen = new Map();
for (const f of d.familles || []) {
  for (const k of ['slot', 'ordre']) {
    const key = `${f.domaine}|${k}|${f[k]}`;
    if (seen.has(key)) err(`familles ${seen.get(key)} et ${f.id} : même ${k} (${f[k]}) dans le domaine ${f.domaine}`);
    seen.set(key, f.id);
  }
}
for (const r of d.courants) {
  if (!ids.familles.has(r.famille)) err(`courant ${r.id}: famille ${r.famille}`);
  ref('courants', r.id, r.autresFamilles, 'familles');
  ref('courants', r.id, r.influences, 'courants');
  ref('courants', r.id, r.oppositions, 'courants');
  if (r.fin != null && r.fin < r.debut) err(`courant ${r.id}: fin < début`);
  const doms = [...new Set([r.famille, ...(r.autresFamilles || [])].map((x) => famById.get(x)).filter(Boolean).map((f) => f.domaine))];
  if (JSON.stringify([...(r.domaines || [])].sort()) !== JSON.stringify(doms.sort())) err(`courant ${r.id}: domaines ${JSON.stringify(r.domaines)} au lieu de ${JSON.stringify(doms)}`);
  for (const l of r.lieux || []) if (!Number.isFinite(l.lat) || !Number.isFinite(l.lon)) err(`courant ${r.id}: lieu sans coordonnées ${JSON.stringify(l)}`);
}
for (const r of d.personnes) {
  ref('personnes', r.id, r.courants, 'courants');
  ref('personnes', r.id, r.influences, 'personnes');
  if ((r.influences || []).includes(r.id)) err(`personne ${r.id}: s'influence elle-même`);
  if (new Set(r.influences || []).size !== (r.influences || []).length) err(`personne ${r.id}: influence en double`);
  if (r.mort != null && r.mort < r.naissance) err(`personne ${r.id}: dates`);
}
// Influences entre personnes : pas de boucle (A influence B qui influence A).
{
  const src = new Map(d.personnes.map((p) => [p.id, p.influences || []]));
  const st = new Map();
  const walk = (id, path) => {
    st.set(id, 1);
    for (const s of src.get(id) || []) {
      if (st.get(s) === 1) err(`boucle d'influences : ${[...path, id, s].join(' <- ')}`);
      else if (!st.has(s) && src.has(s)) walk(s, [...path, id]);
    }
    st.set(id, 2);
  };
  for (const id of src.keys()) if (!st.has(id)) walk(id, []);
}
// Champs facultatifs : cases à cocher en booléens, textes en chaînes, genres et domaines connus.
const DOMS = ['economie', 'politique', 'arts', 'philosophie', 'civilisations', 'societe', 'technique'];
const TYPES = ['', 'litterature', 'peinture', 'sculpture', 'architecture', 'photographie', 'film', 'spectacle', 'musique'];
const typed = (c, r, keys, t) => keys.forEach((k) => { if (r[k] != null && typeof r[k] !== t) err(`${c} ${r.id}: ${k} doit être de type ${t}`); });
for (const c of cols) for (const r of d[c] || []) typed(c, r, ['debutApprox', 'finApprox', 'naissanceApprox', 'mortApprox', 'anneeApprox'], 'boolean');
for (const f of d.familles || []) if (!DOMS.includes(f.domaine)) err(`famille ${f.id}: domaine inconnu ${f.domaine}`);
for (const e of d.evenements) if (e.domaine != null && !DOMS.includes(e.domaine)) err(`événement ${e.id}: domaine inconnu ${e.domaine}`);
for (const p of d.personnes) if (p.mort == null && p.naissance < 1910) err(`personne ${p.id}: née en ${p.naissance} sans date de mort`);
for (const r of d.oeuvres) {
  typed('oeuvre', r, ['titre', 'titreOriginal', 'attribution', 'conservation', 'ville', 'note'], 'string');
  if (r.type != null && !TYPES.includes(r.type)) err(`œuvre ${r.id}: genre inconnu ${r.type}`);
  if (!Number.isInteger(r.annee)) err(`œuvre ${r.id}: année ${r.annee}`);
  if (!(r.auteurs || []).length && !r.attribution) console.log('NOTE œuvre sans auteur ni attribution', r.id);
}
for (const r of d.oeuvres) {
  ref('oeuvres', r.id, r.auteurs, 'personnes');
  ref('oeuvres', r.id, r.courants, 'courants');
  for (const a of r.auteurs || []) {
    const p = d.personnes.find((x) => x.id === a);
    if (p && Number.isFinite(p.naissance) && r.annee < p.naissance + 12) err(`œuvre ${r.id} (${r.annee}) avant les 12 ans de ${a}`);
  }
}
for (const r of d.evenements) if (r.fin != null && r.fin < r.debut) err(`événement ${r.id}: dates`);
// Courants sans figure ni œuvre
for (const r of d.courants) {
  const f = d.personnes.filter((p) => (p.courants || []).includes(r.id)).length;
  const o = d.oeuvres.filter((w) => (w.courants || []).includes(r.id)).length;
  if (!f || !o) console.log('NOTE', r.id, 'figures', f, 'oeuvres', o);
}
console.log(cols.map((c) => `${c}: ${d[c].length}`).join(' · '));
if (file) console.log('Taille JSON :', Math.round(fs.statSync(file).size / 1024), 'Ko');
console.log(errors ? `${errors} erreur(s)` : 'OK');
process.exit(errors ? 1 : 0);
