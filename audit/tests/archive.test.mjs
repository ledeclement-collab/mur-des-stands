import test from 'node:test';
import assert from 'node:assert/strict';
import { creerZip, lireZip, creerXlsx } from '../archive.js';
const enc = new TextEncoder(), dec = new TextDecoder();

test('zip : aller-retour avec accents', async () => {
  const z = creerZip([{ nom: 'été/a.txt', octets: enc.encode('héhé') }, { nom: 'vide', octets: new Uint8Array() }]);
  const l = lireZip(z);
  assert.equal(dec.decode(l.get('été/a.txt')), 'héhé');
  assert.equal(l.get('vide').length, 0);
});
test('zip abîmé, tronqué ou étranger : refusé', () => {
  const z = creerZip([{ nom: 'a', octets: enc.encode('bonjour') }]);
  const k = z.slice(); k[33] ^= 1;
  assert.throws(() => lireZip(k), /abîm/);
  assert.throws(() => lireZip(z.slice(0, -10)), /abîm|valide/);
  assert.throws(() => lireZip(enc.encode('pas un zip')), /valide/);
});
test('xlsx : texte protégé, dates réelles', () => {
  const x = lireZip(creerXlsx([{ nom: 'Plan d\'action / 1', colonnes: [{ titre: 'A', largeur: 10 }, { titre: 'D', largeur: 12 }], lignes: [['<b> & \u0001', { date: '2026-12-21', style: 'retard' }]] }]));
  const f = dec.decode(x.get('xl/worksheets/sheet1.xml'));
  assert.match(f, /&lt;b&gt; &amp; </);
  assert.match(f, /<v>46377<\/v>/);
  assert.match(dec.decode(x.get('xl/workbook.xml')), /name="Plan d'action {3}1"/);
});
