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
test('audit à la main : sans norme, référentiel et documents saisis sur place', () => {
  const { e, doc } = base();
  const a = M.creerAudit(e, { nom: 'Client X', date: AUJ, refs: [], source: '', documents: ' politique QSE \nPlan de contrôle\n\n', monRef: { code: 'Cahier client X', chapitres: '1 Traçabilité | Lots identifiés' } });
  const r = e.referentiels.at(-1);
  assert.deepEqual(r.chapitres, [{ num: '1', titre: 'Traçabilité', attendu: 'Lots identifiés' }]);
  assert.deepEqual(a.refs, [r.id]);
  assert.equal(a.attendus[0], doc.id);
  assert.equal(e.documents.length, 2);
  assert.deepEqual(M.creerAudit(e, { nom: 'Libre', date: AUJ }).refs, []);
});
const NORME = { code: 'iso 9001:2015', nom: 'Qualité', chapitres: [{ num: '5.2', titre: 'Autre titre', attendu: 'Politique écrite et diffusée' }, { num: '8.5.1', titre: 'Maîtrise', attendu: 'Conditions maîtrisées' }] };
test('audit depuis une norme déjà connue : complétée, documents réutilisés', () => {
  const { e, r9, doc } = base();
  const n = r9.chapitres.length;
  const a = M.creerAuditNorme(e, { nom: 'Certif', date: AUJ, type: 'Certification' }, NORME, [
    { titre: 'Politique', existant: doc.id, chapitres: ['5.2'], contenu: 'x' },
    { titre: 'Plan de contrôle', type: 'Formulaire', chapitres: ['8.5.1', '99'], contenu: 'Points contrôlés' }]);
  assert.deepEqual(a.refs, [r9.id]);
  assert.equal(r9.chapitres.length, n + 1);
  const c = r9.chapitres.find(x => x.num === '5.2');
  assert.equal(c.titre, 'Politique'); assert.equal(c.attendu, 'Politique écrite et diffusée');
  assert.deepEqual(doc.couvre[r9.id], ['5.2']);
  assert.equal(doc.versions.length, 1);
  const cree = e.documents.at(-1);
  assert.deepEqual(cree.couvre[r9.id], ['8.5.1']); assert.equal(cree.contenu, 'Points contrôlés');
  assert.equal(M.etatDocument(cree, AUJ), 'manquant');
  assert.deepEqual(a.attendus, [doc.id, cree.id]);
});
test('audit depuis une norme nouvelle : référentiel créé', () => {
  const { e, r9 } = base();
  const a = M.creerAuditNorme(e, { nom: 'Env', date: AUJ }, { ...NORME, code: 'ISO 50001:2018' }, []);
  assert.equal(e.referentiels.at(-1).code, 'ISO 50001:2018');
  assert.notEqual(a.refs[0], r9.id);
});
test('répondre à une exigence sans document', () => {
  const { e, r9, audit } = base();
  const manque = M.enregistrerDocument(e, { titre: 'Plan de com', couvre: { [r9.id]: ['7.4'] } });
  const large = M.enregistrerDocument(e, { titre: 'Manuel', couvre: { [r9.id]: ['7.4', '4.4'] } });
  audit.attendus.push(manque.id, large.id);
  M.repondreExigence(e, audit.id, r9.id, '7.4', { reponse: ' Réunion chaque lundi ', retirer: true });
  const c = r9.chapitres.find(x => x.num === '7.4');
  assert.equal(c.reponse, 'Réunion chaque lundi');
  assert.ok(!audit.attendus.includes(manque.id));
  assert.ok(audit.attendus.includes(large.id));
  assert.deepEqual(large.couvre[r9.id], ['4.4']);
  assert.equal(M.etatExigence(e, audit, r9, c, AUJ).etat, 'reponse');
  assert.equal(M.couverture(e).lignes.find(l => l.num === '7.4').cellules[r9.id].couvert, true);
  // gardée au cycle suivant et figée dans l'archive
  const { archive } = M.validerAudit(e, audit.id, {}, AUJ);
  M.repondreExigence(e, archive.suivantId, r9.id, '7.4', { reponse: 'Autre' });
  assert.equal(archive.instantane.exigences.find(x => x.num === '7.4').reponse, 'Réunion chaque lundi');
  assert.throws(() => M.repondreExigence(e, archive.id, r9.id, '7.4', { reponse: 'x' }), /archivé/);
});
test('répondre avec un document du registre ou un document conseillé', () => {
  const { e, r9, doc, audit } = base();
  M.repondreExigence(e, audit.id, r9.id, '5.1', { docId: doc.id });
  assert.ok(doc.couvre[r9.id].includes('5.1'));
  assert.equal(M.etatExigence(e, audit, r9, { num: '5.1' }, AUJ).etat, 'couvert');
  M.repondreExigence(e, audit.id, r9.id, '7.4', { nouveau: 'Plan de communication', contenu: 'Qui, quoi, quand' });
  const n = e.documents.at(-1);
  assert.equal(n.contenu, 'Qui, quoi, quand');
  assert.ok(audit.attendus.includes(n.id));
  assert.equal(M.etatExigence(e, audit, r9, { num: '7.4' }, AUJ).etat, 'preparation');
  assert.equal(M.etatExigence(e, audit, r9, { num: '9.3' }, AUJ).etat, 'rien');
});
test('modifier un référentiel garde réponses et conseils', () => {
  const { e, r9 } = base();
  Object.assign(r9.chapitres[0], { reponse: 'R', conseil: { document: 'D', contenu: '', sansDocument: 'S' } });
  M.enregistrerReferentiel(e, { id: r9.id, code: r9.code, nom: '', chapitres: M.lireChapitres('4.1 Nouveau titre') });
  assert.equal(r9.chapitres[0].reponse, 'R'); assert.equal(r9.chapitres[0].conseil.document, 'D'); assert.equal(r9.chapitres[0].titre, 'Nouveau titre');
});
test('un seul document pour plusieurs exigences, sans effacer les réponses', () => {
  const { e, r9, r14, audit } = base();
  audit.refs.push(r14.id);
  M.repondreExigence(e, audit.id, r9.id, '7.2', { reponse: 'Entretiens' });
  const cles = [`${r9.id}|7.2`, `${r9.id}|7.3`, `${r14.id}|5.2`];
  M.repondreExigences(e, audit.id, cles, { nouveau: 'Plan de formation' });
  assert.equal(e.documents.filter(d => d.titre === 'Plan de formation').length, 1);
  const d = e.documents.at(-1);
  assert.deepEqual(d.couvre, { [r9.id]: ['7.2', '7.3'], [r14.id]: ['5.2'] });
  assert.equal(audit.attendus.filter(x => x === d.id).length, 1);
  assert.equal(r9.chapitres.find(c => c.num === '7.2').reponse, 'Entretiens');
});
test('non applicable : justifié, hors compteurs, gardé, réversible', () => {
  const { e, r9, audit } = base();
  const plan = M.enregistrerDocument(e, { titre: 'Plan de conception', couvre: { [r9.id]: ['8.3'] } });
  audit.attendus.push(plan.id);
  const k = [`${r9.id}|8.3`], c = r9.chapitres.find(x => x.num === '8.3');
  assert.throws(() => M.marquerNonApplicable(e, audit.id, k, { justification: ' ' }), /Explique/);
  M.marquerNonApplicable(e, audit.id, k, { justification: 'Pas de conception', retirer: true });
  assert.equal(M.etatExigence(e, audit, r9, c, AUJ).etat, 'na');
  assert.ok(!audit.attendus.includes(plan.id));
  assert.deepEqual(M.bilanExigences(e, audit, r9, AUJ), { faits: 1, total: 27, na: 1 });
  assert.equal(M.couverture(e).taux[r9.id].total, 27);
  M.enregistrerReferentiel(e, { id: r9.id, code: r9.code, nom: '', chapitres: M.lireChapitres(r9.chapitres.map(x => `${x.num} ${x.titre}`).join('\n')) });
  const { archive, suivant } = M.validerAudit(e, audit.id, {}, AUJ);
  assert.equal(archive.instantane.exigences.find(x => x.num === '8.3').etat, 'na');
  assert.equal(archive.instantane.exigences.find(x => x.num === '8.3').reponse, 'Pas de conception');
  M.rendreApplicable(e, suivant.id, k);
  assert.equal(M.bilanExigences(e, suivant, r9, AUJ).total, 28);
  M.marquerNonApplicable(e, suivant.id, k, { justification: 'x' });
  M.repondreExigences(e, suivant.id, k, { nouveau: 'Dossier' });
  assert.equal(M.bilanExigences(e, suivant, r9, AUJ).na, 0);
});
test('détacher un document d’une exigence sans le perdre', () => {
  const { e, r9, audit } = base();
  const d = M.enregistrerDocument(e, { titre: 'Manuel', couvre: { [r9.id]: ['4.3', '4.4'] } });
  M.ajouterVersion(e, d.id, { num: 'V1', date: AUJ, lien: 'x' });
  audit.attendus.push(d.id);
  M.repondreExigence(e, audit.id, r9.id, '4.3', { garder: [] });
  assert.deepEqual(d.couvre[r9.id], ['4.4']);
  M.repondreExigence(e, audit.id, r9.id, '4.4', { garder: [] });
  assert.ok(audit.attendus.includes(d.id) && d.versions.length === 1);
  M.repondreExigence(e, audit.id, r9.id, '4.4', { nouveau: 'Brouillon' });
  const b = e.documents.at(-1);
  M.repondreExigence(e, audit.id, r9.id, '4.4', { garder: [] });
  assert.ok(!audit.attendus.includes(b.id));
});
test('sous-points gardés quand on modifie ou duplique le référentiel', () => {
  const { e, r9 } = base();
  const c = r9.chapitres.find(x => x.num === '5.1');
  c.sous = [{ num: '5.1.1', titre: 'A', points: ['x'] }];
  M.enregistrerReferentiel(e, { id: r9.id, code: r9.code, nom: '', chapitres: M.lireChapitres(r9.chapitres.map(x => `${x.num} ${x.titre}`).join('\n')) });
  assert.equal(r9.chapitres.find(x => x.num === '5.1').sous[0].num, '5.1.1');
  assert.equal(M.dupliquerReferentiel(e, r9.id, 'Copie').chapitres.find(x => x.num === '5.1').sous.length, 1);
  assert.ok(M.aDetail(r9.chapitres.find(x => x.num === '5.1')) && !M.aDetail(r9.chapitres.find(x => x.num === '4.1')));
  const f = structuredClone(e); f.referentiels[0].chapitres[0].sous = 'faux';
  assert.throws(() => M.verifierEtat(f));
});
test('processus : fiches importées, reliées au 4.4, complétude', () => {
  const { e, r9, audit } = base();
  const [p] = M.importerFiches(e, [{ nom: 'Achats', famille: 'support', version: { num: 'V1', date: AUJ } }], { echeance: '2027-01-01', relier: '1' });
  const d = e.documents.at(-1);
  assert.equal(p.ficheId, d.id); assert.equal(d.type, 'Processus'); assert.equal(d.echeance, '2027-01-01');
  assert.deepEqual(d.couvre, { [r9.id]: ['4.4'] }); assert.ok(audit.attendus.includes(d.id));
  assert.throws(() => M.importerFiches(e, [{ nom: ' achats', version: { num: 'V1' } }], {}), /déjà une fiche/);
  assert.ok(!M.manquesProcessus(e, p).includes('fiche') && M.manquesProcessus(e, p).includes('pilote'));
  M.enregistrerProcessus(e, { id: p.id, nom: 'Achats', entrees: 'Besoin\n\n Devis ' });
  assert.deepEqual(p.entrees, ['Besoin', 'Devis']); assert.equal(p.famille, 'support');
  assert.throws(() => M.enregistrerProcessus(e, { nom: 'ACHATS' }), /existe déjà/);
  assert.doesNotThrow(() => M.verifierEtat(structuredClone(e)));
  M.supprimerDocument(e, d.id); assert.equal(p.ficheId, null);
  const vieux = structuredClone(e); delete vieux.processus; assert.deepEqual(M.verifierEtat(vieux).processus, []);
  const faux = structuredClone(e); faux.processus[0].docs = ['"><img>']; assert.throws(() => M.verifierEtat(faux));
});
test('cartographies : mêmes noms possibles, déplacement, suppression sans perte', () => {
  const { e } = base(), labo = M.enregistrerCartographie(e, { nom: 'Laboratoire' }), beton = M.enregistrerCartographie(e, { nom: 'Centrale' });
  assert.throws(() => M.enregistrerCartographie(e, { nom: 'laboratoire ' }), /existe déjà/);
  const v = { num: 'V1', date: AUJ };
  const [a] = M.importerFiches(e, [{ nom: 'Achats', version: v }], { cartoId: labo.id }), [b] = M.importerFiches(e, [{ nom: 'Achats', version: v }], { cartoId: beton.id });
  assert.notEqual(a.id, b.id); assert.equal(e.documents.at(-1).titre, 'Fiche processus Achats (Centrale)');
  assert.throws(() => M.enregistrerProcessus(e, { id: a.id, cartoId: beton.id }), /existe déjà dans « Centrale »/);
  assert.equal(a.cartoId, labo.id);
  M.enregistrerProcessus(e, { id: a.id, nom: 'Achats labo', cartoId: beton.id }); assert.equal(M.processusDe(e, beton.id).length, 2);
  M.supprimerCartographie(e, beton.id); assert.equal(M.processusDe(e, null).length, 2); assert.equal(e.documents.length, 3);
  assert.doesNotThrow(() => M.verifierEtat(structuredClone(e)));
  const vieux = structuredClone(e); delete vieux.cartographies; assert.deepEqual(M.verifierEtat(vieux).cartographies, []);
});
test('indicateurs : rappel, tendance, au moins un par processus', () => {
  const { e } = base(), p = M.enregistrerProcessus(e, { nom: 'X' }), rel = (i, date, valeur) => M.releverIndicateur(e, p.id, i.id, { date, valeur, note: ' n ' });
  const i = M.enregistrerIndicateur(e, p.id, { nom: 'Taux', cible: 95, frequence: 'Mensuelle' });
  assert.equal(i.frequence, 'mois'); assert.ok(M.aRelever(i, AUJ));
  rel(i, '2026-10-31', 90); assert.equal(M.prochainReleve(i), '2026-11-30');
  rel(i, '2026-12-01', 96); assert.equal(M.prochainReleve(i), '2027-01-01'); assert.ok(!M.aRelever(i, AUJ)); assert.ok(M.aRelever(i, '2027-01-01'));
  assert.equal(M.tendance(i), 'mieux'); i.sens = 'max'; assert.equal(M.tendance(i), 'moins'); assert.equal(i.mesures[0].note, 'n');
  M.supprimerReleve(e, p.id, i.id, '2026-12-01'); assert.equal(i.mesures.length, 1); assert.equal(M.tendance(i), '');
  assert.throws(() => M.supprimerIndicateur(e, p.id, i.id), /au moins un/);
  M.enregistrerIndicateur(e, p.id, { nom: 'Autre' }); M.supprimerIndicateur(e, p.id, i.id); assert.equal(p.indicateurs.length, 1);
  const libre = M.enregistrerIndicateur(e, '', { nom: 'Accidents', cible: 0, sens: 'max' });
  M.releverIndicateur(e, '', libre.id, { date: AUJ, valeur: 1 }); assert.equal(M.etatIndicateur(libre), 'rate'); assert.equal(M.tousIndicateurs(e).length, 2);
  M.enregistrerIndicateur(e, p.id, { ...libre }, ''); assert.equal(e.indicateurs.length, 0); assert.equal(p.indicateurs.at(-1).mesures.length, 1);
  M.enregistrerIndicateur(e, '', { ...libre }, p.id); assert.equal(e.indicateurs.length, 1);
  const seul = p.indicateurs[0]; assert.throws(() => M.enregistrerIndicateur(e, '', { ...seul }, p.id), /au moins un/); assert.equal(p.indicateurs.length, 1); assert.equal(e.indicateurs.length, 1);
  M.supprimerIndicateur(e, '', libre.id); assert.equal(e.indicateurs.length, 0);
  const sansCle = structuredClone(e); delete sansCle.indicateurs; assert.deepEqual(M.verifierEtat(sansCle).indicateurs, []);
  const a = M.enregistrerAction(e, { type: 'sensible', statut: 'afaire', description: 'd', indId: i.id, auditNom: 'Indicateur' }, AUJ); assert.equal(a.indId, i.id);
  assert.doesNotThrow(() => M.verifierEtat(structuredClone(e)));
});
test('nom et famille proposés à partir du fichier', () => {
  for (const [f, n] of [['FP-02_Fiche processus Achats V3.docx', 'Achats'], ['Fiche_processus_du_management.pdf', 'Management'], ['Processus de la réalisation des analyses.docx', 'Réalisation des analyses'], ['RH.docx', 'RH'], ['processus.docx', 'processus']]) assert.equal(M.nomDeFiche(f), n);
  assert.deepEqual(['FP Achats V3.docx', 'Achats_v1.2.pdf', 'Achats 2026.docx', 'ISO V8 achats.docx'].map(M.versionDeFiche), ['V3', 'V1.2', 'V1', 'V1']);
  assert.equal(M.familleProbable('Achats'), 'support'); assert.equal(M.familleProbable('Réalisation des analyses'), 'realisation'); assert.equal(M.familleProbable('Zzz'), '');
});
test('indicateurs : cible minimum ou maximum, relevés', () => {
  const { e } = base(), p = M.enregistrerProcessus(e, { nom: 'X' });
  const a = M.enregistrerIndicateur(e, p.id, { nom: 'Délai', cible: '2,5', sens: 'max' });
  assert.equal(M.etatIndicateur(a), 'sans');
  M.releverIndicateur(e, p.id, a.id, { date: '2026-12-01', valeur: '3' }); assert.equal(M.etatIndicateur(a), 'rate');
  M.releverIndicateur(e, p.id, a.id, { date: '2026-12-15', valeur: '2,5' }); assert.equal(M.etatIndicateur(a), 'atteint');
  M.releverIndicateur(e, p.id, a.id, { date: '2026-12-15', valeur: '4' }); assert.equal(a.mesures.length, 2);
  M.enregistrerIndicateur(e, p.id, { id: a.id, nom: 'Délai', cible: '95 %' }); assert.equal(a.cible, 95); assert.equal(a.mesures.length, 2);
  assert.throws(() => M.releverIndicateur(e, p.id, a.id, { date: AUJ, valeur: 'abc' }), /chiffres/);
  assert.throws(() => M.enregistrerIndicateur(e, p.id, { nom: 'Y', cible: 'beaucoup' }), /nombre/);
});
