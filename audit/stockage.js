// Données et fichiers dans IndexedDB, sur ce poste uniquement.
const attendre = r => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const fini = t => new Promise((ok, ko) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => ko(t.error || new Error('Écriture impossible.')); });
let base;
export async function ouvrirBase() {
  const r = indexedDB.open('audit-manager', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('etat'); r.result.createObjectStore('fichiers'); };
  base = await attendre(r);
}
export const lireEtat = () => attendre(base.transaction('etat').objectStore('etat').get('etat'));
export const lireFichier = id => attendre(base.transaction('fichiers').objectStore('fichiers').get(id));
// L'état et ses nouveaux fichiers partent ensemble : tout est écrit, ou rien.
export function ecrire(etat, fichiers = new Map(), remplacer = false) {
  const t = base.transaction(['etat', 'fichiers'], 'readwrite'), f = t.objectStore('fichiers');
  if (remplacer) f.clear();
  for (const [id, blob] of fichiers) f.put(blob, id);
  t.objectStore('etat').put(etat, 'etat');
  return fini(t);
}
// Retire les fichiers que plus rien n'utilise, d'après l'état lu dans la même transaction.
export async function nettoyer(utiles) {
  const t = base.transaction(['etat', 'fichiers'], 'readwrite'), f = t.objectStore('fichiers');
  const etat = await attendre(t.objectStore('etat').get('etat'));
  if (etat) { const garder = utiles(etat); for (const id of await attendre(f.getAllKeys())) if (!garder.has(id)) f.delete(id); }
  return fini(t);
}
