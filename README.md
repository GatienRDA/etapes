# Étapes

Application web mobile (installable sur l'écran d'accueil) pour organiser ses journées de visite :

- **Autour** : les lieux à visiter autour de ta position (musées, monuments, parcs, points de vue, marchés…),
  avec pour chacun la distance, le temps pour y aller (à pied, ou en transports au-delà de 25 min de marche),
  **gratuit ou payant**, et s'il est ouvert maintenant.
  Filtres : prix (tous / gratuit / payant), **plusieurs catégories à la fois** (par exemple parcs + marchés),
  rayon de 500 m à **20 km**, « ouvert maintenant », tri par distance ou par notoriété.
  La recherche trouve un lieu précis ou une autre ville à explorer.
- **Y aller** : en ouvrant un lieu, les transports en commun à prendre depuis ta position : lignes (métro, bus,
  tram, train…) avec leur couleur, direction, arrêt de départ et d'arrivée, nombre d'arrêts, horaires et
  correspondances, plus le temps à pied pour comparer.
- **Ma journée** : les lieux choisis sont remis dans l'ordre qui fait perdre le moins de temps
  (trajets + attente), en tenant compte des horaires d'ouverture du jour, des heures fixes (créneau réservé),
  d'une pause déjeuner et de l'heure de fin souhaitée. L'app signale les lieux fermés ce jour-là, les horaires
  trop justes, et propose quel lieu retirer si tout ne tient pas.
- **En route** : « Démarrer la journée » affiche le prochain lieu, la distance depuis ta position, l'heure
  d'arrivée estimée et l'écart avec le programme. L'arrivée est détectée par le GPS ; « Réoptimiser » recalcule
  l'ordre restant depuis où tu es. Quand le trajet suivant se fait en transports, ses lignes s'affichent.
- **Carte** : lieux autour, programme numéroté et trajets à pied le long des rues.

Le thème suit le lieu : une seule couleur d'accent, celle du pays où tu te trouves (ou que tu explores),
ajustée pour rester lisible en mode clair et sombre.

## Sources de données (gratuites, sans clé)

| Besoin | Service | Projet |
| --- | --- | --- |
| Lieux, horaires, tarifs (`fee`) | Overpass API | [OpenStreetMap](https://www.openstreetmap.org) |
| Ville et pays de la position, recherche | Nominatim | [osm-search/Nominatim](https://github.com/osm-search/Nominatim) |
| Lecture des horaires (jours fériés inclus) | opening_hours.js | [opening-hours/opening_hours.js](https://github.com/opening-hours/opening_hours.js) |
| Temps de marche et tracés | OSRM, serveur piéton FOSSGIS | [Project-OSRM/osrm-backend](https://github.com/Project-OSRM/osrm-backend) |
| Lignes et horaires de transports en commun | Transitous (MOTIS 2) | [transitous.org](https://transitous.org), [sources](https://transitous.org/sources/) |
| Descriptions courtes | Wikidata | [wikidata.org](https://www.wikidata.org) |
| Carte | Leaflet + fond vectoriel OpenFreeMap (MapLibre GL), sans clé | [openfreemap.org](https://openfreemap.org), [MapLibre](https://github.com/maplibre/maplibre-gl-js) |

Données © contributeurs OpenStreetMap (ODbL). Ces services publics sont gérés par des bénévoles :
l'app met en cache ses réponses et ne fait pas de requêtes en continu. Transitous est un service
communautaire réservé aux projets libres et non commerciaux : l'app ne l'interroge que quand on ouvre un lieu,
qu'on demande les lignes d'un trajet ou pour le trajet en cours (une requête, gardée 10 minutes).

**Limites à connaître**
- « Gratuit » ou « Payant » vient du tag `fee` d'OpenStreetMap quand il existe ; sinon l'app l'estime d'après
  le type de lieu et l'indique « (probable) ». Sans information : « Prix à vérifier ».
- Pour ordonner la journée, les trajets en transports sont estimés (≈ 15 min d'accès et d'attente, puis ~28 km/h) :
  demander les vrais horaires pour chaque paire de lieux ferait trop de requêtes. « Voir les lignes » donne
  ensuite le vrai trajet. La couverture dépend des réseaux publiés dans Transitous ; à défaut, lien Google Maps.
- Au-delà de 5 km, seuls les lieux les plus connus sont listés (fiche Wikipédia ou Wikidata), et seules
  les catégories choisies sont téléchargées, pour que la recherche reste rapide.
- Les horaires dépendent de ce qui est saisi dans OpenStreetMap : à vérifier pour les lieux importants.

**Vie privée** : la position est envoyée aux services ci-dessus uniquement pour chercher les lieux et calculer
les trajets. Le programme et les choix restent dans le navigateur (localStorage), sur ton téléphone.

## Utiliser l'app

Ouvre l'adresse GitHub Pages du dépôt sur ton téléphone, puis :
- iPhone (Safari) : Partager → « Sur l'écran d'accueil » ;
- Android (Chrome) : menu ⋮ → « Installer l'application ».

La localisation demande une page en HTTPS, ce que GitHub Pages fournit.

## Développement

Aucune étape de build : des modules ES servis tels quels.

```sh
npm install        # outils (esbuild) et bibliothèques à copier
npm run vendor     # copie Leaflet et regroupe opening_hours.js dans vendor/
npm run serve      # http://localhost:8080
npm test           # tests unitaires (optimiseur, horaires, données OSM, contrastes)
npm run e2e        # parcours complet dans Chromium, position et données simulées (nécessite Playwright)
```

Structure : `src/app.js` (interface), `src/optimize.js` (ordre de visite), `src/osm.js` (OpenStreetMap,
Wikidata), `src/routing.js` (OSRM), `src/transit.js` (transports en commun, Transitous), `src/hours.js` (horaires), `src/geo.js` (distances, GPS),
`src/theme.js` (couleur selon le pays), `sw.js` (hors ligne).

## Publier sur GitHub Pages

Dans le dépôt : Settings → Pages → Source « Deploy from a branch » → branche `main`, dossier `/ (root)`.

## Licence

[MIT](LICENSE). Bibliothèques intégrées : Leaflet (BSD-2), MapLibre GL JS (BSD-3) et son calque Leaflet (ISC),
opening_hours.js (LGPL-3.0) et suncalc (BSD-2),
licences dans `vendor/`.
