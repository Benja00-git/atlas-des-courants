# Fonds de carte

Ces 54 fichiers viennent de [historical-basemaps](https://github.com/aourednik/historical-basemaps), d'André Ourednik, sous licence GNU GPL 3.0. Ils vont de 10 000 av. J.-C. à 2012 et ont été modifiés pour l'atlas les 20 et 21 décembre 2026 :

- projection de Miller, avec des coordonnées entières ;
- contours simplifiés, et petites îles retirées ;
- noms traduits en français ;
- une teinte et un point d'étiquette ajoutés pour chaque pays.

Le script `tools/cartes.js` refait ces fichiers à partir des originaux (`world_AAAA.geojson`), avec les traductions de `tools/noms-cartes.json`.

Ce dossier, `tools/cartes.js` et `tools/noms-cartes.json` sont distribués sous la même licence, dont le texte est dans [LICENSE](LICENSE).
