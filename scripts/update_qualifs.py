"""Relit les résultats officiels des qualifications et écrit qualifs.json (servi avec l'app).
WEC Hypercar : pages de résultats de fiawec.com (Qualifying, Hyperpole, Hyperpole 1 et 2 au Mans).
IMSA GTP : résultats officiels du chronométrage IMSA (imsa.results.alkamelcloud.com).
Lancé toutes les heures par GitHub Actions. Aucune dépendance hors bibliothèque standard."""
import json, re, html, pathlib, urllib.request, urllib.parse, datetime, time, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "qualifs.json"
UA = "MurDesStands/1.0 (endurance app; GitHub Actions)"


def get(url, tries=3):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(3)


def txt(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


# ---------------- WEC ----------------
WEC = "https://www.fiawec.com/en/page/resultats-1"


def wec_options(page, model):
    i = page.find('data-model="' + model + '"')
    if i < 0:
        return []
    seg = page[i:page.find("</select>", i)]
    return [(v, txt(t), "selected" in a) for a, v, t in re.findall(r'<option([^>]*)value="(\d+)"[^>]*>(.*?)</option>', seg, re.S)]


def wec_table(page):
    i = page.find("<tbody")
    if i < 0:
        return []
    body = page[i:page.find("</tbody>", i)]
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", body, re.S):
        c = [txt(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
        if len(c) < 6:
            continue
        num = c[2].lstrip("#")
        t = c[4] if re.match(r"^\d+:\d\d\.\d{3}$", c[4]) else ""
        rows.append([num, t, int(c[5]) if c[5].isdigit() else 0, c[3].title(), c[9] if len(c) > 9 else ""])
    return rows


def wec_season(old_by_season):
    page = get(WEC).decode("utf8", "replace")
    seasons = wec_options(page, "seasonId")
    season = next((t for v, t, s in seasons if s), seasons[0][1] if seasons else str(datetime.date.today().year))
    races = wec_options(page, "raceId")
    known = {r["rnd"]: r for r in old_by_season.get(season, {}).get("wec", [])}
    out = []
    for rnd, (rid, country, _) in enumerate(races, 1):
        k = known.get(rnd)
        # une manche dont la grille est déjà connue (et qui n'est pas la dernière) ne change plus
        if k and (k.get("sessions") or k.get("cancelled")) and k.get("src", "").endswith(rid) and rnd < len(races):
            out.append(k)
            continue
        p = get(WEC + "?raceId=" + rid).decode("utf8", "replace")
        sess = []
        for sid, title in re.findall(r'data-live-action-param="changeSession"\s+data-live-id-param="(\d+)"[^>]*?title="([^"]+)"', p):
            if re.search(r"hypercar", title, re.I) and re.search(r"qualif|hyperpole", title, re.I):
                sess.append((sid, title))
        if not sess and re.search(r'title="Qualifying - HYPERCAR - Cancelled"', p, re.I):
            sess = [("", "Qualifying - HYPERCAR - Cancelled")]
        if not sess:
            continue
        if all(re.search(r"cancel", t, re.I) for _, t in sess):
            out.append({"rnd": rnd, "country": country.title(), "cancelled": True, "sessions": [], "grid": [],
                        "src": WEC + "?raceId=" + rid})
            continue
        sess = [x for x in sess if not re.search(r"cancel", x[1], re.I)]
        order = lambda t: 0 if re.search(r"qualif", t, re.I) else int((re.findall(r"\d", t) or ["1"])[0])
        sess.sort(key=lambda x: order(x[1]))
        sessions = []
        for sid, title in sess:
            q = get(WEC + "?raceId=" + rid + "&sessionId=" + sid).decode("utf8", "replace")
            rows = [r for r in wec_table(q) if r[1]]
            if rows:
                name = "Qualifs" if order(title) == 0 else ("Hyperpole" if len(sess) == 2 else "Hyperpole " + str(order(title)))
                sessions.append({"name": name, "rows": rows})
            time.sleep(.4)
        if not sessions:
            continue
        # grille : chaque séance décide des places que la suivante ne couvre pas
        grid = []
        for s in reversed(sessions):
            for r in s["rows"]:
                if r[0] not in grid:
                    grid.append(r[0])
        out.append({"rnd": rnd, "country": country.title(), "sessions": sessions, "grid": grid,
                    "src": WEC + "?raceId=" + rid})
    return season, out


# ---------------- IMSA ----------------
IMSA = "https://imsa.results.alkamelcloud.com/"
RED = re.compile(r"Car #(\w+) - (2 )?[Ff]astest lap times? invalidated for causing a Red Flag(?: during ([\w #]+?))?,")
TL = re.compile(r"Car #(\w+) - Laps? ([\d ,&]+) times? invalidated due to track limits")
PWR = re.compile(r"Car #(\w+) - Laps? ([\d ,&]+) invalidated (?:due to|for) (?:a )?(?:violation of|failure to adhere to) the controlled powertrain parameters")


def imsa_notes(msg, cars):
    out = []
    for line in re.split(r"[\r\n]+", msg or ""):
        m = RED.search(line + ",")
        if m and m.group(1) in cars:
            when = "en qualif" if m.group(3) and re.search(r"qualif", m.group(3), re.I) else "en essais"
            if m.group(2) or "29.10.2" in line:
                out.append("#%s : ses deux meilleurs tours sont annulés, car elle a provoqué un drapeau rouge %s." % (m.group(1), "pendant la séance" if when == "en qualif" else when))
            else:
                out.append("#%s : son meilleur tour est annulé, car elle a provoqué un drapeau rouge %s." % (m.group(1), when))
            continue
        m = TL.search(line)
        if m and m.group(1) in cars:
            out.append("#%s : tour %s annulé pour sortie des limites de piste." % (m.group(1), m.group(2).strip()))
            continue
        m = PWR.search(line)
        if m and m.group(1) in cars:
            out.append("#%s : tours %s annulés, paramètres moteur imposés non respectés." % (m.group(1), m.group(2).strip()))
    return out


def iso(d):
    m = re.match(r"(\d\d)[/-](\d\d)[/-](\d{4})", d or "")
    return "%s-%s-%s" % (m.group(3), m.group(2), m.group(1)) if m else ""


def imsa_season(season, old):
    home = get(IMSA + "?season=" + season).decode("utf8", "replace")
    evs = sorted(set(e for e in re.findall(r'<option Value="(\d\d_[^"]+)"', home) if not re.match(r"\d\d_\d{4}$", e)))
    limit = (datetime.date.today() - datetime.timedelta(days=10)).isoformat()
    known = {r["ev"]: r for r in old if r.get("official") or (r.get("date") and r["date"] < limit)}
    out = []
    for ev in evs:
        if ev.split("_", 1)[1] in known:
            out.append(known[ev.split("_", 1)[1]])
            continue
        h = get(IMSA + "?" + urllib.parse.urlencode({"season": season, "evvent": ev})).decode("utf8", "replace")
        links = sorted(set(re.findall(r"Results/[^'\"]*01_IMSA%20WeatherTech[^'\"]*_Qualifying[^/'\"]*/05_Results%20by%20Class_Qualifying[^'\"]*\.JSON", h)))
        if not links:
            continue
        links.sort(key=lambda l: ("Unofficial" not in l, l))
        d = json.loads(get(IMSA + links[-1]).decode("utf-8-sig"))
        s = d["session"]
        gtp = [c for c in d.get("classifications", []) if c.get("name") == "GTP"]
        if not gtp:
            continue
        # pilote qui a signé le temps : lu dans les fiches tour par tour (Time Cards)
        who = {}
        tc = [l for l in re.findall(r"Results/[^'\"]*23_Time%20Cards_Qualifying[^'\"]*\.JSON", h) if l.rsplit("/", 1)[0] == links[-1].rsplit("/", 1)[0]]
        if tc:
            try:
                T = json.loads(get(IMSA + tc[0]).decode("utf-8-sig"))
                for part in T.get("participants", []):
                    if part.get("class") != "GTP":
                        continue
                    names = {str(x["number"]): x["firstname"] + " " + x["surname"] for x in part.get("drivers", [])}
                    laps = [l for l in part.get("laps", []) if l.get("is_valid") and re.match(r"^\d+:\d\d\.\d+$", l.get("time") or "")]
                    if laps:
                        best = min(laps, key=lambda l: (int(l["time"].split(":")[0]) * 60 + float(l["time"].split(":")[1])))
                        who[part["number"]] = names.get(str(best.get("driver_number")), "")
            except Exception:
                pass
        rows = []
        for e in gtp[0]["classification"]:
            dr = e.get("drivers") or []
            rows.append([e["number"], e.get("time") or "", int(e.get("laps") or 0), e.get("team", ""),
                         who.get(e["number"]) or ((dr[0]["firstname"] + " " + dr[0]["surname"]) if len(dr) == 1 else ""),
                         e.get("vehicle", "")])
        rows = [r for r in rows if r[0]]
        if not rows:
            continue
        cars = {r[0] for r in rows}
        out.append({"ev": ev.split("_", 1)[1], "date": iso(s.get("session_date")), "official": s.get("report_mark") != "Unofficial",
                    "sessions": [{"name": "Qualifs", "rows": rows}], "grid": [r[0] for r in rows if r[1]] + [r[0] for r in rows if not r[1]],
                    "notes": imsa_notes(s.get("report_message"), cars), "src": IMSA + links[-1]})
        time.sleep(.4)
    for i, r in enumerate(out, 1):
        r["rnd"] = i
    return out


def main():
    data = json.loads(OUT.read_text()) if OUT.exists() else {"seasons": {}}
    seasons = data.setdefault("seasons", {})
    changed = False
    try:
        y, races = wec_season(seasons)
        if races:
            cur = seasons.setdefault(y, {})
            old = {r["rnd"]: r for r in cur.get("wec", [])}
            for r in races:  # on garde les notes et corrections de grille ajoutées à la main
                o = old.get(r["rnd"])
                if o and o.get("notes"):
                    r["notes"] = o["notes"]
                if o and o.get("gridFix"):
                    r["gridFix"] = o["gridFix"]
            if cur.get("wec") != races:
                cur["wec"] = races
                changed = True
    except Exception as e:
        print("WEC :", e, file=sys.stderr)
    year = datetime.date.today().year
    for y in sorted({year, year + 1}):
        try:
            races = imsa_season("%02d_%d" % (y % 100, y), seasons.get(str(y), {}).get("imsa", []))
        except Exception as e:
            print("IMSA", y, ":", e, file=sys.stderr)
            continue
        if races:
            cur = seasons.setdefault(str(y), {})
            old = {r["rnd"]: r for r in cur.get("imsa", [])}
            for r in races:
                o = old.get(r["rnd"])
                if o and o.get("gridFix"):
                    r["gridFix"] = o["gridFix"]
                if o and o.get("extra"):
                    r["extra"] = o["extra"]
            if cur.get("imsa") != races:
                cur["imsa"] = races
                changed = True
    if changed or not OUT.exists():
        data["updated"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
        OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        print("qualifs.json mis à jour")
    else:
        print("rien de nouveau")


if __name__ == "__main__":
    main()
