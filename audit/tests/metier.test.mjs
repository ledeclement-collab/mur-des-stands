import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../metier.js';

const AUJ = '2026-12-21';
function base() {
  const e = M.etatInitial();
  const r9 = e.referentiels[0];
  const r14 = M.enregistrerReferentiel(e, { code: 'ISO 14001:2015', nom: 'Environnement', chapitres: [{ num: '5.2', titre: 'Politique' }] });
  const doc = M.enregistrerDocument(e, { ref: 'POL-01', titre: 'Politique QSE', statut: 'Applicable', echeance: '2027-06-01', couvre: { [r9.id]: ['5.2'], [r14.id]: ['5.2'] } });
  M.ajouterVersion(e, doc.id, { num: 'V1', date: '2026-01-01', auteur: 'A', modif: 'Création' });
  const audit = M.creerAudit(e, { nom: 'Audit interne 2026', type: 'Interne', date: '2026-12-20', refs: [r9.id], source: 'lies' });
  return { e, r9, r14, doc, audit };
}

test('seule l’ISO 9001 est préremplie', () => {
  const { referentiels } = M.etatInitial();
  assert.deepEqual(referentiels.map(r => r.code), ['ISO 9001:2015']);
  assert.equal(referentiels[0].chapitres.length, 28);
});
test('échéance : rouge seulement si dépassée, orange de 0 à 30 jours', () => {
  assert.equal(M.echeance('2026-12-20', AUJ).niveau, 'retard');
  assert.equal(M.echeance('2026-12-21', AUJ).niveau, 'bientot');
  assert.equal(M.echeance('2027-01-20', AUJ).niveau, 'bientot');
  assert.equal(M.echeance('2027-01-21', AUJ).niveau, 'ok');
  assert.equal(M.echeance(null, AUJ).niveau, 'sans');
  assert.equal(M.echeance('2026-12-09', AUJ).jours, -12);
});
test('un an plus tard, y compris le 29 février', () => {
  assert.equal(M.unAnApres('2028-02-29'), '2029-02-28');
  assert.equal(M.unAnApres('2026-12-20'), '2027-12-20');
});
test('état d’un document', () => {
  const { e, doc } = base();
  assert.equal(M.etatDocument(doc, AUJ), 'disponible');
  assert.equal(M.etatDocument({ ...doc, echeance: '2026-01-01' }, AUJ), 'perime');
  assert.equal(M.etatDocument({ ...doc, versions: [] }, AUJ), 'manquant');
  assert.equal(M.etatDocument({ ...doc, statut: 'Brouillon' }, AUJ), 'avalider');
  assert.equal(M.etatDocument({ ...doc, statut: 'Obsolète' }, AUJ), 'perime');
});
test('un document couvre plusieurs référentiels sans être dupliqué', () => {
  const { e, r9, r14 } = base();
  assert.equal(e.documents.length, 1);
  const c = M.couverture(e);
  const l = c.lignes.find(x => x.num === '5.2');
  assert.equal(l.cellules[r9.id].couvert, true);
  assert.equal(l.cellules[r14.id].couvert, true);
  const l5 = c.lignes.find(x => x.num === '7.5');
  assert.equal(l5.cellules[r9.id].couvert, false);
  assert.equal(c.taux[r9.id].couverts, 1);
});
test('un document sans version ne couvre rien', () => {
  const { e, r9, doc } = base();
  doc.versions = [];
  assert.equal(M.couverture(e).taux[r9.id].couverts, 0);
});
test('l’audit reprend les documents liés à ses référentiels', () => {
  const { audit, doc } = base();
  assert.deepEqual(audit.attendus, [doc.id]);
});
test('version : numéro en double refusé, numéro suivant proposé', () => {
  const { e, doc } = base();
  assert.throws(() => M.ajouterVersion(e, doc.id, { num: 'v1 ', date: AUJ }), /existe déjà/);
  assert.equal(M.versionSuivante(doc), 'V2');
  assert.equal(M.versionSuivante({ versions: [{ num: '1.9' }] }), '1.10');
  assert.equal(M.versionSuivante({ versions: [] }), 'V1');
});
function avecConstats() {
  const b = base();
  M.enregistrerConstat(b.audit, { type: 'nc-majeure', description: 'Étalonnage absent', action: 'Étalonner', responsable: 'B', echeance: '2027-01-15' });
  M.enregistrerConstat(b.audit, { type: 'sensible', description: 'Archivage' });
  M.enregistrerConstat(b.audit, { type: 'creer', description: 'Procédure achats', chapitre: { refId: b.r9.id, num: '8.4' } });
  return b;
}
test('valider : archive, audit suivant, document à créer et plan d’action', () => {
  const { e, r9, doc, audit } = avecConstats();
  const r = M.validerAudit(e, audit.id, {}, AUJ);
  assert.equal(audit.statut, 'archive');
  assert.equal(audit.archiveLe, AUJ);
  assert.equal(audit.instantane.documents[0].num, 'V1');
  assert.equal(r.suivant.statut, 'ouvert');
  assert.equal(r.suivant.nom, 'Audit interne 2027');
  assert.equal(r.suivant.date, '2027-12-20');
  assert.deepEqual(r.suivant.refs, [r9.id]);
  assert.equal(r.suivant.constats.length, 0);
  const cree = e.documents.find(d => d.titre === 'Procédure achats');
  assert.deepEqual(cree.couvre, { [r9.id]: ['8.4'] });
  assert.deepEqual(r.suivant.attendus, [doc.id, cree.id]);
  assert.equal(M.etatDocument(cree, AUJ), 'manquant');
  assert.deepEqual(e.actions.map(a => a.type), ['nc-majeure', 'sensible', 'creer']);
  assert.equal(e.actions[0].statut, 'afaire');
  assert.equal(e.actions[0].auditNom, 'Audit interne 2026');
  assert.equal(e.actions[2].docId, cree.id);
});
test('valider deux fois est refusé et ne crée rien', () => {
  const { e, audit } = avecConstats();
  M.validerAudit(e, audit.id, {}, AUJ);
  assert.throws(() => M.validerAudit(e, audit.id, {}, AUJ), /déjà/);
  assert.equal(e.audits.length, 2);
  assert.equal(e.actions.length, 3);
});
test('documents manquants ajoutés au plan sans doublon', () => {
  const { e, audit } = base();
  const d = M.enregistrerDocument(e, { titre: 'Plan de formation' });
  audit.attendus.push(d.id);
  const r = M.validerAudit(e, audit.id, { manquants: true }, AUJ);
  assert.equal(e.actions.length, 1);
  assert.equal(e.actions[0].docId, d.id);
  M.validerAudit(e, r.suivant.id, { manquants: true }, AUJ);
  assert.equal(e.actions.length, 1);
});
test('constat « à créer » sur un document déjà au registre : pas de copie', () => {
  const { e, audit } = base();
  const d = M.enregistrerDocument(e, { titre: 'Plan de formation' });
  M.enregistrerConstat(audit, { type: 'creer', description: ' plan de FORMATION ' });
  const r = M.validerAudit(e, audit.id, { manquants: true }, AUJ);
  assert.equal(e.documents.length, 2);
  assert.ok(r.suivant.attendus.includes(d.id));
  assert.equal(e.actions.length, 1);
});
test('l’archive ne bouge pas quand le document évolue', () => {
  const { e, doc, audit } = avecConstats();
  M.validerAudit(e, audit.id, {}, AUJ);
  M.ajouterVersion(e, doc.id, { num: 'V2', date: AUJ });
  M.enregistrerDocument(e, { id: doc.id, titre: 'Autre titre' });
  assert.equal(audit.instantane.documents[0].num, 'V1');
  assert.equal(audit.instantane.documents[0].titre, 'Politique QSE');
  assert.throws(() => M.supprimerDocument(e, doc.id), /archiv/);
  assert.throws(() => M.supprimerVersion(e, doc.id, doc.versions[0].id), /archiv/);
  assert.throws(() => M.enregistrerConstat(audit, { type: 'sensible', description: 'x' }), /archivé/);
});
test('nom de l’audit suivant', () => {
  assert.equal(M.nomSuivant('Certification', '2027-05-01'), 'Certification 2027');
  assert.equal(M.nomSuivant('Audit ISO 9001:2015', '2027-05-01'), 'Audit ISO 9001:2015 2027');
  assert.equal(M.nomSuivant('Audit 2026 ISO 9001:2015', '2027-05-01'), 'Audit 2027 ISO 9001:2015');
});
test('action en retard, sauf si réalisée ; date de réalisation posée', () => {
  const a = { echeance: '2026-12-01', statut: 'encours' };
  assert.equal(M.actionEnRetard(a, AUJ), true);
  M.changerStatutAction(a, 'realisee', AUJ);
  assert.equal(M.actionEnRetard(a, AUJ), false);
  assert.equal(a.realiseeLe, AUJ);
  M.changerStatutAction(a, 'encours', AUJ);
  assert.equal(a.realiseeLe, null);
});
test('dupliquer un référentiel garde la couverture', () => {
  const { e, r9, doc } = base();
  const n = M.dupliquerReferentiel(e, r9.id, 'ISO 9001:2026');
  assert.deepEqual(doc.couvre[n.id], ['5.2']);
  n.chapitres.pop();
  assert.notEqual(n.chapitres.length, r9.chapitres.length);
});
test('chapitres saisis en texte', () => {
  assert.deepEqual(M.lireChapitres('4.1 Contexte\n\n 7.5\tDocuments \n4.1 Doublon'), [{ num: '4.1', titre: 'Contexte' }, { num: '7.5', titre: 'Documents' }]);
});
test('retirer un chapitre ou un référentiel nettoie les documents', () => {
  const { e, r9, r14, doc } = base();
  M.enregistrerReferentiel(e, { id: r9.id, code: 'X', nom: 'Y', chapitres: [{ num: '4.1', titre: 'a' }] });
  assert.equal(doc.couvre[r9.id], undefined);
  assert.throws(() => M.supprimerReferentiel(e, r9.id), /audit/);
  M.supprimerReferentiel(e, r14.id);
  assert.deepEqual(doc.couvre, {});
});
test('sauvegarde étrangère refusée, état valide accepté', () => {
  assert.throws(() => M.verifierEtat({}), /sauvegarde/);
  assert.throws(() => M.verifierEtat(null), /sauvegarde/);
  assert.throws(() => M.verifierEtat({ format: 'audit-manager', version: 1, documents: [{}], audits: [], actions: [], referentiels: [] }), /sauvegarde/);
  const { e } = avecConstats();
  assert.deepEqual(M.verifierEtat(JSON.parse(JSON.stringify(e))), e);
});
test('un nouveau cycle conserve documents, versions et fichiers', () => {
  const { e, r9, doc, audit } = base();
  M.ajouterVersion(e, doc.id, { num: 'V2', date: AUJ, fichier: { id: 'f1', nom: 'p.docx', taille: 3 } });
  const libre = M.enregistrerDocument(e, { titre: 'Sans chapitre' });
  audit.attendus.push(libre.id);
  const avant = structuredClone(e.documents);
  const { suivant } = M.validerAudit(e, audit.id, {}, AUJ);
  assert.deepEqual(e.documents, avant);
  assert.deepEqual(suivant.attendus, [doc.id, libre.id]);
  assert.ok(M.fichiersUtiles(e).has('f1'));
  // Audit créé à la main : reprise d'un audit précédent, ou de tout le registre, même sans chapitre
  const c = { nom: 'X', date: '2028-01-01', refs: [r9.id] };
  assert.deepEqual(M.creerAudit(e, { ...c, source: audit.id }).attendus, [doc.id, libre.id]);
  assert.deepEqual(M.creerAudit(e, { ...c, source: 'registre' }).attendus, [doc.id, libre.id]);
  assert.deepEqual(M.creerAudit(e, { ...c, source: '' }).attendus, []);
  doc.statut = 'Obsolète';
  assert.deepEqual(M.creerAudit(e, { ...c, source: audit.id }).attendus, [libre.id]);
});
test('valider un audit garde la V1 et sa date limite, qui s’active ensuite', () => {
  const { e, doc, audit } = base();
  const { suivant } = M.validerAudit(e, audit.id, {}, AUJ);
  const d = e.documents.find(x => x.id === suivant.attendus[0]);
  assert.equal(d.versions.length, 1);
  assert.equal(M.versionCourante(d).num, 'V1');
  assert.equal(d.echeance, '2027-06-01');
  assert.equal(M.echeance(d.echeance, '2027-05-01').niveau, 'ok');
  assert.equal(M.echeance(d.echeance, '2027-05-02').niveau, 'bientot');
  assert.equal(M.echeance(d.echeance, '2027-06-02').niveau, 'retard');
  assert.equal(M.etatDocument(d, '2027-06-02'), 'perime');
  assert.equal(M.versionCourante(d).num, 'V1');
});
test('sauvegarde aux identifiants piégés refusée', () => {
  const { e } = avecConstats();
  for (const piege of [x => { x.documents[0].id = '"><img>'; }, x => { x.audits[0].attendus = ['a b']; }, x => { x.documents[0].versions[0].fichier = { id: '../x', nom: 'a' }; }]) {
    const c = JSON.parse(JSON.stringify(e)); piege(c);
    assert.throws(() => M.verifierEtat(c), /sauvegarde/);
  }
});
test('formats de fichier acceptés', () => {
  assert.equal(M.refusFichier('a.DOCX', 1000), null);
  assert.match(M.refusFichier('a.doc', 1000), /\.docx/);
  assert.match(M.refusFichier('a.exe', 1000), /format/);
  assert.match(M.refusFichier('a.pdf', 25 * 1024 * 1024), /24 Mo/);
  assert.match(M.refusFichier('a.pdf', 0), /vide/);
});
