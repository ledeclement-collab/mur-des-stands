# Mur des stands

Application de suivi WEC Hypercar et IMSA GTP, installable sur iPhone depuis Safari
(Partager, puis « Sur l'écran d'accueil »).

- `index.html` : l'application.
- `infos.json` : infos, équipages et calendriers de la saison (mis à jour chaque jour par Claude).
- `live.json` : actualités des sites spécialisés, relues toutes les heures par le robot
  `.github/workflows/actualites.yml` (script `scripts/update_news.py`).

## Journal de santé (`calories/`)

Deuxième application, indépendante : calories, nutriments, activité et poids, avec estimation
des repas (photo ou texte) par Claude. Installable de la même façon depuis
`https://ledeclement-collab.github.io/mur-des-stands/calories/`.
Les données restent sur le téléphone (export JSON dans Réglages).
