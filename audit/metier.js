// Règles métier d'Audit Manager : fonctions sans affichage ni stockage, testées par audit/tests.

export const ALERTE_JOURS = 30;
export const STATUTS_DOC = ['À créer', 'Brouillon', 'En validation', 'Applicable', 'Obsolète'];
export const TYPES_DOC = ['Politique', 'Manuel', 'Processus', 'Procédure', 'Instruction', 'Formulaire', 'Enregistrement', 'Document externe', 'Autre'];
export const TYPES_AUDIT = ['Interne', 'Certification', 'Surveillance', 'Renouvellement', 'Client', 'Fournisseur', 'Autre'];
export const TYPES_CONSTAT = { 'nc-majeure': 'Non-conformité majeure', 'nc-mineure': 'Non-conformité mineure', sensible: 'Point sensible', creer: 'Document à créer' };
export const STATUTS_ACTION = { afaire: 'À faire', encours: 'En cours', realisee: 'Réalisée', verifiee: 'Efficacité vérifiée' };
export const ETATS_DOC = { disponible: 'Disponible', avalider: 'À valider', perime: 'Périmé', manquant: 'Manquant' };

export const nouvelId = () => globalThis.crypto.randomUUID();
const ch = txt => txt.trim().split('\n').map(l => { const i = l.indexOf(' '); return { num: l.slice(0, i), titre: l.slice(i + 1) }; });

// Numéros et intitulés abrégés seulement : le texte des normes est protégé.
const CH_9001 = `4.1 Contexte de l'organisme
4.2 Parties intéressées
4.3 Domaine d'application
4.4 Système de management et processus
5.1 Leadership et engagement
5.2 Politique
5.3 Rôles, responsabilités et autorités
6.1 Risques et opportunités
6.2 Objectifs et planification
6.3 Planification des modifications
7.1 Ressources
7.2 Compétences
7.3 Sensibilisation
7.4 Communication
7.5 Informations documentées
8.1 Planification et maîtrise opérationnelles
8.2 Exigences relatives aux produits et services
8.3 Conception et développement
8.4 Prestataires externes
8.5 Production et prestation de service
8.6 Libération des produits et services
8.7 Éléments de sortie non conformes
9.1 Surveillance, mesure, analyse et évaluation
9.2 Audit interne
9.3 Revue de direction
10.1 Généralités sur l'amélioration
10.2 Non-conformité et action corrective
10.3 Amélioration continue`;

export function etatInitial() {
  return {
    format: 'audit-manager', version: 1, sauvegardeLe: null,
    referentiels: [{ id: nouvelId(), code: 'ISO 9001:2015', nom: 'Qualité', chapitres: ch(CH_9001) }],
    documents: [], audits: [], actions: [], processus: [], cartographies: [], indicateurs: [],
  };
}

/* Dates : toujours des textes AAAA-MM-JJ, sans fuseau horaire */
const jour = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
export const ecartJours = (date, auj) => jour(date) - jour(auj);
export function aujourdhui(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function unAnApres(date) {
  const a = +date.slice(0, 4) + 1, reste = date.slice(4);
  const bissextile = a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0);
  return a + (reste === '-02-29' && !bissextile ? '-02-28' : reste);
}
export function echeance(date, auj) {
  if (!date) return { niveau: 'sans', jours: null };
  const jours = ecartJours(date, auj);
  return { niveau: jours < 0 ? 'retard' : jours <= ALERTE_JOURS ? 'bientot' : 'ok', jours };
}

const trouver = (liste, id, quoi) => { const x = liste.find(y => y.id === id); if (!x) throw new Error(`${quoi} introuvable.`); return x; };
const net = t => String(t ?? '').trim();
const cle = t => net(t).toLocaleLowerCase('fr').replace(/\s+/g, ' ');

/* Documents */
export const versionCourante = doc => doc.versions[doc.versions.length - 1] || null;
export function etatDocument(doc, auj) {
  if (!doc.versions.length || doc.statut === 'À créer') return 'manquant';
  if (doc.statut === 'Obsolète' || echeance(doc.echeance, auj).niveau === 'retard') return 'perime';
  return doc.statut === 'Applicable' ? 'disponible' : 'avalider';
}
export function enregistrerDocument(etat, champs) {
  let doc = champs.id ? trouver(etat.documents, champs.id, 'Document') : null;
  const f = { ...(doc || { ref: '', titre: '', type: 'Procédure', responsable: '', statut: 'À créer', echeance: null, couvre: {} }), ...champs };
  f.titre = net(f.titre); f.ref = net(f.ref); f.responsable = net(f.responsable); f.echeance = f.echeance || null;
  if (!f.titre) throw new Error('Donne un titre au document.');
  if (f.ref && etat.documents.some(d => d.id !== f.id && cle(d.ref) === cle(f.ref))) throw new Error(`La référence ${f.ref} existe déjà.`);
  f.couvre = Object.fromEntries(Object.entries(f.couvre).filter(([, n]) => n.length));
  if (doc) return Object.assign(doc, f);
  doc = { ...f, id: nouvelId(), versions: [] };
  etat.documents.push(doc);
  return doc;
}
export function versionSuivante(doc) {
  const v = versionCourante(doc);
  if (!v) return 'V1';
  return /\d+(?=\D*$)/.test(v.num) ? v.num.replace(/\d+(?=\D*$)/, n => String(+n + 1).padStart(n.length, '0')) : v.num + ' 2';
}
export function ajouterVersion(etat, docId, v) {
  const doc = trouver(etat.documents, docId, 'Document');
  const num = net(v.num);
  if (!num) throw new Error('Donne un numéro de version.');
  if (doc.versions.some(x => cle(x.num) === cle(num))) throw new Error(`La version ${num} existe déjà.`);
  const version = { id: nouvelId(), num, date: v.date || '', auteur: net(v.auteur), modif: net(v.modif), fichier: v.fichier || null, lien: net(v.lien) };
  doc.versions.push(version);
  if (doc.statut === 'À créer') doc.statut = 'Applicable';
  return version;
}
const archives = etat => etat.audits.filter(a => a.statut === 'archive');
export function supprimerVersion(etat, docId, versionId) {
  if (archives(etat).some(a => a.instantane.documents.some(d => d.versionId === versionId))) throw new Error('Cette version figure dans un audit archivé : elle doit être conservée.');
  const doc = trouver(etat.documents, docId, 'Document');
  doc.versions = doc.versions.filter(v => v.id !== versionId);
  if (!doc.versions.length) doc.statut = 'À créer';
}
export function supprimerDocument(etat, id) {
  if (archives(etat).some(a => a.instantane.documents.some(d => d.docId === id))) throw new Error('Ce document figure dans un audit archivé. Passe-le plutôt au statut « Obsolète ».');
  etat.documents = etat.documents.filter(d => d.id !== id);
  for (const a of etat.audits) a.attendus = a.attendus.filter(x => x !== id);
  for (const a of etat.actions) if (a.docId === id) a.docId = null;
  for (const p of etat.processus) { p.docs = p.docs.filter(x => x !== id); if (p.ficheId === id) p.ficheId = null; }
}

/* Référentiels */
export function lireChapitres(texte) {
  const vus = new Set(), res = [];
  for (const l of texte.split('\n')) {
    const m = l.trim().match(/^(\S+)\s*(.*)$/);
    if (!m || vus.has(m[1])) continue;
    vus.add(m[1]);
    const [titre, ...attendu] = m[2].split('|'), a = attendu.join('|').trim();
    res.push({ num: m[1], titre: titre.trim(), ...(a ? { attendu: a } : {}) });
  }
  return res;
}
// Précisions d'un chapitre : points attendus, trace écrite exigée, sous-points { num, titre, points, ecrit }
const DETAILS = ['points', 'ecrit', 'sous'];
export const aDetail = c => !!(c.points?.length || c.ecrit || c.sous?.length);
export function enregistrerReferentiel(etat, { id, code, nom, chapitres }) {
  code = net(code); nom = net(nom);
  if (!code) throw new Error('Donne un nom au référentiel.');
  if (etat.referentiels.some(r => r.id !== id && cle(r.code) === cle(code))) throw new Error(`${code} existe déjà.`);
  if (!chapitres.length) throw new Error('Ajoute au moins un chapitre.');
  if (!id) { const r = { id: nouvelId(), code, nom, chapitres }; etat.referentiels.push(r); return r; }
  const ancien = trouver(etat.referentiels, id, 'Référentiel'), avant = new Map(ancien.chapitres.map(c => [c.num, c]));
  // La saisie en texte ne porte ni les réponses ni les conseils : on les reprend par numéro.
  for (const c of chapitres) for (const k of ['reponse', 'conseil', 'na', ...DETAILS]) if (c[k] === undefined && avant.get(c.num)?.[k]) c[k] = avant.get(c.num)[k];
  const r = Object.assign(ancien, { code, nom, chapitres });
  const nums = new Set(chapitres.map(c => c.num));
  for (const d of etat.documents) if (d.couvre[id]) {
    d.couvre[id] = d.couvre[id].filter(n => nums.has(n));
    if (!d.couvre[id].length) delete d.couvre[id];
  }
  return r;
}
export function dupliquerReferentiel(etat, id, code) {
  const r = trouver(etat.referentiels, id, 'Référentiel');
  const n = enregistrerReferentiel(etat, { code, nom: r.nom, chapitres: r.chapitres.map(c => ({ ...c })) });
  for (const d of etat.documents) if (d.couvre[id]) d.couvre[n.id] = [...d.couvre[id]];
  return n;
}
export function supprimerReferentiel(etat, id) {
  if (etat.audits.some(a => a.statut === 'ouvert' && a.refs.includes(id))) throw new Error('Un audit en cours utilise ce référentiel.');
  etat.referentiels = etat.referentiels.filter(r => r.id !== id);
  for (const d of etat.documents) delete d.couvre[id];
}
export function compareNum(a, b) {
  const x = a.split('.'), y = b.split('.');
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const c = (x[i] ?? '').localeCompare(y[i] ?? '', 'fr', { numeric: true });
    if (c) return c;
  }
  return 0;
}
// Une ligne par chapitre commun (même numéro et même intitulé), une colonne par référentiel.
export function couverture(etat) {
  const lignes = new Map(), taux = {};
  for (const r of etat.referentiels) {
    let couverts = 0;
    for (const c of r.chapitres) {
      const docs = etat.documents.filter(d => d.statut !== 'Obsolète' && d.couvre[r.id]?.includes(c.num));
      const couvert = !!c.reponse || docs.some(d => d.versions.length && d.statut === 'Applicable');
      if (couvert && !c.na) couverts++;
      const k = c.num + '\n' + cle(c.titre);
      if (!lignes.has(k)) lignes.set(k, { num: c.num, titre: c.titre, attendu: c.attendu || '', cellules: {} });
      lignes.get(k).cellules[r.id] = { couvert, docs, reponse: c.reponse || '', na: c.na || '' };
    }
    taux[r.id] = { couverts, total: r.chapitres.filter(c => !c.na).length };
  }
  return { lignes: [...lignes.values()].sort((a, b) => compareNum(a.num, b.num)), taux };
}

/* Audits */
export const documentsLies = (etat, refs) => etat.documents.filter(d => d.statut !== 'Obsolète' && refs.some(r => d.couvre[r]?.length)).map(d => d.id);
// Documents de départ : un audit précédent (son identifiant), 'registre', 'lies' ou rien.
function documentsDepart(etat, source, refs) {
  if (!source) return [];
  if (source === 'lies') return documentsLies(etat, refs);
  const garder = source === 'registre' ? null : new Set(trouver(etat.audits, source, 'Audit').attendus);
  return etat.documents.filter(d => d.statut !== 'Obsolète' && (!garder || garder.has(d.id))).map(d => d.id);
}
const parTitre = (etat, titre) => etat.documents.find(d => cle(d.titre) === cle(titre));
function lier(doc, refId, nums) {
  if (nums.length) doc.couvre[refId] = [...new Set([...(doc.couvre[refId] || []), ...nums])];
}
export function creerAudit(etat, { nom, type, date, auditeur, refs = [], source, documents, monRef }) {
  nom = net(nom);
  if (!nom) throw new Error("Donne un nom à l'audit.");
  if (!date) throw new Error("Indique la date de l'audit.");
  if (monRef && (net(monRef.code) || net(monRef.chapitres))) refs = [...refs, enregistrerReferentiel(etat, { code: monRef.code, nom: '', chapitres: lireChapitres(monRef.chapitres) }).id];
  const saisis = (documents || '').split('\n').map(net).filter(Boolean).map(t => (parTitre(etat, t) || enregistrerDocument(etat, { titre: t })).id);
  const a = { id: nouvelId(), nom, type: type || 'Interne', date, auditeur: net(auditeur), refs: [...refs], attendus: [...new Set([...documentsDepart(etat, source, refs), ...saisis])], constats: [], statut: 'ouvert', archiveLe: null, precedentId: null, suivantId: null, instantane: null };
  etat.audits.push(a);
  return a;
}
// Norme et documents proposés par Claude, puis validés à l'écran. Un référentiel déjà présent est complété, pas doublé.
export function creerAuditNorme(etat, champs, norme, documents) {
  let ref = etat.referentiels.find(r => cle(r.code) === cle(norme.code));
  if (!ref) ref = enregistrerReferentiel(etat, { code: norme.code, nom: norme.nom, chapitres: norme.chapitres.map(c => ({ ...c })) });
  else for (const c of norme.chapitres) {
    const x = ref.chapitres.find(y => y.num === c.num);
    if (!x) ref.chapitres.push({ ...c }); else for (const k of ['attendu', 'conseil', ...DETAILS]) if (!x[k] && c[k]) x[k] = c[k];
  }
  ref.chapitres.sort((a, b) => compareNum(a.num, b.num));
  const nums = new Set(ref.chapitres.map(c => c.num)), ids = [];
  for (const d of documents) {
    const doc = etat.documents.find(x => x.id === d.existant) || parTitre(etat, d.titre) || enregistrerDocument(etat, { titre: d.titre, type: d.type, contenu: d.contenu, couvre: {} });
    lier(doc, ref.id, d.chapitres.filter(n => nums.has(n)));
    ids.push(doc.id);
  }
  const a = creerAudit(etat, { ...champs, refs: [ref.id], source: 'lies' });
  a.attendus = [...new Set([...a.attendus, ...ids])];
  return a;
}
export function modifierAudit(etat, id, champs) {
  const a = trouver(etat.audits, id, 'Audit');
  ouvert(a);
  if (!net(champs.nom)) throw new Error("Donne un nom à l'audit.");
  if (!champs.date) throw new Error("Indique la date de l'audit.");
  return Object.assign(a, { nom: net(champs.nom), type: champs.type, date: champs.date, auditeur: net(champs.auditeur), refs: champs.refs });
}
const ouvert = a => { if (a.statut !== 'ouvert') throw new Error('Cet audit est archivé : il ne peut plus être modifié.'); };
export function enregistrerConstat(audit, c) {
  ouvert(audit);
  const description = net(c.description);
  if (!description) throw new Error(c.type === 'creer' ? 'Donne le nom du document à créer.' : 'Décris le constat.');
  if (!TYPES_CONSTAT[c.type]) throw new Error('Type de constat inconnu.');
  const f = { type: c.type, description, chapitre: c.chapitre || null, cause: net(c.cause), action: net(c.action), responsable: net(c.responsable), echeance: c.echeance || null };
  if (c.id) return Object.assign(trouver(audit.constats, c.id, 'Constat'), f);
  const n = { id: nouvelId(), ...f };
  audit.constats.push(n);
  return n;
}
export function avancement(etat, audit, auj) {
  const docs = audit.attendus.map(id => etat.documents.find(d => d.id === id)).filter(Boolean);
  const prets = docs.filter(d => etatDocument(d, auj) === 'disponible').length;
  return { prets, total: docs.length, pct: docs.length ? Math.round(100 * prets / docs.length) : 0 };
}
// « Audit interne 2026 » devient « Audit interne 2027 » ; l'édition d'une norme (ISO 9001:2015) n'est pas touchée.
export function nomSuivant(nom, date) {
  const annee = date.slice(0, 4), re = /(?<![:\d-])20\d\d(?!\d)/;
  return re.test(nom) ? nom.replace(re, annee) : `${nom} ${annee}`;
}
// Une exigence est couverte par un document disponible, ou par une explication écrite.
export function etatExigence(etat, audit, ref, c, auj) {
  const docs = etat.documents.filter(d => audit.attendus.includes(d.id) && d.couvre[ref.id]?.includes(c.num));
  return { docs, etat: c.na ? 'na' : docs.some(d => etatDocument(d, auj) === 'disponible') ? 'couvert' : c.reponse ? 'reponse' : docs.length ? 'preparation' : 'rien' };
}
export const ETATS_EXIGENCE = { couvert: 'Couvert', reponse: 'Répondu sans document', preparation: 'En préparation', rien: 'Sans réponse', na: 'Non applicable' };
export function bilanExigences(etat, audit, ref, auj) {
  const l = ref.chapitres.map(c => etatExigence(etat, audit, ref, c, auj).etat), na = l.filter(x => x === 'na').length;
  return { faits: l.filter(x => x === 'couvert' || x === 'reponse').length, total: l.length - na, na };
}
// Une exigence se désigne par « identifiant du référentiel|numéro ».
export const lireCle = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
function exigence(etat, auditId, refId, num) {
  const audit = trouver(etat.audits, auditId, 'Audit');
  ouvert(audit);
  const c = trouver(etat.referentiels, refId, 'Référentiel').chapitres.find(x => x.num === num);
  if (!c) throw new Error('Chapitre introuvable.');
  return [audit, c];
}
// Le document ne sert plus à cette exigence. S'il est encore manquant et ne sert à rien d'autre ici, il sort de l'audit.
function detacher(etat, audit, refId, num, concerne) {
  for (const d of etat.documents) {
    if (!audit.attendus.includes(d.id) || !d.couvre[refId]?.includes(num) || !concerne(d)) continue;
    d.couvre[refId] = d.couvre[refId].filter(n => n !== num);
    if (!d.couvre[refId].length) delete d.couvre[refId];
    if (!d.versions.length && !audit.refs.some(r => d.couvre[r])) audit.attendus = audit.attendus.filter(x => x !== d.id);
  }
}
const manquant = d => !d.versions.length;
// « garder » : documents déjà reliés à conserver ; les autres sont détachés de l'exigence.
export function repondreExigence(etat, auditId, refId, num, { reponse, docId, nouveau, contenu, retirer, garder }) {
  const [audit, c] = exigence(etat, auditId, refId, num);
  delete c.na;
  if (reponse !== undefined) c.reponse = net(reponse);
  if (c.reponse && retirer) detacher(etat, audit, refId, num, manquant);
  if (garder) detacher(etat, audit, refId, num, d => !garder.includes(d.id));
  const ajouts = [];
  if (docId) ajouts.push(trouver(etat.documents, docId, 'Document'));
  if (net(nouveau)) ajouts.push(parTitre(etat, nouveau) || enregistrerDocument(etat, { titre: nouveau, contenu: net(contenu), couvre: {} }));
  for (const d of ajouts) {
    lier(d, refId, [num]);
    if (!audit.attendus.includes(d.id)) audit.attendus.push(d.id);
  }
}
export function repondreExigences(etat, auditId, cles, champs) {
  for (const k of cles) repondreExigence(etat, auditId, ...lireCle(k), champs);
}
export function marquerNonApplicable(etat, auditId, cles, { justification, retirer }) {
  if (!net(justification)) throw new Error("Explique pourquoi l'exigence ne s'applique pas : l'auditeur le demandera.");
  for (const k of cles) {
    const [audit, c] = exigence(etat, auditId, ...lireCle(k));
    c.na = net(justification);
    if (retirer) detacher(etat, audit, ...lireCle(k), manquant);
  }
}
export function rendreApplicable(etat, auditId, cles) {
  for (const k of cles) delete exigence(etat, auditId, ...lireCle(k))[1].na;
}
const actionActive = (etat, docId) => etat.actions.some(a => a.docId === docId && (a.statut === 'afaire' || a.statut === 'encours'));

export function validerAudit(etat, auditId, options, auj) {
  const audit = trouver(etat.audits, auditId, 'Audit');
  if (audit.statut !== 'ouvert') throw new Error('Cet audit est déjà validé.');
  const date = options.date || unAnApres(audit.date);
  const codes = Object.fromEntries(etat.referentiels.map(r => [r.id, r.code]));
  const libelle = c => c ? `${codes[c.refId] || ''} § ${c.num}`.trim() : '';

  // 1. Archive figée : copie des documents tels qu'ils sont à cet instant
  const docs = audit.attendus.map(id => etat.documents.find(d => d.id === id)).filter(Boolean);
  audit.instantane = {
    referentiels: audit.refs.map(id => codes[id]).filter(Boolean),
    chapitres: Object.fromEntries(audit.constats.map(c => [c.id, libelle(c.chapitre)])),
    documents: docs.map(d => {
      const v = versionCourante(d);
      return { docId: d.id, ref: d.ref, titre: d.titre, type: d.type, statut: d.statut, echeance: d.echeance, etat: etatDocument(d, auj), versionId: v?.id || null, num: v?.num || '', date: v?.date || '', fichier: v?.fichier ? { ...v.fichier } : null, lien: v?.lien || '' };
    }),
  };
  audit.instantane.exigences = etat.referentiels.filter(r => audit.refs.includes(r.id)).flatMap(r => r.chapitres.map(c => {
    const x = etatExigence(etat, audit, r, c, auj);
    return { ref: r.code, num: c.num, titre: c.titre, reponse: c.na || c.reponse || '', etat: x.etat, documents: x.docs.map(d => d.titre) };
  }));
  audit.statut = 'archive'; audit.archiveLe = auj;

  // 2. Plan d'action, et documents à créer inscrits au registre
  const crees = [];
  const action = (c, docId) => etat.actions.push({ id: nouvelId(), auditId: audit.id, auditNom: audit.nom, type: c.type, description: c.description, chapitre: libelle(c.chapitre), cause: c.cause || '', action: c.action || '', responsable: c.responsable || '', echeance: c.echeance || null, statut: 'afaire', commentaire: '', docId: docId || null, creeLe: auj, realiseeLe: null });
  for (const c of audit.constats) {
    if (c.type !== 'creer') { action(c); continue; }
    let doc = parTitre(etat, c.description);
    if (!doc) {
      doc = enregistrerDocument(etat, { titre: c.description, responsable: c.responsable, couvre: {} });
    }
    if (c.chapitre && codes[c.chapitre.refId]) {
      lier(doc, c.chapitre.refId, [c.chapitre.num]);
    }
    crees.push(doc.id);
    if (!actionActive(etat, doc.id)) action(c, doc.id);
  }
  if (options.manquants) for (const d of docs) {
    if (etatDocument(d, auj) === 'manquant' && !actionActive(etat, d.id)) action({ type: 'creer', description: d.titre, responsable: d.responsable }, d.id);
  }

  // 3. Audit suivant : documents encore utiles, plus les nouveaux
  const attendus = [...new Set([...docs.filter(d => d.statut !== 'Obsolète').map(d => d.id), ...crees])];
  const suivant = { id: nouvelId(), nom: net(options.nom) || nomSuivant(audit.nom, date), type: audit.type, date, auditeur: audit.auditeur, refs: audit.refs.filter(r => codes[r]), attendus, constats: [], statut: 'ouvert', archiveLe: null, precedentId: audit.id, suivantId: null, instantane: null };
  etat.audits.push(suivant);
  audit.suivantId = suivant.id;
  return { archive: audit, suivant };
}
export function supprimerAudit(etat, id) {
  ouvert(trouver(etat.audits, id, 'Audit'));
  etat.audits = etat.audits.filter(a => a.id !== id);
}

/* Actions */
export const actionEnRetard = (a, auj) => !!a.echeance && (a.statut === 'afaire' || a.statut === 'encours') && ecartJours(a.echeance, auj) < 0;
export function changerStatutAction(a, statut, auj) {
  if (!STATUTS_ACTION[statut]) throw new Error('Statut inconnu.');
  a.statut = statut;
  a.realiseeLe = statut === 'realisee' || statut === 'verifiee' ? a.realiseeLe || auj : null;
}
export function enregistrerAction(etat, c, auj) {
  if (!net(c.description)) throw new Error("Décris l'action.");
  let a = c.id ? trouver(etat.actions, c.id, 'Action') : null;
  if (!a) { a = { id: nouvelId(), auditId: null, auditNom: net(c.auditNom), indId: c.indId || null, chapitre: '', docId: null, creeLe: auj, realiseeLe: null, statut: 'afaire' }; etat.actions.push(a); }
  Object.assign(a, { type: c.type, description: net(c.description), cause: net(c.cause), action: net(c.action), responsable: net(c.responsable), echeance: c.echeance || null, commentaire: net(c.commentaire) });
  changerStatutAction(a, c.statut, auj);
  return a;
}

/* Fichiers et sauvegarde */
// Seulement des formats que la page sait rendre ensuite au téléchargement
const FORMATS = 'pdf docx xlsx pptx csv txt md json png jpg jpeg gif webp svg tif tiff zip html'.split(' ');
export function refusFichier(nom, taille) {
  const e = nom.split('.').pop().toLowerCase(), neuf = { doc: '.docx', xls: '.xlsx', xlsm: '.xlsx', ppt: '.pptx' }[e];
  if (neuf) return `« ${nom} » : ce format n'est pas accepté. Enregistre-le en ${neuf}, puis ajoute-le.`;
  if (!FORMATS.includes(e)) return `« ${nom} » : ce format n'est pas accepté. Utilise un PDF, un Word, un Excel, un PowerPoint ou une image.`;
  if (!taille) return `« ${nom} » est vide.`;
  return taille > 24 * 1024 * 1024 ? `« ${nom} » dépasse 24 Mo.` : null;
}
export function remplacerFichiers(etat, ids) {
  const f = x => { if (x.fichier) x.fichier.id = ids.get(x.fichier.id); };
  for (const d of etat.documents) d.versions.forEach(f);
  for (const a of archives(etat)) a.instantane.documents.forEach(f);
}
export function fichiersUtiles(etat) {
  const m = new Map();
  for (const d of etat.documents) for (const v of d.versions) if (v.fichier) m.set(v.fichier.id, v.fichier);
  for (const a of archives(etat)) for (const d of a.instantane.documents) if (d.fichier) m.set(d.fichier.id, d.fichier);
  return m;
}
export function verifierEtat(o) {
  if (o && typeof o === 'object') { o.processus ??= []; o.cartographies ??= []; o.indicateurs ??= []; } // sauvegardes plus anciennes
  const L = Array.isArray, id = x => x && typeof x.id === 'string', texte = x => typeof x === 'string';
  const indics = l => L(l) && l.every(i => id(i) && texte(i.nom) && (i.cible === null || Number.isFinite(i.cible)) && L(i.mesures) && i.mesures.every(m => m && texte(m.date) && Number.isFinite(m.valeur)));
  const valide = o && o.format === 'audit-manager' && o.version === 1
    && L(o.referentiels) && o.referentiels.every(r => id(r) && texte(r.code) && L(r.chapitres) && r.chapitres.every(c => texte(c.num) && texte(c.titre) && [c, ...(L(c.sous ?? []) ? c.sous ?? [] : [null])].every(s => s && L(s.points ?? []))))
    && L(o.documents) && o.documents.every(d => id(d) && texte(d.titre) && texte(d.ref) && L(d.versions) && d.versions.every(v => id(v) && texte(v.num)) && d.couvre && Object.values(d.couvre).every(L))
    && L(o.audits) && o.audits.every(a => id(a) && texte(a.nom) && texte(a.date) && L(a.refs) && L(a.attendus) && L(a.constats) && a.constats.every(id) && (a.statut === 'ouvert' || (a.statut === 'archive' && L(a.instantane?.documents) && L(a.instantane.referentiels) && a.instantane.chapitres)))
    && L(o.actions) && o.actions.every(a => id(a) && texte(a.description) && STATUTS_ACTION[a.statut])
    && L(o.cartographies) && o.cartographies.every(c => id(c) && texte(c.nom))
    && L(o.processus) && o.processus.every(p => id(p) && texte(p.nom) && L(p.docs) && LISTES_PROC.every(k => L(p[k]) && p[k].every(texte)) && indics(p.indicateurs))
    && indics(o.indicateurs);
  // Les identifiants finissent dans la page et dans des chemins : on n'accepte que des caractères sûrs.
  const cles = new Set(['id', 'docId', 'auditId', 'refId', 'versionId', 'ficheId', 'cartoId', 'indId', 'precedentId', 'suivantId']), bon = v => v === null || (typeof v === 'string' && /^[\w-]+$/.test(v));
  const surs = x => x === null || typeof x !== 'object' || Object.entries(x).every(([k, v]) => cles.has(k) ? bon(v) : k === 'refs' || k === 'attendus' || k === 'docs' ? L(v) && v.every(bon) : k === 'couvre' ? Object.keys(v).every(bon) && Object.values(v).every(n => L(n) && n.every(texte)) : surs(v));
  if (!valide || !surs(o)) throw new Error("Ce fichier n'est pas une sauvegarde d'Audit Manager.");
  return o;
}

/* Processus. La fiche est un document du registre : versions, fichier et date limite y sont suivis. */
export const FAMILLES = { pilotage: 'Management', realisation: 'Réalisation', support: 'Support' };
export const LISTES_PROC = ['entrees', 'activites', 'sorties', 'ressources', 'risques'];
const lignes = v => (Array.isArray(v) ? v : String(v ?? '').split('\n')).map(net).filter(Boolean);
const CH_PROCESSUS = '4.4';
// Une cartographie par activité (laboratoire, centrale à béton…). Sans cartographie, un processus est « à ranger ».
export const cartoDe = (etat, p) => etat.cartographies.find(c => c.id === p.cartoId) || null;
export const processusDe = (etat, cartoId) => etat.processus.filter(p => (cartoDe(etat, p)?.id ?? null) === (cartoId || null));
export function enregistrerCartographie(etat, { id, nom }) {
  const n = net(nom), vieux = id ? trouver(etat.cartographies, id, 'Cartographie') : null;
  if (!n) throw new Error('Donne un nom à la cartographie.');
  if (etat.cartographies.some(c => c.id !== id && cle(c.nom) === cle(n))) throw new Error(`La cartographie « ${n} » existe déjà.`);
  if (vieux) return Object.assign(vieux, { nom: n });
  const c = { id: nouvelId(), nom: n };
  etat.cartographies.push(c);
  return c;
}
// Les processus restent, à ranger ailleurs
export function supprimerCartographie(etat, id) {
  const pris = new Set(processusDe(etat, null).map(p => cle(p.nom)));
  const double = processusDe(etat, id).find(p => pris.has(cle(p.nom)));
  if (double) throw new Error(`Un processus « ${double.nom} » est déjà à ranger. Range-le d'abord.`);
  for (const p of processusDe(etat, id)) p.cartoId = null;
  etat.cartographies = etat.cartographies.filter(c => c.id !== id);
}
export function enregistrerProcessus(etat, champs) {
  const vieux = champs.id ? trouver(etat.processus, champs.id, 'Processus') : null;
  const p = { cartoId: null, famille: '', pilote: '', finalite: '', ficheId: null, docs: [], indicateurs: [], ...Object.fromEntries(LISTES_PROC.map(k => [k, []])), ...(vieux || {}), ...champs };
  p.nom = net(p.nom); p.pilote = net(p.pilote); p.finalite = net(p.finalite);
  if (!p.nom) throw new Error('Donne un nom au processus.');
  p.cartoId = cartoDe(etat, p)?.id ?? null;
  if (processusDe(etat, p.cartoId).some(x => x.id !== p.id && cle(x.nom) === cle(p.nom))) throw new Error(`Le processus « ${p.nom} » existe déjà${p.cartoId ? ` dans « ${cartoDe(etat, p).nom} »` : ''}.`);
  if (!FAMILLES[p.famille]) p.famille = '';
  for (const k of LISTES_PROC) p[k] = lignes(p[k]);
  if (vieux) return Object.assign(vieux, p);
  p.id = nouvelId();
  etat.processus.push(p);
  return p;
}
export const chapitreProcessus = r => r.chapitres.some(c => c.num === CH_PROCESSUS);
// Range la fiche au registre et la relie au processus. « relier » : elle répond au § 4.4 et entre dans les audits en cours.
export function ajouterFiche(etat, procId, version, { echeance: limiteDoc, relier } = {}) {
  const p = trouver(etat.processus, procId, 'Processus');
  if (etat.documents.some(d => d.id === p.ficheId)) throw new Error(`« ${p.nom} » a déjà une fiche. Ajoute une nouvelle version depuis sa page.`);
  const refs = relier ? etat.referentiels.filter(chapitreProcessus) : [];
  const d = enregistrerDocument(etat, { titre: `Fiche processus ${p.nom}${p.cartoId ? ` (${cartoDe(etat, p).nom})` : ''}`, type: 'Processus', responsable: p.pilote, echeance: limiteDoc, couvre: Object.fromEntries(refs.map(r => [r.id, [CH_PROCESSUS]])) });
  ajouterVersion(etat, d.id, version);
  p.ficheId = d.id;
  for (const a of etat.audits) if (a.statut === 'ouvert' && refs.some(r => a.refs.includes(r.id))) a.attendus.push(d.id);
  return d;
}
export function importerFiches(etat, fiches, options) {
  return fiches.map(({ nom, famille, version }) => {
    const p = processusDe(etat, options.cartoId).find(x => cle(x.nom) === cle(nom)) || enregistrerProcessus(etat, { nom, famille, cartoId: options.cartoId });
    ajouterFiche(etat, p.id, version, options);
    return p;
  });
}
export function supprimerProcessus(etat, id) { etat.processus = etat.processus.filter(p => p.id !== id); }
// « FP-02_Fiche processus Achats V3.docx » devient « Achats »
export function nomDeFiche(fichier) {
  const brut = fichier.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim();
  const n = brut.replace(/^[A-Z]{1,5}[- ]?\d+[\s.-]*/i, '').replace(/\b(fiche|processus|process)\b/gi, ' ').replace(/\b(v|version|rev|indice)\s?\.?\d+([.,]\d+)*\s*$/i, '').replace(/^\s*(de la|de l['’]|du|des|de|d['’])\s*/i, '').replace(/\s+/g, ' ').replace(/^[\s.-]+|[\s.-]+$/g, '');
  return n ? n[0].toLocaleUpperCase('fr') + n.slice(1) : brut;
}
// La fiche garde le numéro de version écrit dans son nom ; sinon, V1
export const versionDeFiche = fichier => { const m = fichier.replace(/\.[^.]+$/, '').match(/(?:^|[\s_.-])(?:v|version|rev|indice)[\s_.]?(\d+(?:[.,]\d+)*)\s*$/i); return m ? 'V' + m[1].replace(',', '.') : 'V1'; };
export function familleProbable(nom) {
  if (/direction|pilot|strat|am[ée]lior|qualit|manag|audit/i.test(nom)) return 'pilotage';
  if (/achat|ressource|\brh\b|humain|formation|comp[ée]tence|maintenance|m[ée]trologie|informati|document|infrastruct|compta|financ|fournisseur|[ée]quipement/i.test(nom)) return 'support';
  return /analy|production|r[ée]alis|prestation|vente|commerc|client|livraison|[ée]chantillon|pr[ée]l[èe]vement|logisti/i.test(nom) ? 'realisation' : '';
}
// Ce que demande le § 4.4 et qui n'est pas encore renseigné
export function manquesProcessus(etat, p) {
  return [[p.famille, 'famille'], [p.pilote, 'pilote'], [p.finalite, 'finalité'], [p.entrees.length, 'entrées'], [p.activites.length, 'activités'], [p.sorties.length, 'sorties'], [p.ressources.length, 'ressources'], [p.risques.length, 'risques et opportunités'], [p.indicateurs.length, 'indicateur'], [etat.documents.some(d => d.id === p.ficheId && d.versions.length), 'fiche']].filter(([v]) => !v).map(([, t]) => t);
}
export const nombre = v => { const t = net(v).replace(/\s/g, '').replace(',', '.').replace(/%$/, ''); return t && Number.isFinite(+t) ? +t : null; };
export const FREQUENCES = { semaine: 'Chaque semaine', mois: 'Chaque mois', trimestre: 'Chaque trimestre', semestre: 'Chaque semestre', an: 'Chaque année', '': 'Sans rappel' };
export function frequenceDe(t) {
  if (Object.hasOwn(FREQUENCES, t ?? '')) return t ?? '';
  return [['semaine', /hebdo|semaine/i], ['semestre', /semest/i], ['trimestre', /trim/i], ['mois', /mens|mois/i], ['an', /annu|\ban\b|année/i]].find(([, r]) => r.test(t))?.[0] || '';
}
const plusMois = (date, n) => {
  const m = +date.slice(5, 7) - 1 + n, a = +date.slice(0, 4) + Math.floor(m / 12), dernier = new Date(Date.UTC(a, m % 12 + 1, 0)).getUTCDate();
  return `${a}-${String(m % 12 + 1).padStart(2, '0')}-${String(Math.min(+date.slice(8, 10), dernier)).padStart(2, '0')}`;
};
export function prochainReleve(i) {
  const m = i.mesures[i.mesures.length - 1], fq = frequenceDe(i.frequence);
  if (!m || !fq) return null;
  return fq === 'semaine' ? new Date(Date.parse(m.date) + 7 * 864e5).toISOString().slice(0, 10) : plusMois(m.date, { mois: 1, trimestre: 3, semestre: 6, an: 12 }[fq]);
}
export const aRelever = (i, auj) => { const p = prochainReleve(i); return i.mesures.length ? !!p && p <= auj : true; };
export const horsCible = (i, v) => i.cible !== null && (i.sens === 'max' ? v > i.cible : v < i.cible);
export function tendance(i) {
  const [a, b] = i.mesures.slice(-2);
  if (!b) return '';
  return a.valeur === b.valeur ? 'stable' : (b.valeur > a.valeur) === (i.sens !== 'max') ? 'mieux' : 'moins';
}
// Un indicateur appartient à un processus, ou à personne (procId vide) : il est alors indépendant.
const indicateursDe = (etat, procId) => procId ? trouver(etat.processus, procId, 'Processus').indicateurs : etat.indicateurs;
export const tousIndicateurs = etat => [...etat.indicateurs.map(i => ({ p: null, i })), ...etat.processus.flatMap(p => p.indicateurs.map(i => ({ p, i })))];
export function enregistrerIndicateur(etat, procId, champs, ancienProc = procId) {
  const liste = indicateursDe(etat, procId), nom = net(champs.nom), cible = nombre(champs.cible);
  if (!nom) throw new Error("Donne un nom à l'indicateur.");
  if (net(champs.cible) && cible === null) throw new Error('La cible doit être un nombre.');
  const x = { nom, cible, sens: champs.sens === 'max' ? 'max' : 'min', unite: net(champs.unite), frequence: frequenceDe(net(champs.frequence)) };
  const vieux = champs.id && trouver(indicateursDe(etat, ancienProc), champs.id, 'Indicateur');
  if (vieux) {
    if (ancienProc !== procId) { supprimerIndicateur(etat, ancienProc, vieux.id); liste.push(vieux); }
    return Object.assign(vieux, x);
  }
  const n = { id: nouvelId(), ...x, mesures: [] };
  liste.push(n);
  return n;
}
export function releverIndicateur(etat, procId, id, { date, valeur, note }) {
  const i = trouver(indicateursDe(etat, procId), id, 'Indicateur'), v = nombre(valeur);
  if (v === null) throw new Error('Donne la valeur relevée, en chiffres.');
  if (!date) throw new Error('Indique la date du relevé.');
  i.mesures = [...i.mesures.filter(m => m.date !== date), { date, valeur: v, note: net(note) }].sort((a, b) => a.date.localeCompare(b.date));
}
export function supprimerIndicateur(etat, procId, id) {
  const l = indicateursDe(etat, procId), n = l.findIndex(i => i.id === id);
  if (procId && l.length === 1 && n === 0) throw new Error('Chaque processus doit garder au moins un indicateur. Ajoute le nouveau avant d’enlever celui-ci, ou modifie-le.');
  if (n >= 0) l.splice(n, 1);
}
export function supprimerReleve(etat, procId, id, date) {
  const i = trouver(indicateursDe(etat, procId), id, 'Indicateur');
  i.mesures = i.mesures.filter(m => m.date !== date);
}
export function etatIndicateur(i) {
  const m = i.mesures[i.mesures.length - 1];
  return !m || i.cible === null ? 'sans' : horsCible(i, m.valeur) ? 'rate' : 'atteint';
}
