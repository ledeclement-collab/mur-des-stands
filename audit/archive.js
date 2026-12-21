// Zip sans compression (sauvegardes) et classeur Excel, sans dépendance.
const enc = new TextEncoder(), dec = new TextDecoder();
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(o) { let c = ~0; for (let i = 0; i < o.length; i++) c = TABLE[(c ^ o[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }

export function creerZip(entrees) {
  const morceaux = [], central = [];
  let pos = 0;
  const pousser = o => { morceaux.push(o); pos += o.length; };
  for (const { nom, octets } of entrees) {
    const n = enc.encode(nom), debut = pos;
    // Champs communs aux deux en-têtes : version 2.0, noms en UTF-8, sans compression, 1er janvier 1980
    const commun = new DataView(new ArrayBuffer(26));
    commun.setUint16(0, 20, true); commun.setUint16(2, 0x800, true); commun.setUint16(8, 33, true);
    commun.setUint32(10, crc32(octets), true); commun.setUint32(14, octets.length, true); commun.setUint32(18, octets.length, true);
    commun.setUint16(22, n.length, true);
    const c = new Uint8Array(commun.buffer);
    pousser(Uint8Array.of(0x50, 0x4B, 3, 4)); pousser(c); pousser(n); pousser(octets);
    const fin = new DataView(new ArrayBuffer(14));
    fin.setUint32(10, debut, true);
    central.push(Uint8Array.of(0x50, 0x4B, 1, 2, 20, 0), c, new Uint8Array(fin.buffer), n);
  }
  const debutCentral = pos;
  central.forEach(pousser);
  const f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054B50, true); f.setUint16(8, entrees.length, true); f.setUint16(10, entrees.length, true);
  f.setUint32(12, pos - debutCentral, true); f.setUint32(16, debutCentral, true);
  pousser(new Uint8Array(f.buffer));
  const res = new Uint8Array(pos);
  let i = 0;
  for (const m of morceaux) { res.set(m, i); i += m.length; }
  return res;
}

export function lireZip(o) {
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  let fin = o.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054B50) fin--;
  if (fin < 0) throw new Error("Ce fichier n'est pas une sauvegarde valide.");
  const res = new Map();
  try {
    let p = v.getUint32(fin + 16, true);
    for (let k = v.getUint16(fin + 10, true); k > 0; k--) {
      if (v.getUint32(p, true) !== 0x02014B50 || v.getUint16(p + 10, true) !== 0) throw 0;
      const crc = v.getUint32(p + 16, true), taille = v.getUint32(p + 24, true), ln = v.getUint16(p + 28, true), debut = v.getUint32(p + 42, true);
      const nom = dec.decode(o.subarray(p + 46, p + 46 + ln));
      const d = debut + 30 + v.getUint16(debut + 26, true) + v.getUint16(debut + 28, true);
      const octets = o.slice(d, d + taille);
      if (octets.length !== taille || crc32(octets) !== crc) throw 0;
      res.set(nom, octets);
      p += 46 + ln + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } catch { throw new Error('Cette sauvegarde est abîmée ou a été recompressée.'); }
  return res;
}

/** Texte d'un fichier Word (.docx), sans les parties supprimées ni les codes de champ. */
export async function lireDocx(o) {
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength), illisible = () => new Error("Ce fichier Word n'a pas pu être lu.");
  let fin = o.length - 22, octets = null;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054B50) fin--;
  if (fin < 0) throw illisible();
  try {
    let p = v.getUint32(fin + 16, true);
    for (let k = v.getUint16(fin + 10, true); k > 0; k--) {
      const ln = v.getUint16(p + 28, true), debut = v.getUint32(p + 42, true);
      if (dec.decode(o.subarray(p + 46, p + 46 + ln)) === 'word/document.xml') {
        const d = debut + 30 + v.getUint16(debut + 26, true) + v.getUint16(debut + 28, true), brut = o.slice(d, d + v.getUint32(p + 20, true));
        octets = v.getUint16(p + 10, true) ? new Uint8Array(await new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : brut;
        break;
      }
      p += 46 + ln + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } catch { throw illisible(); }
  if (!octets) throw illisible();
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return dec.decode(octets).replace(/<mc:Fallback[\s\S]*?<\/mc:Fallback>|<w:(delText|instrText)\b[^>]*>[\s\S]*?<\/w:\1>/g, '').replace(/<w:(tab|br)\b[^>]*\/>/g, ' ').replace(/<\/w:tc>/g, ' | ').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m).replace(/[ \t]+/g, ' ').replace(/\n[\s|]*\n/g, '\n').trim();
}

const x = t => String(t ?? '').replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = i => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006/';
const FONDS = { retard: 'FFF8D0CE', bientot: 'FFFCE5C0', ok: 'FFD3EBDD' };
const NOMS = ['', ...Object.keys(FONDS)];

// feuilles : [{ nom, colonnes: [{ titre, largeur }], lignes: [[valeur | { texte | date, style }]] }]
export function creerXlsx(feuilles) {
  const cellule = (c, l, i) => {
    const o = c !== null && typeof c === 'object' ? c : { texte: c };
    const r = `r="${col(i)}${l}"`, k = Math.max(0, NOMS.indexOf(o.style || ''));
    if (o.date) return `<c ${r} s="${2 + k * 2 + 1}"><v>${Date.parse(o.date + 'T00:00:00Z') / 864e5 + 25569}</v></c>`;
    if (typeof o.texte === 'number') return `<c ${r} s="${2 + k * 2}"><v>${o.texte}</v></c>`;
    return `<c ${r} s="${2 + k * 2}" t="inlineStr"><is><t xml:space="preserve">${x(String(o.texte ?? '').slice(0, 32000))}</t></is></c>`;
  };
  const feuille = f => {
    const der = `${col(f.colonnes.length - 1)}${f.lignes.length + 1}`;
    return `${XML}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${f.colonnes.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largeur}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${f.colonnes.map((c, i) => `<c r="${col(i)}1" s="1" t="inlineStr"><is><t>${x(c.titre)}</t></is></c>`).join('')}</row>${f.lignes.map((l, n) => `<row r="${n + 2}">${l.map((c, i) => cellule(c, n + 2, i)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${der}"/></worksheet>`;
  };
  const align = '<alignment vertical="top" wrapText="1"/>';
  const styles = `${XML}<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['FF1F3A5F', ...Object.values(FONDS)].map(c => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/></patternFill></fill>`).join('')}</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${2 + NOMS.length * 2}"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1">${align}</xf>${NOMS.map((_, k) => [0, 164].map(n => `<xf xfId="0" numFmtId="${n}" fillId="${k ? k + 2 : 0}" applyNumberFormat="1" applyFill="1" applyAlignment="1">${align}</xf>`).join('')).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const noms = feuilles.map(f => f.nom.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31));
  const e = (nom, t) => ({ nom, octets: enc.encode(t) });
  return creerZip([
    e('[Content_Types].xml', `${XML}<Types xmlns="${PKG}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    e('_rels/.rels', `${XML}<Relationships xmlns="${PKG}relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    e('xl/workbook.xml', `${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${noms.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`),
    e('xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PKG}relationships">${feuilles.map((_, i) => `<Relationship Id="r${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/></Relationships>`),
    e('xl/styles.xml', styles),
    ...feuilles.map((f, i) => e(`xl/worksheets/sheet${i + 1}.xml`, feuille(f))),
  ]);
}
