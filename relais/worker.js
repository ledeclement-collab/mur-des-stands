// Relais du chronométrage WEC pour l'app « Mur des stands » sur iPhone.
// Le fichier officiel n'est lisible que depuis fiawec.com : ce relais le lit et le transmet à l'app.
// Il ne fait rien d'autre : une seule adresse source, lecture seule, réservé à votre app.
const SOURCE = "https://storage.googleapis.com/ecm-prod/live/WEC/data.json";
const ALLOWED = ["https://ledeclement-collab.github.io"];

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : ALLOWED[0],
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Vary": "Origin",
      "Cache-Control": "no-store",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/wec") {
      return new Response("Introuvable", { status: 404, headers: cors });
    }
    const upstream = await fetch(SOURCE + "?t=" + Date.now(), {
      headers: { "Origin": "https://www.fiawec.com", "User-Agent": "MurDesStands/1.0" },
      cf: { cacheTtl: 2 },
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
    });
  },
};
