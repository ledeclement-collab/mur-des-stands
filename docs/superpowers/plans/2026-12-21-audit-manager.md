# Audit Manager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** une application web locale de suivi des documents, audits et actions d'un SMI.
**Architecture:** `metier.js` (fonctions pures sur un état JSON), `archive.js` (zip et xlsx),
`stockage.js` (IndexedDB), `app.js` (écrans). L'état tient en un objet, les fichiers à part.
**Tech Stack:** HTML, CSS, modules JavaScript, IndexedDB, `node --test`, Playwright pour l'essai réel.
**Spec:** `docs/superpowers/specs/2026-12-21-audit-manager-design.md`

## Global Constraints
- Aucune dépendance, aucune requête externe, aucune donnée réelle dans le dépôt.
- Orange de 0 à 30 jours, rouge si la date est strictement dépassée.
- Texte des normes jamais reproduit, seulement numéros et intitulés courts.

## Review Focus
- Échéance au 29 février ou le jour même : audit suivant au 28 février ; jour même orange, pas rouge.
- Double validation d'un audit : refusée, pas de doublon d'actions.
- Nouvelle version après archivage : l'archive garde l'ancienne.
- Sauvegarde abîmée ou étrangère : refusée, données actuelles intactes.
- Texte avec `<`, `&` ou caractère de contrôle : affiché et exporté sans casse.

### Task 1 : règles métier
**Files:** `audit/metier.js`, test `audit/tests/metier.test.mjs`
**Produces:** `etatInitial()`, `echeance(date, auj)`, `etatDocument(doc, auj)`, `ajouterVersion(etat, docId, v)`,
`validerAudit(etat, auditId, options, auj)`, `couverture(etat)`, `supprimerDocument(etat, id)`, `verifierEtat(objet)`
- [x] Tests, échec, code, succès, commit

### Task 2 : sauvegarde et Excel
**Files:** `audit/archive.js`, test `audit/tests/archive.test.mjs`
**Produces:** `creerZip(entrees)`, `lireZip(octets)`, `creerXlsx(feuilles)`
- [x] Tests (aller-retour, archive abîmée, relecture openpyxl), échec, code, succès, commit

### Task 3 : stockage et écrans
**Files:** `audit/stockage.js`, `audit/app.js`, `audit/index.html`, `audit/sw.js`, `audit/manifest.webmanifest`, icônes
- [x] Écrans : tableau de bord, documents, audits, plan d'action, référentiels, archives
- [x] Parcours complet dans Chromium : document, version, audit, validation, archive, plan, sauvegarde, restauration
- [x] README et commit
