"""Relit les flux d'actualité des sites spécialisés et écrit live.json (servi avec l'app).
Lancé toutes les heures par GitHub Actions. Aucune dépendance hors bibliothèque standard."""
import json, re, pathlib, urllib.request, email.utils, datetime
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "live.json"
UA = "MurDesStands/1.0 (endurance app; GitHub Actions)"
FEEDS = [("Sportscar365", "https://sportscar365.com/feed/"),
         ("DailySportscar", "https://www.dailysportscar.com/feed/"),
         ("RACER", "https://racer.com/feed/"),
         ("Motorsport.com", "https://www.motorsport.com/rss/wec/news/"),
         ("Motorsport.com", "https://www.motorsport.com/rss/imsa/news/"),
         # sites en français : leurs titres n'ont pas besoin d'être traduits
         ("Motorsport.com France", "https://fr.motorsport.com/rss/wec/news/"),
         ("Motorsport.com France", "https://fr.motorsport.com/rss/imsa/news/"),
         ("AutoHebdo", "https://www.autohebdo.fr/feed")]
FRENCH = {"Motorsport.com France", "Endurance-Info", "AutoHebdo"}
# info importante : constructeur qui arrive ou part, calendrier, règlement, titre, victoire
IMPORTANT = re.compile(r"\b(quitte|se retire|retrait|withdraw|withdrawal|exit|leaves?|arrive|arrivée|entre en|returns? to|comeback|calendrier|calendar|schedule revealed|règlement|regulations?|BoP|champions?|championnat remporté|titre|title|crowned|vainqueur|victoire|gagne|remporte|wins?|won)\b", re.I)
KEEP = re.compile(r"\b(WEC|IMSA|WeatherTech|Le Mans|Hypercar|GTP|LMDh|LMH|Daytona|Sebring|Petit Le Mans|Endurance)\b", re.I)
OTHER = re.compile(r"Super Trofeo|GT Open|NASCAR|IndyCar|NHRA|Formula 1|\bF1\b", re.I)
CORE = re.compile(r"\b(WEC|IMSA|Hypercar|GTP)\b", re.I)
IMSA = re.compile(r"\b(IMSA|WeatherTech|Daytona|Sebring|GTP|Petit Le Mans)\b", re.I)
WEC = re.compile(r"\b(WEC|Le Mans|Hypercar|FIA)\b", re.I)

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()

def items(src, url):
    out = []
    root = ET.fromstring(get(url))
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        cats = " ".join(c.text or "" for c in it.findall("category"))
        both = title + " " + cats
        if not link.startswith("https://") or not KEEP.search(both):
            continue
        if OTHER.search(cats) and not CORE.search(both):
            continue
        try:
            d = email.utils.parsedate_to_datetime(it.findtext("pubDate") or "")
            date = d.astimezone(datetime.timezone(datetime.timedelta(hours=1))).date().isoformat()
        except Exception:
            date = datetime.date.today().isoformat()
        i, w = bool(IMSA.search(both)), bool(WEC.search(both))
        series = "WEC · IMSA" if i and w else ("IMSA" if i else "WEC")
        n = {"date": date, "series": series, "title": title, "source": src, "url": link}
        if src in FRENCH:
            n["lang"] = "fr"
        if IMPORTANT.search(title) and CORE.search(both + " " + title) and not re.search(r"\b(GT3|GTD|LMGT3|LMP2|LMP3|Porsche Cup|Ferrari Challenge)\b", title):
            n["important"] = True
        out.append(n)
    return out

def main():
    old = json.loads(OUT.read_text(encoding="utf8")) if OUT.exists() else {"news": [], "fr": {}}
    news, errors = [], []
    for src, url in FEEDS:
        try:
            news += items(src, url)
        except Exception as e:
            errors.append(f"{src}: {e.__class__.__name__}")
    seen, titles, merged = set(), set(), []
    for n in news + old.get("news", []):
        k = n["url"]
        t = re.sub(r"\W+", " ", n["title"].lower()).strip()
        if k in seen or t in titles:
            continue
        seen.add(k)
        titles.add(t)
        merged.append(n)
    merged.sort(key=lambda n: n["date"], reverse=True)
    merged = merged[:80]
    fr = {k: v for k, v in old.get("fr", {}).items() if k in seen}
    data = {"news": merged, "fr": fr, "errors": errors}
    if {k: old.get(k) for k in ("news", "fr")} != {k: data[k] for k in ("news", "fr")}:
        data["updated"] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes")
        OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf8")
        print("live.json mis à jour :", len(merged), "articles", errors or "")
    else:
        print("rien de nouveau", errors or "")

if __name__ == "__main__":
    main()
