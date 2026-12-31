// Vérifie le corpus réuni (tous les fichiers de data/, ou un seul fichier donné en argument) :
// identifiants uniques et valides, références existantes, dates cohérentes, couleurs par domaine, œuvres en double,
// moments de la vie de chaque personne, débats et sources de chaque courant, et les autres noms de la recherche (noms.json).
const fs = require('fs');
const path = require('path');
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
// Les moments de sa vie : des années entières dans ses dates, un texte court, un événement de l'atlas qui a lieu à ce moment-là,
// et pas de moment qui répète une œuvre déjà dans l'atlas.
{
  const evs = new Map(d.evenements.map((e) => [e.id, e]));
  const plat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const titres = new Map();
  for (const o of d.oeuvres) for (const a of o.auteurs || []) titres.set(a, [...(titres.get(a) || []), [o.annee, plat(o.titre)]]);
  let sans = 0;
  for (const p of d.personnes) {
    if (p.moments == null) { sans++; continue; }
    if (!Array.isArray(p.moments) || !p.moments.length) { err(`personne ${p.id}: moments vide`); continue; }
    const vus = new Set();
    p.moments.forEach((m, i) => {
      const q = `personne ${p.id}, moment ${m && m.debut}`;
      if (!m || !Number.isInteger(m.debut) || typeof m.texte !== 'string' || !m.texte.trim()) { err(`${q}: année ou texte manquant`); return; }
      for (const k of Object.keys(m)) if (!['debut', 'fin', 'approx', 'texte', 'evenement'].includes(k)) err(`${q}: champ inconnu ${k}`);
      if (m.fin != null && (!Number.isInteger(m.fin) || m.fin <= m.debut)) err(`${q}: fin ${m.fin}`);
      if (m.approx != null && m.approx !== true) err(`${q}: approx doit être true ou absent`);
      if (Number.isFinite(p.naissance) && m.debut < p.naissance) err(`${q}: avant sa naissance (${p.naissance})`);
      if ((m.fin ?? m.debut) > (p.mort ?? new Date().getFullYear())) err(`${q}: après sa mort (${p.mort})`);
      if (m.texte.length > 90) err(`${q}: texte de ${m.texte.length} caractères (90 au plus)`);
      if (m.texte !== m.texte.trim() || /\.$/.test(m.texte.replace(/(J\.-C|etc)\.$/, '')) || /^[a-zà-ÿ]/.test(m.texte)) err(`${q}: une majuscule au début, pas de point à la fin`);
      const cle = `${m.debut}|${plat(m.texte)}`;
      if (vus.has(cle)) err(`${q}: en double`);
      vus.add(cle);
      if (i && m.debut < p.moments[i - 1].debut) err(`${q}: les moments vont du plus ancien au plus récent`);
      if (m.evenement != null) {
        const e = evs.get(m.evenement);
        if (!e) err(`${q}: événement ${m.evenement} introuvable`);
        else if (e.debut > (m.fin ?? m.debut) + 1 || (e.fin ?? e.debut) < m.debut - 1) err(`${q}: l'événement ${e.id} (${e.debut}) n'a pas lieu à ce moment-là`);
      }
      const t = plat(m.texte).replace(/^(publie|ecrit|peint|compose|fait paraitre) (la |le |les |l |un |une )?/, '');
      for (const [y, o] of titres.get(p.id) || []) if (Math.abs(y - m.debut) <= 1 && o && t === o.replace(/^(la|le|les|l|un|une) /, '')) err(`${q}: répète l'œuvre « ${o} »`);
    });
  }
  if (sans) console.log(`NOTE ${sans} personnes sans moment`);
  for (const e of d.evenements) if (e.majeur != null && e.majeur !== true) err(`événement ${e.id}: majeur doit être true ou absent`);
}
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
// Une personne ou une œuvre rattachée à un courant éteint depuis plus de 500 ans : presque toujours un identifiant choisi par erreur.
for (const [coll, quand] of [['personnes', (r) => r.naissance + 15], ['oeuvres', (r) => r.annee]]) for (const r of d[coll]) for (const k of r.courants || []) {
  const c = d.courants.find((x) => x.id === k);
  if (c && c.fin != null && quand(r) > c.fin + 500) err(`${coll} ${r.id}: rattaché à ${k}, éteint en ${c.fin}`);
}
// La même œuvre entrée deux fois : même titre et un auteur en commun.
{
  const mots = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const vues = new Map();
  const dites = new Set();
  for (const r of d.oeuvres) for (const a of r.auteurs || []) for (const t of new Set([mots(r.titre), mots(r.titreOriginal)])) {
    if (!t) continue;
    const autre = vues.get(`${a}|${t}`);
    if (autre && autre !== r.id && !dites.has(`${autre}|${r.id}`)) { dites.add(`${autre}|${r.id}`); err(`œuvres ${autre} et ${r.id} : même titre et même auteur`); }
    vues.set(`${a}|${t}`, r.id);
  }
}
// Deux civilisations qui s'affrontent ont existé en même temps ; sinon, la fiche doit dire pourquoi. (Un courant d'idées
// peut, lui, s'opposer à un courant éteint.)
{
  const byId = new Map(d.courants.map((c) => [c.id, c]));
  const civ = (c) => (c.domaines || []).includes('civilisations');
  for (const c of d.courants) for (const x of c.oppositions || []) {
    const o = byId.get(x);
    if (o && civ(c) && civ(o) && (c.debut > (o.fin ?? Infinity) || o.debut > (c.fin ?? Infinity))) console.log('NOTE', c.id, 'affronte', x, ': les dates des deux fiches ne se croisent pas');
  }
}
// Liens entre les domaines : berceaux et foyers (des civilisations), et la raison d'un lien.
{
  const byId = new Map(d.courants.map((c) => [c.id, c]));
  const dom = (c) => famById.get(c.famille)?.domaine;
  const civ = (c) => dom(c) === 'civilisations';
  const dates = (c) => `${c.debut}..${c.fin ?? ''}`;
  const inTime = (c, y, t = 0) => y >= c.debut - t && y <= (c.fin ?? Infinity) + t;
  for (const c of d.courants) {
    const [b, f] = ['berceaux', 'foyers'].map((k) => c[k] || []);
    const [inf, opp] = ['influences', 'oppositions'].map((k) => c[k] || []);
    for (const [k, l] of Object.entries({ berceaux: b, foyers: f, influences: inf, oppositions: opp })) {
      if (!Array.isArray(l) || new Set(l).size !== l.length) err(`courant ${c.id}: ${k} en double`);
      if (l.includes(c.id)) err(`courant ${c.id}: ${k} vers lui-même`);
    }
    for (const x of [...b, ...f]) {
      const o = byId.get(x);
      if (!o || !civ(o)) err(`courant ${c.id}: ${x} n'est pas une civilisation (berceaux, foyers)`);
      else if (o.debut > (c.fin ?? Infinity) || c.debut > (o.fin ?? Infinity)) { if (!c.raisons?.[x]) err(`courant ${c.id} (${dates(c)}) et ${x} (${dates(o)}) ne se croisent pas`); }
      if (inf.includes(x)) err(`courant ${c.id}: ${x} est à la fois une influence et un berceau ou un foyer`);
    }
    if (civ(c) && (b.length || f.length)) err(`civilisation ${c.id}: berceaux et foyers sont réservés aux autres domaines`);
    for (const x of b) if (f.includes(x)) err(`courant ${c.id}: ${x} est à la fois berceau et foyer`);
    if (b.length && !b.some((x) => byId.has(x) && inTime(byId.get(x), c.debut)) && !b.some((x) => c.raisons?.[x])) err(`courant ${c.id}: né en ${c.debut}, hors des dates de ses berceaux`);
    if (c.raisons != null) {
      if (typeof c.raisons !== 'object' || Array.isArray(c.raisons)) err(`courant ${c.id}: raisons doit être un objet { identifiant: phrase }`);
      else for (const [x, t] of Object.entries(c.raisons)) {
        if (![b, f, inf, opp].some((l) => l.includes(x))) err(`courant ${c.id}: raison donnée pour ${x}, qui n'est pas lié`);
        if (typeof t !== 'string' || !t.trim()) err(`courant ${c.id}: raison vide pour ${x}`);
      }
    }
    for (const x of inf) { const o = byId.get(x); if (o && o.debut > (c.fin ?? Infinity)) err(`courant ${c.id} (${dates(c)}) influencé par ${x} (${dates(o)}), qui n'existe pas encore`); }
    for (const x of [...inf, ...opp]) { const o = byId.get(x); if (o && dom(o) !== dom(c) && !c.raisons?.[x]) console.log('NOTE', c.id, '/', x, ': lien entre deux domaines sans raison'); }
  }
}
// Ce qui est débattu, et les sources : chaque courant a l'un et l'autre. L'adresse d'une source est facultative.
for (const c of d.courants) {
  if (!c.nom) continue; // complément d'une fiche tenue dans un autre fichier
  typed('courant', c, ['debat'], 'string');
  const t = typeof c.debat === 'string' ? c.debat.trim() : '';
  if (!t) err(`courant ${c.id}: rien sur ce qui est débattu`);
  else if (t.length < 60 || t.length > 330) console.log('NOTE', c.id, ':', t.length, 'caractères pour ce qui est débattu (60 à 330 attendus)');
  if (!Array.isArray(c.sources) || !c.sources.length) { err(`courant ${c.id}: aucune source`); continue; }
  const lus = new Set();
  for (const s of c.sources) {
    if (!s || typeof s.texte !== 'string' || !s.texte.trim()) { err(`courant ${c.id}: source sans référence`); continue; }
    if (s.url != null && !(typeof s.url === 'string' && /^https?:\/\/[^\s"<>]+$/i.test(s.url))) err(`courant ${c.id}: adresse de source mal écrite ${s.url}`);
    for (const x of Object.keys(s)) if (x !== 'texte' && x !== 'url') err(`courant ${c.id}: champ de source inconnu ${x}`);
    for (const x of [s.texte, s.url].filter(Boolean)) { if (lus.has(x)) err(`courant ${c.id}: source en double ${x}`); lus.add(x); }
  }
}
// Courants sans figure ni œuvre
for (const r of d.courants) {
  const f = d.personnes.filter((p) => (p.courants || []).includes(r.id)).length;
  const o = d.oeuvres.filter((w) => (w.courants || []).includes(r.id)).length;
  if (!f || !o) console.log('NOTE', r.id, 'figures', f, 'oeuvres', o);
}
// Autres noms de la recherche : chaque identifiant existe, et chaque nom ajoute quelque chose à celui de la fiche.
const noms = path.join(__dirname, '..', 'noms.json');
if (!file && fs.existsSync(noms)) {
  const N = JSON.parse(fs.readFileSync(noms, 'utf8'));
  for (const c of Object.keys(N)) {
    if (!ids[c]) { err(`noms.json : ${c} inconnu`); continue; }
    const byId = new Map(d[c].map((r) => [r.id, r]));
    for (const [id, l] of Object.entries(N[c])) {
      const r = byId.get(id);
      if (!r) { err(`noms.json : ${c}/${id} introuvable`); continue; }
      if (!Array.isArray(l) || !l.length || l.some((x) => typeof x !== 'string' || !x.trim())) err(`noms.json : ${c}/${id} doit être une liste de noms`);
      else for (const x of l) if (x === (r.nom || r.titre) || l.indexOf(x) !== l.lastIndexOf(x)) err(`noms.json : ${c}/${id} : « ${x} » est en double`);
    }
  }
}
console.log(cols.map((c) => `${c}: ${d[c].length}`).join(' · '));
if (file) console.log('Taille JSON :', Math.round(fs.statSync(file).size / 1024), 'Ko');
console.log(errors ? `${errors} erreur(s)` : 'OK');
process.exit(errors ? 1 : 0);
