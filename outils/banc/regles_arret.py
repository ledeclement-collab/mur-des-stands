import json,collections,statistics as S
R=[json.loads(l) for l in open('/tmp/claude-0/s/398542619120/scratchpad/cm-grp.jsonl')];R=[r for r in R if 'grp' in r]
def gapsplit(vals,minfrac):
    v=sorted(vals);best=0;thr=None
    for i in range(1,len(v)):
        g=v[i]-v[i-1]
        if g>best: best=g;thr=(v[i]+v[i-1])/2
    return thr,best
rules={}
def rule_gap(key,mf):
    def f(cars):
        st=S.median(c[3] for c in cars)
        vals=[c[key] for c in cars if not c[4] and not c[5]]
        thr,best=gapsplit(vals,mf)
        sc=st if key==1 else st*S.median(c[9] for c in cars)
        if thr is None or best<mf*sc: return {c[0]:0 for c in cars}
        return {c[0]:int(not c[4] and not c[5] and c[key]>thr) for c in cars}
    return f
def rule_thr(key,fr):
    def f(cars):
        st=S.median(c[3] for c in cars);sc=st if key==1 else st*S.median(c[9] for c in cars)
        return {c[0]:int(not c[4] and not c[5] and c[key]>fr*sc) for c in cars}
    return f
def rule_left(g):
    def f(cars):
        st=S.median(c[3] for c in cars)
        return {c[0]:int(not c[4] and not c[5] and c[2]<g*st) for c in cars}
    return f
for mf in (.1,.15,.2,.3): rules['trou tours %.2f'%mf]=rule_gap(1,mf); rules['trou temps %.2f'%mf]=rule_gap(8,mf)
for fr in (.3,.4,.5,.6): rules['seuil tours %.1f relais'%fr]=rule_thr(1,fr); rules['seuil temps %.1f relais'%fr]=rule_thr(8,fr)
for g in (.4,.5,.6,.7): rules['carburant < %.1f relais'%g]=rule_left(g)
# règle mixte : trou s'il est net, sinon seuil sur le temps
def mix(mf,fr):
    a=rule_gap(8,mf);b=rule_thr(8,fr)
    def f(cars):
        st=S.median(c[3] for c in cars);v=sorted(c[8] for c in cars if not c[4] and not c[5]);sc=st*S.median(c[9] for c in cars)
        thr,best=gapsplit(v,mf)
        return a(cars) if thr is not None and best>=mf*sc else b(cars)
    return f
for mf in (.1,.15,.2):
    for fr in (.4,.5): rules['trou temps %.2f sinon seuil %.1f'%(mf,fr)]=mix(mf,fr)
res=[]
for name,f in rules.items():
    ok=tot=0;byser=collections.Counter();bytot=collections.Counter()
    for r in R:
        cars=r['grp'];p=f(cars)
        for c in cars:
            tot+=1;good=p[c[0]]==c[7];ok+=good;byser[r['ser']]+=good;bytot[r['ser']]+=1
    res.append((ok/tot,name,{k:round(100*byser[k]/bytot[k],1) for k in bytot}))
cur=sum(c[6]==c[7] for r in R for c in r['grp'])/sum(len(r['grp']) for r in R)
print('moteur actuel %.1f%%'%(100*cur))
for a,n,d in sorted(res,reverse=True)[:12]: print('%.1f%%  %-34s %s'%(100*a,n,d))
