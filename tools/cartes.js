// Prépare les fonds de carte de la vue « Carte » à partir des frontières historiques du projet
// historical-basemaps (André Ourednik, licence GPL-3.0, https://github.com/aourednik/historical-basemaps).
//
// Usage : node tools/cartes.js <dossier des world_AAAA.geojson> [dossier de sortie, par défaut « cartes »]
//
// Pour chaque année : projection de Miller, simplification qui garde les frontières communes identiques
// des deux côtés, noms traduits (tools/noms-cartes.json), une teinte par pays différente de celles de ses
// voisins, et un point d'étiquette au cœur de chaque pays. Sortie : cartes/AAAA.json, chargé à la demande.
'use strict';
const fs = require('fs');
const path = require('path');

// Années négatives : avant notre ère (world_bcAAAA.geojson à la source, cartes/-AAAA.json ici).
const YEARS = [-10000, -8000, -5000, -4000, -3000, -2000, -1500, -1000, -700, -500, -400, -323, -300, -200, -100, -1,
  100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1279, 1300, 1400, 1492,
  1500, 1530, 1600, 1650, 1700, 1715, 1783, 1800, 1815, 1871, 1878, 1880, 1900, 1914, 1920, 1930, 1938, 1945, 1960, 1994, 2000, 2012];
const S = 5000; // unités par radian : 1 unité ≈ 1,3 km à l'équateur
const TOL = 2.5; // tolérance de simplification, en unités
const AMIN = 40; // surface minimale d'une île ou d'une enclave gardée, en unités²
const NCOL = 6; // teintes de fond

const [src, outArg] = process.argv.slice(2);
if (!src) { console.error('Usage : node tools/cartes.js <dossier des world_AAAA.geojson> [sortie]'); process.exit(1); }
const out = outArg || path.join(__dirname, '..', 'cartes');
// noms-cartes.json : nom anglais de la source -> nom français ; « Nom@AAAA » corrige une année précise.
// « _puissances » : les valeurs de SUBJECTO qui désignent une puissance de tutelle ; « _tutelle » corrige SUBJECTO.
const NOMS = JSON.parse(fs.readFileSync(path.join(__dirname, 'noms-cartes.json'), 'utf8'));
const TUT = NOMS._tutelle || {};
const POW = new Set(NOMS._puissances || []);

const rad = Math.PI / 180;
// Projection de Miller ; y vers le bas, comme à l'écran. Doit rester identique à celle de app.js.
const proj = (lon, lat) => [Math.round(S * lon * rad), Math.round(-S * 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * rad)))];

const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
function frName(name, year) {
  const n = clean(name);
  if (!n) return '';
  const v = NOMS[`${n}@${year}`] ?? NOMS[n];
  return v == null ? n : v;
}

function area(r) { // surface signée, anneau ouvert
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

// Douglas-Peucker sur une suite de points ; les extrémités restent.
function dp(pts, tol) {
  const n = pts.length;
  if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let d;
      if (!L) d = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
        d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
      }
      if (d > md) { md = d; mi = i; }
    }
    if (mi > 0 && md > t2) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Distance signée d'un point au polygone (positive dedans), pour le point d'étiquette.
function pointDist(x, y, rings) {
  let inside = false, min = Infinity;
  for (const r of rings) {
    for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
      const a = r[i], b = r[j];
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
      const d = (x - a[0] - t * dx) ** 2 + (y - a[1] - t * dy) ** 2;
      if (d < min) min = d;
    }
  }
  return (inside ? 1 : -1) * Math.sqrt(min);
}
// Pôle d'inaccessibilité (algorithme « polylabel ») : le point le plus éloigné des bords.
function polylabel(rings) {
  const o = rings[0];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of o) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, size = Math.min(w, h);
  if (!size) return [x0, y0, 0];
  const prec = Math.max(1, size / 60);
  const cell = (x, y, hs) => { const d = pointDist(x, y, rings); return { x, y, hs, d, max: d + hs * Math.SQRT2 }; };
  const q = [];
  for (let x = x0; x < x1; x += size) for (let y = y0; y < y1; y += size) q.push(cell(x + size / 2, y + size / 2, size / 2));
  let best = cell(x0 + w / 2, y0 + h / 2, 0);
  let it = 0;
  while (q.length && it++ < 4000) {
    let bi = 0;
    for (let i = 1; i < q.length; i++) if (q[i].max > q[bi].max) bi = i;
    const c = q[bi];
    q[bi] = q[q.length - 1];
    q.pop();
    if (c.d > best.d) best = c;
    if (c.max - best.d <= prec) continue;
    const hs = c.hs / 2;
    q.push(cell(c.x - hs, c.y - hs, hs), cell(c.x + hs, c.y - hs, hs), cell(c.x - hs, c.y + hs, hs), cell(c.x + hs, c.y + hs, hs));
  }
  return [Math.round(best.x), Math.round(best.y), Math.max(0, Math.round(best.d))];
}
// Place disponible à l'horizontale, à la hauteur du point d'étiquette.
function hroom(x, y, rings) {
  const xs = [];
  for (const r of rings) for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > y) !== (b[1] > y)) xs.push(((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]);
  }
  xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i] <= x && x <= xs[i + 1]) return Math.round(xs[i + 1] - xs[i]);
  return 0;
}

const prevColor = new Map();
const report = { untranslated: new Map() };
fs.mkdirSync(out, { recursive: true });
let totalBytes = 0;

for (const year of YEARS) {
  // Les cartes d'avant 1500 ont été ajoutées après les autres : la suite des teintes repart à 1500, comme avant.
  if (year === 1500) prevColor.clear();
  const g = JSON.parse(fs.readFileSync(path.join(src, `world_${year < 0 ? `bc${-year}` : year}.geojson`), 'utf8'));
  // 1. Entités et anneaux projetés.
  const feats = [];
  const rings = []; // { f, pts, hole }
  for (const ft of g.features) {
    const p = ft.properties || {};
    const geom = ft.geometry;
    if (!geom) continue;
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    const f = { name: clean(p.NAME), sub: clean(p.SUBJECTO), prec: p.BORDERPRECISION, polys: [] };
    for (const poly of polys) {
      const pr = [];
      poly.forEach((ring, k) => {
        if (ring.length < 4 || ring.every(([, lat]) => lat < -58)) return;
        // Un anneau qui saute l'antiméridien est déroulé d'un seul tenant.
        let off = 0, prev = ring[0][0];
        const pts = [];
        for (const [lon0, lat] of ring) {
          if (lon0 - prev > 180) off -= 360; else if (prev - lon0 > 180) off += 360;
          prev = lon0;
          const q = proj(lon0 + off, Math.max(-85, Math.min(85, lat)));
          const last = pts[pts.length - 1];
          if (!last || last[0] !== q[0] || last[1] !== q[1]) pts.push(q);
        }
        if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
        if (pts.length < 3) return;
        const r = { f: feats.length, pts, hole: k > 0 };
        rings.push(r);
        pr.push(r);
      });
      if (pr.length && !pr[0].hole) f.polys.push(pr);
    }
    if (f.polys.length) feats.push(f);
  }

  // 2. Jonctions : un sommet partagé dont les voisins diffèrent d'un anneau à l'autre.
  const key = (p) => `${p[0]},${p[1]}`;
  const occ = new Map();
  rings.forEach((r, ri) => {
    const n = r.pts.length;
    r.keys = r.pts.map(key);
    r.keys.forEach((k, i) => {
      const a = r.keys[(i - 1 + n) % n], b = r.keys[(i + 1) % n];
      const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
      const o = occ.get(k);
      if (!o) occ.set(k, { pair, n: 1, junc: false });
      else { o.n++; if (o.pair !== pair) o.junc = true; }
    });
  });

  // 3. Arcs : chaque anneau est coupé à ses jonctions ; un arc commun n'est simplifié qu'une fois.
  const arcs = new Map();
  const arcOf = (ks, pts) => {
    const rev = ks.slice().reverse();
    let fwd = true;
    for (let i = 0; i < ks.length; i++) if (ks[i] !== rev[i]) { fwd = ks[i] < rev[i]; break; }
    const ck = (fwd ? ks : rev).join(';');
    let a = arcs.get(ck);
    if (!a) {
      const cp = fwd ? pts : pts.slice().reverse();
      const closed = ks[0] === ks[ks.length - 1];
      let s = dp(cp, TOL);
      if (closed && s.length < 4) s = dp(cp, TOL / 4);
      a = { s, feats: new Set() };
      arcs.set(ck, a);
    }
    return { a, fwd };
  };
  for (const r of rings) {
    const n = r.pts.length;
    let js = [];
    for (let i = 0; i < n; i++) { const o = occ.get(r.keys[i]); if (o.junc) js.push(i); }
    if (!js.length) { // aucun sommet de jonction : départ au plus petit sommet, pour que les deux côtés coupent pareil
      let m = 0;
      for (let i = 1; i < n; i++) if (r.keys[i] < r.keys[m]) m = i;
      js = [m];
    }
    r.parts = [];
    for (let j = 0; j < js.length; j++) {
      const a = js[j], b = j + 1 < js.length ? js[j + 1] : js[0] + n;
      const pts = [], ks = [];
      for (let i = a; i <= b; i++) { pts.push(r.pts[i % n]); ks.push(r.keys[i % n]); }
      const part = arcOf(ks, pts);
      part.a.feats.add(r.f);
      r.parts.push(part);
    }
  }

  // 4. Anneaux simplifiés, petites îles et enclaves retirées (sauf la plus grande partie de chaque pays).
  for (const r of rings) {
    const pts = [];
    for (const { a, fwd } of r.parts) {
      const s = fwd ? a.s : a.s.slice().reverse();
      for (let i = pts.length ? 1 : 0; i < s.length; i++) pts.push(s[i]);
    }
    if (pts.length > 1 && key(pts[0]) === key(pts[pts.length - 1])) pts.pop();
    r.out = pts;
    r.area = pts.length >= 3 ? Math.abs(area(pts)) : 0;
  }
  const items = [];
  for (let fi = 0; fi < feats.length; fi++) {
    const f = feats[fi];
    let best = null;
    for (const pr of f.polys) if (!best || pr[0].area > best[0].area) best = pr;
    const polys = f.polys.map((pr) => pr.filter((r, k) => (k === 0 ? pr === best || r.area >= AMIN : r.area >= AMIN && r.out.length >= 3)))
      .filter((pr) => pr.length && pr[0].out.length >= 3);
    if (!polys.length) {
      const raw = best[0].pts; // repli : le contour d'origine, jamais vide
      polys.push([{ out: raw, area: Math.abs(area(raw)) }]);
    }
    const bestOut = polys.reduce((m, pr) => (pr[0].area > m[0].area ? pr : m), polys[0]);
    const lr = bestOut.map((r) => r.out);
    const [lx, ly, rr] = polylabel(lr);
    let d = '';
    for (const pr of polys) for (const r of pr) {
      const p = r.out;
      d += `M${p[0][0]} ${p[0][1]}l`;
      let s = '';
      for (let i = 1; i < p.length; i++) {
        const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1];
        s += (i > 1 && dx >= 0 ? ' ' : '') + dx + (dy >= 0 ? ' ' : '') + dy;
      }
      d += `${s}z`;
    }
    items.push({ fi, f, d, area: polys.reduce((s, pr) => s + pr[0].area - pr.slice(1).reduce((t, h) => t + h.area, 0), 0), lx, ly, rr, room: hroom(lx, ly, lr) });
  }

  // 5. Voisins : arc commun, ou sommets à moins de 4 unités (frontières tracées sans sommets communs).
  const nb = feats.map(() => new Set());
  for (const a of arcs.values()) if (a.feats.size > 1) for (const x of a.feats) for (const y of a.feats) if (x !== y) nb[x].add(y);
  const C = 4, grid = new Map();
  rings.forEach((r) => r.pts.forEach(([x, y]) => {
    const k = `${Math.floor(x / C)},${Math.floor(y / C)}`;
    let c = grid.get(k);
    if (!c) grid.set(k, (c = []));
    c.push(x, y, r.f);
  }));
  for (const [k, c] of grid) {
    const [gx, gy] = k.split(',').map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const o = grid.get(`${gx + dx},${gy + dy}`);
      if (!o) continue;
      for (let i = 0; i < c.length; i += 3) for (let j = 0; j < o.length; j += 3) {
        if (c[i + 2] === o[j + 2]) continue;
        if ((c[i] - o[j]) ** 2 + (c[i + 1] - o[j + 1]) ** 2 <= C * C) { nb[c[i + 2]].add(o[j + 2]); nb[o[j + 2]].add(c[i + 2]); }
      }
    }
  }

  // 6. Teintes : celle de l'année précédente quand c'est possible, sinon la première libre.
  const col = new Array(feats.length).fill(-1);
  const order = feats.map((_, i) => i).sort((a, b) => nb[b].size - nb[a].size);
  for (const i of order) {
    const used = new Set([...nb[i]].map((j) => col[j]));
    const pc = prevColor.get(feats[i].name);
    if (pc != null && !used.has(pc)) { col[i] = pc; continue; }
    let c = 0;
    while (c < NCOL && used.has(c)) c++;
    col[i] = c < NCOL ? c : (feats[i].name.length + i) % NCOL;
  }
  feats.forEach((f, i) => { if (f.name) prevColor.set(f.name, col[i]); });

  // 7. Écriture : les plus grands d'abord (priorité des étiquettes).
  items.sort((a, b) => b.area - a.area);
  const pays = items.map(({ fi, f, d, lx, ly, rr, room }) => {
    const n = frName(f.name, year);
    if (f.name && !(f.name in NOMS) && !(`${f.name}@${year}` in NOMS)) report.untranslated.set(f.name, year);
    const o = { n, c: col[fi], x: lx, y: ly, r: rr, w: room, d };
    const tk = `${f.name}@${year}`;
    const sub = tk in TUT ? TUT[tk] : f.name in TUT ? TUT[f.name] : f.sub;
    const s = n && sub && POW.has(sub) && sub !== f.name ? frName(sub, year) : '';
    if (s && !n.includes(s)) o.s = s;
    if (f.prec === 1) o.p = 1;
    return o;
  });
  const json = JSON.stringify({ annee: year, pays });
  fs.writeFileSync(path.join(out, `${year}.json`), json);
  totalBytes += json.length;
  console.log(`${year} : ${pays.length} entités, ${(json.length / 1024).toFixed(0)} Ko, ${arcs.size} arcs`);
}
console.log(`Total : ${(totalBytes / 1024 / 1024).toFixed(2)} Mo pour ${YEARS.length} cartes.`);
const un = [...report.untranslated.keys()].sort();
fs.writeFileSync(path.join(__dirname, 'noms-manquants.txt'), un.join('\n'));
console.log(`Noms sans traduction : ${un.length} (liste dans tools/noms-manquants.txt).`);
