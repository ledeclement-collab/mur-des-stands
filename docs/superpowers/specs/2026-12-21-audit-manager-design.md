# Audit Manager : conception

## Intention
Centraliser les audits d'un système de management intégré (SMI) : un document existe une seule
fois et répond à plusieurs référentiels. Usage individuel, sur un ordinateur.

## Approches
1. **Page web installable, données sur le poste (retenue).** Ni compte ni serveur, hors connexion.
   Contrepartie : un seul appareil, sauvegarde à exporter.
2. Application avec serveur et connexion : multi-appareils, mais plus lourde, et des documents
   d'entreprise partiraient en ligne.
3. Classeur Excel : simple, mais pas de fichiers joints, d'archive figée ni de clôture automatique.

## Comportement
- **Tableau de bord** : documents en retard ou à réviser, actions en retard, avancement des audits.
- **Documents** : registre unique. Référence, titre, type, responsable, statut, chapitres couverts
  (plusieurs référentiels), date limite facultative, versions (numéro, date, auteur, modification,
  fichier ou lien). Rouge si la date est dépassée, orange à 30 jours ou moins.
- **Audit** : un onglet par audit ouvert. Type, date, auditeur, référentiels, documents attendus
  (disponible, manquant, périmé), constats (non-conformité majeure ou mineure, point sensible,
  document à créer).
- **Validation d'un audit**, après confirmation :
  1. l'audit est archivé, figé avec les versions des documents à cette date ;
  2. chaque constat devient une action sur la page Plan d'action ;
  3. l'audit suivant est créé (même type et mêmes référentiels, date proposée à un an, modifiable),
     avec les documents attendus repris et les documents à créer ajoutés comme manquants.
- **Plan d'action** : toutes les actions, tous audits confondus. Origine, type, cause, action,
  responsable, échéance, statut (à faire, en cours, réalisée, efficacité vérifiée). Filtres.
- **Référentiels** : ISO 9001 seule au départ (demande du 21/12/2026), d'autres ajoutables ; matrice de couverture.
- **Archives** : audits validés, en lecture seule.
- **Export Excel** (registre, matrice, plan d'action) ; sauvegarde et restauration complètes.

## Contraintes et exclusions
- Dépôt public : aucun document ni donnée réelle dedans. Rien n'est envoyé en ligne.
- Seuls numéros et intitulés courts de chapitres, jamais le texte des normes (droits d'auteur).
- Pas d'e-mail, de notification, de compte ni de synchronisation.
- Une version archivée ne change plus et son fichier ne peut plus être supprimé.

## Choix techniques
Dossier `audit/`, comme `calories/` : HTML et JavaScript sans dépendance, IndexedDB pour données et
fichiers, logique métier dans un module testé par `node --test`.

## Précisions décidées pendant la réalisation
- Un document « à créer » entre tout de suite dans le registre, sans version ; il compte comme manquant.
- ISO 9001:2026 est parue : l'édition 2015 est préremplie, et un référentiel
  peut être dupliqué avec sa couverture pour préparer la transition.
- Une validation peut être annulée juste après, pour rattraper une erreur.
- Un nouvel audit ne repart jamais de zéro : par défaut il conserve les documents de l'audit le plus récent
  (sinon tout le registre), avec versions, fichiers et dates limites.

## Changement du 21/12/2026 : page privée claude.ai
À la demande de l'utilisateur, pas de publication sur GitHub Pages pour l'instant. L'application est une page
privée claude.ai, comme son application de suivi de thèse. Remplace l'IndexedDB et le mode hors connexion :
fiches dans la base de la page (lecture et écriture réservées au propriétaire), fichiers dans son stockage,
exports par le téléchargement de la plateforme. Accessible depuis tous ses appareils ; 24 Mo par fichier.

## Créer un audit : à la main ou depuis une norme (21/12/2026)
- **À la main** : référentiels facultatifs, référentiel personnel saisi sur place, documents nécessaires un par ligne.
- **Depuis une norme** : nom de la norme, ou son PDF. Claude propose l'édition, les chapitres avec leur attendu
  reformulé (jamais le texte de la norme), puis les documents attendus, en réutilisant ceux du registre.
- Rien n'est créé avant validation par l'utilisateur, qui décoche ce qui ne convient pas.
- La recherche web ne reçoit que le nom de la norme ; les titres du registre partent dans une seconde demande, sans recherche.
- L'onglet de l'audit affiche les attendus chapitre par chapitre, couverts ou non.
- **Répondre à une exigence** : soit une explication sans document (pratique, entretien, observation, logiciel),
  soit un document du registre, soit le document conseillé par Claude. Une réponse écrite vaut couverture.
  Elle est gardée d'un cycle à l'autre ; l'archive fige la réponse telle qu'elle était.
- **Plusieurs exigences, un document** : cases à cocher dans les attendus de l'audit, puis une seule réponse ;
  depuis une exigence, on peut aussi étendre le document choisi à d'autres.
- **Audit depuis un référentiel présent** : premier choix de « Nouvel audit », et bouton sur la page Référentiels ;
  exigences et réponses reprises, documents du dernier audit sur ce référentiel ou, à défaut, ceux qui y répondent.
- **Sous-points** : un chapitre peut porter `points`, `ecrit` (trace écrite exigée) et `sous` (5.1.1, 5.1.2…), dépliés
  au clic. Ils informent ; la réponse reste au niveau du chapitre. Les résumés sont rédigés avec nos mots et vivent dans
  les données privées, jamais dans ce dépôt public.
- **Processus** : plusieurs cartographies, une par activité ou site ; un même nom de processus peut exister dans
  chacune, et un processus se déplace de l'une à l'autre. Chaque cartographie a trois familles (management, réalisation, support), une page par processus (finalité, entrées, activités,
  sorties, ressources, risques, indicateurs avec cible et relevés). La fiche est un document du registre, donc versions et
  date limite s'appliquent ; elle peut répondre au § 4.4. Import de plusieurs fiches ; Claude peut proposer le contenu à
  partir du Word ou du PDF, à relire avant d'enregistrer.
- **Indicateurs** : au moins un par processus (exigé à la création, signalé après un import, le dernier ne se supprime
  pas). D'autres sont indépendants, sans processus. Page d'ensemble avec courbe, cible et zone atteinte, saisie groupée des relevés, rappel selon la fréquence,
  action créée depuis un écart. L'historique est comparé à la cible actuelle.
- **Ergonomie** : l'audit se lit en trois volets (Exigences, Documents, Constats) avec leur avancement ; une exigence
  a une action principale, « Répondre », puis un seul choix (avec un document, sans document, non applicable) ;
  « Enregistrer et répondre à la suivante » enchaîne ; filtres par état ; le rouge est réservé aux retards et aux
  manques ; le tableau de bord commence par ce qu'il y a à traiter, avec l'action à côté ; accueil guidé au départ ;
  export et sauvegarde dans « Mes données » ; tableaux lisibles sur téléphone ; Échap ne perd pas une saisie.
- **Non applicable** : justification obligatoire, exigence sortie des compteurs et de la couverture, gardée d'un
  cycle à l'autre et dans l'archive, réversible.
