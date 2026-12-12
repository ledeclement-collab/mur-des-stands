"""Crée la fiche de chaque nouveau pilote annoncé et tient les fiches à jour (pilotes.json, servi avec l'app).
Source : listes d'engagés Hypercar et GTP de la saison sur Wikipédia, puis la page Wikipédia de chaque pilote
(date de naissance, carrière saison par saison, résultats au Mans). Un pilote sans page Wikipédia a quand même
une fiche minimale (nom, nationalité). Lancé toutes les heures par GitHub Actions ; bibliothèque standard seulement."""
import json, re, pathlib, urllib.request, urllib.parse, datetime, time, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "pilotes.json"
STATE = ROOT / "scripts" / "pilotes_etat.json"   # date de dernière relecture de chaque fiche
UA = "MurDesStands/1.0 (endurance app; GitHub Actions)"
REFRESH_PER_RUN = 6        # fiches existantes relues à chaque passage (les plus anciennes d'abord)
REFRESH_AFTER_DAYS = 7


def raw(title):
    url = "https://en.wikipedia.org/w/index.php?title=" + urllib.parse.quote(title.replace(" ", "_")) + "&action=raw"
    for hop in range(3):
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                txt = r.read().decode("utf8")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None, title
            raise
        m = re.match(r"\s*#REDIRECT\s*\[\[([^\]|#]+)", txt, re.I)
        if not m:
            return txt, title
        title = m.group(1).strip()
        url = "https://en.wikipedia.org/w/index.php?title=" + urllib.parse.quote(title.replace(" ", "_")) + "&action=raw"
    return None, title


# ---------- liste des pilotes engagés ----------
def entry_drivers(wikitext, section):
    """Pilotes du tableau des engagés : {nom affiché: (titre Wikipédia ou None, code pays)}."""
    L = wikitext.split("\n")
    i = next((k for k, l in enumerate(L) if re.match(r"^===\s*" + section, l.strip())), None)
    if i is None:
        return {}
    while i < len(L) and not L[i].startswith("{|"):
        i += 1
    out = {}
    for l in L[i + 1:]:
        if l.startswith("|}"):
            break
        for m in re.finditer(r"\{\{flagicon\|([A-Z]{3})[^}]*\}\}\s*(?:\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|([A-ZÀ-Ý][^|{}\[\]<]+?))\s*(?:<|\||$|\{\{)", l):
            code = m.group(1)
            if m.group(2):
                title = m.group(2).strip()
                name = re.sub(r"\s*\(.*\)$", "", (m.group(3) or m.group(2)).strip())
            else:
                title, name = None, m.group(4).strip()
            # une cellule « équipe » a aussi un drapeau : on ne garde que ce qui ressemble à un nom de personne
            if not re.match(r"^[A-ZÀ-Ý][\w'’.\-]*( [\w'’.\-]+){1,3}$", name) or re.search(r"Racing|Team|Motorsport|Corse|Sport|GmbH|WRT|THOR|Penske|Jota|Shank|United|Autosports|Whelen|Express|Ganassi|Magma|Hertz|\bAS\b|Miller|Proton", name):
                continue
            out[name] = (title, code)
    return out


# ---------- lecture d'une page de pilote (même méthode que la première génération) ----------
def depth_split(s, seps):
    out, cur, d, i = [], "", 0, 0
    while i < len(s):
        if s.startswith("[[", i) or s.startswith("{{", i):
            d += 1; cur += s[i:i + 2]; i += 2; continue
        if (s.startswith("]]", i) or s.startswith("}}", i)) and d > 0:
            d -= 1; cur += s[i:i + 2]; i += 2; continue
        hit = next((x for x in seps if d == 0 and s.startswith(x, i)), None)
        if hit:
            out.append(cur); cur = ""; i += len(hit); continue
        cur += s[i]; i += 1
    out.append(cur)
    return out


def clean(x):
    x = re.sub(r"<ref[^>]*/>", "", x); x = re.sub(r"<ref[^>]*>.*?</ref>", "", x, flags=re.S)
    x = re.sub(r"\{\{\s*(?:tooltip|abbr)\s*\|([^|}]*)\|[^}]*\}\}", r"\1", x, flags=re.I)
    x = re.sub(r"\{\{\s*(?:nowrap|small)\s*\|([^}]*)\}\}", r"\1", x, flags=re.I)
    x = re.sub(r"\{\{flagicon[^}]*\}\}", "", x, flags=re.I)
    x = re.sub(r"\{\{[^{}]*\}\}", "", x)
    x = re.sub(r"\[\[[^\]|]*\|([^\]]*)\]\]", r"\1", x); x = re.sub(r"\[\[([^\]]*)\]\]", r"\1", x)
    x = re.sub(r"<br\s*/?>", ", ", x); x = re.sub(r"<[^>]+>", "", x)
    x = x.replace("'''", "").replace("''", "").replace("&nbsp;", " ")
    return re.sub(r"\s+", " ", x).strip(" ,")


def cell(rawc):
    parts = depth_split(rawc, ["|"])
    attrs = ""
    if len(parts) > 1 and re.search(r"(=|nowrap)", parts[0]) and "[[" not in parts[0]:
        attrs = parts[0]; content = "|".join(parts[1:])
    else:
        content = rawc
    m = re.search(r'rowspan\s*=\s*"?(\d+)', attrs); rs = int(m.group(1)) if m else 1
    m = re.search(r'colspan\s*=\s*"?(\d+)', attrs); cs = int(m.group(1)) if m else 1
    return clean(content), rs, cs


def table_after(lines, heading_re):
    i = next((k for k, l in enumerate(lines) if re.match(r"^=+", l.strip()) and re.search(heading_re, l, re.I)), None)
    if i is None:
        return None
    j = i + 1
    while j < len(lines) and not lines[j].strip().startswith("{|"):
        if re.match(r"^=+", lines[j].strip()):
            return None
        j += 1
    rows, cur = [], []
    for l in lines[j + 1:]:
        L = l.strip()
        if L.startswith("|}"):
            break
        if L.startswith("|-"):
            if cur:
                rows.append(cur)
            cur = []; continue
        if L.startswith("|+") or not L or L[0] not in "|!":
            continue
        for p in depth_split(L[1:], ["||", "!!"]):
            cur.append(cell(p))
    if cur:
        rows.append(cur)
    if not rows:
        return None
    head = [c[0].lower() for c in rows[0]]; out = []; pend = {}
    for r in rows[1:]:
        vals = []; k = 0; cells = list(r); ci = 0
        while ci < len(cells) or k in pend:
            if k in pend:
                v, n = pend[k]; vals.append(v)
                if n <= 1:
                    del pend[k]
                else:
                    pend[k] = (v, n - 1)
                k += 1; continue
            v, rs, cs = cells[ci]; ci += 1
            for _ in range(cs):
                vals.append(v)
                if rs > 1:
                    pend[k] = (v, rs - 1)
                k += 1
        out.append(vals)
    return head, out


def col(head, *names):
    for n in names:
        for i, h in enumerate(head):
            if h.startswith(n):
                return i
    return None


def driver_from_page(s):
    L = s.split("\n")
    m = re.search(r"birth[_ ]date\s*=\s*\{\{\s*birth date(?: and age)?\s*\|\s*(?:df=\w+\s*\|)?\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})", s, re.I)
    born = "%s-%02d-%02d" % (m.group(1), int(m.group(2)), int(m.group(3))) if m else None
    car, lm = [], []
    tb = table_after(L, r"(?<!karting )career summary")
    if tb:
        h, rows = tb
        ix = {k: col(h, *v) for k, v in {"y": ["season", "year"], "s": ["series", "championship"], "t": ["team", "entrant"], "r": ["races", "starts"], "w": ["wins"], "p": ["podiums"], "pts": ["points"], "pos": ["position", "pos"]}.items()}
        if ix["y"] is not None and ix["s"] is not None:
            for v in rows:
                g = lambda k: (v[ix[k]] if ix[k] is not None and ix[k] < len(v) else "")
                y = re.sub(r"[^0-9–\-]", "", g("y"))[:9]
                if not y or not g("s"):
                    continue
                car.append([y, g("s")[:70], g("t")[:60], g("r"), g("w"), g("p"), g("pts")[:8], g("pos")[:8]])
    tb = table_after(L, r"24 Hours of Le Mans results")
    if tb:
        h, rows = tb
        ix = {k: col(h, *v) for k, v in {"y": ["year"], "t": ["team"], "c": ["car"], "cl": ["class"], "pos": ["pos"]}.items()}
        cpos = next((i for i, x in enumerate(h) if "class" in x and "pos" in x), None)
        for v in rows:
            g = lambda i: (v[i] if i is not None and i < len(v) else "")
            if not re.match(r"\d{4}", g(ix["y"])):
                continue
            lm.append([g(ix["y"])[:4], g(ix["t"])[:50], g(ix["c"])[:40], g(ix["cl"])[:10], g(ix["pos"])[:6], g(cpos)[:6]])
    return born, car, lm


def main():
    pil = json.loads(OUT.read_text()) if OUT.exists() else {}
    seen = json.loads(STATE.read_text()) if STATE.exists() else {}
    infos = json.loads((ROOT / "infos.json").read_text()) if (ROOT / "infos.json").exists() else {}
    season = int(infos.get("season") or datetime.date.today().year)
    today = datetime.date.today().isoformat()
    names = {}
    for page, sec in [("%d_FIA_World_Endurance_Championship" % season, "Hypercar"), ("%d_IMSA_SportsCar_Championship" % season, "Grand Touring Prototype")]:
        try:
            wt, _ = raw(page)
            if wt:
                names.update(entry_drivers(wt, sec))
        except Exception as e:
            print("liste", page, ":", e, file=sys.stderr)
        time.sleep(1)
    by_title = {k: v for k, v in pil.items()}
    known_names = {re.sub(r"\s+", " ", v.get("n", "")).lower() for v in pil.values()}
    added, refreshed = [], []
    # 1. nouveaux pilotes
    for name, (title, code) in names.items():
        if (title and (title in by_title or any(v.get("t") == title for v in pil.values()))) or name.lower() in known_names:
            continue
        entry = {"n": name, "t": None, "c": code, "b": None, "car": [], "lm": [], "new": today}
        key = name
        if title:
            try:
                s, real = raw(title)
                if s and not re.search(r"\{\{\s*Infobox (racing driver|motorsport|racecar driver|F1 driver|sportsperson|person)", s, re.I) and "birth_date" not in s:
                    continue  # page d'équipe ou autre : pas un pilote
                if s:
                    born, car, lm = driver_from_page(s)
                    entry.update({"t": real, "b": born, "car": car, "lm": lm})
                    key = title
            except Exception as e:
                print("page", title, ":", e, file=sys.stderr)
            time.sleep(1)
        pil[key] = entry
        seen[key] = today
        known_names.add(name.lower())
        added.append(name)
    # 2. quelques fiches existantes relues, pour que la carrière reste à jour
    old = sorted([(seen.get(k, "2000-01-01"), k) for k, v in pil.items() if v.get("t")])
    limit = (datetime.date.today() - datetime.timedelta(days=REFRESH_AFTER_DAYS)).isoformat()
    for u, k in old[:REFRESH_PER_RUN]:
        if u > limit:
            break
        v = pil[k]
        try:
            s, real = raw(v["t"])
            if s:
                born, car, lm = driver_from_page(s)
                if car or lm or born:
                    v.update({"b": born or v.get("b"), "car": car or v.get("car", []), "lm": lm or v.get("lm", [])})
            seen[k] = today
            refreshed.append(v["n"])
        except Exception as e:
            print("relecture", k, ":", e, file=sys.stderr)
        time.sleep(1)
    new = json.dumps(pil, ensure_ascii=False, separators=(",", ":"))
    if not OUT.exists() or OUT.read_text() != new:
        OUT.write_text(new)
    STATE.write_text(json.dumps(seen, ensure_ascii=False, indent=0, sort_keys=True))
    print("pilotes : %d fiches, %d nouvelles (%s), %d relues" % (len(pil), len(added), ", ".join(added) or "-", len(refreshed)))


if __name__ == "__main__":
    main()
