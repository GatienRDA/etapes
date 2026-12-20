# Étapes

Application web mobile (installable sur l'écran d'accueil) pour organiser ses journées de visite :

- **Autour** : les lieux à visiter autour de ta position (musées, monuments, parcs, points de vue, marchés…),
  avec pour chacun la distance à pied, **gratuit ou payant**, et s'il est ouvert maintenant.
  Filtres : prix (tous / gratuit / payant), catégorie, rayon, « ouvert maintenant », tri par distance ou par notoriété.
  La recherche trouve un lieu précis ou une autre ville à explorer.
- **Ma journée** : les lieux choisis sont remis dans l'ordre qui fait perdre le moins de temps
  (trajets + attente), en tenant compte des horaires d'ouverture du jour, des heures fixes (créneau réservé),
  d'une pause déjeuner et de l'heure de fin souhaitée. L'app signale les lieux fermés ce jour-là, les horaires
  trop justes, et propose quel lieu retirer si tout ne tient pas.
- **En route** : « Démarrer la journée » affiche le prochain lieu, la distance depuis ta position, l'heure
  d'arrivée estimée et l'écart avec le programme. L'arrivée est détectée par le GPS ; « Réoptimiser » recalcule
  l'ordre restant depuis où tu es.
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
| Descriptions courtes | Wikidata | [wikidata.org](https://www.wikidata.org) |
| Carte | Leaflet + fonds CARTO | [Leaflet/Leaflet](https://github.com/Leaflet/Leaflet) |

Données © contributeurs OpenStreetMap (ODbL). Ces services publics sont gérés par des bénévoles :
l'app met en cache ses réponses et ne fait pas de requêtes en continu.

**Limites à connaître**
- « Gratuit » ou « Payant » vient du tag `fee` d'OpenStreetMap quand il existe ; sinon l'app l'estime d'après
  le type de lieu et l'indique « (probable) ». Sans information : « Prix à vérifier ».
- Les temps en transports en commun sont des estimations (aucun calculateur gratuit mondial) ;
  le lien « trajet » ouvre l'itinéraire détaillé dans Google Maps.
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
Wikidata), `src/routing.js` (OSRM), `src/hours.js` (horaires), `src/geo.js` (distances, GPS),
`src/theme.js` (couleur selon le pays), `sw.js` (hors ligne).

## Publier sur GitHub Pages

Dans le dépôt : Settings → Pages → Source « Deploy from a branch » → branche `main`, dossier `/ (root)`.
