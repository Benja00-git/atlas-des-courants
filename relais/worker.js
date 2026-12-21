// Relais de connexion de l'Atlas des courants, à déployer comme Worker Cloudflare.
//
// GitHub ne laisse pas une page web échanger elle-même le code de connexion contre un jeton : il faut le secret de
// l'application OAuth, qui ne doit jamais être dans la page. Ce relais garde ce secret et fait l'échange, pour la
// seule page de l'atlas. Il ne stocke rien et ne voit jamais le suivi de lecture.
//
// Variables du Worker (Settings → Variables and Secrets) :
//   GITHUB_CLIENT_ID      l'identifiant de l'application OAuth (public)
//   GITHUB_CLIENT_SECRET  son secret, à enregistrer comme « Secret »
//   ORIGINE               l'adresse du site, sans chemin, par exemple https://mon-compte.github.io
export default {
  async fetch(req, env) {
    const origine = env.ORIGINE;
    const cors = {
      'Access-Control-Allow-Origin': origine || 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    const reponse = (corps, statut) => new Response(JSON.stringify(corps), { status: statut, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (!origine || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return reponse({ erreur: 'relais_non_configure' }, 500);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return reponse({ erreur: 'methode' }, 405);
    if (req.headers.get('Origin') !== origine) return reponse({ erreur: 'origine' }, 403);

    let code = null;
    try { ({ code } = await req.json()); } catch { /* corps illisible */ }
    if (typeof code !== 'string' || !/^[\w-]{4,80}$/.test(code)) return reponse({ erreur: 'code' }, 400);

    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'atlas-des-courants-relais' },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code }),
    });
    const d = await r.json().catch(() => ({}));
    if (!d.access_token) return reponse({ erreur: d.error || 'github' }, 400);
    return reponse({ access_token: d.access_token, scope: d.scope }, 200);
  },
};
