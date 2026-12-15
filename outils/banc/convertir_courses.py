# Courses historiques : données de tours Al Kamel du dépôt public tobi/imsa_data (IMSA GTP et WEC Hypercar 2023-2026)
# usage : python3 convertir_courses.py <dossier data du dépôt> <dossier de sortie des replays>
# Convertit les tours Al Kamel (dépôt tobi/imsa_data) en replays au format de l'appli
import csv,json,sys,pathlib,re,glob,os
D=pathlib.Path(sys.argv[1]);OUT=pathlib.Path(sys.argv[2]);OUT.mkdir(parents=True,exist_ok=True)
def sec(t):
    t=(t or '').strip()
    if not t: return None
    try:
        x=0.0
        for p in t.split(':'): x=x*60+float(p)
        return x
    except ValueError: return None
def mainfile(evdir,ser):
    fs=sorted(glob.glob(str(evdir/'*race*laps.csv')))
    fs=[f for f in fs if not re.search(r'race-20\d',f)]
    if not fs: return None
    hr=[f for f in fs if re.search(r'race-hour-(\d+)',f)]
    if hr: return max(hr,key=lambda f:int(re.search(r'race-hour-(\d+)',f).group(1)))
    return max(fs,key=os.path.getsize)
made=[]
for ser,cls in [('imsa','GTP'),('wec','HYPERCAR')]:
    for y in ['2023','2024','2025','2026']:
        for ev in sorted((D/ser/y).glob('*')):
            if not ev.is_dir(): continue
            f=mainfile(ev,ser)
            if not f: continue
            rows=list(csv.DictReader(open(f,encoding='utf-8-sig'),skipinitialspace=True))
            rows=[{k.strip():(v or '').strip() for k,v in r.items() if k} for r in rows]
            rows=[r for r in rows if r.get('CLASS','').upper()==cls]
            cars={}
            for r in rows: num=r['NUMBER']; cars.setdefault(num if num.startswith('00') else (num.lstrip('0') or '0'),[]).append(r)
            if len(cars)<5: continue
            out=[];fcyl=[]
            for n,L in cars.items():
                L.sort(key=lambda r:int(r['LAP_NUMBER'] or 0))
                names=[];laps=[];pits=[]
                for i,r in enumerate(L):
                    e=sec(r['ELAPSED']);t=sec(r['LAP_TIME'])
                    if e is None or t is None: continue
                    dn=r.get('DRIVER_NAME') or r.get('DRIVER_NUMBER')
                    if dn not in names: names.append(dn)
                    pin=1 if r.get('CROSSING_FINISH_LINE_IN_PIT') else 0
                    laps.append([round(e,2),round(t,3),names.index(dn),pin])
                    fl=(r.get('FLAG_AT_FL') or '').upper()
                    # IMSA : toute neutralisation est une voiture de sécurité (regroupement) ; WEC : SF = voiture de sécurité, FCY = 80 km/h sans regroupement
                    if fl and fl!='GF' and fl!='FF': fcyl.append((e-t,e,'sc' if (ser=='imsa' or fl in ('SF','SC','VSC')) else 'fcy'))
                    if pin:
                        nxt=L[i+1] if i+1<len(L) else None
                        pt=sec(nxt.get('PIT_TIME')) if nxt else None
                        if pt and 5<pt<3600: pits.append([round(e-5,1),round(e-5+pt,1)])
                if len(laps)<5: continue
                out.append({'n':n,'team':L[0].get('TEAM',''),'veh':L[0].get('MANUFACTURER',''),'drv':names,'laps':laps,'pits':pits})
            # neutralisations : périodes couvertes par au moins 3 voitures sous drapeau non vert
            fcyl.sort();fcy=[]
            for a,b,k in fcyl:
                if fcy and a<=fcy[-1][1]+5:
                    fcy[-1][1]=max(fcy[-1][1],b)
                    if k=='sc': fcy[-1][2]='sc'   # une FCY qui se transforme en voiture de sécurité
                else: fcy.append([a,b,k])
            fcy=[[round(a,1),round(b,1),k] for a,b,k in fcy if b-a>30]
            win=max(out,key=lambda c:(len(c['laps']),-c['laps'][-1][0]))
            dur=win['laps'][-1][0]
            key='h-%s-%s-%s'%(ser,y,re.sub(r'^\d+-','',ev.name)[:24])
            R={'key':key,'name':'%s %s %s'%(ser.upper(),y,re.sub(r'^\d+-','',ev.name).replace('-',' ')),'season':int(y),'ser':ser,'track':'','date':'','dur':dur,'cars':out,'fcy':fcy}
            (OUT/(key+'.json')).write_text(json.dumps(R,separators=(',',':')))
            made.append((key,len(out),round(dur/3600,1),len(fcy),sum(len(c['pits']) for c in out)))
for m in made: print(*m)
print(len(made),'courses')
