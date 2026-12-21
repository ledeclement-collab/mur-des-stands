# Remplit scripts/profils_obs.json à partir des replays complets (usage : profils_historiques.py dossier_replays)
import glob, json, pathlib, sys
R = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(R / "scripts"))
import update_profils as U
ORDER = {"imsa": ["daytona", "sebring", "longbeach", "laguna", "detroit", "glen", "ctmp", "roadamerica", "indy", "atlanta"],
         "wec": ["qatar", "sebring", "portimao", "imola", "spa", "lemans", "monza", "interlagos", "cota", "fuji", "bahrain"]}
races, names = [], {}
for f in glob.glob(sys.argv[1] + "/h-*.json"):
    d = json.load(open(f))
    if sum(len(c["pits"]) for c in d["cars"]) < len(d["cars"]):
        continue
    cars = [{"n": c["n"], "mk": U.make_of(c["veh"]) or c["veh"], "drv": c["drv"], "laps": c["laps"], "pits": c["pits"]} for c in d["cars"]]
    names.update({U.drv_id(x): x for c in d["cars"] for x in c["drv"]})
    races.append({"key": d["key"], "ser": d["ser"], "y": d["season"], "tk": d["track"], "cars": U.measure(cars, [x[:2] for x in d["fcy"]])})
for s in ORDER:
    for y in {r["y"] for r in races}:
        for i, r in enumerate(sorted((r for r in races if r["ser"] == s and r["y"] == y), key=lambda r: ORDER[s].index(r["tk"])), 1):
            r["rnd"] = i
U.OBS.write_text(json.dumps({"races": races, "names": names, "relay": []}, ensure_ascii=False, separators=(",", ":")))
print(len(races), "courses")
