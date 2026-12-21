// Écrans des indicateurs : vue d'ensemble, courbes, saisie groupée des relevés.
import * as M from './metier.js';

export function ecransIndicateurs(o) {
  const { esc, fr, pl, etiq, table, champ, zone, liste, opts, fenetre, changer, avis, auj, f } = o;
  const E = () => o.etat(), proc = id => E().processus.find(p => p.id === id), un = (p, i) => (p ? proc(p)?.indicateurs : E().indicateurs)?.find(x => x.id === i);
  const ouDe = p => p ? `${p.nom}${M.cartoDe(E(), p) ? `, ${M.cartoDe(E(), p).nom}` : ''}` : 'Indépendant';
  const nb = v => String(v).replace('.', ','), valeur = (i, v) => `${nb(v)}${i.unite ? ' ' + esc(i.unite) : ''}`;
  const cible = i => i.cible === null ? 'Sans cible' : `${i.sens === 'max' ? 'Au plus' : 'Au moins'} ${valeur(i, i.cible)}`;
  const etat = i => ({ atteint: etiq('ok', 'Cible atteinte'), rate: etiq('nc-majeure', 'Cible non atteinte'), sans: etiq('', i.mesures.length ? 'Sans cible' : 'Aucun relevé') })[M.etatIndicateur(i)];

  /* Courbe : une seule série, la zone verte est le bon côté de la cible */
  function courbe(i, H = 128) {
    const m = i.mesures;
    if (!m.length) return '<p class="courbe vide">La courbe apparaîtra dès le premier relevé.</p>';
    const L = 340, g = 8, d = 46, h = 16, b = 22, vals = [...m.map(x => x.valeur), ...(i.cible === null ? [] : [i.cible])];
    let bas = Math.min(...vals), haut = Math.max(...vals);
    const marge = (haut - bas || Math.abs(haut) || 1) * 0.18; bas = bas >= 0 && !(i.cible === 0 && i.sens === 'max') ? Math.max(0, bas - marge) : bas - marge; haut += marge;
    const t = x => Date.parse(x.date), t0 = t(m[0]), t1 = t(m.at(-1));
    const X = x => t1 === t0 ? L - d - 5 : g + 5 + (L - d - g - 10) * (t(x) - t0) / (t1 - t0), Y = v => h + (H - h - b) * (haut - v) / (haut - bas), n = v => v.toFixed(1);
    const fin = m.at(-1), yf = Y(fin.valeur), yc = i.cible === null ? null : Y(i.cible);
    const lire = x => `${fr(x.date)} : ${nb(x.valeur)}${i.unite ? ' ' + i.unite : ''}${x.note ? '. ' + x.note : ''}`;
    return `<figure class="courbe"><svg viewBox="0 0 ${L} ${H}" role="img" aria-label="${esc(`${i.nom} : ${pl(m.length, 'relevé')}, le dernier est ${lire(fin)}`)}">
      ${yc === null ? '' : `<rect class="bon" x="${g}" width="${L - d - g}" y="${n(i.sens === 'max' ? yc : h - 8)}" height="${n(Math.max(0, i.sens === 'max' ? H - b - yc : yc - h + 8))}"/>`}
      <line class="axe" x1="${g}" x2="${L - d}" y1="${H - b}" y2="${H - b}"/>
      ${yc === null ? '' : `<line class="cible" x1="${g}" x2="${L - d}" y1="${n(yc)}" y2="${n(yc)}"/><text x="${g + 4}" y="${n(yc < h + 6 ? yc + 13 : yc - 5)}">Cible ${esc(nb(i.cible))}</text>`}
      <polyline points="${m.map(x => `${n(X(x))},${n(Y(x.valeur))}`).join(' ')}"/>
      ${m.map((x, k) => k === m.length - 1 || m.length <= 14 ? `<circle class="${M.horsCible(i, x.valeur) ? 'hors' : ''}" cx="${n(X(x))}" cy="${n(Y(x.valeur))}" r="${k === m.length - 1 ? 5 : 4}"/>` : '').join('')}
      ${m.map(x => `<circle class="zone" data-lire="${esc(lire(x))}" cx="${n(X(x))}" cy="${n(Y(x.valeur))}" r="12"/>`).join('')}
      <text class="fin" x="${n(X(fin) + 9)}" y="${n(yf + 4)}">${esc(nb(fin.valeur))}</text>
      ${m.length > 1 ? `<text x="${g}" y="${H - 6}">${fr(m[0].date)}</text>` : ''}<text x="${L - d}" y="${H - 6}" text-anchor="end">${fr(fin.date)}</text>
    </svg><figcaption class="petit doux" data-defaut="${esc(m.length > 1 ? 'Choisis un point pour lire le relevé.' : '')}">${m.length > 1 ? 'Choisis un point pour lire le relevé.' : ''}</figcaption></figure>`;
  }
  const montrer = e => { const c = e.target.closest?.('[data-lire]'), fig = e.target.closest?.('.courbe'); for (const x of document.querySelectorAll('.courbe figcaption')) { const t = c && x.parentElement === fig ? c.dataset.lire : x.dataset.defaut; if (x.textContent !== t) x.textContent = t; } };
  document.addEventListener('pointerover', montrer); document.addEventListener('pointerdown', montrer);

  const actionsDe = i => E().actions.filter(a => a.indId === i.id && ['afaire', 'encours'].includes(a.statut));
  function rappel(i) {
    const p = M.prochainReleve(i);
    if (M.aRelever(i, auj())) return etiq('bientot', p && p < auj() ? `À relever depuis le ${fr(p)}` : 'À relever');
    return p ? `<span class="petit doux">Prochain relevé le ${fr(p)}</span>` : '';
  }
  function fiche(p, i, ou = false) {
    const m = i.mesures.at(-1), t = M.tendance(i), ids = `data-id="${p?.id || ''}" data-ind="${i.id}"`, a = actionsDe(i)[0], rate = M.etatIndicateur(i) === 'rate';
    return `<section class="carte fiche ind"><div><h3><button class="t fort" id="iv-${i.id}" data-act="ind-voir" ${ids}>${esc(i.nom)}</button></h3>${ou && p ? `<p class="petit">Processus <a href="#processus-${p.id}">${esc(p.nom)}</a></p>` : ''}</div>
      <div class="valeur"><b>${m ? valeur(i, m.valeur) : 'À relever'}</b>${etat(i)}<span class="petit doux">${cible(i)}${t ? `. ${{ mieux: 'En progrès', moins: 'En recul', stable: 'Stable' }[t]} depuis le relevé précédent` : ''}</span></div>
      ${courbe(i)}${rappel(i)}
      <div class="filtres"><button class="b" id="ir-${i.id}" data-act="ind-releve" ${ids} aria-label="Relever ${esc(i.nom)}">Relever</button>${a ? `<button class="b" data-act="action" data-id="${a.id}">Suivre l’action en cours</button>` : rate ? `<button class="b" data-act="ind-action" ${ids}>Créer une action</button>` : ''}</div></section>`;
  }
  const grille = l => `<div class="audits">${l.join('')}</div>`;
  const sansIndicateur = l => l.length ? `<section class="carte manque"><div class="titre"><h2>${pl(l.length, 'processus', 'processus')} sans indicateur</h2></div><p class="petit">Chaque processus doit en avoir au moins un.</p><ul>${l.map(p => `<li><a href="#processus-${p.id}">${esc(p.nom)}</a> <span class="petit doux">${esc(M.cartoDe(E(), p)?.nom || 'À ranger')}</span><button class="b" data-act="ind-form" data-id="${p.id}" aria-label="Ajouter un indicateur à ${esc(p.nom)}">Ajouter un indicateur</button></li>`).join('')}</ul></section>` : '';
  const TRI = { rate: 0, sans: 1, atteint: 2 };
  const FILTRES = { '': ['Tous', () => true], rate: ['Cible non atteinte', i => M.etatIndicateur(i) === 'rate'], relever: ['À relever', i => M.aRelever(i, auj())], atteint: ['Cible atteinte', i => M.etatIndicateur(i) === 'atteint'] };
  function page() {
    if (!E().processus.length && !E().indicateurs.length) return '<div class="tete"><div><h1>Indicateurs</h1><p class="doux">Ceux de tes processus et les tiens, au même endroit.</p></div></div><ol class="etapes carte"><li><b>Ceux de tes processus arrivent ici tout seuls</b><span>Chaque processus a au moins un indicateur. Commence par créer tes processus.</span></li><li><b>Ajoute aussi les tiens</b><span>Un indicateur indépendant n’est rattaché à aucun processus : accidents du travail, chiffre d’affaires, avancement de ta thèse…</span></li><li><b>Note tes relevés</b><span>L’application trace la courbe, la compare à la cible et te rappelle le prochain relevé.</span></li></ol><div class="filtres"><button class="b p" data-act="ind-form">Ajouter un indicateur indépendant</button><a class="b" href="#processus">Aller aux processus</a></div>';
    const cartos = [...(E().indicateurs.length ? [['libres', 'Indicateurs indépendants']] : []), ...E().cartographies.map(c => [c.id, c.nom]), ...(M.processusDe(E(), null).length ? [['aranger', 'À ranger']] : [])], choisi = cartos.some(([k]) => k === f.icarto) ? f.icarto : '';
    const cartoId = p => p ? M.cartoDe(E(), p)?.id || 'aranger' : 'libres', procs = E().processus.filter(p => !choisi || cartoId(p) === choisi);
    const tous = M.tousIndicateurs(E()).filter(x => !choisi || cartoId(x.p) === choisi), vus = tous.filter(x => FILTRES[f.ind][1](x.i));
    const groupes = cartos.map(([k, nom]) => [nom, vus.filter(x => cartoId(x.p) === k).sort((a, b) => TRI[M.etatIndicateur(a.i)] - TRI[M.etatIndicateur(b.i)])]).filter(([, l]) => l.length);
    return `<div class="tete"><div><h1>Indicateurs</h1><p class="doux">${pl(tous.filter(x => x.p).length, 'indicateur')} de processus, ${pl(tous.filter(x => !x.p).length, 'indépendant')}. Le vert montre le bon côté de la cible.</p></div><button class="b" data-act="ind-form">Ajouter un indicateur</button>${tous.length ? '<button class="b p" data-act="ind-saisie">Saisir mes relevés</button>' : ''}</div>
      ${sansIndicateur(procs.filter(p => !p.indicateurs.length))}
      ${tous.length ? `<div class="outils ras"><div class="puces" role="group" aria-label="Afficher">${Object.entries(FILTRES).map(([k, [t, fn]]) => `<button class="puce" id="fi-${k}" data-act="ind-filtre" data-v="${k}" aria-pressed="${f.ind === k}">${t} <span>${tous.filter(x => fn(x.i)).length}</span></button>`).join('')}</div>${cartos.length > 1 ? `<select id="fic" data-f="icarto" aria-label="Origine">${opts([['', 'Tout afficher'], ...cartos], choisi)}</select>` : ''}</div>` : ''}
      ${groupes.map(([nom, l]) => `<h2>${esc(nom)}</h2>${grille(l.map(x => fiche(x.p, x.i, true)))}`).join('') || (tous.length ? '<section class="carte"><p class="vide">Aucun indicateur dans ce filtre.</p></section>' : '')}`;
  }
  const blocProcessus = p => `<section><div class="tete"><div><h2>Indicateurs</h2></div><button class="b" data-act="ind-form" data-id="${p.id}">Ajouter un indicateur</button></div>${p.indicateurs.length ? grille(p.indicateurs.map(i => fiche(p, i))) : '<p class="alerte">Ce processus n’a pas d’indicateur. Il en faut au moins un pour savoir s’il donne le résultat attendu.</p>'}</section>`;

  /* Fenêtres */
  const frequences = v => liste('frequence', 'Fréquence du relevé', Object.entries(M.FREQUENCES), M.frequenceDe(v));
  const champsIndicateur = (i, pre = '') => liste(pre + 'sens', 'La cible est', [['min', 'Un minimum à atteindre'], ['max', 'Un maximum à ne pas dépasser']], i.sens) + champ(pre + 'cible', 'Cible', i.cible === null ? '' : nb(i.cible), 'inputmode="decimal" placeholder="95"') + champ(pre + 'unite', 'Unité', i.unite, 'placeholder="%, jours, réclamations"');
  const NEUF = { nom: '', cible: null, sens: 'min', unite: '', frequence: 'mois', mesures: [] };
  function form(id, ind) {
    id ||= '';
    const i = (ind && un(id, ind)) || NEUF, choix = [['', 'Aucun : indicateur indépendant'], ...E().processus.map(p => [p.id, ouDe(p)])];
    fenetre(ind ? "Modifier l'indicateur" : 'Ajouter un indicateur', champ('nom', 'Nom', i.nom, 'autofocus placeholder="Commandes livrées à temps"', false) + `<label class="c">Processus<select name="proc">${opts(choix, id)}</select></label>` + champsIndicateur(i) + frequences(i.frequence),
      'Enregistrer', async ({ proc: p, ...v }) => { await changer(e => { M.enregistrerIndicateur(e, p, { ...v, id: ind }, ind ? id : p); }); avis(`Indicateur « ${v.nom.trim()} » enregistré.`, true); }, ind ? `<button type="button" class="b danger g" data-act="ind-suppr" data-id="${id}" data-ind="${ind}">Supprimer</button>` : '');
  }
  function releve(id, ind) {
    const i = un(id, ind);
    fenetre(`Relever : ${esc(i.nom)}`, `<p class="doux">Cible : ${cible(i)}</p>` + champ('valeur', `Valeur${i.unite ? ` (${esc(i.unite)})` : ''}`, '', 'autofocus inputmode="decimal"') + champ('date', 'Date', auj(), 'type="date"') + zone('note', 'Commentaire, par exemple la cause d’un écart (facultatif)'), 'Enregistrer', async v => {
      const r = await changer(e => { M.releverIndicateur(e, id, ind, v); return M.etatIndicateur(M.tousIndicateurs(e).find(x => x.i.id === ind).i); });
      avis(r === 'rate' ? 'Relevé enregistré : la cible n’est pas atteinte. Tu peux créer une action.' : 'Relevé enregistré.', true);
    });
  }
  function saisie() {
    const l = M.tousIndicateurs(E()), dus = l.filter(x => M.aRelever(x.i, auj())), autres = l.filter(x => !dus.includes(x));
    const ligne = ({ p, i }) => { const m = i.mesures.at(-1); return `<label class="releve"><span><b>${esc(i.nom)}</b><span class="petit doux">${esc(ouDe(p))}. ${cible(i)}${m ? `. Dernier : ${valeur(i, m.valeur)}` : ''}</span></span><input name="v-${i.id}" inputmode="decimal" placeholder="${esc(i.unite || 'Valeur')}"></label>`; };
    fenetre('Saisir mes relevés', champ('date', 'Date des relevés', auj(), 'type="date"') + `<p class="petit doux">Laisse vide ce que tu n’as pas mesuré.</p>${dus.length ? `<fieldset><legend>À relever</legend>${dus.map(ligne).join('')}</fieldset>` : '<p>Tous tes relevés sont à jour.</p>'}${autres.length ? `<details${dus.length ? '' : ' open'}><summary>Les autres indicateurs (${autres.length})</summary>${autres.map(ligne).join('')}</details>` : ''}`, 'Enregistrer', async v => {
      const saisis = l.filter(x => v['v-' + x.i.id]?.trim());
      if (!saisis.length) throw new Error('Saisis au moins une valeur.');
      for (const x of saisis) if (M.nombre(v['v-' + x.i.id]) === null) throw new Error(`« ${x.i.nom} » : donne une valeur en chiffres.`);
      await changer(e => { for (const x of saisis) M.releverIndicateur(e, x.p?.id, x.i.id, { date: v.date, valeur: v['v-' + x.i.id] }); });
      const n = saisis.filter(x => M.etatIndicateur(un(x.p?.id, x.i.id)) === 'rate').length;
      avis(`${pl(saisis.length, 'relevé enregistré', 'relevés enregistrés')}${n ? `, dont ${n} hors cible` : ''}.`, true);
    });
  }
  function voir(id, ind) {
    const i = un(id, ind);
    fenetre(esc(i.nom), `<div class="valeur"><b>${i.mesures.length ? valeur(i, i.mesures.at(-1).valeur) : ''}</b>${etat(i)}<span class="petit doux">${cible(i)}. ${M.FREQUENCES[M.frequenceDe(i.frequence)]}.</span></div>${courbe(i, 190)}${table(['Date', 'Valeur', 'Commentaire', ''], [...i.mesures].reverse().map(m => `<tr><td class="nb">${fr(m.date)}</td><td class="nb">${valeur(i, m.valeur)}${M.horsCible(i, m.valeur) ? ` ${etiq('nc-majeure', 'Hors cible')}` : ''}</td><td>${esc(m.note)}</td><td class="nb actes"><button type="button" class="t petit" data-act="mes-suppr" data-id="${id}" data-ind="${ind}" data-date="${m.date}" aria-label="Supprimer le relevé du ${fr(m.date)}">Supprimer</button></td></tr>`), 'Aucun relevé.')}<p class="petit doux">Pour corriger un relevé, saisis-le à nouveau à la même date.</p>`, '', null,
      `<button type="button" class="b g" data-act="ind-form" data-id="${id}" data-ind="${ind}">Modifier l’indicateur</button>`);
  }
  return {
    page, blocProcessus, cible, champsIndicateur, NEUF,
    actes: {
      'ind-form': b => form(b.id, b.ind), 'ind-releve': b => releve(b.id, b.ind), 'ind-saisie': saisie, 'ind-voir': b => voir(b.id, b.ind),
      'ind-filtre': b => { f.ind = b.v; o.afficher(); },
      'ind-suppr': b => o.supprimer(e => M.supprimerIndicateur(e, b.id, b.ind), 'Indicateur supprimé.'),
      'mes-suppr': async b => { await changer(e => M.supprimerReleve(e, b.id, b.ind, b.date)); voir(b.id, b.ind); avis('Relevé supprimé.', true); },
      'ind-action': b => { const p = proc(b.id), i = un(b.id, b.ind), m = i.mesures.at(-1); o.formAction(null, { type: 'sensible', statut: 'afaire', indId: i.id, auditNom: p ? `Indicateur du processus ${p.nom}` : 'Indicateur indépendant', responsable: p?.pilote, cause: m.note || '', description: `${i.nom} : ${nb(m.valeur)} ${i.unite} le ${fr(m.date)}, cible ${i.sens === 'max' ? 'au plus' : 'au moins'} ${nb(i.cible)} ${i.unite}`.replace(/ +(,|$)/g, '$1').replace(/ {2,}/g, ' ') }); },
    },
  };
}
