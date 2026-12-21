// Écrans des processus : cartographie, page d'un processus, import des fiches et indicateurs.
import * as M from './metier.js';
import * as IA from './ia.js';

export function ecransProcessus(o) {
  const { esc, fr, pl, etiq, carte, table, champ, zone, liste, coche, opts, fenetre, changer, avis, auj, pieces, etatDoc, limite, titreDoc, erreurs } = o;
  const E = () => o.etat(), un = id => E().processus.find(p => p.id === id), doc = id => E().documents.find(d => d.id === id);
  const valeur = (i, v) => `${String(v).replace('.', ',')}${i.unite ? ' ' + esc(i.unite) : ''}`;
  const cible = i => i.cible === null ? 'Sans cible' : `${i.sens === 'max' ? 'Au plus' : 'Au moins'} ${valeur(i, i.cible)}`;
  const etatInd = i => ({ atteint: etiq('ok', 'Cible atteinte'), rate: etiq('bientot', 'Cible non atteinte'), sans: etiq('', i.mesures.length ? 'Sans cible' : 'À relever') })[M.etatIndicateur(i)];

  function tuile(p) {
    const f = doc(p.ficheId), rates = p.indicateurs.filter(i => M.etatIndicateur(i) === 'rate').length, m = M.manquesProcessus(E(), p);
    return `<a class="tuile" href="#processus-${p.id}"><b>${esc(p.nom)}</b><span class="petit">${p.pilote ? 'Pilote : ' + esc(p.pilote) : 'Pilote à définir'}</span><span class="marques">${f ? `<span class="petit">Fiche ${esc(M.versionCourante(f)?.num || '')}</span> ${etatDoc(f)}` : etiq('', 'Sans fiche')}${rates ? etiq('bientot', pl(rates, 'cible non atteinte', 'cibles non atteintes')) : ''}</span>${m.length ? `<span class="petit doux">Renseigné à ${10 - m.length} sur 10</span>` : ''}</a>`;
  }
  let courante = null; // dernière cartographie consultée : « Processus » y revient
  const ARANGER = 'aranger';
  function page(voulue) {
    const cartos = E().cartographies, libres = M.processusDe(E(), null);
    if (voulue) courante = voulue;
    if (!cartos.length && !libres.length) return `<div class="tete"><div><h1>Processus</h1><p class="doux">Une cartographie par activité : un laboratoire, une centrale à béton…</p></div></div>
      <ol class="etapes carte"><li><b>Crée une cartographie par activité</b><span>Chacune a ses propres processus de management, de réalisation et de support.</span></li><li><b>Importe ses fiches processus</b><span>Tu peux en choisir plusieurs à la fois, en Word ou en PDF. Chacune crée un processus et entre dans le registre avec sa version.</span></li><li><b>Complète et suis tes processus</b><span>Pilote, entrées, activités, sorties, risques, indicateurs. Claude peut lire ta fiche et te proposer le contenu.</span></li></ol><div class="filtres"><button class="b p" data-act="carto-form">Créer une cartographie</button></div>`;
    const c = courante === ARANGER && libres.length ? null : cartos.find(x => x.id === courante) || cartos[0] || null, l = c ? M.processusDe(E(), c.id) : libres;
    courante = c ? c.id : ARANGER;
    const onglet = (id, nom, n) => `<a href="#carto-${id}"${id === courante ? ' aria-current="true"' : ''}>${esc(nom)} <span class="petit">${n}</span></a>`;
    const tous = l.flatMap(p => p.indicateurs), rates = tous.filter(i => M.etatIndicateur(i) === 'rate').length;
    const bande = (k, t, s) => { const x = l.filter(p => p.famille === k); return x.length || k ? `<section class="bande ${k || 'aclasser'}"><div><h2>${t}</h2><p class="petit">${s}</p></div><div class="tuiles">${x.map(tuile).join('')}${c && k ? `<button class="tuile plus" data-act="proc-form" data-fam="${k}" aria-label="Ajouter un processus : ${t}">+ Ajouter</button>` : ''}</div></section>` : ''; };
    return `<div class="tete"><div><h1>Processus</h1><p class="doux">Une cartographie par activité</p></div></div>
      <nav class="onglets" aria-label="Cartographies">${cartos.map(x => onglet(x.id, x.nom, M.processusDe(E(), x.id).length)).join('')}${libres.length ? onglet(ARANGER, 'À ranger', libres.length) : ''}<button data-act="carto-form">+ Nouvelle cartographie</button></nav>
      <div class="tete"><div><h2>${c ? esc(c.nom) : 'À ranger'}</h2><p class="doux">${c ? `${pl(l.length, 'processus', 'processus')}, ${pl(tous.length, 'indicateur')}` : 'Ouvre chaque processus, puis « Modifier » pour choisir sa cartographie.'}</p></div>${c ? `<button class="b" data-act="carto-form" data-id="${c.id}">Renommer ou supprimer</button><button class="b p" data-act="proc-import">Importer des fiches</button>` : ''}</div>
      ${rates ? `<p class="alerte o">${pl(rates, "indicateur n'atteint pas sa cible", "indicateurs n'atteignent pas leur cible")}.</p>` : ''}
      ${bande('', 'À classer', 'Modifie ces processus pour choisir leur famille.')}
      <div class="carto">${bande('pilotage', 'Management', 'Fixer le cap et améliorer')}<div class="flux"><p>Besoins des clients</p>${bande('realisation', 'Réalisation', 'Répondre au besoin du client')}<p>Clients satisfaits</p></div>${bande('support', 'Support', 'Fournir les moyens')}</div>`;
  }
  function pageUn(p) {
    const f = doc(p.ficheId), v = f && M.versionCourante(f), m = M.manquesProcessus(E(), p), docs = p.docs.map(doc).filter(Boolean);
    const fichier = v?.fichier && /\.(pdf|docx|txt)$/i.test(v.fichier.nom);
    const col = (t, k, vide) => `<section><h3>${t}</h3>${p[k].length ? `<ul>${p[k].map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p class="petit doux">${vide}</p>`}</section>`;
    return `<p class="petit"><a href="#carto-${M.cartoDe(E(), p)?.id || ARANGER}">${esc(M.cartoDe(E(), p)?.nom || 'À ranger')}</a></p><div class="tete"><div><h1>${esc(p.nom)}</h1><p class="doux">${esc(M.FAMILLES[p.famille] || 'Famille à choisir')}, ${p.pilote ? 'pilote : ' + esc(p.pilote) : 'pilote à définir'}</p></div>${fichier && o.sample() ? `<button class="b" data-act="proc-lire" data-id="${p.id}">Remplir avec Claude</button>` : ''}<button class="b p" data-act="proc-form" data-id="${p.id}">Modifier</button></div>
      ${m.length ? `<p class="alerte o">Reste à renseigner : ${m.join(', ')}.</p>` : ''}
      ${p.finalite ? `<p class="texte finalite">${esc(p.finalite)}</p>` : ''}
      <div class="carte trajet">${col('Entrées', 'entrees', 'Ce qui déclenche ou alimente le processus.')}${col('Activités', 'activites', 'Les grandes étapes.')}${col('Sorties', 'sorties', 'Ce que le processus produit.')}</div>
      <div class="deux"><section class="carte bloc">${col('Ressources', 'ressources', 'Personnes, équipements, logiciels, savoir-faire.')}</section><section class="carte bloc">${col('Risques et opportunités', 'risques', 'Ce qui peut mal tourner ou être une chance.')}</section></div>
      ${carte('Indicateurs', table(['Indicateur', 'Cible', 'Dernier relevé', 'Résultat', ''], p.indicateurs.map(i => { const d = i.mesures.at(-1), av = i.mesures.at(-2); return `<tr><td><button class="t fort" data-act="ind-form" data-id="${p.id}" data-ind="${i.id}">${esc(i.nom)}</button>${i.frequence ? `<div class="petit doux">${esc(i.frequence)}</div>` : ''}</td><td>${cible(i)}</td><td>${d ? `<b>${valeur(i, d.valeur)}</b> <span class="petit doux">le ${fr(d.date)}</span>${av ? `<div class="petit doux">Avant : ${valeur(i, av.valeur)}, le ${fr(av.date)}</div>` : ''}` : '<span class="doux">Aucun</span>'}</td><td>${etatInd(i)}</td><td class="nb actes"><button class="b" data-act="ind-releve" data-id="${p.id}" data-ind="${i.id}" aria-label="Relever ${esc(i.nom)}">Relever</button></td></tr>`; }), 'Aucun indicateur. Un ou deux suffisent souvent pour savoir si le processus donne les résultats attendus.'), `<button class="b" data-act="ind-form" data-id="${p.id}">Ajouter un indicateur</button>`)}
      ${carte('Fiche et documents du processus', table(['Document', 'Version', 'État', 'Date limite', 'Fichier'], [f, ...docs].filter(Boolean).map(d => { const c = M.versionCourante(d); return `<tr class="${d.statut === 'Obsolète' ? '' : M.echeance(d.echeance, auj()).niveau}"><td>${titreDoc(d)}</td><td class="nb">${esc(c?.num || 'Aucune')}</td><td>${etatDoc(d)}</td><td>${limite(d.echeance)}</td><td>${c ? pieces(c) : ''} <button class="t petit" data-act="version" data-id="${d.id}" aria-label="Nouvelle version de ${esc(d.titre)}">Nouvelle version</button></td></tr>`; }), 'Aucun document relié.'), `${f ? '' : `<button class="b" data-act="proc-fiche" data-id="${p.id}">Ajouter la fiche</button>`}<button class="b" data-act="proc-docs" data-id="${p.id}">Relier des documents</button>`)}`;
  }

  /* Fenêtres */
  const optionsFiche = () => champ('echeance', 'À revoir avant le (facultatif)', '', 'type="date"', false) + (E().referentiels.some(M.chapitreProcessus) ? coche('relier', '1', 'Répond au § 4.4 (processus) : l’ajouter aussi aux audits en cours', true) : '');
  const familles = v => liste('famille', 'Famille', [['', 'À classer'], ...Object.entries(M.FAMILLES)], v);
  const choixCarto = v => liste('cartoId', 'Cartographie', [...(v ? [] : [['', 'À ranger']]), ...E().cartographies.map(c => [c.id, c.nom])], v || '');
  const ouverte = () => E().cartographies.find(c => c.id === courante)?.id || E().cartographies[0]?.id || null;
  function formCarto(id) {
    const c = E().cartographies.find(x => x.id === id), n = c ? M.processusDe(E(), id).length : 0;
    fenetre(c ? `Modifier « ${esc(c.nom)} »` : 'Nouvelle cartographie', champ('nom', 'Activité ou site', c?.nom || '', 'autofocus placeholder="Laboratoire"', false) + (n ? `<p class="petit doux">Si tu la supprimes, ${n > 1 ? `ses ${n} processus restent` : 'son processus reste'} dans l’onglet « À ranger ».</p>` : c ? '' : '<p class="petit doux">Elle aura ses propres processus de management, de réalisation et de support.</p>'),
      c ? 'Enregistrer' : 'Créer', async v => { const r = await changer(e => M.enregistrerCartographie(e, { nom: v.nom, id })); location.hash = '#carto-' + r.id; avis(`Cartographie « ${r.nom} » ${c ? 'enregistrée' : 'créée'}.`, true); },
      c ? `<button type="button" class="b danger g" data-act="carto-suppr" data-id="${id}">Supprimer</button>` : '');
  }
  function formProcessus(id, prop, fam = '') {
    const p = un(id) || { cartoId: ouverte(), nom: '', famille: fam, pilote: '', finalite: '', entrees: [], activites: [], sorties: [], ressources: [], risques: [], indicateurs: [] };
    const val = k => Array.isArray(p[k]) ? (p[k].length ? p[k] : prop?.[k] || []).join('\n') : p[k] || prop?.[k] || '';
    const inds = (prop?.indicateurs || []).filter(i => !p.indicateurs.some(x => x.nom.toLowerCase() === i.nom.toLowerCase()));
    fenetre(id ? `Modifier ${esc(p.nom)}` : 'Ajouter un processus', (prop ? '<p class="alerte o">Proposition de Claude d’après ta fiche : relis-la avant d’enregistrer. Ce que tu avais déjà rempli n’a pas changé.</p>' : '')
      + champ('nom', 'Nom du processus', p.nom, 'autofocus placeholder="Achats"', false) + choixCarto(M.cartoDe(E(), p)?.id) + familles(val('famille')) + champ('pilote', 'Pilote', val('pilote')) + zone('finalite', 'À quoi il sert', val('finalite'), 2)
      + '<p class="doux petit">Dans les cases suivantes, écris une idée par ligne.</p>' + zone('entrees', 'Entrées : ce qui déclenche ou alimente le processus', val('entrees'), 3) + zone('activites', 'Activités : les grandes étapes', val('activites'), 4) + zone('sorties', 'Sorties : ce qu’il produit', val('sorties'), 3) + zone('ressources', 'Ressources : personnes, équipements, logiciels, savoir-faire', val('ressources'), 3) + zone('risques', 'Risques et opportunités', val('risques'), 3)
      + (inds.length ? `<fieldset><legend>Indicateurs trouvés dans la fiche</legend>${inds.map((i, n) => coche('ind', n, `${esc(i.nom)}${i.cible !== null ? ` <span class="petit doux">${cible(i)}</span>` : ''}`, true)).join('')}</fieldset>` : ''),
      'Enregistrer', async (v, fd) => {
        const { ind, ...c } = v;
        const r = await changer(e => { const x = M.enregistrerProcessus(e, id ? { ...c, id } : c); for (const n of fd.getAll('ind')) M.enregistrerIndicateur(e, x.id, inds[n]); return x; });
        location.hash = '#processus-' + r.id; avis(`Processus « ${r.nom} » enregistré.`, true);
      }, id ? `<button type="button" class="b danger g" data-act="proc-suppr" data-id="${id}">Supprimer</button>` : '');
  }
  async function lire(id) {
    const p = un(id), v = M.versionCourante(doc(p.ficheId));
    fenetre('Remplir avec Claude', `<p>Claude va lire « ${esc(v.fichier.nom)} » et proposer le pilote, les entrées, les activités, les sorties, les risques et les indicateurs. Le texte de la fiche lui est envoyé pour cela.</p><p class="doux">Rien n’est enregistré avant ta relecture.</p>`, 'Lire la fiche', async () => {
      const bouton = o.bouton(), form = bouton.closest('form');
      bouton.textContent = 'Claude lit la fiche…';
      const ctl = o.demande();
      try {
        const texte = await IA.lireFiche(new File([await o.stockage().lireFichier(v.fichier.id, v.fichier.nom)], v.fichier.nom));
        const prop = await IA.demanderProcessus(o.sample(), p.nom, texte, ctl.signal);
        if (ctl.signal.aborted || !form.isConnected) return false;
        o.demandeFinie(); formProcessus(id, prop); return false;
      } catch (e) { if (ctl.signal.aborted) return false; throw new Error(erreurs(e)); }
    });
  }
  // Envoie les fichiers, puis enregistre tout d'un coup ; en cas d'échec, les fichiers envoyés sont retirés.
  async function envoyer(fichiers, fn) {
    for (const x of fichiers) { const r = M.refusFichier(x.name, x.size); if (r) throw new Error(fichiers.length > 1 ? `${x.name} : ${r}` : r); }
    const faits = [];
    try {
      for (const x of fichiers) { o.bouton().textContent = `Envoi ${faits.length + 1} sur ${fichiers.length}…`; faits.push({ id: await o.stockage().ajouterFichier(x, x.name), nom: x.name, taille: x.size }); }
      return await changer(e => fn(e, faits));
    } catch (e) { o.stockage().supprimerFichiers(faits.map(x => x.id)); throw e; }
  }
  const version = (fichier, num) => ({ num, date: auj(), modif: num === 'V1' ? 'Création' : 'Version reprise à l’import', fichier });
  function formImport() {
    fenetre('Importer des fiches processus', `${choixCarto(ouverte())}<label class="c">Fiches, en Word ou en PDF<input type="file" name="fiches" id="fiches" multiple></label><div id="apercu"><p class="doux petit">Choisis-en plusieurs d’un coup. Tu pourras corriger le nom et la famille avant d’enregistrer.</p></div>${optionsFiche()}`, 'Importer', async (v, fd) => {
      const x = fd.getAll('fiches').filter(f => f.name), noms = fd.getAll('pnom'), fam = fd.getAll('pfam'), ver = fd.getAll('pver');
      if (!x.length) throw new Error('Choisis au moins une fiche.');
      if (noms.some(n => !n.trim())) throw new Error('Donne un nom à chaque processus.');
      if (new Set(noms.map(n => n.trim().toLowerCase())).size < noms.length) throw new Error('Deux fiches ont le même nom de processus.');
      const l = noms.map((nom, i) => ({ nom, famille: fam[i], num: ver[i] }));
      M.importerFiches(structuredClone(E()), l.map(y => ({ ...y, version: version(null, y.num) })), v); // contrôle avant d'envoyer
      await envoyer(x, (e, f) => M.importerFiches(e, l.map((y, i) => ({ ...y, version: version(f[i], y.num) })), v));
      location.hash = v.cartoId ? '#carto-' + v.cartoId : '#processus'; avis(`${pl(x.length, 'fiche importée', 'fiches importées')}.`, true);
    });
  }
  document.addEventListener('change', e => {
    if (e.target.id !== 'fiches') return;
    const err = e.target.closest('form')?.querySelector('.erreur');
    if (err) err.textContent = '';
    document.getElementById('apercu').innerHTML = [...e.target.files].map((x, i) => { const n = M.nomDeFiche(x.name); return `<div class="ligne"><p class="petit doux">${esc(x.name)}</p><label class="c">Processus<input name="pnom" id="pn${i}" value="${esc(n)}"></label><label class="c">Famille<select name="pfam" id="pf${i}">${opts([['', 'À classer'], ...Object.entries(M.FAMILLES)], M.familleProbable(n))}</select></label><label class="c">Version<input name="pver" id="pv${i}" value="${esc(M.versionDeFiche(x.name))}"></label></div>`; }).join('');
  });
  function formFiche(id) {
    fenetre(`Ajouter la fiche de ${esc(un(id).nom)}`, `<label class="c">Fiche, en Word ou en PDF<input type="file" name="fiche"></label>${champ('num', 'Version (laisse vide pour la lire dans le nom du fichier)', '', 'placeholder="V1"', false)}${optionsFiche()}`, 'Enregistrer', async (v, fd) => {
      const x = fd.get('fiche');
      if (!x?.name) throw new Error('Choisis la fiche.');
      await envoyer([x], (e, f) => { M.ajouterFiche(e, id, version(f[0], v.num.trim() || M.versionDeFiche(x.name)), v); });
    });
  }
  function formDocs(id) {
    const p = un(id), l = E().documents.filter(d => d.id !== p.ficheId && (d.statut !== 'Obsolète' || p.docs.includes(d.id)));
    if (!l.length) return fenetre('Relier des documents', '<p>Le registre ne contient pas encore d’autre document.</p>', '', null);
    fenetre('Relier des documents', `<div class="choix" style="max-height:50vh">${l.map(d => coche('doc', d.id, esc(d.titre), p.docs.includes(d.id))).join('')}</div>`, 'Enregistrer', async (v, fd) => { await changer(e => { e.processus.find(x => x.id === id).docs = fd.getAll('doc'); }); });
  }
  function formIndicateur(id, ind) {
    const i = un(id).indicateurs.find(x => x.id === ind) || { nom: '', cible: null, sens: 'min', unite: '', frequence: '', mesures: [] };
    fenetre(ind ? "Modifier l'indicateur" : 'Ajouter un indicateur', champ('nom', 'Nom', i.nom, 'autofocus placeholder="Commandes livrées à temps"', false) + liste('sens', 'La cible est', [['min', 'Un minimum à atteindre'], ['max', 'Un maximum à ne pas dépasser']], i.sens) + champ('cible', 'Cible', i.cible === null ? '' : String(i.cible).replace('.', ','), 'inputmode="decimal" placeholder="95"') + champ('unite', 'Unité', i.unite, 'placeholder="%, jours, réclamations"') + champ('frequence', 'Fréquence du relevé', i.frequence, 'placeholder="Chaque mois"')
      + (i.mesures.length ? `<fieldset><legend>Relevés</legend><ul>${[...i.mesures].reverse().map(m => `<li>${fr(m.date)} : ${valeur(i, m.valeur)}</li>`).join('')}</ul></fieldset>` : ''),
      'Enregistrer', async v => { await changer(e => { M.enregistrerIndicateur(e, id, { ...v, id: ind }); }); }, ind ? `<button type="button" class="b danger g" data-act="ind-suppr" data-id="${id}" data-ind="${ind}">Supprimer</button>` : '');
  }
  function formReleve(id, ind) {
    const i = un(id).indicateurs.find(x => x.id === ind);
    fenetre(`Relever : ${esc(i.nom)}`, `<p class="doux">Cible : ${cible(i)}</p>` + champ('valeur', `Valeur${i.unite ? ` (${esc(i.unite)})` : ''}`, '', 'autofocus inputmode="decimal"') + champ('date', 'Date', auj(), 'type="date"'), 'Enregistrer', async v => { await changer(e => M.releverIndicateur(e, id, ind, v)); });
  }
  return {
    page, pageUn,
    actes: {
      'carto-form': b => formCarto(b.id), 'carto-suppr': b => o.supprimer(e => M.supprimerCartographie(e, b.id), 'Cartographie supprimée.'),
      'proc-form': b => formProcessus(b.id, null, b.fam), 'proc-import': formImport, 'proc-fiche': b => formFiche(b.id), 'proc-docs': b => formDocs(b.id), 'proc-lire': b => lire(b.id),
      'proc-suppr': async b => { await o.supprimer(e => M.supprimerProcessus(e, b.id), 'Processus supprimé. Ses documents restent dans le registre.'); location.hash = '#processus'; },
      'ind-form': b => formIndicateur(b.id, b.ind), 'ind-releve': b => formReleve(b.id, b.ind),
      'ind-suppr': b => o.supprimer(e => M.supprimerIndicateur(e, b.id, b.ind), 'Indicateur supprimé.'),
    },
  };
}
