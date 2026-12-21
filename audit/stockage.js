// Seul fichier qui parle au compte Claude : fiches dans `db`, fichiers dans `assets`, exports par `downloads`.
// Une fiche par élément. Les écritures ne sont pas groupées par la plateforme : en cas d'échec, on défait.
export const COLLECTIONS = ['referentiels', 'documents', 'audits', 'actions', 'processus', 'cartographies', 'indicateurs'];
const NATIFS = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const pause = ms => new Promise(r => setTimeout(r, ms));
const ext = nom => nom.split('.').pop().toLowerCase();
export const natif = nom => ext(nom) in NATIFS;

async function essayer(fn) {
  for (let n = 0; ; n++) {
    try { return await fn(); }
    catch (e) { if (n >= 3 || !['unavailable', 'resource_exhausted', 'store_unavailable'].includes(e?.code)) throw e; await pause(200 * 2 ** n + Math.random() * 200); }
  }
}
async function parLots(liste, fn, n = 4) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < liste.length) await fn(liste[i++]); }));
}
const index = (etat, c) => new Map(etat[c].map(x => [x.id, x]));

export async function ouvrir({ surChangement, surAttente, surCoupure }) {
  const [db, assets, downloads] = await Promise.all(['db', 'assets', 'downloads'].map(n => globalThis.claude?.use(n) ?? null));
  if (!db) return null;
  const vues = Object.fromEntries(COLLECTIONS.map(c => [c, new Map()])), confirmees = new Set();
  let enCours = false;
  const assembler = () => ({ format: 'audit-manager', version: 1, sauvegardeLe: null, ...Object.fromEntries(COLLECTIONS.map(c => [c, [...vues[c].values()].sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.id.localeCompare(b.id)).map(x => structuredClone(x))])) });
  const pret = () => confirmees.size === COLLECTIONS.length;
  const minuterie = setTimeout(() => { if (!pret()) surAttente(); }, 10000);
  for (const c of COLLECTIONS) db.collection(c).onSnapshot(s => {
    vues[c] = new Map(s.docs.map(d => [d.id, { ...d.data(), id: d.id }]));
    // Une copie en cache peut être vide ou ancienne : seule une réponse confirmée ouvre l'application.
    if (!s.metadata.fromCache) confirmees.add(c);
    if (pret()) { clearTimeout(minuterie); if (!enCours) surChangement(assembler()); }
  }, () => { clearTimeout(minuterie); surCoupure(); });

  async function ecrire(avant, apres) {
    const ops = [], temps = Date.now();
    for (const c of COLLECTIONS) {
      const a = index(avant, c), b = index(apres, c);
      let n = 0;
      for (const [id, x] of b) {
        x.ordre ??= temps + n++;
        const vieux = a.get(id);
        if (!vieux || JSON.stringify(vieux) !== JSON.stringify(x)) ops.push({ c, id, vieux, neuf: JSON.parse(JSON.stringify(x)) });
      }
      for (const [id, vieux] of a) if (!b.has(id)) ops.push({ c, id, vieux, neuf: null });
    }
    const poser = (o, x) => essayer(() => { const r = db.doc(`${o.c}/${o.id}`); return x ? r.set(x) : r.delete(); })
      .then(() => { if (x) vues[o.c].set(o.id, x); else vues[o.c].delete(o.id); });
    const faites = [];
    enCours = true;
    try {
      const faire = async o => { faites.push(o); await poser(o, o.neuf); };
      await parLots(ops.filter(o => !o.vieux), faire);
      await parLots(ops.filter(o => o.vieux), faire);
    } catch (e) {
      const restes = await Promise.allSettled(faites.map(o => poser(o, o.vieux || null)));
      e.incomplet = restes.some(r => r.status === 'rejected');
      throw e;
    } finally { enCours = false; }
    return assembler();
  }

  // Word, Excel… ne font pas partie des formats du stockage : ils sont rangés en texte (base64), puis décodés à la lecture.
  async function ajouterFichier(blob, nom) {
    if (!assets) throw new Error("L'ajout de fichiers n'est possible que depuis ton compte Claude.");
    const type = NATIFS[ext(nom)];
    let contenu = blob;
    if (!type) {
      const url = await new Promise((ok, ko) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => ko(l.error); l.readAsDataURL(blob); });
      contenu = new Blob([url.slice(url.indexOf(',') + 1)], { type: 'text/plain' });
    }
    try { return (await essayer(() => assets.upload(contenu, { type: type || 'text/plain' }))).id; }
    catch (e) {
      throw new Error({ quota_or_state: "L'espace de stockage est plein.", too_large: 'Ce fichier est trop lourd.', unsupported_type: e.message, rate_limited: "Trop d'envois d'un coup. Réessaie dans un instant." }[e?.code] || `« ${nom} » n'a pas pu être envoyé.`);
    }
  }
  async function lireFichier(id, nom) {
    const r = await fetch('/_blob/' + id);
    if (!r.ok) throw new Error(`Le fichier « ${nom} » est introuvable.`);
    if (natif(nom)) return new Uint8Array(await r.arrayBuffer());
    const b = atob((await r.text()).trim()), o = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
    return o;
  }
  const supprimerFichiers = ids => Promise.allSettled([...ids].map(id => assets?.delete(id)));
  async function telecharger(data, filename) {
    if (!downloads) throw new Error("Le téléchargement n'est pas disponible ici. Ouvre la page depuis ton compte Claude.");
    try { await downloads.save({ filename, data }); return true; }
    catch (e) {
      if (e?.code === 'declined') return false;
      throw new Error(e?.code === 'host_unavailable' ? 'Cette application ne peut pas enregistrer de fichier : ouvre la page dans un navigateur.' : "Le fichier n'a pas pu être téléchargé.");
    }
  }
  return { ecrire, ajouterFichier, lireFichier, supprimerFichiers, telecharger };
}
