# Mur des stands

Application de suivi WEC Hypercar et IMSA GTP, installable sur iPhone depuis Safari
(Partager, puis « Sur l'écran d'accueil »).

- `index.html` : l'application.
- `infos.json` : infos, équipages et calendriers de la saison (mis à jour chaque jour par Claude).
- `live.json` : actualités des sites spécialisés, relues toutes les heures par le robot
  `.github/workflows/actualites.yml` (script `scripts/update_news.py`).

## Relais WEC (iPhone)

Le fichier de chronométrage du WEC n'est lisible que depuis fiawec.com. Sur iPhone, l'app passe donc par
un petit relais Cloudflare Worker gratuit : son code est dans `relais/worker.js`.
