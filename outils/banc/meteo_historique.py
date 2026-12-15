# Ajoute météo, noms français, index des replays et historique par circuit (données tobi/imsa_data)
import json,glob,re,os,csv,sys,statistics as S,pathlib,collections
D=pathlib.Path(sys.argv[1]);RP=pathlib.Path(sys.argv[2]);OUT=pathlib.Path(sys.argv[3])
TR=[ # clé appli, motif sur le dossier, nom IMSA, nom WEC, lat, lon
 ('daytona','daytona','24 Heures de Daytona',None,29.1851,-81.0707),('sebring','sebring','12 Heures de Sebring','1000 Miles de Sebring',27.4547,-81.3483),
 ('longbeach','long-beach','Grand Prix de Long Beach',None,33.7598,-118.189),('laguna','laguna','Monterey (Laguna Seca)',None,36.5842,-121.7517),
 ('detroit','detroit','Grand Prix de Detroit',None,42.3296,-83.0401),('glen','watkins','6 Heures de Watkins Glen',None,42.3369,-76.9272),
 ('ctmp','canadian-tire|mosport','Canadian Tire Motorsport Park',None,44.0481,-78.6756),('roadamerica','road-america','Road America',None,43.7918,-87.9897),
 ('indy','indianapolis|bricks','Indianapolis',None,39.795,-86.2346),('atlanta','road-atlanta','Petit Le Mans',None,34.1413,-83.8173),
 ('portimao','algarve|portimao',None,'6 Heures de Portimão',37.2304,-8.6279),('spa','spa','',"6 Heures de Spa",50.4357,5.9695),
 ('lemans','le-mans',None,'24 Heures du Mans',47.9359,0.222),('monza','monza',None,'6 Heures de Monza',45.619,9.287),
 ('fuji','fuji',None,'6 Heures de Fuji',35.3697,138.9227),('bahrain','bahrain',None,'8 Heures de Bahreïn',26.0326,50.5106),
 ('qatar','losail|qatar',None,'Qatar 1812 km',25.4873,51.4525),('imola','imola',None,'6 Heures d\'Imola',44.338,11.708),
 ('interlagos','sao-paulo',None,'6 Heures de São Paulo',-23.7022,-46.6932),('cota','americas|cota',None,'Lone Star Le Mans',30.1366,-97.6307)]
def trk(ev):
    for t in TR:
        if re.search(t[1],ev): return t
    return None
def sec(t):
    t=(t or '').strip()
    try:
        x=0.0
        for p in t.split(':'): x=x*60+float(p)
        return x
    except ValueError: return None
def weather(evdir):
    fs=[f for f in glob.glob(str(evdir/'*race*weather.csv')) if not re.search(r'race-20\d',f)]
    if not fs: return []
    hr=[f for f in fs if re.search(r'race-hour-(\d+)',f)]
    f=max(hr,key=lambda f:int(re.search(r'race-hour-(\d+)',f).group(1))) if hr else max(fs,key=os.path.getsize)
    rows=list(csv.DictReader(open(f,encoding='utf-8-sig')))
    out=[];t0=None;last=-1e9
    for r in rows:
        try: ts=float(r['TIME_UTC_SECONDS'])
        except (ValueError,KeyError,TypeError): continue
        t0=ts if t0 is None else t0;e=ts-t0
        if e-last<300: continue
        last=e
        def num(k):
            try: v=float(r[k]);return None if v<=-900 else v
            except (ValueError,KeyError,TypeError): return None
        a,tk,rain=num('AIR_TEMP'),num('TRACK_TEMP'),num('RAIN')
        # unités parfois fausses dans les fichiers : une température d'air au-dessus de 50 ° ne peut être que des °F
        isF=(a is not None and a>50) or ('F' in (r.get('AIR_TEMP_UNIT') or ''))
        if isF and a is not None: a=(a-32)/1.8
        if tk is not None and (isF or tk>75): tk=(tk-32)/1.8
        out.append([round(e),None if a is None else round(a,1),None if tk is None else round(tk,1),1 if (rain or 0)>0 else 0])
    return out
index=[];histo=collections.defaultdict(lambda:{'imsa':[],'wec':[]})
MINE={'sebring':('imsa','2026','sebring'),'daytona':('imsa','2026','daytona'),'petit':('imsa','2026','road-atlanta'),'glen':('imsa','2026','watkins'),'longbeach':('imsa','2026','long-beach')}
def evdir(ser,y,pat):
    for ev in sorted((D/ser/y).glob('*')):
        if ev.is_dir() and re.search(pat,ev.name) and 'test' not in ev.name and 'roar' not in ev.name: return ev
for f in sorted(RP.glob('*.json')):
    if f.name=='index.json': continue
    d=json.load(open(f));k=d['key']
    if k.startswith('h-'):
        ser,y=d['ser'],str(d['season']);slug=k.split('-',3)[3]
        ev=evdir(ser,y,re.escape(slug[:12]))
    elif k in MINE:
        ser,y,pat=MINE[k];ev=evdir(ser,y,pat)
    else: continue
    t=trk(ev.name if ev else k)
    if not t: print('circuit inconnu',k);continue
    nm=(t[2] if ser=='imsa' else t[3]) or t[0]
    d['title']=nm;d['track']=t[0]
    if ev: d['wx']=weather(ev)
    json.dump(d,open(f,'w'),separators=(',',':'))
    if k.startswith('h-') and k.replace('h-imsa-2026-','') and not (ser=='imsa' and y=='2026' and any(MINE[m][2] in ev.name for m in MINE)) or not k.startswith('h-'):
        index.append({'key':k,'name':nm,'ser':ser,'season':int(y),'track':t[0],'h':round(d['dur']/3600,1)})
    if not k.startswith('h-'): continue
    # historique du circuit
    cars=d['cars'];fin=sorted(cars,key=lambda c:(-len(c['laps']),c['laps'][-1][0]))
    def pace(c):
        g=[l[1] for i,l in enumerate(c['laps']) if i>0 and not l[3] and not c['laps'][i-1][3] and not any(a-5<=l[0]<=b+l[1] for a,b,*_ in d['fcy'])]
        if len(g)<10: return None
        mn=min(g);g=sorted(x for x in g if x<mn*1.07);return S.mean(g[:max(3,int(.4*len(g)))])
    mk={}
    for c in cars:
        p=pace(c)
        if p and (c['veh'] not in mk or p<mk[c['veh']]): mk[c['veh']]=p
    best=min(mk.values()) if mk else 0
    stints=[];
    for c in cars:
        prev=0
        for a,b in c['pits']:
            if a-prev>600: stints.append(a-prev)
            prev=b
    wx=d.get('wx') or []
    tk=[w[2] for w in wx if w[2] is not None];air=[w[1] for w in wx if w[1] is not None]
    histo[t[0]][ser].append({'y':int(y),'name':nm,'win':{'n':fin[0]['n'],'team':fin[0]['team'],'mk':fin[0]['veh']},'pod':[{'n':c['n'],'mk':c['veh']} for c in fin[:3]],
        'cars':len(cars),'h':round(d['dur']/3600,1),'fcy':len(d['fcy']),'fcyMin':round(sum(b-a for a,b,*_ in d['fcy'])/60),
        'stint':(lambda m:m if m<=120 else None)(round(S.median(stints)/60)) if stints else None,'pace':sorted([[m,round(p-best,2)] for m,p in mk.items()],key=lambda x:x[1]),
        'wx':{'air':round(S.mean(air)) if air else None,'track':round(S.mean(tk)) if tk else None,'trackMax':round(max(tk)) if tk else None,'rain':sum(w[3] for w in wx)*5}})
index.sort(key=lambda r:(-r['season'],r['ser'],r['name']))
json.dump(index,open(RP/'index.json','w'),ensure_ascii=False,separators=(',',':'))
H={k:{'name':next((t[2] or t[3] for t in TR if t[0]==k),k),'lat':next(t[4] for t in TR if t[0]==k),'lon':next(t[5] for t in TR if t[0]==k),**v} for k,v in histo.items()}
for t in TR:
    if t[0] not in H: H[t[0]]={'name':t[2] or t[3],'lat':t[4],'lon':t[5],'imsa':[],'wec':[]}
for v in H.values():
    for s in ('imsa','wec'): v[s].sort(key=lambda r:-r['y'])
json.dump(H,open(OUT,'w'),ensure_ascii=False,separators=(',',':'))
print('replays',len(index),'circuits',len(H));print(json.dumps(H['lemans']['wec'][0],ensure_ascii=False)[:600])
