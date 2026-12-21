// Réunit les corpus de data/ : economie.json d'abord, puis les autres fichiers par ordre alphabétique.
// Un élément déjà présent est complété champ par champ (comme une écriture « merge » dans la base).
const fs = require('fs');
const path = require('path');
const COLLS = ['familles', 'courants', 'personnes', 'oeuvres', 'evenements'];
function loadCorpus(dir = path.join(__dirname, '..', 'data')) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort((a, b) => (a === 'economie.json' ? -1 : b === 'economie.json' ? 1 : a.localeCompare(b)));
  const maps = Object.fromEntries(COLLS.map((c) => [c, new Map()]));
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const c of COLLS) for (const r of d[c] || []) maps[c].set(r.id, { ...(maps[c].get(r.id) || {}), ...r });
  }
  return { files, corpus: Object.fromEntries(COLLS.map((c) => [c, [...maps[c].values()]])) };
}
module.exports = { loadCorpus, COLLS };
