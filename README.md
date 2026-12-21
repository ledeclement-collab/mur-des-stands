# Mur des stands

Application de suivi WEC Hypercar et IMSA GTP, installable sur iPhone depuis Safari
(Partager, puis « Sur l'écran d'accueil »).

- `index.html` : l'application.
- `infos.json` : infos, équipages et calendriers de la saison (mis à jour chaque jour par Claude).
- `live.json` : actualités des sites spécialisés, relues toutes les heures par le robot
  `.github/workflows/actualites.yml` (script `scripts/update_news.py`).

## Audit Manager (`audit/`)

Suivi des documents, des audits et du plan d'action d'un système de management intégré.
Publié comme page privée sur claude.ai, pas sur GitHub Pages : la page a besoin d'un compte Claude pour ses données.
Ne jamais déposer de document ni de donnée réelle dans ce dépôt public.

- `metier.js` : règles ; `archive.js` : sauvegarde zip et Excel ; `stockage.js` : données et fichiers ; `app.js`, `processus.js` et `indicateurs.js` : écrans.
- Tests : `node --test audit/tests/*.mjs`
