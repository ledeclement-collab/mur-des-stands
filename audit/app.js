import * as M from './metier.js';
import { ouvrir, natif } from './stockage.js';
import * as IA from './ia.js';
import { ecransIndicateurs } from './indicateurs.js';
import { ecransProcessus } from './processus.js';
import { creerZip, lireZip, creerXlsx } from './archive.js';

const $ = s => document.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const auj = () => M.aujourdhui();
const fr = d => d ? d.split('-').reverse().join('/') : '';
const pl = (n, s, p = s + 's') => `${n} ${n > 1 ? p : s}`;
const f = { q: '', etat: '', aaudit: '', atype: '', astatut: '', volet: 'exigences', ex: '', ind: '', icarto: '' };
let S, E, sample = null, precedent = null, minuteur, file = Promise.resolve(), coupure = '';

/* Écriture : on modifie une copie, elle ne remplace l'état qu'une fois enregistrée. Une modification à la fois. */
function changer(fn) {
  const suite = file.then(async () => {
    if (coupure) throw new Error(coupure);
    const copie = structuredClone(E), r = fn(copie);
    let neuf;
    try { neuf = await S.ecrire(E, copie); }
    catch (e) {
      throw new Error(e?.incomplet ? "La connexion a été coupée pendant l'enregistrement. Recharge la page et vérifie ta dernière modification." : e?.code === 'quota_exceeded' ? "L'espace de stockage est plein : rien n'a été enregistré." : "L'enregistrement a échoué, rien n'a été modifié.");
    }
    clore();
    precedent = E; E = neuf; afficher();
    return r;
  });
  file = suite.catch(() => {});
  return suite;
}
// « Annuler » ne vaut que pour la dernière modification ; ensuite, les fichiers qu'elle a retirés sont effacés.
function clore() {
  clearTimeout(minuteur); $('#avis').hidden = true;
  if (!precedent) return;
  const utiles = M.fichiersUtiles(E), perdus = [...M.fichiersUtiles(precedent).keys()].filter(id => !utiles.has(id));
  precedent = null;
  if (perdus.length) S.supprimerFichiers(perdus);
}
function avis(texte, annulable) {
  clearTimeout(minuteur);
  $('#avis').innerHTML = `<span>${esc(texte)}</span>${annulable ? '<button class="t" data-act="annuler">Annuler</button>' : ''}`;
  $('#avis').hidden = false;
  minuteur = setTimeout(() => { if (annulable) clore(); else $('#avis').hidden = true; }, annulable ? 15000 : 6000);
}

/* Morceaux d'écran */
const etiq = (cl, t) => `<span class="e ${cl}">${esc(t)}</span>`;
function limite(date, loin = 'À jour') {
  const e = M.echeance(date, auj());
  if (e.niveau === 'sans') return '<span class="doux">Sans limite</span>';
  const t = e.niveau === 'retard' ? `En retard de ${-e.jours} j` : e.jours === 0 ? "Aujourd'hui" : e.niveau === 'bientot' ? `Dans ${e.jours} j` : loin;
  return `${fr(date)} ${etiq(e.niveau, t)}`;
}
const refCode = id => E.referentiels.find(r => r.id === id)?.code || '';
const etatDoc = d => { const e = M.etatDocument(d, auj()); return etiq(e, M.ETATS_DOC[e]); };
const table = (cols, lignes, vide) => lignes.length ? `<div class="defile"><table class="stack"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${lignes.join('')}</tbody></table></div>` : `<p class="vide">${vide}</p>`;
const carte = (titre, corps, bouton = '') => `<section class="carte"><div class="titre"><h2>${titre}</h2>${bouton}</div>${corps}</section>`;
const jauge = p => `<div class="jauge" role="img" aria-label="${p} %"><i style="width:${p}%"></i></div>`;
const opts = (liste, v) => liste.map(o => { const [k, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const pieces = v => [v.fichier && (natif(v.fichier.nom) ? `<a href="/_blob/${esc(v.fichier.id)}" target="_blank" rel="noopener">${esc(v.fichier.nom)}</a> ` : '') + `<button class="t" data-act="fichier" data-id="${v.fichier.id}" data-nom="${esc(v.fichier.nom)}">${natif(v.fichier.nom) ? 'Télécharger' : esc(v.fichier.nom)}</button>`, v.lien && (/^https?:\/\//i.test(v.lien) ? `<a href="${esc(v.lien)}" target="_blank" rel="noopener noreferrer">Ouvrir le lien</a>` : `<span class="petit">${esc(v.lien)}</span>`)].filter(Boolean).join('<br>') || '<span class="doux">Aucun</span>';
const couvreTexte = d => Object.entries(d.couvre).map(([r, n]) => `${esc(refCode(r))} : ${n.map(esc).join(', ')}`).join('<br>') || '<span class="doux">Aucun chapitre</span>';
const titreDoc = d => `<button class="t fort" data-act="doc" data-id="${d.id}">${esc(d.titre)}</button>${d.ref ? `<div class="petit doux">${esc(d.ref)}</div>` : ''}`;

/* Pages */
const actionOuverte = a => ['afaire', 'encours'].includes(a.statut);
const docsSuivis = () => E.documents.filter(d => d.statut !== 'Obsolète');
const docsEnRetard = () => docsSuivis().filter(d => M.echeance(d.echeance, auj()).niveau === 'retard');
const actionsEnRetard = () => E.actions.filter(a => M.actionEnRetard(a, auj()));
function pageTableau() {
  const j = auj(), ouverts = E.audits.filter(a => a.statut === 'ouvert').sort((a, b) => a.date.localeCompare(b.date));
  const proche = d => ['retard', 'bientot'].includes(M.echeance(d, j).niveau), retards = docsEnRetard().length, actRet = actionsEnRetard().length;
  const taches = [
    ...docsSuivis().filter(d => proche(d.echeance)).map(d => ({ date: d.echeance, nature: 'Document à mettre à jour', titre: titreDoc(d), retard: M.echeance(d.echeance, j).niveau === 'retard', bouton: `<button class="b" data-act="version" data-id="${d.id}" aria-label="Ajouter une version de ${esc(d.titre)}">Nouvelle version</button>` })),
    ...E.actions.filter(a => actionOuverte(a) && proche(a.echeance)).map(a => ({ date: a.echeance, nature: 'Action à mener', titre: `<button class="t fort" data-act="action" data-id="${a.id}">${esc(a.description)}</button>${a.responsable ? `<div class="petit doux">${esc(a.responsable)}</div>` : ''}`, retard: M.actionEnRetard(a, j), bouton: `<button class="b" data-act="action" data-id="${a.id}" aria-label="Suivre l’action ${esc(a.description)}">Suivre</button>` })),
    ...M.tousIndicateurs(E).map(x => ({ ...x, date: M.prochainReleve(x.i) })).filter(x => x.date && M.ecartJours(x.date, j) <= 7).map(({ p, i, date }) => ({ date, nature: 'Indicateur à relever', titre: `<button class="t fort" data-act="ind-voir" data-id="${p?.id || ''}" data-ind="${i.id}">${esc(i.nom)}</button><div class="petit doux">${esc(p?.nom || 'Indépendant')}</div>`, retard: date < j, bouton: `<button class="b" data-act="ind-releve" data-id="${p?.id || ''}" data-ind="${i.id}" aria-label="Relever ${esc(i.nom)}">Relever</button>` })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const bilan = [retards && pl(retards, 'document à mettre à jour', 'documents à mettre à jour'), actRet && pl(actRet, 'action en retard', 'actions en retard')].filter(Boolean);
  const mesure = (t, n, total) => `<div class="mesure"><span>${t}</span><span class="nb">${n} sur ${total}</span>${jauge(total ? Math.round(100 * n / total) : 0)}</div>`;
  const nouveau = '<button class="b p" data-act="audit-form">Créer un audit</button>';
  if (!E.audits.length) return `<div class="tete"><div><h1>Bienvenue dans Audit Manager</h1><p class="doux">Un audit se prépare en trois temps.</p></div></div>
    <ol class="etapes carte"><li><b>Crée ton audit</b><span>À partir de l’ISO 9001 déjà en place, d’une autre norme dont Claude prépare les attendus, ou en réglant tout toi-même.</span></li><li><b>Réponds aux exigences</b><span>Avec un document, sans document, ou en indiquant qu’elle ne s’applique pas. Un document peut répondre à plusieurs exigences.</span></li><li><b>Valide l’audit</b><span>Il est archivé, le suivant est créé avec les mêmes documents, et les constats rejoignent le plan d’action.</span></li></ol>
    <div class="filtres"><button class="b p" data-act="audit-form">Créer mon premier audit</button><button class="b" data-act="doc-form">Ajouter un document</button></div>${taches.length ? carte('À traiter', tableTaches(taches)) : ''}`;
  return `<div class="tete"><div><h1>Tableau de bord</h1><p class="doux">${pl(docsSuivis().length, 'document')}, ${pl(ouverts.length, 'audit')} en cours, ${pl(E.actions.filter(actionOuverte).length, 'action ouverte', 'actions ouvertes')}</p></div>${nouveau}</div>
  ${bilan.length ? `<p class="alerte" role="alert">Date dépassée : ${bilan.join(' et ')}.</p>` : ''}
  ${carte('À traiter', tableTaches(taches))}
  <h2>Audits en cours</h2>${ouverts.length ? `<div class="audits">${ouverts.map(a => { const v = M.avancement(E, a, j), x = bilanAudit(a); return `<section class="carte fiche"><div><h3><a href="#audit-${a.id}">${esc(a.nom)}</a></h3><p class="petit doux">Le ${fr(a.date)}, ${dansJours(a.date)}${a.refs.length ? `. ${a.refs.map(r => esc(refCode(r))).join(', ')}` : ''}</p></div>${x.total ? mesure('Exigences avec une réponse', x.faits, x.total) : ''}${mesure('Documents prêts', v.prets, v.total)}<a class="b" href="#audit-${a.id}">Continuer</a></section>`; }).join('')}</div>` : '<p class="doux">Aucun audit en cours.</p>'}`;
}
const tableTaches = l => table(['Échéance', 'À faire', '', ''], l.map(t => `<tr class="${t.retard ? 'retard' : ''}"><td>${limite(t.date)}</td><td>${t.titre}</td><td class="petit">${t.nature}</td><td class="nb actes">${t.bouton}</td></tr>`), 'Rien à traiter dans les 30 prochains jours.');
function pageDocuments() {
  const q = f.q.toLocaleLowerCase('fr');
  const l = E.documents.filter(d => (!f.etat || M.etatDocument(d, auj()) === f.etat) && [d.titre, d.ref, d.responsable, d.type].join(' ').toLocaleLowerCase('fr').includes(q)).sort((a, b) => (a.ref || a.titre).localeCompare(b.ref || b.titre, 'fr', { numeric: true }));
  return `<div class="tete"><div><h1>Documents</h1><p class="doux">Chaque document existe une seule fois et peut servir à plusieurs audits et référentiels.</p></div><button class="b p" data-act="doc-form">Ajouter un document</button></div>
  <div class="filtres"><input type="search" id="fq" data-f="q" value="${esc(f.q)}" placeholder="Rechercher" aria-label="Rechercher un document"><select id="fe" data-f="etat" aria-label="État">${opts([['', 'Tous les états'], ...Object.entries(M.ETATS_DOC)], f.etat)}</select></div>
  <section class="carte">${table(['Document', 'Version', 'État', 'Répond à', 'Date limite', ''], l.map(d => `<tr class="${d.statut !== 'Obsolète' ? M.echeance(d.echeance, auj()).niveau : ''}"><td>${titreDoc(d)}</td><td class="nb">${esc(M.versionCourante(d)?.num || 'Aucune')}</td><td>${etatDoc(d)}</td><td class="petit">${couvreTexte(d)}</td><td>${limite(d.echeance)}</td><td class="nb actes"><button class="t petit" data-act="version" data-id="${d.id}" aria-label="${d.versions.length ? 'Nouvelle version de' : 'Ajouter le fichier de'} ${esc(d.titre)}">${d.versions.length ? 'Nouvelle version' : 'Ajouter le fichier'}</button></td></tr>`), E.documents.length ? 'Aucun document ne correspond à cette recherche.' : 'Le registre est vide. Ajoute un premier document, par exemple ta politique qualité.')}</section>`;
}
const ligneConstat = (c, chap, modif) => `<tr><td>${etiq(c.type, M.TYPES_CONSTAT[c.type])}</td><td>${modif ? `<button class="t fort" data-act="constat" data-id="${c.id}">${esc(c.description)}</button>` : `<b>${esc(c.description)}</b>`}${c.cause ? `<div class="petit doux">Cause : ${esc(c.cause)}</div>` : ''}</td><td>${esc(chap)}</td><td>${esc(c.action)}</td><td>${esc(c.responsable)}</td><td class="nb">${fr(c.echeance)}</td></tr>`;
const COLS_CONSTAT = ['Type', 'Constat', 'Chapitre', 'Action prévue', 'Responsable', 'Échéance'];
const etiqExigence = e => etiq({ couvert: 'ok', reponse: 'ok', preparation: 'bientot', rien: '', na: '' }[e], M.ETATS_EXIGENCE[e]);
// Précisions d'un chapitre et de ses sous-points
const pointsDe = x => `${x.points?.length ? `<ul>${x.points.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${x.ecrit ? `<p class="ecrit"><b>Trace écrite exigée :</b> ${esc(x.ecrit)}</p>` : ''}`;
const detailDe = c => `<div class="precis">${pointsDe(c)}${(c.sous || []).map(s => `<section class="${String(s.num).split('.').length > 3 ? 'fin' : ''}"><h4>${esc(s.num)} ${esc(s.titre)}</h4>${pointsDe(s)}</section>`).join('')}</div>`;
const deplies = new Set();
// Exigences cochées dans l'audit affiché
let cochees = new Set(), cocheesPour = null;
function carteAttendus(a, r) {
  if (!r) return '';
  if (cocheesPour !== a.id) { cochees = new Set(); cocheesPour = a.id; }
  const existe = new Set(r.chapitres.map(c => r.id + '|' + c.num));
  for (const k of cochees) if (k.startsWith(r.id + '|') && !existe.has(k)) cochees.delete(k);
  const l = r.chapitres.map(c => ({ c, x: M.etatExigence(E, a, r, c, auj()) })), nb = k => l.filter(o => !k || FILTRES_EX[k][1].includes(o.x.etat)).length;
  const lignes = l.filter(o => !f.ex || FILTRES_EX[f.ex][1].includes(o.x.etat)).map(({ c, x }) => {
    const k = esc(r.id + '|' + c.num), na = x.etat === 'na', n = esc(c.num), det = M.aDetail(c), ouvert = det && deplies.has(r.id + '|' + c.num);
    return `<tr class="${na ? 'na' : ''}"><td class="nb"><label class="k"><input type="checkbox" id="x-${k}" data-coche="${k}"${cochees.has(r.id + '|' + c.num) ? ' checked' : ''} aria-label="Choisir l’exigence ${n}">${det ? '' : `<b>${n}</b>`}</label>${det ? `<button class="t fort" data-act="deplier" data-chap="${k}" tabindex="-1" aria-hidden="true">${n}</button>` : ''}</td><td>${det ? `<button class="t fort plie" id="d-${k}" data-act="deplier" data-chap="${k}" aria-expanded="${ouvert}">${esc(c.titre)}</button>` : `<b>${esc(c.titre)}</b>`}${c.attendu ? `<div>${esc(c.attendu)}</div>` : ''}</td><td>${etiqExigence(x.etat)}${na || c.reponse ? `<div class="texte">${esc(na ? c.na : c.reponse)}</div>` : ''}${na ? '' : x.docs.map(d => `<div><button class="t petit" data-act="doc" data-id="${d.id}">${esc(d.titre)}</button></div>`).join('')}${x.etat === 'rien' && c.conseil?.document ? `<div class="petit doux">Conseillé : ${esc(c.conseil.document)}</div>` : ''}</td><td class="nb actes">${na ? `<button class="b" id="a-${k}" data-act="applicable" data-chap="${k}" aria-label="Rendre applicable l’exigence ${n}">Rendre applicable</button>` : `<button class="b" id="r-${k}" data-act="repondre" data-chap="${k}" aria-label="Répondre au chapitre ${n}">${c.reponse || x.docs.length ? 'Modifier' : 'Répondre'}</button><button class="t petit" id="c-${k}" data-act="constat" data-chap="${k}" aria-label="Ajouter un constat sur le chapitre ${n}">Noter un constat</button>`}</td></tr>${ouvert ? `<tr class="detail"><td colspan="4">${detailDe(c)}</td></tr>` : ''}`;
  });
  const b = M.bilanExigences(E, a, r, auj());
  return carte(`${esc(r.code)} : ${b.faits} sur ${b.total} avec une réponse`,
    `<div class="outils"><div class="puces" role="group" aria-label="Afficher">${['', ...Object.keys(FILTRES_EX).filter(k => f.ex === k || nb(k))].map(k => `<button class="puce" id="p-${r.id}-${k}" data-act="filtre-ex" data-v="${k}" aria-pressed="${f.ex === k}">${k ? FILTRES_EX[k][0] : 'Toutes'} <span>${nb(k)}</span></button>`).join('')}</div><span class="petit doux">Coche plusieurs exigences pour y répondre en une fois.</span>${r.chapitres.some(M.aDetail) ? `<button class="t petit" id="t-${r.id}" data-act="deplier-tout" data-id="${r.id}">${toutOuvert(r) ? 'Replier tous les sous-points' : 'Déplier tous les sous-points'}</button>` : ''}</div>`
    + table(['§', 'Ce que l’auditeur attend', 'Comment j’y réponds', ''], lignes, f.ex === 'afaire' ? 'Toutes les exigences ont une réponse.' : 'Aucune exigence dans ce filtre.'));
}
const toutOuvert = r => r.chapitres.every(c => !M.aDetail(c) || deplies.has(`${r.id}|${c.num}`));
const FILTRES_EX = { afaire: ['Sans réponse', ['rien']], cours: ['En préparation', ['preparation']], faites: ['Répondues', ['couvert', 'reponse']], na: ['Non applicables', ['na']] };
const barreChoix = () => cochees.size ? `<div class="barre" role="region" aria-label="Exigences choisies"><b>${pl(cochees.size, 'exigence choisie', 'exigences choisies')}</b><button class="b p" data-act="repondre-tout">Répondre avec un seul document</button><button class="b" data-act="na">Non applicable</button><button class="b" data-act="decocher">Tout décocher</button></div>` : '';
const bilanAudit = a => a.refs.map(id => E.referentiels.find(r => r.id === id)).filter(Boolean).map(r => M.bilanExigences(E, a, r, auj())).reduce((t, b) => ({ faits: t.faits + b.faits, total: t.total + b.total }), { faits: 0, total: 0 });
const dansJours = d => { const n = M.echeance(d, auj()).jours; return n === 0 ? "aujourd'hui" : n > 0 ? `dans ${pl(n, 'jour')}` : `date passée depuis ${pl(-n, 'jour')}`; };
function pageAudit(a) {
  const v = M.avancement(E, a, auj()), x = bilanAudit(a), docs = a.attendus.map(id => E.documents.find(d => d.id === id)).filter(Boolean);
  const prec = E.audits.find(y => y.id === a.precedentId), volet = f.volet === 'exigences' && !a.refs.length ? 'documents' : f.volet;
  const onglet = (k, t, n) => `<button id="v-${k}" class="volet" data-act="volet" data-v="${k}" aria-pressed="${volet === k}"><b>${t}</b><span>${n}</span></button>`;
  const vues = {
    exigences: () => a.refs.map(id => carteAttendus(a, E.referentiels.find(r => r.id === id))).join('') + barreChoix(),
    documents: () => carte(`Documents nécessaires : ${v.prets} prêts sur ${v.total}`, table(['Document', 'Version', 'État', 'Date limite', 'Fichier', ''], docs.map(d => { const c = M.versionCourante(d); return `<tr class="${M.echeance(d.echeance, auj()).niveau}"><td>${titreDoc(d)}</td><td class="nb">${esc(c?.num || 'Aucune')}</td><td>${etatDoc(d)}</td><td>${limite(d.echeance)}</td><td>${c ? pieces(c) : `<button class="b" data-act="version" data-id="${d.id}">Ajouter le document</button>`}</td><td><button class="t petit" data-act="retirer" data-id="${d.id}" aria-label="Retirer ${esc(d.titre)} de cet audit">Retirer</button></td></tr>`; }), 'Aucun document dans la liste. Choisis ceux dont tu as besoin pour cet audit.'), '<button class="b" data-act="choisir">Choisir dans le registre</button><button class="b" data-act="manquant">Ajouter un document manquant</button>'),
    constats: () => carte('Constats', table(COLS_CONSTAT, a.constats.map(c => ligneConstat(c, c.chapitre ? `${refCode(c.chapitre.refId)} § ${c.chapitre.num}` : '', true)), 'Note ici les non-conformités, les points sensibles et les documents à créer. Ils iront dans le plan d’action à la validation.'), '<button class="b p" data-act="constat">Ajouter un constat</button>'),
  };
  const pret = x.faits === x.total && v.prets === v.total;
  return `<div class="tete"><div><h1>${esc(a.nom)}</h1><p class="doux">${esc(a.type)}, le ${fr(a.date)} (${dansJours(a.date)})${a.auditeur ? `, auditeur : ${esc(a.auditeur)}` : ''}. ${a.refs.map(r => esc(refCode(r))).join(', ')}</p>${prec ? `<p class="petit">Fait suite à <a href="#archive-${prec.id}">${esc(prec.nom)}</a></p>` : ''}</div>
  <button class="b" data-act="audit-form" data-id="${a.id}">Modifier</button><button class="b${pret ? ' p' : ''}" data-act="valider" data-id="${a.id}">Valider l'audit</button></div>
  <div class="volets" role="group" aria-label="Parties de l’audit">${a.refs.length ? onglet('exigences', 'Exigences', `${x.faits} sur ${x.total} avec une réponse`) : ''}${onglet('documents', 'Documents', `${v.prets} sur ${v.total} prêts`)}${onglet('constats', 'Constats', a.constats.length ? pl(a.constats.length, 'noté') : 'Aucun pour le moment')}</div>
  ${vues[volet]()}`;
}
function pagePlan() {
  const j = auj(), noms = [...new Map(E.actions.filter(a => a.auditId).map(a => [a.auditId, a.auditNom]))];
  const l = E.actions.filter(a => (!f.aaudit || a.auditId === f.aaudit) && (!f.atype || a.type === f.atype) && (!f.astatut || (f.astatut === 'retard' ? M.actionEnRetard(a, j) : a.statut === f.astatut))).sort((a, b) => (a.echeance || '9').localeCompare(b.echeance || '9'));
  const finies = E.actions.filter(a => ['realisee', 'verifiee'].includes(a.statut)).length, pct = E.actions.length ? Math.round(100 * finies / E.actions.length) : 0;
  return `<div class="tete"><div><h1>Plan d'action</h1><p class="doux">${finies} réalisées sur ${E.actions.length}, tous audits confondus</p></div><button class="b p" data-act="action">Ajouter une action</button></div>${E.actions.length ? jauge(pct) : ''}
  <div class="filtres"><select id="f1" data-f="aaudit" aria-label="Audit">${opts([['', 'Tous les audits'], ...noms], f.aaudit)}</select><select id="f2" data-f="atype" aria-label="Type">${opts([['', 'Tous les types'], ...Object.entries(M.TYPES_CONSTAT)], f.atype)}</select><select id="f3" data-f="astatut" aria-label="Statut">${opts([['', 'Tous les statuts'], ['retard', 'En retard'], ...Object.entries(M.STATUTS_ACTION)], f.astatut)}</select></div>
  <section class="carte">${table(['Type', 'Constat et action', 'Origine', 'Responsable', 'Échéance', 'Avancement'], l.map(a => { const d = E.documents.find(x => x.id === a.docId); return `<tr class="${M.actionEnRetard(a, j) ? 'retard' : ''}"><td>${etiq(a.type, M.TYPES_CONSTAT[a.type] || a.type)}</td><td><button class="t fort" data-act="action" data-id="${a.id}">${esc(a.description)}</button>${a.action ? `<div>${esc(a.action)}</div>` : ''}${d ? `<div class="petit"><button class="t" data-act="doc" data-id="${d.id}">Voir le document</button> ${etatDoc(d)}</div>` : ''}</td><td>${a.auditId ? `<a href="#archive-${a.auditId}">${esc(a.auditNom)}</a>` : esc(a.auditNom) || 'Hors audit'}${a.chapitre ? `<div class="petit doux">${esc(a.chapitre)}</div>` : ''}</td><td>${esc(a.responsable) || '<span class="doux">À définir</span>'}</td><td>${['realisee', 'verifiee'].includes(a.statut) ? fr(a.echeance) : a.echeance ? limite(a.echeance, 'Dans les temps') : '<span class="doux">À définir</span>'}</td><td><select data-statut="${a.id}" id="s${a.id}" aria-label="Avancement de ${esc(a.description)}">${opts(Object.entries(M.STATUTS_ACTION), a.statut)}</select>${a.realiseeLe ? `<div class="petit doux">Réalisée le ${fr(a.realiseeLe)}</div>` : ''}</td></tr>`; }), E.actions.length ? 'Aucune action ne correspond à ces filtres.' : 'Le plan d’action se remplit quand tu valides un audit.')}</section>`;
}
function pageReferentiels() {
  const c = M.couverture(E);
  return `<div class="tete"><div><h1>Référentiels</h1><p class="doux">Un chapitre est couvert quand un document applicable y répond, ou quand tu as expliqué comment tu y réponds sans document.</p></div><button class="b p" data-act="ref-form">Ajouter un référentiel</button></div>
  <section class="carte">${table(['Référentiel', 'Chapitres couverts', '', ''], E.referentiels.map(r => { const t = c.taux[r.id]; return `<tr><td><b>${esc(r.code)}</b><div class="petit doux">${esc(r.nom)}</div></td><td class="nb">${t.couverts} sur ${t.total}</td><td style="width:26%">${jauge(Math.round(100 * t.couverts / (t.total || 1)))}</td><td class="nb actes"><button class="b" id="n-${r.id}" data-act="audit-ref" data-id="${r.id}" aria-label="Créer un audit ${esc(r.code)}">Créer un audit</button> <button class="t" data-act="ref-form" data-id="${r.id}">Modifier</button> <button class="t" data-act="ref-dup" data-id="${r.id}">Dupliquer</button></td></tr>`; }), 'Aucun référentiel.')}</section>
  ${E.referentiels.length ? carte('Matrice de couverture', table(['Chapitre', ...E.referentiels.map(r => esc(r.code))], c.lignes.map(l => `<tr><td><b>${esc(l.num)}</b> ${esc(l.titre)}${l.attendu ? `<div class="petit doux">${esc(l.attendu)}</div>` : ''}${E.referentiels.flatMap(r => r.chapitres.filter(c => c.num === l.num && c.titre === l.titre && M.aDetail(c)).slice(0, 1).map(c => `<details class="large"><summary>${c.sous?.length ? 'Voir les sous-points' : 'Voir le détail'}</summary>${detailDe(c)}</details>`)).slice(0, 1).join('')}</td>${E.referentiels.map(r => { const x = l.cellules[r.id]; return `<td>${!x ? '<span class="doux">Sans objet</span>' : x.na ? `${etiq('', 'Non applicable')}<div class="petit">${esc(x.na)}</div>` : `${x.couvert ? '' : etiq('manquant', 'Non couvert')} ${x.reponse ? `<div class="petit">Sans document : ${esc(x.reponse)}</div>` : ''}${x.docs.map(d => `<div><button class="t" data-act="doc" data-id="${d.id}">${esc(d.ref || d.titre)}</button>${d.versions.length && d.statut === 'Applicable' ? '' : ` <span class="petit doux">(${esc(d.statut.toLowerCase())})</span>`}</div>`).join('')}`}</td>`; }).join('')}</tr>`), '')) : ''}`;
}
function pageArchives() {
  const l = E.audits.filter(a => a.statut === 'archive').sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="tete"><div><h1>Archives</h1><p class="doux">Audits validés, avec les versions des documents à cette date.</p></div></div><section class="carte">${table(['Audit', 'Date', 'Validé le', 'Référentiels', 'Constats'], l.map(a => `<tr><td><a href="#archive-${a.id}"><b>${esc(a.nom)}</b></a></td><td class="nb">${fr(a.date)}</td><td class="nb">${fr(a.archiveLe)}</td><td>${a.instantane.referentiels.map(esc).join('<br>')}</td><td>${a.constats.length}</td></tr>`), 'Aucun audit archivé. Un audit arrive ici quand tu le valides.')}</section>`;
}
function pageArchive(a) {
  const s = E.audits.find(x => x.id === a.suivantId);
  return `<div class="tete"><div><h1>${esc(a.nom)}</h1><p class="doux">${esc(a.type)}, le ${fr(a.date)}, validé le ${fr(a.archiveLe)}${a.auditeur ? `, auditeur : ${esc(a.auditeur)}` : ''}. ${a.instantane.referentiels.map(esc).join(', ')}</p>${s ? `<p class="petit">Audit suivant : <a href="#${s.statut === 'ouvert' ? 'audit' : 'archive'}-${s.id}">${esc(s.nom)}</a></p>` : ''}</div>${E.actions.some(x => x.auditId === a.id) ? `<button class="b" data-act="voir-plan" data-id="${a.id}">Voir ses actions</button>` : ''}</div>
  ${carte('Documents au moment de la validation', table(['Document', 'Version', 'Date', 'État', 'Fichier'], a.instantane.documents.map(d => `<tr><td><b>${esc(d.titre)}</b><div class="petit doux">${esc(d.ref)}</div></td><td class="nb">${esc(d.num || 'Aucune')}</td><td class="nb">${fr(d.date)}</td><td>${etiq(d.etat, M.ETATS_DOC[d.etat])}</td><td>${pieces(d)}</td></tr>`), 'Aucun document.'))}
  ${carte('Constats', table(COLS_CONSTAT, a.constats.map(c => ligneConstat(c, a.instantane.chapitres[c.id], false)), 'Aucun constat.'))}
  ${a.instantane.exigences?.length ? carte('Réponses aux exigences', table(['§', 'Exigence', 'Réponse au moment de la validation'], a.instantane.exigences.map(x => `<tr><td class="nb"><b>${esc(x.num)}</b></td><td>${esc(x.titre)}<div class="petit doux">${esc(x.ref)}</div></td><td>${etiqExigence(x.etat)}${x.reponse ? `<div class="texte">${esc(x.reponse)}</div>` : ''}${x.documents.map(t => `<div class="petit">${esc(t)}</div>`).join('')}</td></tr>`), '')) : ''}`;
}
const route = () => { const h = location.hash.slice(1), m = h.match(/^(audit|archive|processus|carto)-(.+)$/); return m ? [m[1], m[2]] : [h]; };
const auditOuvert = () => E.audits.find(a => a.id === route()[1]);
function afficher() {
  if (!E) return;
  const [p, id] = route(), a = E.audits.find(x => x.id === id), proc = p === 'processus' && E.processus.find(x => x.id === id);
  // Un lien vers un audit suit son état : ouvert ou archivé
  if (a && p === (a.statut === 'archive' ? 'audit' : 'archive')) { location.replace(`#${a.statut === 'archive' ? 'archive' : 'audit'}-${id}`); return; }
  const pages = { tableau: pageTableau, documents: pageDocuments, processus: proc ? () => PROC.pageUn(proc) : PROC.page, carto: () => PROC.page(id), indicateurs: IND.page, plan: pagePlan, referentiels: pageReferentiels, archives: pageArchives };
  const vue = a ? () => (a.statut === 'archive' ? pageArchive : pageAudit)(a) : pages[p] || pageTableau;
  const cour = a ? (a.statut === 'archive' ? 'archives' : id) : p === 'carto' ? 'processus' : pages[p] ? p : 'tableau';
  const lien = (k, t, h = k, n = 0) => `<a href="#${h}"${k === cour ? ' aria-current="page"' : ''}>${esc(t)}${n ? ` <span class="pastille" title="En retard">${n}<span class="sr"> en retard</span></span>` : ''}</a>`;
  $('#nav').innerHTML = lien('tableau', 'Tableau de bord') + lien('documents', 'Documents', 'documents', docsEnRetard().length) + lien('processus', 'Processus') + lien('indicateurs', 'Indicateurs') + lien('plan', "Plan d'action", 'plan', actionsEnRetard().length) + lien('referentiels', 'Référentiels') + lien('archives', 'Archives');
  $('#audits').innerHTML = '<span class="petit">Audits</span>' + E.audits.filter(x => x.statut === 'ouvert').sort((x, y) => x.date.localeCompare(y.date)).map(x => lien(x.id, x.nom, 'audit-' + x.id)).join('') + '<button data-act="audit-form">+ Nouvel audit</button>';
  for (const n of document.querySelectorAll('nav')) { const c = n.querySelector('[aria-current]'); if (c && (c.offsetLeft < n.scrollLeft || c.offsetLeft + c.offsetWidth > n.scrollLeft + n.clientWidth)) n.scrollLeft = c.offsetLeft - 16; }
  const foc = document.activeElement?.closest?.('main') && document.activeElement.id, sel = foc && document.activeElement.selectionStart;
  $('#main').innerHTML = vue();
  if (foc) { const n = document.getElementById(foc); n?.focus(); if (sel != null && n?.setSelectionRange) n.setSelectionRange(sel, sel); }
}

/* Fenêtres */
const champ = (nom, label, v = '', attr = '', demi = true) => `<label class="c ${demi ? 'demi' : ''}">${label}<input name="${nom}" value="${esc(v)}" ${attr}></label>`;
const zone = (nom, label, v = '', l = 2) => `<label class="c">${label}<textarea name="${nom}" rows="${l}">${esc(v)}</textarea></label>`;
const liste = (nom, label, o, v) => `<label class="c demi">${label}<select name="${nom}">${opts(o, v)}</select></label>`;
const coche = (nom, valeur, label, ok) => `<label class="k"><input type="checkbox" name="${nom}" value="${esc(valeur)}"${ok ? ' checked' : ''}><span>${label}</span></label>`;
let soumettre = null, modifie = false, origine = '';
function fenetre(titre, corps, bouton, fn, gauche = '', droite = '') {
  const d = $('#dlg');
  d.innerHTML = `<form novalidate><h2 id="dlgt">${titre}</h2>${corps}<p class="erreur" role="alert"></p><div class="pied">${gauche}<button type="button" class="b" data-act="fermer">${fn ? 'Annuler' : 'Fermer'}</button>${fn ? `<button class="b p">${bouton}</button>` : ''}${droite}</div></form>`;
  modifie = false;
  soumettre = fn;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
const fermer = () => $('#dlg').close();
$('#dlg').addEventListener('input', () => { modifie = true; });
// Échap ne fait pas perdre une saisie en cours
$('#dlg').addEventListener('cancel', e => { if (soumettre && modifie) { e.preventDefault(); modifie = false; $('#dlg .erreur').textContent = 'Ta saisie n’est pas enregistrée. Choisis « Enregistrer », ou « Annuler » pour l’abandonner.'; } });
$('#dlg').addEventListener('close', () => { if (origine) document.getElementById(origine)?.focus({ preventScroll: true }); });
$('#dlg').addEventListener('submit', async e => {
  e.preventDefault();
  if (!soumettre) return;
  const b = e.target.querySelector('.b.p'), fd = new FormData(e.target, e.submitter), v = Object.fromEntries([...fd].filter(([, x]) => typeof x === 'string'));
  const texte = b.textContent;
  const envois = [...e.target.querySelectorAll('.pied button:not([type=button])')];
  for (const x of envois) x.disabled = true;
  try { if (await soumettre(v, fd) !== false) fermer(); }
  catch (x) { e.target.querySelector('.erreur').textContent = x.message; }
  for (const x of envois) x.disabled = false;
  b.textContent = texte;
});
const chapitreOptions = refs => [['', 'Aucun'], ...E.referentiels.filter(r => refs.includes(r.id)).flatMap(r => r.chapitres.map(c => [`${r.id}|${c.num}`, `${refs.length > 1 ? r.code + ' ' : ''}§ ${c.num} ${c.titre}`]))];
const champsVersion = (num, avecModif) => champ('num', 'Numéro de version', num) + champ('date', 'Date de la version', auj(), 'type="date"') + champ('auteur', 'Rédigé par') + (avecModif ? champ('modif', 'Modification apportée') : champ('modif', 'Objet', 'Création')) + `<label class="c">Fichier<input type="file" name="fichier"></label>` + champ('lien', 'Ou lien / emplacement réseau', '', 'placeholder="https://… ou \\\\serveur\\dossier"', false);
function versionDe(v, fd) {
  const x = fd.get('fichier'), refus = x?.name ? M.refusFichier(x.name, x.size) : null;
  if (refus) throw new Error(refus);
  return { version: { num: v.num, date: v.date, auteur: v.auteur, modif: v.modif, lien: v.lien, fichier: null }, blob: x?.name ? x : null };
}
// Le fichier part d'abord ; si la fiche n'est pas enregistrée ensuite, il est retiré.
async function avecFichier({ version, blob }, fn) {
  if (blob) {
    $('#dlg .b.p').textContent = 'Envoi du fichier…';
    version.fichier = { id: await S.ajouterFichier(blob, blob.name), nom: blob.name, taille: blob.size };
  }
  try { return await changer(e => fn(e, version)); }
  catch (e) { if (version.fichier) S.supprimerFichiers([version.fichier.id]); throw e; }
}
function formDocument(d, attenduDe) {
  const n = d || { ref: '', titre: '', type: 'Procédure', responsable: '', statut: 'À créer', echeance: '', couvre: {} };
  fenetre(d ? 'Modifier le document' : attenduDe ? 'Document manquant à obtenir ou à créer' : 'Ajouter un document',
    champ('titre', 'Titre', n.titre, 'autofocus', false)
    + (!d && !attenduDe ? '<label class="c">Fichier<input type="file" name="fichier"></label><p class="doux petit">Sans fichier ni lien, le document sera marqué « Manquant ».</p>' : '')
    + liste('type', 'Type', M.TYPES_DOC, n.type) + champ('echeance', 'À mettre à jour avant le (facultatif)', n.echeance || '', 'type="date"')
    + (d ? liste('statut', 'Statut', M.STATUTS_DOC, n.statut) : '')
    + E.referentiels.map(r => `<fieldset><legend>${esc(r.code)} : chapitres auxquels il répond</legend><div class="choix">${r.chapitres.map(c => coche('ch', `${r.id}|${c.num}`, `<b>${esc(c.num)}</b> ${esc(c.titre)}`, n.couvre[r.id]?.includes(c.num))).join('')}</div></fieldset>`).join('')
    + `<details class="large"${d ? ' open' : ''}><summary>Autres informations (facultatif)</summary><div class="deuxc">${champ('ref', 'Référence', n.ref, 'placeholder="PRO-01"') + champ('responsable', 'Responsable', n.responsable) + (!d && !attenduDe ? champ('num', 'Version', 'V1') + champ('date', 'Date de la version', auj(), 'type="date"') + champ('auteur', 'Rédigé par') + champ('lien', 'Lien ou emplacement réseau, à la place du fichier') : '')}</div>${zone('contenu', 'Ce qu’il doit contenir', n.contenu)}</details>`,
    'Enregistrer', async (v, fd) => {
      const couvre = {};
      for (const c of fd.getAll('ch')) { const i = c.indexOf('|'); (couvre[c.slice(0, i)] ||= []).push(c.slice(i + 1)); }
      const f = versionDe({ modif: 'Création', ...v }, fd), avec = !d && !attenduDe && (f.blob || f.version.lien);
      const id = await avecFichier(f, (e, ver) => {
        const champs = { titre: v.titre, ref: v.ref, type: v.type, responsable: v.responsable, echeance: v.echeance, contenu: v.contenu.trim(), couvre };
        if (d) { champs.id = d.id; champs.statut = v.statut; }
        const doc = M.enregistrerDocument(e, champs);
        if (avec) M.ajouterVersion(e, doc.id, ver);
        if (attenduDe) e.audits.find(a => a.id === attenduDe).attendus.push(doc.id);
        return doc.id;
      });
      if (d) { ficheDocument(id); return false; }
    });
}
function ficheDocument(id) {
  const d = E.documents.find(x => x.id === id);
  if (!d) return;
  const audits = E.audits.filter(a => a.statut === 'ouvert' && a.attendus.includes(id));
  fenetre(esc(d.titre), `<p>${etatDoc(d)} <span class="doux">${esc([d.ref, d.type, d.responsable && 'responsable : ' + d.responsable, 'statut : ' + d.statut].filter(Boolean).join(', '))}</span></p>
    <p><b>Date limite :</b> ${limite(d.echeance)}</p>${d.contenu ? `<p><b>Ce qu'il doit contenir</b><br>${esc(d.contenu)}</p>` : ''}<p><b>Répond à</b><br>${couvreTexte(d)}</p>${audits.length ? `<p><b>Nécessaire pour :</b> ${audits.map(a => esc(a.nom)).join(', ')}</p>` : ''}
    <div class="carte">${table(['Version', 'Date', 'Auteur', 'Modification', 'Fichier', ''], [...d.versions].reverse().map((v, i) => `<tr><td><b>${esc(v.num)}</b>${i ? '' : ' ' + etiq('ok', 'Actuelle')}</td><td class="nb">${fr(v.date)}</td><td>${esc(v.auteur)}</td><td>${esc(v.modif)}</td><td>${pieces(v)}</td><td><button type="button" class="t petit" data-act="ver-suppr" data-id="${id}" data-v="${v.id}">Supprimer</button></td></tr>`), 'Aucune version pour le moment.')}</div>
    <div class="pied"><button type="button" class="b danger g" data-act="doc-suppr" data-id="${id}">Supprimer le document</button><button type="button" class="b" data-act="doc-form" data-id="${id}">Modifier</button><button type="button" class="b p" data-act="version" data-id="${id}">Nouvelle version</button></div>`, '', null);
}
function formVersion(id) {
  const d = E.documents.find(x => x.id === id);
  fenetre(`Nouvelle version : ${esc(d.titre)}`, champsVersion(M.versionSuivante(d), d.versions.length > 0) + liste('statut', 'Statut du document', M.STATUTS_DOC.slice(1), d.statut === 'À créer' ? 'Applicable' : d.statut) + champ('echeance', 'Prochaine mise à jour avant le', d.echeance ? M.unAnApres(auj()) : '', 'type="date"'),
    'Enregistrer la version', async (v, fd) => {
      await avecFichier(versionDe(v, fd), (e, ver) => { M.ajouterVersion(e, id, ver); M.enregistrerDocument(e, { id, statut: v.statut, echeance: v.echeance }); });
      ficheDocument(id); return false;
    });
}
// refId : référentiel du registre dont on part
function formAudit(a, refId) {
  const depart = E.referentiels.find(r => r.id === refId);
  const n = a || { nom: depart ? `Audit ${depart.code}` : '', type: 'Interne', date: '', auditeur: '', refs: depart ? [refId] : E.referentiels.slice(0, 1).map(r => r.id) };
  const cycles = [...E.audits].sort((x, y) => y.date.localeCompare(x.date));
  const source = depart ? cycles.find(x => x.refs.includes(refId))?.id || 'lies' : cycles[0]?.id || 'registre';
  fenetre(a ? "Modifier l'audit" : depart ? `Nouvel audit ${esc(depart.code)}` : 'Nouvel audit', (depart ? `<p>${pl(depart.chapitres.length, 'exigence sera reprise', 'exigences seront reprises')}, avec les réponses déjà données.</p>` : '') + champ('nom', "Nom de l'audit", n.nom, 'autofocus placeholder="Audit interne 2027"', false) + liste('type', 'Type', M.TYPES_AUDIT, n.type) + champ('date', 'Date', n.date, 'type="date"') + champ('auditeur', 'Auditeur', n.auditeur, '', false)
    + `<fieldset><legend>Référentiels${a ? '' : ' (facultatif)'}</legend>${E.referentiels.map(r => coche('ref', r.id, esc(r.code), n.refs.includes(r.id))).join('')}</fieldset>` + (a ? '' : `<label class="c">Documents à conserver pour cet audit<select name="source">${opts([...cycles.map(x => [x.id, `Ceux de « ${x.nom} »`]), ['registre', 'Tous les documents du registre'], ['lies', 'Seulement ceux liés aux référentiels choisis'], ['', 'Aucun pour le moment']], source)}</select></label><p class="doux petit">Les documents gardent leurs versions, leurs fichiers et leurs dates limites.</p>` + `<details class="large"><summary>Ajouter d’autres documents nécessaires</summary>${zone('documents', 'Un titre par ligne', '', 4)}</details><details class="large"><summary>Ajouter mon propre référentiel</summary>${champ('refCode', 'Nom', '', 'placeholder="Cahier des charges client"', false)}${zone('refCh', 'Exigences, une par ligne : numéro intitulé | attendu', '', 5)}</details>`),
    a ? 'Enregistrer' : "Créer l'audit", async (v, fd) => {
      const c = { ...v, refs: fd.getAll('ref'), monRef: { code: v.refCode, chapitres: v.refCh || '' } };
      const r = await changer(e => a ? M.modifierAudit(e, a.id, c) : M.creerAudit(e, c));
      if (!a) location.hash = '#audit-' + r.id;
    }, a ? `<button type="button" class="b danger g" data-act="audit-suppr" data-id="${a.id}">Supprimer l'audit</button>` : '');
}
const nomExigence = k => { const [i, num] = M.lireCle(k), r = E.referentiels.find(x => x.id === i); return `<b>${esc(num)}</b> ${esc(r.chapitres.find(c => c.num === num).titre)}`; };
const autresExigences = (a, sauf) => a.refs.map(i => E.referentiels.find(r => r.id === i)).filter(Boolean).flatMap(r => r.chapitres.filter(c => !c.na && `${r.id}|${c.num}` !== sauf).map(c => coche('aussi', `${r.id}|${c.num}`, `${a.refs.length > 1 ? esc(r.code) + ' ' : ''}<b>${esc(c.num)}</b> ${esc(c.titre)}`, false))).join('');
const resumeChoix = l => `<fieldset><legend>${pl(l.length, 'exigence', 'exigences')}</legend><ul class="choix un">${l.map(k => `<li>${nomExigence(k)}</li>`).join('')}</ul></fieldset>`;
const NOTE_NA = 'Une exclusion doit être justifiée, et ne doit pas nuire à la conformité de tes produits et services. Pense à la reprendre dans ton domaine d’application (§ 4.3 pour l’ISO 9001).';
function formReponses() {
  const a = auditOuvert(), l = [...cochees];
  fenetre('Répondre avec un seul document', resumeChoix(l) + `<div class="deuxc"><label class="c">Déjà au registre<select name="docId">${opts([['', 'Choisir'], ...E.documents.filter(d => d.statut !== 'Obsolète').sort((p, q) => p.titre.localeCompare(q.titre, 'fr')).map(d => [d.id, d.titre])], '')}</select></label>${champ('nouveau', 'Ou à créer', '', 'placeholder="Titre du document"', false)}</div>`,
    'Enregistrer', async v => {
      if (!v.docId === !v.nouveau.trim()) throw new Error('Choisis un document du registre, ou donne le titre d’un document à créer.');
      await changer(e => M.repondreExigences(e, a.id, l, { docId: v.docId, nouveau: v.nouveau }));
      cochees.clear(); afficher(); avis(`Document relié à ${pl(l.length, 'exigence', 'exigences')}.`, true);
    });
}
function formNA(chap) {
  const a = auditOuvert(), l = chap ? [chap] : [...cochees], actuel = chap ? E.referentiels.find(r => r.id === M.lireCle(chap)[0]).chapitres.find(c => c.num === M.lireCle(chap)[1]).na : '';
  fenetre('Non applicable', resumeChoix(l) + zone('justification', 'Pourquoi cela ne s’applique pas', actuel, 3) + `<p class="doux petit">${NOTE_NA}</p>` + coche('retirer', '1', 'Retirer de l’audit les documents manquants qui ne servaient qu’à cela', true),
    'Marquer non applicable', async v => {
      await changer(e => M.marquerNonApplicable(e, a.id, l, { justification: v.justification, retirer: !!v.retirer }));
      for (const k of l) cochees.delete(k);
      afficher(); avis(`${pl(l.length, 'exigence marquée non applicable', 'exigences marquées non applicables')}.`, true);
    });
}
// Exigence sans réponse qui suit celle-ci, en reprenant au début si besoin
function suivante(a, chap) {
  const l = a.refs.map(i => E.referentiels.find(r => r.id === i)).filter(Boolean).flatMap(r => r.chapitres.map(c => ({ k: `${r.id}|${c.num}`, r, c }))), i = l.findIndex(o => o.k === chap);
  return [...l.slice(i + 1), ...l.slice(0, i)].find(o => M.etatExigence(E, a, o.r, o.c, auj()).etat === 'rien')?.k;
}
const MODES = [['doc', 'Avec un document', 'Un document du registre, ou un document à créer'], ['sans', 'Sans document', 'Une pratique, un logiciel, une observation'], ['na', 'Non applicable', 'Elle ne concerne pas ton activité']];
function formReponse(chap) {
  const a = auditOuvert(), [refId, num] = M.lireCle(chap), r = E.referentiels.find(x => x.id === refId), c = r.chapitres.find(x => x.num === num);
  const x = M.etatExigence(E, a, r, c, auj()), manquants = x.docs.filter(d => !d.versions.length), k = c.conseil, mode = c.na ? 'na' : c.reponse && !x.docs.length ? 'sans' : 'doc';
  const libres = E.documents.filter(d => d.statut !== 'Obsolète' && !x.docs.includes(d)).sort((p, q) => p.titre.localeCompare(q.titre, 'fr'));
  const nomsManquants = manquants.map(d => esc(d.titre)).join(', ');
  fenetre(`${esc(num)} ${esc(c.titre)}`, `${c.attendu ? `<p>${esc(c.attendu)}</p>` : ''}${M.aDetail(c) ? `<details class="large"><summary>${c.sous?.length ? `Voir les sous-points (${c.sous.map(s => esc(s.num)).join(', ')})` : 'Voir le détail attendu'}</summary>${detailDe(c)}</details>` : ''}
    <div class="conseil"><b>Conseil de Claude</b>${k ? `${k.document ? `<p>Document : ${esc(k.document)}.${k.contenu ? ` <span class="doux">${esc(k.contenu)}</span>` : ''}</p>${x.docs.some(d => d.titre === k.document) ? '' : '<button type="button" class="b" data-act="prendre">Prendre ce document</button>'}` : ''}${k.sansDocument ? `<p>Sans document : ${esc(k.sansDocument)}</p><button type="button" class="b" data-act="prendre-sans">Partir de cette réponse</button>` : k.document ? '<p>La norme semble imposer un document écrit ici : vérifie dans ton texte.</p>' : ''}` : ''}
      ${sample ? `<button type="button" class="${k ? 't petit' : 'b'}" data-act="conseil" data-chap="${esc(chap)}">${k ? 'Redemander un conseil' : 'Demander conseil'}</button>` : k ? '' : '<p class="doux">Claude n’est pas disponible sur cette page.</p>'}</div>
    <fieldset class="modes"><legend>Comment j’y réponds</legend>${MODES.map(([v, t, s]) => `<label><input type="radio" name="mode" value="${v}"${v === mode ? ' checked' : ''}><span><b>${t}</b><span class="petit doux">${s}</span></span></label>`).join('')}</fieldset>
    <div class="mode" data-mode="doc">${x.docs.length ? `<div><b>Documents reliés</b>${x.docs.map(d => coche('garder', d.id, esc(d.titre), true)).join('')}<p class="petit doux">Décoche un document pour le détacher de cette exigence. Il reste dans le registre.</p></div>` : ''}<div class="deuxc"><label class="c">${x.docs.length ? 'Ajouter un document du registre' : 'Document du registre'}<select name="docId">${opts([['', 'Choisir'], ...libres.map(d => [d.id, d.titre])], '')}</select></label>${champ('nouveau', 'Ou document à créer', '', 'placeholder="Titre du document"', false)}</div><details class="large"><summary>Ce document répond aussi à d’autres exigences</summary><div class="choix">${autresExigences(a, chap)}</div></details></div>
    <div class="mode" data-mode="sans">${zone('reponse', 'Ce que tu diras ou montreras à l’auditeur', c.reponse, 3)}${manquants.length ? coche('retirer', '1', `Je n'ai pas besoin de : ${nomsManquants}. Ne plus le demander pour cette exigence.`, false) : ''}</div>
    <div class="mode" data-mode="na">${zone('justification', 'Pourquoi cela ne s’applique pas', c.na, 3)}<p class="doux petit">${NOTE_NA}</p>${manquants.length ? coche('retirerna', '1', `Ne plus demander pour cette exigence : ${nomsManquants}`, true) : ''}</div>`,
    'Enregistrer', async (v, fd) => {
      const aussi = fd.getAll('aussi'), garder = fd.getAll('garder'), nouveau = v.nouveau.trim();
      if (v.mode === 'sans' && !v.reponse.trim() && !c.reponse) throw new Error('Explique comment tu réponds sans document.');
      if (v.mode === 'sans' && v.retirer && !v.reponse.trim()) throw new Error('Explique comment tu réponds sans document, ou décoche la case.');
      const cible = v.docId || (!nouveau && garder.length === 1 ? garder[0] : '');
      if (v.mode === 'doc' && aussi.length && !cible && !nouveau) throw new Error('Choisis le document qui répond aussi aux autres exigences cochées.');
      if (v.mode === 'doc' && !v.docId && !nouveau && !x.docs.length) throw new Error('Choisis un document du registre, ou donne le titre d’un document à créer.');
      await changer(e => {
        if (v.mode === 'na') return M.marquerNonApplicable(e, a.id, [chap], { justification: v.justification, retirer: !!v.retirerna });
        if (v.mode === 'sans') return M.repondreExigence(e, a.id, refId, num, { reponse: v.reponse, retirer: v.retirer });
        M.repondreExigence(e, a.id, refId, num, { docId: v.docId, nouveau, garder, contenu: nouveau === k?.document ? k.contenu : '' });
        M.repondreExigences(e, a.id, aussi, { docId: cible, nouveau });
      });
      const s = v.suite && suivante(auditOuvert(), chap);
      if (s) { origine = 'r-' + s; derniere = { act: 'repondre', chap: s }; formReponse(s); return false; }
      avis(v.suite ? 'Toutes les exigences ont maintenant une réponse ou sont en préparation.' : `Réponse au § ${num} enregistrée.`, true);
    }, '', suivante(a, chap) ? '<button class="b" name="suite" value="1">Enregistrer et répondre à la suivante</button>' : '');
}
async function conseiller(chap) {
  const i = chap.indexOf('|'), refId = chap.slice(0, i), num = chap.slice(i + 1), r = E.referentiels.find(x => x.id === refId), c = r.chapitres.find(x => x.num === num);
  const form = $('#dlg form'), b = form.querySelector('[data-act=conseil]');
  b.disabled = true; b.textContent = 'Claude réfléchit…';
  try {
    const n = await IA.demanderConseil(sample, r.code, c, E.documents.filter(d => d.statut !== 'Obsolète').map(d => d.titre));
    await changer(e => { const x = e.referentiels.find(y => y.id === refId).chapitres.find(y => y.num === num); x.conseil = n.conseil; if (!x.attendu) x.attendu = n.attendu; });
    if (!form.isConnected || !$('#dlg').open) return;
    const modifiait = modifie, saisi = Object.fromEntries(new FormData(form));
    formReponse(chap);
    for (const k of ['reponse', 'docId', 'nouveau', 'justification']) $('#dlg').querySelector(`[name=${k}]`).value = saisi[k];
    if (modifiait) { choisirMode(saisi.mode); modifie = true; }
  } catch (e) { b.disabled = false; b.textContent = 'Demander conseil'; throw new Error(IA.messageErreur(e)); }
}
const choisirMode = m => { $(`#dlg [name=mode][value=${m}]`).checked = true; };
function choixAudit() {
  fenetre('Nouvel audit', `${E.referentiels.length ? `<h3>Avec un référentiel déjà présent</h3><div class="deuxc">${E.referentiels.map(r => `<button type="button" class="choixb" data-act="audit-ref" data-id="${r.id}"><b>${esc(r.code)}</b><span>${r.nom ? esc(r.nom) + ', ' : ''}${pl(r.chapitres.length, 'exigence')}</span></button>`).join('')}</div><h3>Autrement</h3>` : ''}
    <button type="button" class="choixb" data-act="norme"><b>À partir d'une nouvelle norme</b><span>Donne son nom ou son PDF : Claude prépare les attendus, chapitre par chapitre, et les documents à présenter. Tu valides ensuite.</span></button>
    <button type="button" class="choixb" data-act="manuel"><b>Je règle tout moi-même</b><span>Choisis les référentiels, les documents et les exigences.</span></button>`, '', null);
}
let demandeEnCours = null;
$('#dlg').addEventListener('close', () => demandeEnCours?.abort());
function formNorme() {
  if (!sample) return fenetre("À partir d'une norme", "<p>Claude n'est pas disponible sur cette page. Tu peux régler l'audit toi-même.</p>", '', null, '<button type="button" class="b g" data-act="manuel">Régler moi-même</button>');
  fenetre("À partir d'une norme", champ('norme', 'Nom de la norme ou du référentiel', '', 'autofocus placeholder="ISO 14001:2015, IFS Food v8…"', false)
    + '<label class="c">Texte de la norme, si tu l’as (PDF ou .txt)<input type="file" name="texte" accept=".pdf,.txt"></label><p class="doux petit">Avec le PDF, la proposition s’appuie sur le vrai texte. Il est envoyé à Claude pour cette analyse et n’est pas enregistré. Vérifie que ta licence le permet.</p><p id="suivi" role="status"></p>',
    'Préparer les attendus', async (v, fd) => {
      const x = fd.get('texte'), nom = v.norme.trim(), suivi = t => { const z = $('#suivi'); if (z) z.textContent = t; };
      if (!nom && !x?.size) throw new Error('Donne le nom de la norme, ou joins son texte.');
      const ctl = demandeEnCours = new AbortController();
      try {
        $('#dlg .b.p').textContent = 'En cours…';
        let source = '';
        if (x?.size) { suivi('Lecture du fichier…'); source = await IA.lireTexte(x); }
        suivi('Étape 1 sur 2 : Claude prépare les attendus. Cela peut prendre quelques minutes. « Annuler » arrête la demande.');
        const norme = await IA.demanderNorme(sample, { nom, texte: source, signal: ctl.signal });
        suivi(`Étape 2 sur 2 : ${norme.chapitres.length} chapitres trouvés pour ${norme.code}. Claude cherche les documents à présenter.`);
        const docs = await IA.demanderDocuments(sample, norme, E.documents.filter(d => d.statut !== 'Obsolète'), ctl.signal);
        if (ctl.signal.aborted) return false;
        demandeEnCours = null;
        relireNorme(norme, docs);
      } catch (e) {
        if (e?.code === 'cancelled' || ctl.signal.aborted) return false;
        suivi(''); throw new Error(IA.messageErreur(e));
      }
      return false;
    });
}
function relireNorme(n, docs) {
  derniere = null;
  const titre = id => E.documents.find(d => d.id === id)?.titre;
  fenetre(`Attendus proposés : ${esc(n.code)}`, `<p class="alerte o">${n.verifiee ? 'Proposition de Claude : relis-la avec ta norme avant de t’en servir en audit.' : 'Proposition de Claude faite sans source vérifiée : contrôle chaque point avec ta norme.'}</p>${n.remarque ? `<p>${esc(n.remarque)}</p>` : ''}
    ${n.sources.length ? `<p class="petit">Sources : ${n.sources.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(new URL(u).hostname)}</a>`).join(', ')}</p>` : ''}`
    + champ('nom', "Nom de l'audit", `Audit ${n.code}`) + liste('type', 'Type', M.TYPES_AUDIT, 'Interne') + champ('date', 'Date', '', 'type="date"') + champ('auditeur', 'Auditeur')
    + `<fieldset><legend>${pl(docs.length, 'document attendu', 'documents attendus')}</legend><div class="choix un">${docs.map((d, i) => coche('doc', i, `<b>${esc(d.titre)}</b> ${etiq(d.exige ? 'nc-mineure' : '', d.exige ? 'Exigé' : 'Utile')}${d.existant ? ` ${etiq('ok', 'Déjà au registre')}` : ''}<br><span class="petit doux">${d.existant ? `Correspond à « ${esc(titre(d.existant))} ». ` : ''}${esc(d.contenu)} ${d.chapitres.length ? `§ ${d.chapitres.map(esc).join(', ')}` : ''}</span>`, true)).join('')}</div></fieldset>
    <fieldset><legend>${pl(n.chapitres.length, 'chapitre', 'chapitres')} et leurs attendus</legend><div class="choix un">${n.chapitres.map((c, i) => coche('chap', i, `<b>${esc(c.num)} ${esc(c.titre)}</b><br><span class="petit doux">${esc(c.attendu)}</span>`, true)).join('')}</div></fieldset>`,
    "Créer l'audit", async (v, fd) => {
      const chapitres = fd.getAll('chap').map(i => n.chapitres[i]);
      const r = await changer(e => M.creerAuditNorme(e, v, { ...n, chapitres }, fd.getAll('doc').map(i => docs[i])));
      location.hash = '#audit-' + r.id;
      avis(`Audit créé avec ${pl(r.attendus.length, 'document', 'documents')}.`, true);
    });
}
function formConstat(id, chap) {
  const a = auditOuvert(), c = a.constats.find(x => x.id === id) || { type: 'nc-mineure', chapitre: chap ? { refId: chap.split('|')[0], num: chap.split('|')[1] } : null };
  fenetre(id ? 'Modifier le constat' : 'Ajouter un constat', liste('type', 'Type', Object.entries(M.TYPES_CONSTAT), c.type) + liste('chapitre', 'Chapitre concerné', chapitreOptions(a.refs), c.chapitre ? `${c.chapitre.refId}|${c.chapitre.num}` : '')
    + zone('description', 'Constat (ou nom du document à créer)', c.description) + zone('cause', 'Cause', c.cause) + zone('action', 'Action prévue', c.action) + champ('responsable', 'Responsable', c.responsable) + champ('echeance', 'Échéance', c.echeance || '', 'type="date"'),
    'Enregistrer', async v => {
      const i = v.chapitre.indexOf('|');
      await changer(e => M.enregistrerConstat(e.audits.find(x => x.id === a.id), { ...v, id, chapitre: v.chapitre ? { refId: v.chapitre.slice(0, i), num: v.chapitre.slice(i + 1) } : null }));
    }, id ? `<button type="button" class="b danger g" data-act="constat-suppr" data-id="${id}">Supprimer</button>` : '');
}
function formValider(id) {
  const a = E.audits.find(x => x.id === id), docs = a.attendus.map(i => E.documents.find(d => d.id === i)).filter(Boolean), par = e => docs.filter(d => M.etatDocument(d, auj()) === e).length;
  const date = M.unAnApres(a.date), sansRep = (b => b.total - b.faits)(bilanAudit(a)), manq = par('manquant'), autres = par('perime') + par('avalider'), crees = a.constats.filter(c => c.type === 'creer').length;
  fenetre(`Valider « ${esc(a.nom)} »`, `<ul><li>Cet audit part dans les archives et ne peut plus être modifié.</li><li>${a.constats.length ? `${pl(a.constats.length, 'constat rejoint', 'constats rejoignent')} le plan d'action.` : "Aucun constat n'a été noté."}</li><li>L'audit suivant conserve tous les documents, avec leurs versions et leurs fichiers${crees ? `, plus ${pl(crees, 'document à créer', 'documents à créer')}` : ''}.</li></ul>
    ${manq || autres || sansRep ? `<p class="alerte o">À savoir avant de valider : ${[sansRep && pl(sansRep, 'exigence sans réponse prête', 'exigences sans réponse prête'), manq && pl(manq, 'document manquant', 'documents manquants'), autres && pl(autres, 'document périmé ou à valider', 'documents périmés ou à valider')].filter(Boolean).join(', ')}.</p>` : ''}
    ${manq ? coche('manquants', '1', "Ajouter les documents manquants au plan d'action", true) : ''}` + champ('nom', "Nom de l'audit suivant", M.nomSuivant(a.nom, date)) + champ('date', "Date de l'audit suivant", date, 'type="date"'),
    "Valider l'audit", async v => {
      if (!v.date) throw new Error("Indique la date de l'audit suivant.");
      const r = await changer(e => M.validerAudit(e, id, { nom: v.nom, date: v.date, manquants: !!v.manquants }, auj()));
      location.hash = '#audit-' + r.suivant.id;
      avis(`Audit archivé. « ${r.suivant.nom} » est créé et le plan d'action est à jour.`, true);
    });
}
function formAction(id, pre) {
  const a = E.actions.find(x => x.id === id) || pre || { type: 'sensible', statut: 'afaire' };
  fenetre(id ? "Suivre l'action" : 'Ajouter une action', (a.auditNom ? `<p class="doux">Issue de ${esc(a.auditNom)}${a.chapitre ? ', ' + esc(a.chapitre) : ''}</p>` : '') + liste('type', 'Type', Object.entries(M.TYPES_CONSTAT), a.type) + liste('statut', 'Avancement', Object.entries(M.STATUTS_ACTION), a.statut) + zone('description', 'Constat', a.description) + zone('cause', 'Cause', a.cause) + zone('action', 'Action à mener', a.action) + champ('responsable', 'Responsable', a.responsable) + champ('echeance', 'Échéance', a.echeance || '', 'type="date"') + zone('commentaire', 'Suivi et preuve d’efficacité', a.commentaire),
    'Enregistrer', v => changer(e => M.enregistrerAction(e, { ...v, id, indId: a.indId, auditNom: a.auditNom }, auj())).then(() => true), id ? `<button type="button" class="b danger g" data-act="action-suppr" data-id="${id}">Supprimer</button>` : '');
}
function formReferentiel(id) {
  const r = E.referentiels.find(x => x.id === id);
  fenetre(r ? 'Modifier le référentiel' : 'Ajouter un référentiel', champ('code', 'Nom', r?.code, 'autofocus placeholder="ISO 14001:2026"') + champ('nom', 'Domaine', r?.nom, 'placeholder="Environnement"') + zone('ch', 'Chapitres, un par ligne : numéro intitulé | attendu (facultatif)', r?.chapitres.map(c => `${c.num} ${c.titre}${c.attendu ? ' | ' + c.attendu : ''}`).join('\n'), 14) + (r ? '<p class="doux petit">Retirer un chapitre le retire aussi des documents qui y répondent.</p>' : ''),
    'Enregistrer', v => changer(e => M.enregistrerReferentiel(e, { id, code: v.code, nom: v.nom, chapitres: M.lireChapitres(v.ch) })).then(() => true), r ? `<button type="button" class="b danger g" data-act="ref-suppr" data-id="${id}">Supprimer</button>` : '');
}

/* Fichiers */
function excel() {
  const j = auj(), T = (l, t) => ({ titre: t, largeur: l }), D = (date, style) => date ? { date, style } : '', c = M.couverture(E);
  const sty = d => { const n = M.echeance(d, j).niveau; return n === 'sans' ? '' : n; };
  const ouverte = a => ['afaire', 'encours'].includes(a.statut);
  return S.telecharger(new Blob([creerXlsx([
    { nom: 'Documents', colonnes: [T(14, 'Référence'), T(38, 'Titre'), T(18, 'Type'), T(20, 'Responsable'), T(14, 'Statut'), T(13, 'État'), T(10, 'Version'), T(13, 'Date version'), T(15, 'Date limite'), T(44, 'Répond à')],
      lignes: E.documents.map(d => { const v = M.versionCourante(d), e = M.etatDocument(d, j); return [d.ref, d.titre, d.type, d.responsable, d.statut, { texte: M.ETATS_DOC[e], style: { disponible: 'ok', avalider: 'bientot' }[e] || 'retard' }, v?.num, D(v?.date), D(d.echeance, sty(d.echeance)), Object.entries(d.couvre).map(([r, n]) => `${refCode(r)} : ${n.join(', ')}`).join('\n')]; }) },
    { nom: 'Processus', colonnes: [T(24, 'Cartographie'), T(30, 'Processus'), T(14, 'Famille'), T(20, 'Pilote'), T(40, 'Finalité'), ...['Entrées', 'Activités', 'Sorties', 'Ressources', 'Risques et opportunités'].map(t => T(36, t)), T(40, 'Indicateurs : cible et dernier relevé'), T(30, 'Fiche')],
      lignes: E.processus.map(p => { const d = E.documents.find(x => x.id === p.ficheId); return [M.cartoDe(E, p)?.nom || 'À ranger', p.nom, M.FAMILLES[p.famille] || 'À classer', p.pilote, p.finalite, ...M.LISTES_PROC.map(k => p[k].join('\n')), p.indicateurs.map(i => `${i.nom} : cible ${i.cible === null ? 'non fixée' : `${i.sens === 'max' ? 'au plus' : 'au moins'} ${i.cible} ${i.unite}`}, ${i.mesures.length ? `relevé ${i.mesures.at(-1).valeur} ${i.unite} le ${fr(i.mesures.at(-1).date)}` : 'pas de relevé'}`).join('\n'), d ? `${d.titre} ${M.versionCourante(d)?.num || ''}` : '']; }) },
    { nom: 'Relevés', colonnes: [T(24, 'Cartographie'), T(28, 'Processus'), T(32, 'Indicateur'), T(12, 'Date'), T(12, 'Valeur'), T(12, 'Unité'), T(18, 'Cible'), T(14, 'Résultat'), T(40, 'Commentaire')],
      lignes: M.tousIndicateurs(E).flatMap(({ p, i }) => i.mesures.map(m => [p ? M.cartoDe(E, p)?.nom || 'À ranger' : '', p?.nom || 'Indépendant', i.nom, fr(m.date), m.valeur, i.unite, i.cible === null ? '' : `${i.sens === 'max' ? 'au plus' : 'au moins'} ${i.cible}`, i.cible === null ? '' : M.horsCible(i, m.valeur) ? 'Hors cible' : 'Atteint', m.note || ''])) },
    { nom: 'Versions', colonnes: [T(14, 'Référence'), T(38, 'Titre'), T(10, 'Version'), T(13, 'Date'), T(20, 'Auteur'), T(44, 'Modification'), T(34, 'Fichier ou lien')],
      lignes: E.documents.flatMap(d => d.versions.map(v => [d.ref, d.titre, v.num, D(v.date), v.auteur, v.modif, v.fichier?.nom || v.lien])) },
    { nom: 'Matrice', colonnes: [T(10, 'Chapitre'), T(42, 'Intitulé'), T(60, 'Attendu'), ...E.referentiels.map(r => T(34, r.code))],
      lignes: c.lignes.map(l => [l.num, l.titre, l.attendu, ...E.referentiels.map(r => { const x = l.cellules[r.id]; return !x ? 'Sans objet' : x.na ? `Non applicable : ${x.na}` : { texte: [x.couvert ? '' : 'Non couvert', x.reponse && `Sans document : ${x.reponse}`, ...x.docs.map(d => d.ref ? `${d.ref} ${d.titre}` : d.titre)].filter(Boolean).join('\n'), style: x.couvert ? 'ok' : 'retard' }; })]) },
    { nom: 'Audits', colonnes: [T(34, 'Audit'), T(16, 'Type'), T(13, 'Date'), T(20, 'Auditeur'), T(30, 'Référentiels'), T(12, 'Statut'), T(13, 'Validé le'), T(11, 'Constats')],
      lignes: E.audits.map(a => [a.nom, a.type, D(a.date), a.auditeur, (a.instantane?.referentiels || a.refs.map(refCode)).join(', '), a.statut === 'archive' ? 'Archivé' : 'En cours', D(a.archiveLe), a.constats.length]) },
    { nom: "Plan d'action", colonnes: [T(23, 'Type'), T(42, 'Constat'), T(28, 'Audit'), T(24, 'Chapitre'), T(30, 'Cause'), T(42, 'Action'), T(20, 'Responsable'), T(13, 'Échéance'), T(18, 'Avancement'), T(13, 'Réalisée le'), T(36, 'Suivi')],
      lignes: E.actions.map(a => [M.TYPES_CONSTAT[a.type], a.description, a.auditNom || 'Hors audit', a.chapitre, a.cause, a.action, a.responsable, D(a.echeance, ouverte(a) ? sty(a.echeance) : ''), { texte: M.STATUTS_ACTION[a.statut], style: ouverte(a) ? '' : 'ok' }, D(a.realiseeLe), a.commentaire]) },
  ])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `audit-manager-${j}.xlsx`);
}
async function sauver() {
  avis('Préparation de la sauvegarde…');
  const etat = { ...structuredClone(E), sauvegardeLe: auj() };
  const entrees = [{ nom: 'sauvegarde.json', octets: new TextEncoder().encode(JSON.stringify(etat, null, 1)) }];
  for (const [id, x] of M.fichiersUtiles(etat)) entrees.push({ nom: `fichiers/${id}/${x.nom.replace(/[\/\\]/g, '_')}`, octets: await S.lireFichier(id, x.nom) });
  if (await S.telecharger(new Blob([creerZip(entrees)], { type: 'application/zip' }), `audit-manager-sauvegarde-${auj()}.zip`)) avis('Sauvegarde téléchargée.');
  else $('#avis').hidden = true;
}
$('#fRest').addEventListener('change', async e => {
  const x = e.target.files[0]; e.target.value = '';
  if (!x) return;
  try {
    const z = lireZip(new Uint8Array(await x.arrayBuffer()));
    let o; try { o = JSON.parse(new TextDecoder().decode(z.get('sauvegarde.json'))); } catch { o = null; }
    M.verifierEtat(o);
    const fic = new Map();
    for (const [nom, oct] of z) { const m = nom.match(/^fichiers\/([^/]+)\//); if (m) fic.set(m[1], oct); }
    for (const [id, u] of M.fichiersUtiles(o)) if (!fic.has(id)) throw new Error(`Il manque « ${u.nom} » dans cette sauvegarde.`);
    fenetre('Restaurer cette sauvegarde ?', `<p>Elle contient ${pl(o.documents.length, 'document')}, ${pl(o.audits.length, 'audit')} et ${pl(o.actions.length, 'action')}${o.sauvegardeLe ? `, au ${fr(o.sauvegardeLe)}` : ''}.</p><p class="alerte">Elle remplace tout ce qui est actuellement dans l'application (${pl(E.documents.length, 'document')}, ${pl(E.audits.length, 'audit')}).</p>`, 'Remplacer mes données', async () => {
      const ids = new Map();
      try {
        for (const [id, u] of M.fichiersUtiles(o)) {
          $('#dlg .b.p').textContent = `Envoi des fichiers : ${ids.size + 1}…`;
          ids.set(id, await S.ajouterFichier(new Blob([fic.get(id)]), u.nom));
        }
        const neuf = structuredClone(o);
        M.remplacerFichiers(neuf, ids);
        await changer(e => { for (const c of ['referentiels', 'documents', 'audits', 'actions', 'processus', 'cartographies', 'indicateurs']) e[c] = neuf[c]; });
      } catch (e) { S.supprimerFichiers(ids.values()); throw e; }
      location.hash = '#tableau'; avis('Sauvegarde restaurée.', true);
    });
  } catch (err) { avis(err.message); }
});
/* Actions des boutons */
const supprimer = async (fn, texte) => { await changer(fn); fermer(); avis(texte, true); };
const IND = ecransIndicateurs({ etat: () => E, esc, fr, pl, etiq, table, champ, zone, liste, opts, fenetre, changer, avis, auj, supprimer, formAction, f, afficher });
const PROC = ecransProcessus({
  IND,
  etat: () => E, sample: () => sample, stockage: () => S, esc, fr, pl, etiq, carte, table, champ, zone, liste, coche, opts, fenetre, changer, avis, auj, pieces, etatDoc, limite, titreDoc, supprimer,
  erreurs: IA.messageErreur, bouton: () => $('#dlg .b.p'), demande: () => demandeEnCours = new AbortController(), demandeFinie: () => { demandeEnCours = null; },
});
const ACTES = {
  ...PROC.actes, ...IND.actes,
  fermer, excel, sauver,
  volet: b => { f.volet = b.v; afficher(); }, 'filtre-ex': b => { f.ex = b.v; afficher(); },
  deplier: b => { if (!deplies.delete(b.chap)) deplies.add(b.chap); afficher(); },
  'deplier-tout': b => { const r = E.referentiels.find(x => x.id === b.id), tout = toutOuvert(r); for (const c of r.chapitres) if (tout) deplies.delete(`${r.id}|${c.num}`); else if (M.aDetail(c)) deplies.add(`${r.id}|${c.num}`); afficher(); },
  restaurer: () => $('#fRest').click(),
  annuler: async () => { if (!precedent) return; const p = precedent; precedent = null; await changer(e => { for (const k in e) delete e[k]; Object.assign(e, structuredClone(p)); }); precedent = null; avis('Annulé.'); },
  doc: b => ficheDocument(b.id), 'doc-form': b => formDocument(E.documents.find(d => d.id === b.id)), version: b => formVersion(b.id),
  'doc-suppr': b => supprimer(e => M.supprimerDocument(e, b.id), 'Document supprimé.'),
  'ver-suppr': b => supprimer(e => M.supprimerVersion(e, b.id, b.v), 'Version supprimée.'),
  fichier: async b => S.telecharger(new Blob([await S.lireFichier(b.id, b.nom)]), b.nom),
  'audit-form': b => b.id ? formAudit(E.audits.find(a => a.id === b.id)) : choixAudit(), 'audit-ref': b => formAudit(null, b.id), norme: formNorme, manuel: () => formAudit(), valider: b => formValider(b.id),
  'audit-suppr': b => supprimer(e => M.supprimerAudit(e, b.id), 'Audit supprimé.'),
  retirer: b => { const id = auditOuvert().id; return changer(e => { const a = e.audits.find(x => x.id === id); a.attendus = a.attendus.filter(x => x !== b.id); }).then(() => avis('Document retiré de cet audit. Il reste dans le registre.', true)); },
  manquant: () => formDocument(null, auditOuvert().id),
  choisir: () => {
    const a = auditOuvert(), l = E.documents.filter(d => d.statut !== 'Obsolète' || a.attendus.includes(d.id));
    if (!l.length) return formDocument(null, a.id);
    fenetre('Documents nécessaires pour cet audit', `<div class="choix" style="max-height:50vh">${l.map(d => coche('doc', d.id, `${esc(d.titre)} <span class="petit doux">${esc(d.ref)}</span>`, a.attendus.includes(d.id))).join('')}</div>`, 'Enregistrer', async (v, fd) => { await changer(e => { e.audits.find(x => x.id === a.id).attendus = fd.getAll('doc'); }); });
  },
  constat: b => formConstat(b.id, b.chap), repondre: b => formReponse(b.chap), 'repondre-tout': formReponses, na: b => formNA(b.chap), decocher: () => { cochees.clear(); afficher(); },
  applicable: b => { const id = auditOuvert().id; return changer(e => M.rendreApplicable(e, id, [b.chap])).then(() => avis('Exigence de nouveau applicable.', true)); }, conseil: b => conseiller(b.chap),
  prendre: () => { const z = $('#dlg [name=nouveau]'), c = cherche(derniere.chap).conseil.document, d = E.documents.find(x => x.titre === c); if (d) $('#dlg [name=docId]').value = d.id; else z.value = c; choisirMode('doc'); modifie = true; z.scrollIntoView({ block: 'center' }); },
  'prendre-sans': () => { const z = $('#dlg [name=reponse]'), c = cherche(derniere.chap); z.value = z.value.trim() ? `${z.value.trim()}\n${c.conseil.sansDocument}` : c.conseil.sansDocument; choisirMode('sans'); modifie = true; z.focus(); },
  'constat-suppr': b => { const id = auditOuvert().id; return supprimer(e => { const a = e.audits.find(x => x.id === id); a.constats = a.constats.filter(c => c.id !== b.id); }, 'Constat supprimé.'); },
  action: b => formAction(b.id),
  'action-suppr': b => supprimer(e => { e.actions = e.actions.filter(a => a.id !== b.id); }, 'Action supprimée.'),
  'voir-plan': b => { Object.assign(f, { aaudit: b.id, atype: '', astatut: '' }); location.hash = '#plan'; },
  'ref-form': b => formReferentiel(b.id),
  'ref-dup': b => { const r = E.referentiels.find(x => x.id === b.id); fenetre(`Dupliquer ${esc(r.code)}`, '<p>Les documents liés à ce référentiel seront aussi liés à la copie. Tu pourras ensuite adapter ses chapitres, par exemple pour passer à une nouvelle édition de la norme.</p>' + champ('code', 'Nom de la copie', '', 'autofocus', false), 'Dupliquer', v => changer(e => M.dupliquerReferentiel(e, b.id, v.code)).then(() => true)); },
  'ref-suppr': b => supprimer(e => M.supprimerReferentiel(e, b.id), 'Référentiel supprimé.'),
};
let derniere = null;
const cherche = k => { const [i, n] = M.lireCle(k); return E.referentiels.find(r => r.id === i).chapitres.find(c => c.num === n); };
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  e.preventDefault();
  if (!E && b.dataset.act !== 'fermer') return;
  if (!['fermer', 'annuler', 'fichier', 'conseil', 'prendre', 'prendre-sans', 'volet', 'filtre-ex', 'ind-filtre', 'mes-suppr', 'deplier', 'deplier-tout'].includes(b.dataset.act)) derniere = { ...b.dataset };
  if (!b.closest('#dlg')) origine = b.id;
  b.closest('.menu')?.removeAttribute('open');
  try { await ACTES[b.dataset.act]({ ...b.dataset }); }
  catch (x) { const z = $('#dlg[open] .erreur'); if (z) { z.textContent = x.message; z.scrollIntoView({ block: 'nearest' }); } else avis(x.message); }
});
document.addEventListener('input', e => { const k = e.target.dataset.f; if (k) { f[k] = e.target.value; afficher(); } });
document.addEventListener('change', e => { const x = e.target.dataset.coche; if (x) { if (e.target.checked) cochees.add(x); else cochees.delete(x); return afficher(); } const id = e.target.dataset.statut; if (id) changer(x => M.changerStatutAction(x.actions.find(a => a.id === id), e.target.value, auj())).catch(x => { avis(x.message); afficher(); }); });
document.addEventListener('click', e => { for (const m of document.querySelectorAll('.menu[open]')) if (!m.contains(e.target)) m.open = false; });
document.addEventListener('keydown', e => { const m = e.key === 'Escape' && $('.menu[open]'); if (m) { m.open = false; m.firstElementChild.focus(); } });
addEventListener('hashchange', () => { Object.assign(f, { volet: 'exigences', ex: '' }); afficher(); scrollTo(0, 0); });
// Les alertes suivent le changement de jour si l'application reste ouverte
let jourAffiche = auj();
document.addEventListener('visibilitychange', () => { if (!document.hidden && E && jourAffiche !== auj()) { jourAffiche = auj(); afficher(); } });

// Une mise à jour de la page la recharge : on rouvre la fenêtre en cours avec ce qui était saisi.
const chaud = window.claude?.hot;
chaud?.snapshot?.(() => ({ f, fenetre: $('#dlg').open && soumettre && derniere ? { derniere, champs: [...$('#dlg form').elements].filter(x => x.name && x.type !== 'file').map(x => ['checkbox', 'radio'].includes(x.type) ? x.checked : x.value) } : null }));
let reprise = null;
const garder = d => { if (d?.f) Object.assign(f, d.f); reprise = d?.fenetre || null; if (E) reprendre(); };
function reprendre() {
  const r = reprise; reprise = null;
  if (!r) return;
  try {
    derniere = r.derniere; ACTES[derniere.act]({ ...derniere });
    [...$('#dlg form').elements].filter(x => x.name && x.type !== 'file').forEach((x, i) => { if (['checkbox', 'radio'].includes(x.type)) x.checked = !!r.champs[i]; else x.value = r.champs[i] ?? ''; });
  } catch { if ($('#dlg').open) fermer(); }
}
if (chaud?.ready) chaud.ready(garder); else garder(chaud?.data);

// La base peut rendre les champs dans un autre ordre : on compare le contenu, pas l'ordre.
const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
const etatPage = t => { if (!E) $('#main').innerHTML = `<p class="alerte o" role="status">${t}</p>`; else avis(t); };
Promise.resolve(window.claude?.use('sample')).then(x => { sample = x || null; }, () => {});
S = await ouvrir({
  surChangement: neuf => { const premier = !E; if (premier || canon(neuf) !== canon(E)) { E = neuf; if (premier) { afficher(); reprendre(); } else { clore(); afficher(); } } },
  surAttente: () => etatPage('Tes données ne sont pas encore accessibles. Nouvel essai en cours.'),
  surCoupure: () => { coupure = 'La connexion à tes données est coupée. Recharge la page pour reprendre.'; etatPage(coupure); },
}).catch(() => null);
if (!S) etatPage('Tes données ne sont accessibles que depuis ton compte Claude. Ouvre cette page en étant connecté.');
