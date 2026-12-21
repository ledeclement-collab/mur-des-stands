import test from 'node:test';
import assert from 'node:assert/strict';
import { lireNorme, lireDocuments, demanderNorme, demanderDocuments } from '../ia.js';

const BRUT = { reconnue: true, code: ' ISO 9001:2015 ', nom: 'Qualité', remarque: '', chapitres: [{ num: '§ 10.2', titre: 'NC', attendu: 'Traiter' }, { num: '4.1', titre: 'Contexte', attendu: 'Analyser' }, { num: '4.1', titre: 'Doublon' }, { titre: 'sans numéro' }], sources: ['https://www.iso.org/a', 'javascript:alert(1)', 3] };
test('norme : nettoyée, triée, liens sûrs', () => {
  const n = lireNorme(BRUT);
  assert.equal(n.code, 'ISO 9001:2015');
  assert.deepEqual(n.chapitres.map(c => c.num), ['4.1', '10.2']);
  assert.deepEqual(n.sources, ['https://www.iso.org/a']);
});
test('norme inconnue ou réponse vide : message clair', () => {
  assert.throws(() => lireNorme({ reconnue: false, remarque: 'Précise le secteur.' }), /Précise le secteur/);
  assert.throws(() => lireNorme(null), /utilisable/);
  assert.throws(() => lireNorme({ reconnue: true, code: 'X', chapitres: [] }), /utilisable/);
});
test('documents : identifiants inventés ignorés, type inconnu corrigé', () => {
  const l = lireDocuments({ documents: [{ titre: 'A', type: 'Truc', chapitres: ['4.1', 7], exige: true, existant: 'faux' }, { titre: 'B', type: 'Manuel', chapitres: '4.1', existant: 'd1' }, { titre: ' ' }] }, [{ id: 'd1', titre: 'Mon B' }]);
  assert.deepEqual(l.map(d => [d.titre, d.type, d.chapitres, d.exige, d.existant]), [['A', 'Autre', ['4.1'], true, null], ['B', 'Manuel', [], false, 'd1']]);
});
test('la recherche web ne reçoit jamais les titres du registre', async () => {
  const vus = [];
  const sample = { limits: async () => ({ webSearch: true }), json: async (p, o) => { vus.push([p, o]); return vus.length === 1 ? BRUT : { documents: [{ titre: 'A', chapitres: [] }] }; } };
  const n = await demanderNorme(sample, { nom: 'ISO 9001' });
  await demanderDocuments(sample, n, [{ id: 'd1', ref: 'R', titre: 'Titre confidentiel' }]);
  assert.equal(vus[0][1].webSearch, true); assert.doesNotMatch(vus[0][0], /confidentiel/);
  assert.equal(vus[1][1].webSearch, undefined); assert.match(vus[1][0], /confidentiel/);
  vus.length = 0;
  await demanderNorme(sample, { nom: 'X', texte: 'texte interne' });
  assert.equal(vus[0][1].webSearch, undefined); assert.match(vus[0][0], /texte interne/);
});
test('conseil par exigence', () => {
  const n = lireNorme({ ...BRUT, chapitres: [{ num: '7.4', titre: 'Com', attendu: 'x', document: 'Plan de communication', contenu: 'Qui', sansDocument: 'Entretiens' }, { num: '7.5', titre: 'Doc' }] });
  assert.deepEqual(n.chapitres[0].conseil, { document: 'Plan de communication', contenu: 'Qui', sansDocument: 'Entretiens' });
  assert.equal(n.chapitres[1].conseil, undefined);
});
