# Mur des stands

Application de suivi WEC Hypercar et IMSA GTP, installable sur iPhone depuis Safari
(Partager, puis « Sur l'écran d'accueil »).

- `index.html` : l'application.
- `infos.json` : infos, équipages et calendriers de la saison (mis à jour chaque jour par Claude).
- `live.json` : actualités des sites spécialisés, relues toutes les heures par le robot
  `.github/workflows/actualites.yml` (script `scripts/update_news.py`).

## Audit Manager (`audit/`)

Suivi des documents, des audits et du plan d'action d'un système de management intégré.
Les données et les fichiers restent dans le navigateur de l'ordinateur : ne jamais en déposer dans ce dépôt public.

- `metier.js` : règles ; `archive.js` : sauvegarde zip et Excel ; `stockage.js` : IndexedDB ; `app.js` : écrans.
- Tests : `node --test audit/tests/*.mjs`
