// Test hors ligne de l'enregistreur : on simule une course (rejeu Long Beach 2026) relevée toutes les 15 s
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
const { Rec } = await import('/home/user/endurance/relais/worker.js');
const db = new DatabaseSync(':memory:');
const sql = { exec: (q, ...b) => { const st = db.prepare(q); if (/^\s*(SELECT)/i.test(q)) { const rows = st.all(...b); return { toArray: () => rows }; } st.run(...b); return { toArray: () => [] }; } };
const R = new Rec({ storage: { sql } }, {});
const D = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const c of D.cars) c.end = c.laps.map(l => l[0]);
const cnt = (a, t) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m + 1; else hi = m; } return lo; };
function frame(t) { // même logique que rpRead de l'app
  const st = D.cars.map(c => { const k = cnt(c.end, t), L = c.laps, dl = L[Math.min(k, L.length - 1)]; return { c, k, cross: k ? c.end[k - 1] : 0, last: k ? L[k - 1][1] : null, pits: c.pits.filter(p => p[0] <= t).length, inPit: c.pits.some(p => p[0] <= t && t < p[1]), driver: c.drv[dl[2]] || '' }; });
  st.sort((a, b) => b.k - a.k || a.cross - b.cross); const lead = st[0], lp = lead.last || 100;
  const rows = st.map((s, i) => { let gap = '0'; if (i && s.k) { const g = s.cross - lead.c.end[s.k - 1]; const down = Math.floor(g / lp); gap = lead.k - s.k >= 1 && down >= 1 ? down + ' L' : g.toFixed(3); } else if (i) gap = ''; return { n: s.c.n, cls: 'GTP', pos: i + 1, laps: s.k, gap, last: s.last, best: null, pits: s.pits, comp: '', inPit: s.inPit, driver: s.driver, model: s.c.veh, team: s.c.team }; });
  const fz = D.fcy.find(f => f[0] <= t && t < f[1]);
  return { rows, session: (D.title || D.name) + ' · Race', sname: 'Race', flag: t >= D.dur ? 'Checkered' : fz ? 'FCY' : 'Green', remaining: Math.max(0, D.dur - t), elapsed: Math.min(t, D.dur), key: 'test|Race' };
}
const T0 = Date.UTC(2027, 0, 30, 18, 40);
const realNow = Date.now; const upto = +process.argv[3] || D.dur;
let n = 0;
for (let t = 15; t <= upto; t += 15) { Date.now = () => T0 + t * 1000; R.keep('imsa', frame(t)); n++; }
Date.now = () => T0 + upto * 1000 + 20000;
const st = await (await R.fetch(new Request('https://rec/live/status'))).json();
const h = await (await R.fetch(new Request('https://rec/live/hist?ser=imsa'))).json();
Date.now = realNow;
const size = JSON.stringify(h).length;
console.error('relevés', n, '| enregistrés', h.frames.length, '| taille', Math.round(size / 1024), 'Ko | statut', JSON.stringify(st));
// contrôle : la reconstruction à la fin = dernier relevé complet
const rows = {}; for (const [t, f] of h.frames) { if (f.full) for (const k in rows) delete rows[k]; for (const r of f.r) rows[r.n] = r; }
const last = frame(upto).rows; const ok = last.every(r => JSON.stringify(rows[r.n]) === JSON.stringify(r));
console.error('reconstruction identique au dernier relevé :', ok);
fs.writeFileSync(process.argv[4], JSON.stringify({ status: st, hist: h, T0, upto }));
