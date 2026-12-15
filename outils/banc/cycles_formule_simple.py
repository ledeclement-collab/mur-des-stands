import json,glob,bisect,statistics as S,collections,sys
MINE={'sebring','daytona','petit','glen','longbeach'}
files=sorted(glob.glob('/tmp/claude-0/s/398542619120/scratchpad/rt2/replay/*.json'))
A=collections.defaultdict(list)
def order(d,t):
    st=[]
    for c in d['cars']:
        k=bisect.bisect_right(c['end'],t)
        if k: st.append((c,k,c['end'][k-1]))
    st.sort(key=lambda x:(-x[1],x[2]));L0=st[0][0]
    return [(c['n'],cr-L0['end'][k-1],k) for c,k,cr in st]
for f in files:
    d=json.load(open(f));key=f.split('/')[-1][:-5]
    for c in d['cars']: c['end']=[l[0] for l in c['laps']]
    ser='imsa' if ('imsa' in key or key in MINE) else 'wec'
    # perte d'un arrêt au vert : tour d'entrée + tour de sortie - 2 × tour normal (médiane de la course)
    losses=[]
    for c in d['cars']:
        L=c['laps'];g=sorted(l[1] for l in L if not l[3])
        if len(g)<10: continue
        ref=g[len(g)//3]
        for i,l in enumerate(L[:-1]):
            if l[3] and not any(a-200<=l[0]<=b+200 for a,b,*_ in d['fcy']): losses.append(l[1]+L[i+1][1]-2*ref)
    loss=S.median(losses) if losses else 60
    seen=set();dur=d['dur']
    c0=.1*dur
    while c0<.9*dur:
        ids=[n for n,_,_ in order(d,c0)];ins=[];c1=c0;lim=1e18;ok=True
        for c in d['cars']:
            if c['n'] not in ids: continue
            nx=[q for q in c['pits'] if q[0]>c0]
            if not nx: ok=False;break
            ins.append(nx[0][0]);c1=max(c1,nx[0][1]+60)
            if len(nx)>1: lim=min(lim,nx[1][0])
        c0+=300
        if not ok or c1>=lim-30 or c1-(c0-300)>5400 or c1>dur-60: continue
        if any(f[1]>c0-360 and f[0]<c1 for f in d['fcy']): continue
        if round(c1/60) in seen: continue
        seen.add(round(c1/60))
        ins.sort();t=ins[len(ins)//2]-1
        now=order(d,t);fin=order(d,c1);lead=fin[0][2]
        okn=[n for n,g,k in fin if k>=lead-1 and n in ids]
        pitted={c['n'] for c in d['cars'] if any(c0-300<q[0]<=t for q in c['pits'])}
        def err(o):
            o=[n for n in o if n in okn];return sum(abs(okn.index(n)-i) for i,n in enumerate(o))/len(o)
        track=[n for n,g,k in now]
        lapt=S.median(l[1] for c in d['cars'] for l in c['laps'][-50:])
        simple=[n for n,g,k in sorted(now,key=lambda x:x[1]+(0 if x[0] in pitted else loss))]
        for LL in (50,72,90,110,130):
            for g in [("tout",),(ser,)]: A[g+("L=%d"%LL,)].append(err([n for n,gg,k in sorted(now,key=lambda x:x[1]+(0 if x[0] in pitted else LL))]))
        A[("tout","perte mesurée")].append(loss)
        for g in [('tout',),(ser,)]:
            A[g+('piste',)].append(err(track));A[g+('simple',)].append(err(simple))
for k in sorted(A): print(k,'points',len(A[k]),'écart %.2f'%S.mean(A[k]))
