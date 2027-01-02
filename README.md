# Atlas des courants

Un atlas interactif pour apprendre l'histoire par ses courants : écoles de pensée économique, doctrines et régimes politiques, mouvements de la peinture, de la sculpture, de la musique et de la littérature, traditions philosophiques et civilisations du monde entier.

**[Ouvrir l'atlas](https://benja00-git.github.io/atlas-des-courants/)**

L'atlas contient aujourd'hui 544 courants, 1 971 personnes, 1 670 œuvres et 546 événements.

## Ce qu'on peut y faire

- **Frise** : suivre les courants famille par famille.
- **Coupe** : choisir une année et voir ce qui se passait alors dans tous les domaines à la fois. En 1258, quand les Mongols prennent Bagdad, Rûmî écrit et Thomas d'Aquin enseigne.
- **Graphe** : voir qui a influencé qui, entre courants ou entre personnes.
- **Carte** : retrouver les courants à leur lieu de naissance, avec les frontières de l'époque, de 10 000 av. J.-C. à aujourd'hui.
- **Fiches** : lire l'essentiel sur un courant, une personne, une œuvre ou un événement ; savoir ce qui est débattu à propos d'un courant et où le vérifier, dans quelle civilisation il est né, pourquoi deux courants sont liés, et où voir les œuvres d'art.
- **Ligne du temps d'une personne** : en choisissant quelqu'un, voir sur un même axe ceux qui l'ont influencé, ses courants, les moments de sa vie, ses œuvres, les événements de son époque et ceux qu'il a influencés. « Voir en grand » l'ouvre en pleine page, et chaque personne y mène à sa propre ligne.
- **Recherche** : trouver une fiche par son nom, un autre de ses noms (« Poquelin »), son auteur, une date ou un mot de son texte, même avec une faute de frappe.
- **Parcours** : cocher ce qu'on a lu, vu ou écouté, garder ses notes et sa liste « À approfondir ».
- **Suggestions** : voir en tête du Parcours quoi lire ensuite et quoi approfondir, avec la raison de chaque proposition : un lien avec une lecture, un sujet qu'on a noté, une erreur au quiz ou un domaine encore neuf. Quand rien n'est lu, un sujet par domaine pour commencer.
- **Quiz** : être interrogé sur les fiches qu'on a lues, avec des questions plus serrées sur celles qu'on a approfondies. Ce qu'on rate revient le lendemain ; ce qu'on sait, de plus en plus tard. Les questions sont tirées des fiches et de ses propres notes.

Le suivi de lecture, les résultats du quiz et les sujets écartés des suggestions sont gardés dans le navigateur de chaque visiteur. Pour les retrouver sur tous ses appareils, on peut se connecter avec son compte GitHub (bouton « Se connecter ») : ils sont alors rangés dans un Gist secret de son propre compte, avec un jeton qui n'ouvre que les Gists. Un Gist secret n'est pas listé, mais toute personne qui en a l'adresse peut le lire. Sans connexion, rien n'est envoyé ; le bouton « Données » permet aussi d'en garder une copie.

## Fiabilité

Les fiches ont été rédigées avec Claude, l'assistant d'Anthropic, et n'ont pas été vérifiées une à une. Les dates de début et de fin d'un courant sont des repères, souvent discutés. Mieux vaut vérifier avant de citer.

Chaque courant dit ce qui est débattu à son sujet et donne au moins une source. Les encyclopédies citées ont été consultées en ligne en décembre 2026, parfois dans leur seule partie gratuite. L'existence des livres et des articles a été confirmée par un catalogue, un éditeur, un compte rendu ou une bibliographie, mais ils n'ont pas été relus : leur lien mène souvent à une notice ou à une critique. Ces sources n'ont pas servi à contrôler chaque date des fiches.

Les moments de la vie des personnes ont été écrits avec Claude, puis leurs dates comparées par un script à Wikipédia, Wikidata, Larousse et la Stanford Encyclopedia of Philosophy. Quatre dates sur cinq y ont été retrouvées. Les autres ont été relues une à une, sans qu'une de ces sources les confirme : des erreurs ont pu passer.

## Ouvrir l'atlas sur son ordinateur

Avec Node, sans rien d'autre à installer :

```
node tools/serve.js
```

La page s'ouvre alors à l'adresse http://localhost:5178. Ouvrir `index.html` d'un double-clic ne suffit pas : le navigateur refuse alors de lire les fiches.

## Fichiers

| Chemin | Rôle |
|---|---|
| `index.html`, `app.js` | la page |
| `web.js` | charge les fiches et garde le suivi de lecture dans le navigateur |
| `data/` | les fiches, un fichier par domaine |
| `noms.json` | les autres noms et orthographes, pour la recherche |
| `cartes/` | les fonds de carte, de 10 000 av. J.-C. à 2012 |
| `tools/` | vérification des fiches (`check.js`), fabrication des cartes (`cartes.js`) et petit serveur local (`serve.js`) |

## Crédits et licences

Les frontières de `cartes/` viennent de [historical-basemaps](https://github.com/aourednik/historical-basemaps), d'André Ourednik. Elles ont été simplifiées et traduites pour l'atlas, et restent sous licence GPL-3.0 comme l'original : voir [cartes/README.md](cartes/README.md).

Une partie des autres noms de `noms.json` vient de [Wikidata](https://www.wikidata.org/), sous licence CC0.

Le reste du projet, code et fiches, n'a pas encore de licence : demandez avant de le réutiliser.
