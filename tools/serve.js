// Petit serveur local pour ouvrir la page sur son ordinateur (aucune dépendance).
// Usage : node tools/serve.js [dossier à servir, par défaut celui du projet]
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', process.argv[2] || '.');
const port = Number(process.env.PORT) || 5178;
// L'atelier a une page de test (dev.html) ; ailleurs, la page est index.html.
const home = fs.existsSync(path.join(root, 'dev.html')) ? 'dev.html' : 'index.html';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400); res.end(); return; }
  const file = path.normalize(path.join(root, p === '/' ? home : p));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Introuvable'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
