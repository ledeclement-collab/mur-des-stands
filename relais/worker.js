// Relais de l'app « Mur des stands » (Cloudflare Worker).
// 1. /wec : transmet le chronométrage WEC, lisible seulement depuis fiawec.com.
// 2. Notifications : toutes les 2 minutes, il regarde le chronométrage WEC et IMSA, le programme
//    des séances et les infos importantes, puis envoie les alertes aux téléphones abonnés.
// 3. Enregistreur : pendant chaque course et chaque séance de qualifications WEC ou IMSA, il note toutes les 15 s ce qui change pour chaque Hypercar/GTP
//    (stockage SQLite d'un Durable Object « Rec », relié sous le nom REC). L'app télécharge cet historique quand on l'ouvre en pleine course (/live/status, /live/hist).
// Il a besoin d'un espace KV relié sous le nom MDS, du Durable Object REC (classe Rec) et d'un déclencheur « * * * * * ».
const SOURCE = "https://storage.googleapis.com/ecm-prod/live/WEC/data.json";
const IMSA = ["https://dcqsrdkhg933g.cloudfront.net/", "https://scoring.imsa.com/scoring_data/"];
const APP = "https://ledeclement-collab.github.io";
const APP_URL = APP + "/mur-des-stands/";
const ALLOWED = [APP];
const PUSH_HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.apple\.com)$/;
const TYPES = ["seance", "pole", "course", "rouge", "neutra", "favori", "infos"];

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : ALLOWED[0],
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Cache-Control": "no-store",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
    if (request.method === "GET" && url.pathname === "/wec") {
      const upstream = await fetch(SOURCE + "?t=" + Date.now(), {
        headers: { "Origin": "https://www.fiawec.com", "User-Agent": "MurDesStands/1.0" },
        cf: { cacheTtl: 2 },
      });
      return new Response(upstream.body, { status: upstream.status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
    }
    if (url.pathname.startsWith("/push/")) {
      if (!env.MDS) return json({ error: "stockage KV « MDS » non relié au relais" }, 503);
      try {
        if (request.method === "GET" && url.pathname === "/push/key") {
          const k = await vapidKeys(env);
          return json({ key: k.pub });
        }
        if (request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const sub = body.sub || {};
          const ep = String(sub.endpoint || body.endpoint || "");
          let host = "";
          try { host = new URL(ep).hostname; } catch (e) {}
          if (!/^https:\/\//.test(ep) || !PUSH_HOSTS.test(host)) return json({ error: "abonnement invalide" }, 400);
          const subs = await kvGet(env, "subs", []);
          if (url.pathname === "/push/sub") {
            if (!sub.keys || !sub.keys.p256dh || !sub.keys.auth) return json({ error: "abonnement invalide" }, 400);
            const p = body.prefs || {};
            const prefs = {
              types: (Array.isArray(p.types) ? p.types : []).filter(t => TYPES.includes(t)),
              favs: (Array.isArray(p.favs) ? p.favs : []).map(String).filter(x => /^\d{1,3}$/.test(x)).slice(0, 20),
            };
            const rest = subs.filter(s => s.sub.endpoint !== ep);
            if (rest.length >= 50) return json({ error: "trop d'abonnements" }, 429);
            rest.push({ sub: { endpoint: ep, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, prefs, at: Date.now() });
            await env.MDS.put("subs", JSON.stringify(rest));
            return json({ ok: true, prefs });
          }
          if (url.pathname === "/push/unsub") {
            await env.MDS.put("subs", JSON.stringify(subs.filter(s => s.sub.endpoint !== ep)));
            return json({ ok: true });
          }
          if (url.pathname === "/push/test") {
            const s = subs.find(x => x.sub.endpoint === ep);
            if (!s) return json({ error: "abonnement inconnu" }, 404);
            const r = await sendPush(env, s.sub, { title: "Mur des stands", body: "Les notifications marchent. Vous serez prévenu pendant les séances.", url: "#live", tag: "test" });
            return json({ ok: r.ok, status: r.status });
          }
        }
      } catch (e) {
        return json({ error: String(e.message || e) }, 500);
      }
    }
    if (request.method === "GET" && url.pathname.startsWith("/live/")) {
      if (!env.REC) return json({ error: "enregistreur REC non relié au relais" }, 503);
      try {
        const r = await rec(env).fetch("https://rec" + url.pathname + url.search);
        return new Response(r.body, { status: r.status, headers: { ...cors, "Access-Control-Allow-Origin": "*", "Content-Type": "application/json; charset=utf-8" } });
      } catch (e) { return json({ error: String(e.message || e) }, 500); }
    }
    return new Response("Introuvable", { status: 404, headers: cors });
  },
  async scheduled(event, env, ctx) {
    // notifications toutes les 2 minutes, enregistrement des courses chaque minute
    if (env.MDS && new Date(event.scheduledTime).getUTCMinutes() % 2 === 0) ctx.waitUntil(tick(env));
    if (env.REC) ctx.waitUntil(record(env));
  },
};

// ---------------- Surveillance ----------------
async function tick(env, now = Date.now()) {
  const subs = await kvGet(env, "subs", []);
  if (!subs.length) return [];
  const favs = new Set(subs.flatMap(s => s.prefs.favs || []));
  const msgs = [];
  const jobs = [checkWec(env, msgs, favs), checkImsa(env, msgs, favs), checkSchedule(env, msgs, now), checkNews(env, msgs)];
  await Promise.allSettled(jobs);
  if (!msgs.length) return msgs;
  let dead = [];
  for (const s of subs) {
    const mine = msgs.filter(m => (s.prefs.types || []).includes(m.type) && (!m.fav || (s.prefs.favs || []).includes(m.fav)));
    if (!mine.length) continue;
    const out = mine.length > 3 ? [{ title: "Mur des stands", body: mine.map(m => m.body).join(" · ").slice(0, 300), url: mine[0].url, tag: "multi" }] : mine;
    for (const m of out) {
      const r = await sendPush(env, s.sub, m).catch(() => ({ status: 0 }));
      if (r.status === 404 || r.status === 410) { dead.push(s.sub.endpoint); break; }
    }
  }
  if (dead.length) await env.MDS.put("subs", JSON.stringify(subs.filter(s => !dead.includes(s.sub.endpoint))));
  return msgs;
}

const qKind = s => { s = String(s || ""); if (/hyperpole\s*2/i.test(s)) return "hp2"; if (/hyperpole\s*1/i.test(s)) return "hp1"; if (/hyperpole/i.test(s)) return "hp"; if (/qualif/i.test(s)) return "q"; if (/practice|essai|warm|test/i.test(s)) return "fp"; return "race"; };
const KFR = { q: "Qualifs", hp: "Hyperpole", hp1: "Hyperpole 1", hp2: "Hyperpole 2", fp: "Essais", race: "Course" };
const flagKind = f => { const s = String(f || "").toLowerCase(); if (/chk|check|finish|^c$/.test(s)) return "c"; if (/red|^r$/.test(s)) return "r"; if (/fcy|yel|caution|sc|^y$|slow/.test(s)) return "y"; return s ? "g" : ""; };
const fmtLap = ms => { if (!ms) return ""; const s = ms / 1000, m = Math.floor(s / 60); return m + ":" + (s - m * 60).toFixed(3).padStart(6, "0"); };
const secs = t => { if (t == null || t === "") return 0; if (typeof t === "number") return t; let x = 0; for (const p of String(t).split(":")) x = x * 60 + (parseFloat(p) || 0); return x; };

async function readWec() {
  const r = await fetch(SOURCE + "?t=" + Date.now(), { headers: { "Origin": "https://www.fiawec.com", "User-Agent": "MurDesStands/1.0" } });
  if (!r.ok) throw new Error("WEC " + r.status);
  const d = await r.json();
  const p = d.params || {};
  const cars = (d.entries || []).filter(c => /hyper/i.test(String(c.category || ""))).map(c => ({
    n: String(c.number), pos: +c.categoryPosition || +c.ranking || 0, best: +c.bestlapTime || 0, pits: +c.pitstop || 0,
    team: String(c.team || ""), car: String(c.car || ""), laps: +c.lap || 0,
  }));
  return { ser: "WEC", sid: String(p.sessionId || ""), event: String(p.eventName || ""), session: String(p.sessionName || ""),
    flag: String(p.raceState || "") + (p.safetyCar && p.safetyCar !== "N/A" && !/^(green|chk)/i.test(String(p.raceState || "")) ? " " + p.safetyCar : ""),
    elapsed: +p.elapsedTime || 0, cars };
}
async function readImsa() {
  let last;
  for (const b of IMSA) {
    try {
      const get = async n => { const r = await fetch(b + n + "_JSONP.json?callback=cb&t=" + Date.now()); if (!r.ok) throw new Error("IMSA " + r.status); const t = await r.text(); return JSON.parse(t.slice(t.indexOf("(") + 1, t.lastIndexOf(")"))); };
      const rr = await get("RaceResults");
      let si = {};
      try { si = await get("SessionInfo"); } catch (e) {}
      const cars = (rr.B || []).filter(c => /gtp/i.test(c.C || "")).map(c => ({
        n: String(c.N), pos: +c.PIC || +c.A || 0, best: secs(c.BL || c.BT) * 1000, pits: +c.PS || 0, team: String(c.T || c.TN || ""), car: String(c.V || ""), laps: +c.L || 0,
      }));
      return { ser: "IMSA", sid: String(si.E || "") + "|" + String(si.S || ""), event: String(si.E || ""), session: String(si.S || ""), flag: String(si.F || ""), elapsed: secs(si.TE || si.ET), cars };
    } catch (e) { last = e; }
  }
  throw last;
}
const MAKES = ["Toyota", "Ferrari", "BMW", "Cadillac", "Alpine", "Aston Martin", "Peugeot", "Genesis", "Porsche", "Acura", "McLaren", "Ford", "Lamborghini"];
const make = c => MAKES.find(m => (c.car + " " + c.team).toLowerCase().includes(m.toLowerCase())) || "";
const label = c => "#" + c.n + (make(c) ? " " + make(c) : "");

async function checkWec(env, msgs, favs) { return checkFeed(env, msgs, favs, await readWec(), "st:wec"); }
async function checkImsa(env, msgs, favs) { return checkFeed(env, msgs, favs, await readImsa(), "st:imsa"); }

// Compare l'état du chronométrage avec celui d'il y a deux minutes et en tire les alertes
function feedEvents(d, prev, favs) {
  const kind = qKind(d.session), fk = flagKind(d.flag), out = [];
  const order = [...d.cars].filter(c => c.pos > 0).sort((a, b) => a.pos - b.pos);
  const byBest = [...d.cars].filter(c => c.best > 0).sort((a, b) => a.best - b.best);
  const st = { sid: d.sid, kind, fk, leader: order[0] ? order[0].n : "", pits: {}, started: prev && prev.sid === d.sid ? !!prev.started : false, ended: prev && prev.sid === d.sid ? !!prev.ended : false, seen: prev && prev.sid === d.sid ? prev.seen || 0 : 0 };
  for (const c of d.cars) if (favs.has(c.n)) st.pits[c.n] = c.pits;
  st.seen++;
  const fresh = !prev || prev.sid !== d.sid;
  const where = (d.event ? d.event + " · " : "") + d.ser;
  const url = kind === "race" ? "#live" : "#qualifs";
  // départ : annoncé seulement s'il vient d'avoir lieu (moins de 20 min de course, 10 min de séance)
  if (!st.started && fk === "g" && kind !== "fp" && d.elapsed > 0) {
    st.started = true;
    if (d.elapsed < (kind === "race" ? 1200 : 600)) {
      if (kind === "race") out.push({ type: "course", title: "Départ donné · " + d.ser, body: (d.event ? d.event + " : c'est parti" : "C'est parti") + (order[0] ? ", " + label(order[0]) + " en tête" : "") + ".", url, tag: "depart-" + d.ser });
      else if (d.ser === "IMSA") out.push({ type: "seance", title: KFR[kind] + " en cours · " + d.ser, body: (d.event || "") + " : la séance a commencé.", url, tag: "seance-" + d.ser });
    }
  }
  if (fresh) {
    // première lecture d'une séance : rien d'autre à comparer
    if (fk === "c") st.ended = true;
    return { st, out };
  }
  if (fk === "r" && prev.fk !== "r") out.push({ type: "rouge", title: "Drapeau rouge · " + d.ser, body: KFR[kind] + (kind === "q" ? " arrêtées" : " arrêtée") + (d.event ? " (" + d.event + ")" : "") + ".", url, tag: "rouge-" + d.ser });
  if (kind === "race" && fk === "y" && prev.fk !== "y" && prev.fk !== "r") out.push({ type: "neutra", title: "Neutralisation · " + d.ser, body: "Course neutralisée" + (order[0] ? ", " + label(order[0]) + " en tête" : "") + ". Le bon moment pour s'arrêter.", url, tag: "neutra-" + d.ser });
  if (fk === "c" && !st.ended) {
    st.ended = true;
    if (kind === "race" && order[0]) {
      const p = order.slice(0, 3).map(label);
      out.push({ type: "course", title: "Victoire de la " + label(order[0]) + " · " + d.ser, body: (d.event ? d.event + " : " : "") + "podium " + p.join(", ") + ".", url: "#saison", tag: "fin-" + d.ser });
    } else if (kind !== "fp" && byBest[0]) {
      const final = kind === "hp" || kind === "hp2" || d.ser === "IMSA";
      const body = final
        ? "Pole pour la " + label(byBest[0]) + " en " + fmtLap(byBest[0].best) + (byBest[1] ? ", devant la " + label(byBest[1]) : "") + "."
        : KFR[kind] + " terminées. Meilleur temps : " + label(byBest[0]) + " en " + fmtLap(byBest[0].best) + ". " + (kind === "q" ? "Les " + (/le mans/i.test(d.event) ? 15 : 10) + " premières passent en Hyperpole." : "");
      out.push({ type: "pole", title: (final ? "Pole position · " : KFR[kind] + " · ") + d.ser, body: body.trim(), url: "#qualifs", tag: "pole-" + d.ser + "-" + kind });
    }
  }
  if (kind === "race" && fk !== "c") {
    for (const c of d.cars) {
      if (!favs.has(c.n)) continue;
      const before = prev.pits ? prev.pits[c.n] : undefined;
      if (before != null && c.pits > before) out.push({ type: "favori", fav: c.n, title: "★ " + label(c) + " aux stands", body: "Arrêt n°" + c.pits + ", " + (c.pos ? "P" + c.pos : "") + " · " + d.ser + ".", url: "#live", tag: "pit-" + d.ser + "-" + c.n });
    }
    if (st.leader && prev.leader && st.leader !== prev.leader && favs.has(st.leader)) {
      const c = d.cars.find(x => x.n === st.leader);
      out.push({ type: "favori", fav: st.leader, title: "★ " + label(c) + " prend la tête", body: (d.event || d.ser) + " : en tête au tour " + c.laps + ".", url: "#live", tag: "lead-" + d.ser });
    }
  }
  return { st, out };
}
async function checkFeed(env, msgs, favs, d, key) {
  if (!d || !d.sid || d.sid === "|") return;
  const prev = await kvGet(env, key, null);
  const { st, out } = feedEvents(d, prev, favs);
  msgs.push(...out);
  const a = JSON.stringify(st), b = JSON.stringify(prev && { ...prev, seen: st.seen });
  // on n'écrit que si quelque chose a changé (le compteur « seen » seul ne compte pas)
  if (a !== b) await env.MDS.put(key, a);
}

// Rappels 30 minutes avant les qualifs et la course (programme officiel WEC, relu par le site de l'app)
async function checkSchedule(env, msgs, now) {
  const r = await fetch(APP_URL + "qualifs.json", { cf: { cacheTtl: 900 } });
  if (!r.ok) return;
  const d = await r.json();
  const wec = (d.schedule && d.schedule.wec) || {};
  const sent = await kvGet(env, "sent", {});
  let changed = false;
  const fmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  for (const [slug, w] of Object.entries(wec)) {
    for (const [lab, start] of w.sessions || []) {
      if (!/qualif|hyperpole|race|course/i.test(lab)) continue;
      const t = Date.parse(start);
      const dt = t - now;
      const id = slug + "|" + lab;
      if (dt > 0 && dt <= 32 * 60 * 1000 && !sent[id]) {
        sent[id] = t + 86400000; changed = true;
        const fr = lab.replace(/^Qualifying$/i, "Qualifs").replace(/^Race$/i, "Course");
        msgs.push({ type: "seance", title: fr + " dans " + Math.max(1, Math.round(dt / 60000)) + " min · WEC", body: w.name + " : départ à " + fmt.format(new Date(t)).replace(":", " h ") + " (heure de Paris).", url: /race/i.test(lab) ? "#live" : "#qualifs", tag: "rappel-" + id });
      }
    }
  }
  for (const [k, exp] of Object.entries(sent)) if (exp < now) { delete sent[k]; changed = true; }
  if (changed) await env.MDS.put("sent", JSON.stringify(sent));
}

// Infos importantes ajoutées dans l'app (nouveau constructeur, calendrier, titre…)
async function checkNews(env, msgs) {
  const r = await fetch(APP_URL + "infos.json", { cf: { cacheTtl: 900 } });
  if (!r.ok) return;
  const d = await r.json();
  const imp = (d.news || []).filter(n => n.important && n.url);
  const seen = await kvGet(env, "news", null);
  const urls = imp.map(n => n.url);
  if (seen === null) { await env.MDS.put("news", JSON.stringify(urls.slice(-100))); return; }
  const fresh = imp.filter(n => !seen.includes(n.url));
  if (!fresh.length) return;
  for (const n of fresh.slice(0, 2)) msgs.push({ type: "infos", title: "Info " + (n.series || "endurance"), body: n.title, url: "#infos", tag: "info" });
  await env.MDS.put("news", JSON.stringify(seen.concat(fresh.map(n => n.url)).slice(-100)));
}

async function kvGet(env, k, d) {
  const v = await env.MDS.get(k, { type: "json", cacheTtl: 30 }).catch(() => null);
  return v == null ? d : v;
}

// ---------------- Web Push (RFC 8030, 8291, 8292) ----------------
const enc = new TextEncoder();
const b64u = buf => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = s => { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const b = atob(s); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
const cat = (...xs) => { const n = xs.reduce((a, x) => a + x.length, 0); const o = new Uint8Array(n); let p = 0; for (const x of xs) { o.set(x, p); p += x.length; } return o; };

// Les clés du relais sont créées au premier usage et gardées dans le stockage KV
async function vapidKeys(env) {
  let k = await kvGet(env, "vapid", null);
  if (k && k.pub && k.jwk) return k;
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  k = { pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), jwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
  await env.MDS.put("vapid", JSON.stringify(k));
  return k;
}
async function vapidAuth(env, endpoint) {
  const k = await vapidKeys(env);
  const key = await crypto.subtle.importKey("jwk", k.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP_URL })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + body));
  return "vapid t=" + head + "." + body + "." + b64u(sig) + ", k=" + k.pub;
}
async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}
async function encryptPayload(sub, data) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(auth, secret, cat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const plain = cat(enc.encode(JSON.stringify(data)), new Uint8Array([2]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, plain));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}
async function sendPush(env, sub, data) {
  const body = await encryptPayload(sub, data);
  return fetch(sub.endpoint, {
    method: "POST",
    headers: { "Authorization": await vapidAuth(env, sub.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "TTL": "1800", "Urgency": "high" },
    body,
  });
}


// ---------------- Enregistreur de course ----------------
// Même lecture que l'app (mêmes champs), pour que l'app puisse rejouer l'historique tel quel.
const pick = (o, ks) => { for (const k of ks) { if (o && o[k] != null && o[k] !== "") return o[k]; } return null; };
const secsN = t => { if (t == null || t === "") return null; if (typeof t === "number") return t; let tot = 0; for (const p of String(t).replace(/^\+/, "").trim().split(":")) { const v = parseFloat(p); if (isNaN(v)) return null; tot = tot * 60 + v; } return tot; };
const compFromFeed = v => { const x = String(v ?? "").trim(); if (/soft|tendre/i.test(x) || /^S$/i.test(x)) return "S"; if (/medium|médium/i.test(x)) return "M"; if (/hard|dur/i.test(x) || /^H$/i.test(x)) return "H"; if (/wet|rain|pluie|inter/i.test(x) || /^W$/i.test(x)) return "W"; return ""; };
const titleCase = x => String(x || "").toLowerCase().replace(/(^|[\s\-'])\S/g, m => m.toUpperCase());
function wecDriver(c) { const d = (c.drivers || []).find(x => x.driverId === c.driverId); if (d && (d.firstName || d.lastName)) return (d.firstName || "") + " " + titleCase(d.lastName || ""); const m = String(c.driver || "").match(/^([A-ZÀ-Ý' \-]+)\s+(.+)$/); return m ? m[2] + " " + titleCase(m[1]) : String(c.driver || ""); }
async function frameWec() {
  const r = await fetch(SOURCE + "?t=" + Date.now(), { headers: { "Origin": "https://www.fiawec.com", "User-Agent": "MurDesStands/1.0" } });
  if (!r.ok) throw new Error("WEC " + r.status);
  const d = await r.json(), p = d.params || {};
  const rows = (d.entries || []).filter(c => c && /hyper|hy\b/i.test(String(c.category || ""))).map(c => {
    const gl = String(c.classGapLaps ?? ""); const gap = +c.categoryPosition === 1 ? "0" : (gl && gl !== "-" ? gl : (c.classGapTime != null ? String((+c.classGapTime || 0) / 1000) : String(pick(c, ["classGap", "gap"]) ?? "")));
    return { n: String(c.number), cls: c.category, pos: +c.categoryPosition || +c.ranking || 0, laps: +c.lap || 0, gap, last: c.lastlapTime ? c.lastlapTime / 1000 : secsN(c.lastlap), best: c.bestlapTime ? c.bestlapTime / 1000 : secsN(pick(c, ["bestLap", "bestlap"])), pits: c.pitstop != null ? +c.pitstop : null, comp: compFromFeed(pick(c, ["tyreCompound", "compound", "tyre", "tire"])), inPit: /^(in|pit)/i.test(String(c.state || "")), driver: wecDriver(c), model: c.car || "", team: c.team || "" };
  });
  const flag = String(pick(p, ["raceState", "racestate"]) || "") + (p.safetyCar && p.safetyCar !== "N/A" && !/^(green|chk)/i.test(String(p.raceState || "")) ? " " + p.safetyCar : "");
  return { rows, session: [p.eventName, p.sessionName].filter(Boolean).join(" · ") || "Session WEC", sname: String(p.sessionName || ""), flag, remaining: +p.remaining || 0, elapsed: +pick(p, ["elapsedTime", "elapsed"]) || 0, key: String(p.sessionId || "") };
}
async function frameImsa() {
  let last;
  for (const b of IMSA) {
    try {
      const get = async n => { const r = await fetch(b + n + "_JSONP.json?callback=cb&t=" + Date.now()); if (!r.ok) throw new Error("IMSA " + r.status); const t = await r.text(); return JSON.parse(t.slice(t.indexOf("(") + 1, t.lastIndexOf(")"))); };
      const rr = await get("RaceResults"); let si = {}; try { si = await get("SessionInfo"); } catch (e) {}
      const rows = (rr.B || []).filter(c => /gtp/i.test(c.C || "")).map(c => ({ n: String(c.N), cls: c.C, pos: +c.PIC || +c.A || 0, laps: +c.L || 0, gap: c.PIC == 1 ? "0" : String(c.DIC ?? ""), last: secsN(c.LL), best: secsN(pick(c, ["BL", "BT"])), pits: c.PS != null ? +c.PS : null, comp: compFromFeed(pick(c, ["TC", "TY", "Tire", "Compound"])), inPit: !!c.P && c.P !== "0", driver: c.F || "", model: c.V || "", team: pick(c, ["T", "TN"]) || "" }));
      return { rows, session: [si.E, si.S].filter(Boolean).join(" · ") || "Session IMSA", sname: String(si.S || ""), flag: String(si.F || ""), remaining: secsN(si.TR) || 0, elapsed: secsN(pick(si, ["TE", "ET"])) || 0, key: String(si.E || "") + "|" + String(si.S || "") };
    } catch (e) { last = e; }
  }
  throw last;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rec = env => env.REC.get(env.REC.idFromName("main"));
// Chaque minute : 4 relevés à 15 s d'intervalle pour chaque série, seulement pendant une course.
async function record(env) {
  const one = async (ser, read) => {
    for (let k = 0; k < 4; k++) {
      if (k) await sleep(15000);
      let f; try { f = await read(); } catch (e) { return; }
      if (!f || !f.key || f.key === "|" || !f.rows.length) return;
      const kind = qKind(f.sname || f.session); if (kind === "fp") return;   // courses, qualifs et Hyperpole ; pas les essais libres
      f.kind = kind;
      // séance finie : on note encore 20 minutes (derniers passages sur la ligne), puis on laisse dormir l'enregistreur
      if (flagKind(f.flag) === "c" && env.MDS) {
        const fin = await kvGet(env, "fin:" + ser, null);
        if (!fin || fin.key !== f.key) await env.MDS.put("fin:" + ser, JSON.stringify({ key: f.key, t: Date.now() }));
        else if (Date.now() - fin.t > 20 * 60000) return;
      }
      await rec(env).fetch("https://rec/keep?ser=" + ser, { method: "POST", body: JSON.stringify(f) });
    }
  };
  await Promise.allSettled([one("wec", frameWec), one("imsa", frameImsa)]);
}
// Stockage : on ne garde que ce qui change d'un relevé à l'autre (les voitures dont un champ a bougé), et l'état complet dans « last ».
export class Rec {
  constructor(ctx, env) {
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS frames (ser TEXT, key TEXT, t INTEGER, d TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS frames_k ON frames (ser, key, t)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS last (ser TEXT PRIMARY KEY, key TEXT, t INTEGER, d TEXT)");
  }
  async fetch(request) {
    const url = new URL(request.url), J = o => new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json; charset=utf-8" } });
    const ser = url.searchParams.get("ser") === "wec" ? "wec" : "imsa";
    if (url.pathname === "/keep") { this.keep(ser, await request.json()); return J({ ok: true }); }
    if (url.pathname === "/live/status") {
      const out = {};
      for (const r of this.sql.exec("SELECT ser, key, t, d FROM last").toArray()) {
        let d = {}; try { d = JSON.parse(r.d); } catch (e) {}
        const age = Math.round((Date.now() - r.t) / 1000);
        out[r.ser] = { key: r.key, session: d.session, kind: d.kind || "race", flag: d.flag, remaining: d.remaining, age, live: age < 180 && flagKind(d.flag) !== "c" };
      }
      return J(out);
    }
    if (url.pathname === "/live/hist") {
      const since = +url.searchParams.get("since") || 0;
      const last = this.sql.exec("SELECT key FROM last WHERE ser = ?", ser).toArray()[0];
      if (!last) return J({ key: "", frames: [] });
      const fr = this.sql.exec("SELECT t, d FROM frames WHERE ser = ? AND key = ? AND t > ? ORDER BY t", ser, last.key, since).toArray();
      return J({ key: last.key, frames: fr.map(r => [r.t, JSON.parse(r.d)]) });
    }
    return new Response("Introuvable", { status: 404 });
  }
  keep(ser, f) {
    const now = Date.now();
    const prev = this.sql.exec("SELECT key, d FROM last WHERE ser = ?", ser).toArray()[0];
    const meta = { session: f.session, flag: f.flag, remaining: f.remaining, elapsed: f.elapsed, key: f.key, kind: f.kind || "race" };
    const same = prev && prev.key === f.key;
    let old = {};
    if (same) { try { old = Object.fromEntries(JSON.parse(prev.d).rows.map(r => [r.n, JSON.stringify(r)])); } catch (e) {} }
    const changed = f.rows.filter(r => old[r.n] !== JSON.stringify(r));
    if (same && !changed.length && flagKind(f.flag) === "c") return;   // course finie, plus rien ne bouge
    this.sql.exec("INSERT INTO frames (ser, key, t, d) VALUES (?, ?, ?, ?)", ser, f.key, now, JSON.stringify({ m: meta, r: changed, full: same ? 0 : 1 }));
    this.sql.exec("INSERT INTO last (ser, key, t, d) VALUES (?, ?, ?, ?) ON CONFLICT(ser) DO UPDATE SET key = excluded.key, t = excluded.t, d = excluded.d", ser, f.key, now, JSON.stringify({ ...meta, rows: f.rows }));
    if (Math.random() < .01) this.sql.exec("DELETE FROM frames WHERE t < ?", now - 10 * 864e5);
  }
}
