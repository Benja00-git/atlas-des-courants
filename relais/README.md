# Relais de connexion GitHub (facultatif)

La page de l'atlas propose « Se connecter » avec un compte GitHub. Le suivi de lecture de chaque personne est alors gardé dans un Gist secret de son propre compte, et la suit d'un appareil à l'autre.

**Sans ce relais, la connexion marche déjà** : le visiteur crée sur GitHub un jeton qui n'ouvre que ses Gists, et le colle dans l'atlas. Le relais ne sert qu'à remplacer ce copier-coller par un simple clic sur « Continuer avec GitHub ».

Pour ce clic, GitHub exige qu'un serveur échange le code de connexion contre un jeton d'accès, avec un secret qui ne doit jamais être dans la page. C'est le rôle de [`worker.js`](worker.js), un petit Worker Cloudflare (gratuit). Il ne stocke rien et ne voit jamais le suivi de lecture.

## Mise en place (une fois, environ 10 minutes)

### 1. L'application OAuth, sur GitHub

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App :

- **Application name** : Atlas des courants
- **Homepage URL** : https://benja00-git.github.io/atlas-des-courants/
- **Authorization callback URL** : https://benja00-git.github.io/atlas-des-courants/

Après « Register application », notez le **Client ID**, puis cliquez « Generate a new client secret » et gardez ce secret pour l'étape 2. Il ne doit aller nulle part ailleurs que dans Cloudflare.

### 2. Le Worker, sur Cloudflare

Sur dash.cloudflare.com (compte gratuit) → Workers & Pages → Create → Create Worker → nommez-le `atlas-relais` → Deploy. Puis « Edit code », remplacez tout par le contenu de `worker.js`, et « Deploy ».

Dans Settings → Variables and Secrets du Worker, ajoutez :

| Nom | Type | Valeur |
|---|---|---|
| `GITHUB_CLIENT_ID` | Text | le Client ID |
| `GITHUB_CLIENT_SECRET` | **Secret** | le client secret |
| `ORIGINE` | Text | `https://benja00-git.github.io` |

L'adresse du Worker ressemble à `https://atlas-relais.VOTRE-NOM.workers.dev`.

### 3. La page

Dans `tools/site.json` de l'atelier, renseignez `github_client` (le Client ID) et `relais` (l'adresse du Worker), puis refaites le site avec `node tools/site.js`. Ces deux valeurs sont publiques ; le secret, lui, reste dans Cloudflare.

## Ce qu'il faut savoir

- L'atlas ne demande accès qu'aux Gists du visiteur (permission `gist`).
- Un Gist secret n'est pas listé ni trouvable par recherche, mais toute personne qui en a l'adresse peut le lire.
- Le jeton d'accès est gardé dans le navigateur du visiteur. « Se déconnecter » l'oublie et retire le suivi de ce navigateur. Pour retirer tout accès, le visiteur peut révoquer l'application dans GitHub → Settings → Applications.
- Sans connexion, rien ne change : le suivi reste dans le navigateur, comme avant.
