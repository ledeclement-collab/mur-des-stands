# Mesures sur les neutralisations (données tobi/imsa_data, IMSA GTP / WEC Hypercar 2023-2026)
import csv,glob,re,os,statistics as S,collections,sys
D=sys.argv[1]
def sec(t):
    t=(t or '').strip()
    if not t: return None
    try:
        x=0.0
        for p in t.split(':'): x=x*60+float(p)
        return x
    except ValueError: return None
def mainfile(ev):
    fs=[f for f in sorted(glob.glob(ev+'/*race*laps.csv')) if not re.search(r'race-20\d',f)]
    if not fs: return None
    hr=[f for f in fs if re.search(r'race-hour-(\d+)',f)]
    return max(hr,key=lambda f:int(re.search(r'race-hour-(\d+)',f).group(1))) if hr else max(fs,key=os.path.getsize)
ST=collections.defaultdict(lambda:collections.defaultdict(list))
for ser,cls in [('imsa','GTP'),('wec','HYPERCAR')]:
    for y in ['2023','2024','2025','2026']:
        for ev in sorted(glob.glob(f'{D}/{ser}/{y}/*/')):
            f=mainfile(ev)
            if not f: continue
            rows=[{k.strip():(v or '').strip() for k,v in r.items() if k} for r in csv.DictReader(open(f,encoding='utf-8-sig'),skipinitialspace=True)]
            rows=[r for r in rows if r.get('CLASS','').upper()==cls]
            cars=collections.defaultdict(list)
            for r in rows: cars[r['NUMBER']].append(r)
            if len(cars)<5: continue
            dur=0
            for n,L in cars.items():
                L.sort(key=lambda r:int(r['LAP_NUMBER'] or 0))
                for r in L:
                    r['e']=sec(r['ELAPSED']);r['t']=sec(r['LAP_TIME']);r['f']=(r.get('FLAG_AT_FL') or '').upper()
                    if r['e']: dur=max(dur,r['e'])
            typ=lambda fl:'' if fl in ('GF','FF','') else ('sc' if (ser=='imsa' or fl=='SF') else 'fcy')
            # périodes de neutralisation (sur le leader de chaque instant : union des tours non verts)
            iv=collections.defaultdict(list)
            for L in cars.values():
                for r in L:
                    k=typ(r['f'])
                    if k and r['e'] and r['t']: iv[k].append((r['e']-r['t'],r['e']))
            per={}
            for k,v in iv.items():
                v.sort();m=[]
                for a,b in v:
                    if m and a<=m[-1][1]+5: m[-1][1]=max(m[-1][1],b)
                    else: m.append([a,b])
                per[k]=[x for x in m if x[1]-x[0]>60]
            key=ser
            ST[key]['heures'].append(dur/3600)
            for k,v in per.items():
                ST[key]['n_'+k].append(len(v));ST[key]['dur_'+k]+= [b-a for a,b in v]
            def under(t):
                for k,v in per.items():
                    for a,b in v:
                        if a-30<=t<=b+30: return k
                return ''
            # arrêts : tour d'entrée (passage dans les stands) ; perte = tour entrée + tour sortie - 2 × tour de référence
            for n,L in cars.items():
                gl=[r['t'] for r in L if r['f']=='GF' and r['t'] and not r.get('CROSSING_FINISH_LINE_IN_PIT')]
                if len(gl)<10: continue
                ref=S.median(sorted(gl)[:max(5,len(gl)//2)])
                for i,r in enumerate(L[:-1]):
                    if r.get('CROSSING_FINISH_LINE_IN_PIT') and r['e'] and r['e']<dur-300:
                        k=under(r['e']);ST[key]['arrets_'+(k or 'vert')].append(1)
                        o=L[i+1]
                        if not (r['t'] and o['t']): continue
                        if k=='':
                            ST[key]['perte_vert'].append(r['t']+o['t']-2*ref)
                        else:
                            # référence : médiane des voitures qui ne s'arrêtent pas, sur les mêmes instants
                            same=[x['t'] for LL in cars.values() for x in LL if x['e'] and abs(x['e']-r['e'])<r['t']*0.5 and not x.get('CROSSING_FINISH_LINE_IN_PIT') and x['t']]
                            same2=[x['t'] for LL in cars.values() for x in LL if x['e'] and abs(x['e']-o['e'])<o['t']*0.5 and not x.get('CROSSING_FINISH_LINE_IN_PIT') and x['t']]
                            if len(same)>=3 and len(same2)>=3: ST[key]['perte_'+k].append(r['t']+o['t']-S.median(same)-S.median(same2))
for ser,d in ST.items():
    h=sum(d['heures']);print('==',ser.upper(),'%d courses, %.0f h de course'%(len(d['heures']),h))
    for k in ['sc','fcy']:
        if d['n_'+k]: print('  %-4s : %.2f par heure, durée médiane %.1f min (%d au total)'%(k.upper(),sum(d['n_'+k])/h,S.median(d['dur_'+k])/60,sum(d['n_'+k])))
    tot=sum(len(d['arrets_'+k]) for k in ['vert','sc','fcy'])
    for k in ['vert','sc','fcy']:
        if d['arrets_'+k]: print('  arrêts sous %-5s: %4d (%2.0f %%)'%(k,len(d['arrets_'+k]),100*len(d['arrets_'+k])/tot),end='')
        if d['perte_'+k]: print('   temps perdu médian %.0f s'%S.median(d['perte_'+k]),end='')
        print()
