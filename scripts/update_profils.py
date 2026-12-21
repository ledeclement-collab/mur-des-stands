"""Profils des marques pour le power ranking : profils.json (servi avec l'app).
Mesures tirées des tours un par un, sous drapeau vert, comparées au plateau dans la même tranche de 10 minutes.
Sources : historique 2023-2026 (scripts/profils_obs.json), chronométrage officiel IMSA, et enregistrement du relais pour le WEC.
Lancé toutes les heures par GitHub Actions, après update_qualifs.py. Bibliothèque standard seulement."""
import collections, datetime, json, math, pathlib, re, statistics as S, sys, unicodedata, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OBS, OUT = ROOT / "scripts" / "profils_obs.json", ROOT / "profils.json"
UA = "MurDesStands/1.0 (endurance app; GitHub Actions)"
RELAY = "https://mur-des-stands-relais.ledeclement2.workers.dev"
TRACKS = [("qatar", r"qatar|lusail|losail"), ("imola", r"imola"), ("silverstone", r"silverstone"), ("spa", r"\bspa\b|francorchamps"),
          ("atlanta", r"atlanta|petit le mans"), ("cota", r"lone star|austin|americas|cota"), ("lemans", r"le mans|sarthe"),
          ("interlagos", r"s[aã]o paulo|interlagos"), ("fuji", r"fuji"), ("bahrain", r"bahr|sakhir"), ("monza", r"monza"),
          ("barcelona", r"barcelon|catalunya"), ("daytona", r"daytona|rolex"), ("sebring", r"sebring"), ("longbeach", r"long beach"),
          ("laguna", r"laguna|monterey"), ("detroit", r"detroit"), ("glen", r"glen"), ("roadamerica", r"road america|elkhart"),
          ("indy", r"indianapolis|bricks|indy"), ("ctmp", r"mosport|canadian tire|ctmp"), ("portimao", r"portim|algarve")]
MAKES = ["Toyota", "Ferrari", "BMW", "Cadillac", "Genesis", "Aston Martin", "McLaren", "Ford", "Alpine", "Peugeot", "Porsche", "Acura", "Lamborghini"]


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
        return json.loads(r.read().decode("utf-8-sig"))


def track_of(name):
    return next((k for k, p in TRACKS if re.search(p, name or "", re.I)), "")


def make_of(*names):
    t = " ".join(str(x or "") for x in names).lower()
    return next((m for m in MAKES if m.lower() in t), "")


def secs(t):
    t = str(t or "").strip()
    if not re.match(r"^[\d:.]+$", t):
        return None
    x = 0.0
    for p in t.split(":"):
        x = x * 60 + float(p)
    return x


def drv_id(n):
    n = unicodedata.normalize("NFD", n)
    n = "".join(c for c in n if unicodedata.category(c) != "Mn").lower().replace("-", " ").replace(".", " ").split()
    return n[0][0] + " " + " ".join(n[1:]) if len(n) > 1 else " ".join(n)


def clean(n):
    """« Nico MÜLLER » -> « Nico Müller »"""
    out = [w.title() if len(w) > 1 and w == w.upper() else w for w in n.split()]
    return " ".join(w.lower() if i and w.lower() in ("de", "der", "di", "van", "von", "da", "la") else w for i, w in enumerate(out))


def fast_half(v):
    v = sorted(v)
    return S.mean(v[:max(3, math.ceil(len(v) / 2))])


def measure(cars, fcy):
    """cars : [{n, mk, drv:[noms], laps:[[instant, temps, pilote, stand]], pits:[[entrée, sortie]]}] ; fcy : [[début, fin]]"""
    fc = [(a - 5, b + 5) for a, b in fcy]
    green = []
    for c in cars:
        L, age = c["laps"], 0
        for i, l in enumerate(L):
            age = 0 if i and L[i - 1][3] else age + 1
            if i == 0 or l[3] or L[i - 1][3] or not l[1] or l[1] <= 0 or any(l[0] > a and l[0] - l[1] < b for a, b in fc):
                continue
            green.append((int(l[0] // 600), l[1], c["n"], l[2], age))
    win = collections.defaultdict(list)
    for g in green:
        win[g[0]].append(g[1])
    med = {w: S.median(v) for w, v in win.items() if len(v) >= 8}
    rel = [(100 * (t / med[w] - 1), n, k, age) for w, t, n, k, age in green if w in med and t < med[w] * 1.07]
    lead = max(len(c["laps"]) for c in cars)
    out = {}
    for c in cars:
        mine = [x for x in rel if x[1] == c["n"]]
        by = collections.defaultdict(list)
        for x in mine:
            by[x[2]].append(x[0])
        times = [g[1] for g in green if g[2] == c["n"]]
        early, late = [x[0] for x in mine if 3 <= x[3] <= 10], [x[0] for x in mine if x[3] >= 18]
        trim = lambda v: S.mean(sorted(v)[:max(5, len(v) * 3 // 4)])
        prev, stints = 0, []
        for a, b in c["pits"]:
            if a - prev > 600 and sum(max(0, min(a, q) - max(prev, p)) for p, q in fcy) < 60:
                stints.append(a - prev)
            prev = b
        lost = sum(b - a for a, b in c["pits"] if b - a > 240)
        r = lambda x, k=3: None if x is None else round(x, k)
        out[c["n"]] = {
            "mk": c["mk"], "nl": len(mine), "pace": r(fast_half([x[0] for x in mine])) if len(mine) >= 15 else None,
            "lap": r(min(times)) if times else None,
            "deg": r(trim(late) - trim(early)) if len(early) >= 20 and len(late) >= 20 else None,
            "stint": r(sorted(stints)[int(.8 * (len(stints) - 1))], 0) if len(stints) >= 3 else None,
            "ok": 1 if len(c["laps"]) >= .97 * lead and lost < 600 else 0,
            "drv": {drv_id(c["drv"][k]): [r(fast_half(v)), len(v)] for k, v in by.items() if len(v) >= 8 and k < len(c["drv"]) and c["drv"][k]}}
    return out


def usable(m):
    return sum(1 for c in m.values() if c["pace"] is not None) >= 5


# ---------------- IMSA : fiches de tours officielles ----------------
def imsa_race(race):
    base = race["race"]["src"].rsplit("/", 1)[0] + "/"
    T = get(base + "23_Time%20Cards_Race.JSON")
    parts = [p for p in T.get("participants", []) if p.get("class") == "GTP"]
    pits = {}
    for x in get(base + "20_Pit%20Stops%20Time%20Cards_Race.JSON").get("pit_stop_analysis", []):
        if x.get("class") == "GTP":
            pits[x["number"]] = [(secs(p.get("in_time")), secs(p.get("out_time"))) for p in x.get("pit_stops") or []]
    # heure du jour -> temps de course (une course peut passer minuit)
    t0 = None
    for p in parts:
        for l in p.get("laps", [])[:1]:
            if secs(l.get("hour")) is not None and secs(l.get("session_elapsed")) is not None:
                t0 = secs(l["hour"]) - secs(l["session_elapsed"])
    if t0 is None:
        return None, {}
    el = lambda h: (h - t0) % 86400
    fcy = []
    for f in get(base + "25_FlagsAnalysisWithRCMessages_Race.JSON").get("flags", []):
        if f.get("rec_type") == "FCY" and secs(f.get("elapsed")) is not None and secs(f.get("flag_time")):
            a = secs(f["elapsed"])
            fcy.append((a, a + secs(f["flag_time"]) + 30))
    cars, names = [], {}
    for p in parts:
        nb = {str(d["number"]): i for i, d in enumerate(p.get("drivers", []))}
        full = [d["firstname"] + " " + d["surname"] for d in p.get("drivers", [])]
        names.update({drv_id(x): x for x in full})
        laps = [[secs(l.get("session_elapsed")), secs(l.get("time")), nb.get(str(l.get("driver_number")), 99), 1 if l.get("crossing_pit_finish_lane") else 0]
                for l in p.get("laps", []) if secs(l.get("session_elapsed")) and secs(l.get("time"))]
        if len(laps) >= 5:
            cars.append({"n": p["number"], "mk": make_of(p.get("manufacturer"), p.get("vehicle")), "drv": full, "laps": laps,
                         "pits": [(el(a), el(b)) for a, b in pits.get(p["number"], []) if a is not None and b is not None]})
    return (measure(cars, fcy), names) if len(cars) >= 5 else (None, {})


# ---------------- WEC : course enregistrée par le relais ----------------
def relay_race(hist, lineup):
    """relevés toutes les 15 s : un tour est compté quand le compteur de tours avance ; le temps au tour vient du flux officiel"""
    frames = hist["frames"]
    t0, st, C, fcy, on = frames[0][0], {}, {}, [], None
    for t, f in frames:
        x = (t - t0) / 1000
        flag = str(f["m"].get("flag") or "")
        neutral = bool(re.search(r"fcy|full|yellow|safety|\bsc\b|vsc|red|slow", flag, re.I))
        if neutral and on is None:
            on = x
        if not neutral and on is not None:
            fcy.append((on, x + 15))
            on = None
        if f.get("full"):
            st = {}
        for r in f.get("r") or []:
            st[r["n"]] = r
            c = C.setdefault(r["n"], {"n": r["n"], "mk": "", "drv": [], "laps": [], "pits": [], "lp": r.get("laps") or 0, "in": None, "pf": 0})
            c["mk"] = c["mk"] or make_of(r.get("model"), r.get("team")) or lineup.get(r["n"], "")
            d = r.get("driver") or ""
            if d and d not in c["drv"]:
                c["drv"].append(d)
            if r.get("inPit"):
                c["pf"] = 1
                if c["in"] is None:
                    c["in"] = x
            elif c["in"] is not None:
                c["pits"].append((c["in"], x))
                c["in"] = None
            n = r.get("laps") or 0
            if n > c["lp"]:
                one = n - c["lp"] == 1 and r.get("last")
                c["laps"] += [[x, 0, 99, 1]] * (n - c["lp"] - 1)
                c["laps"].append([x, r["last"] if one else 0, c["drv"].index(d) if d else 99, 1 if c["pf"] else 0])
                c["lp"] = n
                c["pf"] = 1 if r.get("inPit") else 0
    if on is not None:
        fcy.append((on, (frames[-1][0] - t0) / 1000))
    cars = [c for c in C.values() if len(c["laps"]) >= 5 and c["mk"]]
    names = {drv_id(d): d for c in cars for d in c["drv"]}
    return (measure(cars, fcy), names) if len(cars) >= 5 else (None, {})


# ---------------- Part du pilote ----------------
def fit(races, lam=20, turns=60):
    """rythme = voiture (dans cette course) + pilote ; le pilote est ramené vers 0 quand il a peu roulé. Seuls les écarts entre équipiers renseignent."""
    C, P = collections.defaultdict(list), collections.defaultdict(list)
    for r in races:
        for n, c in r["cars"].items():
            for d, (y, k) in c["drv"].items():
                o = ((r["key"], n), d, y, min(k, 60) / 20)
                C[o[0]].append(o)
                P[d].append(o)
    a, b = {}, collections.defaultdict(float)
    for _ in range(turns):
        for k, v in C.items():
            a[k] = sum(w * (y - b[d]) for _, d, y, w in v) / sum(w for *_, w in v)
        for d, v in P.items():
            b[d] = sum(w * (y - a[c]) for c, _, y, w in v) / (sum(w for *_, w in v) + lam)
    res = [w * (y - a[c] - b[d]) ** 2 for c, v in C.items() if len(v) > 1 for _, d, y, w in v]
    s2 = sum(res) / max(1, len(res)) * 1.5
    se = {d: math.sqrt(s2 / (sum(o[3] for o in v) + lam)) for d, v in P.items()}
    return a, b, se, P


def build(obs):
    races = sorted(obs["races"], key=lambda r: (r["ser"], r["y"], r["rnd"]))
    a, b, se, P = fit(races)
    out = []
    for r in races:
        cars = r["cars"]
        ref = min([c["lap"] for c in cars.values() if c["lap"]] or [0])
        med = lambda k: (lambda v: S.median(v) if len(v) >= 4 else None)([c[k] for c in cars.values() if c[k] is not None])
        md, ms = med("deg"), med("stint")
        M = {}
        for n, c in cars.items():
            m = M.setdefault(c["mk"], {"p": [], "c": [], "l": [], "d": [], "s": [], "ok": 0, "n": 0})
            if c["pace"] is not None:
                m["p"].append(c["pace"])
                if (r["key"], n) in a:
                    m["c"].append(a[(r["key"], n)])
            if c["lap"] and ref:
                m["l"].append(100 * (c["lap"] / ref - 1))
            if c["deg"] is not None and md is not None:
                m["d"].append(c["deg"] - md)
            if c["stint"] and ms:
                m["s"].append(100 * (c["stint"] / ms - 1))
            m["ok"] += c["ok"]
            m["n"] += 1
        best = {k: min([min(m[k]) for m in M.values() if m[k]] or [0]) for k in "pc"}
        rr = {}
        for mk, m in M.items():
            x = {"ok": m["ok"], "n": m["n"]}
            for k in "pc":
                if m[k]:
                    x[k] = round(min(m[k]) - best[k], 3)
            if m["l"]:
                x["l"] = round(min(m["l"]), 3)
            for k in "ds":
                if m[k]:
                    x[k] = round(S.mean(m[k]), 3)
            rr[mk] = x
        out.append({"ser": r["ser"], "y": r["y"], "rnd": r["rnd"], "tk": r["tk"], "m": rr})
    last = max(r["y"] for r in races)
    act = collections.defaultdict(lambda: [set(), "", 0])
    for r in races:
        for c in r["cars"].values():
            for d, (_, k) in c["drv"].items():
                if r["y"] >= last - 1:
                    act[d][0].add(r["ser"])
                    act[d][1] = c["mk"]
                act[d][2] += 1
    drv = [[clean(obs["names"].get(d, d.title())), round(b[d], 3), round(se[d], 3), act[d][2], act[d][1], sorted(act[d][0])]
           for d in P if act[d][0] and act[d][2] >= 8]
    drv.sort(key=lambda x: x[1])
    return {"races": out, "drv": drv}


def main():
    obs = json.loads(OBS.read_text())
    done = {(r["ser"], r["y"], r["rnd"]) for r in obs["races"]}
    new = False
    Q = json.loads((ROOT / "qualifs.json").read_text())["seasons"]
    for y, s in Q.items():
        for r in s.get("imsa", []):
            if ("imsa", int(y), r["rnd"]) in done or not (r.get("race") or {}).get("src"):
                continue
            # la date est celle des qualifs : on attend 4 jours pour ne jamais mesurer une course encore en cours
            if (r.get("date") or "9") > (datetime.date.today() - datetime.timedelta(days=4)).isoformat():
                continue
            try:
                m, names = imsa_race(r)
                if m and usable(m):
                    obs["races"].append({"key": "imsa-%s-%d" % (y, r["rnd"]), "ser": "imsa", "y": int(y), "rnd": r["rnd"], "tk": track_of(r["ev"]), "cars": m})
                    obs["names"].update(names)
                    new = True
            except Exception as e:
                print("IMSA", y, r["ev"], ":", e, file=sys.stderr)
    try:
        st = get(RELAY + "/live/status").get("wec") or {}
        if st.get("kind", "race") == "race" and st.get("key") and not st.get("live") and st.get("age", 0) > 1500 and st["key"] not in obs.setdefault("relay", []):
            inf = json.loads((ROOT / "infos.json").read_text())
            h = get(RELAY + "/live/hist?ser=wec&since=0")
            tk = track_of(st.get("session"))
            y = datetime.datetime.fromtimestamp(h["frames"][-1][0] / 1000, datetime.timezone.utc).year if h.get("frames") else 0
            rnd = next((i for i, c in enumerate(inf.get("calendar", {}).get("wec", []), 1) if track_of(c[0]) == tk and c[1][:4] == str(y)), 0)
            # il faut une course suivie presque du début à la fin
            if rnd and ("wec", y, rnd) not in done and h["frames"][-1][0] - h["frames"][0][0] > 3 * 36e5:
                lin = {str(c.get("n")): c.get("mk", "") for c in (inf.get("lineups") or {}).get("wec", []) if isinstance(c, dict)}
                m, names = relay_race(h, lin)
                if m and usable(m):
                    obs["races"].append({"key": "wec-%d-%d" % (y, rnd), "ser": "wec", "y": y, "rnd": rnd, "tk": tk, "cars": m})
                    obs["names"].update(names)
            obs["relay"].append(st["key"])
            new = True
    except Exception as e:
        print("Relais WEC :", e, file=sys.stderr)
    res = build(obs)
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    if new:
        OBS.write_text(json.dumps(obs, ensure_ascii=False, separators=(",", ":")))
    if {k: old.get(k) for k in res} != res:
        res["updated"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
        OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")))
        print("profils.json mis à jour :", len(res["races"]), "courses,", len(res["drv"]), "pilotes")
    else:
        print("rien de nouveau")


if __name__ == "__main__":
    main()
