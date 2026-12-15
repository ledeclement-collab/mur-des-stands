import json,sys,collections
MINE={'sebring','daytona','petit','glen','longbeach'}
def load(f):
    R={}
    for l in open(f):
        d=json.loads(l)
        if d.get('off')=='drapeau': R[d['k']]=d
    return R
files=sys.argv[1:];D=[load(f) for f in files];keys=sorted(set.intersection(*[set(d) for d in D]))
ser=lambda k:'imsa' if ('imsa' in k or k in MINE) else 'wec'
def b(r):
    s=r['rest'];return '1) < 20 min' if s<1200 else '2) 20-60 min' if s<3600 else '3) 1-3 h' if s<10800 else '4) > 3 h'
G=collections.defaultdict(list)
for k in keys:
    r=D[0][k];G[('série',ser(k))].append(k);G[('tout','')].append(k);G[('reste',b(r))].append(k)
    if k in MINE: G[('tes 5 courses','')].append(k)
for g in sorted(G):
    ks=G[g];n=sum(D[0][k]['n'] for k in ks)
    line='%-14s %-13s courses %2d | piste %.2f (%3d/%d bonnes)'%(g[0],g[1],len(ks),sum(D[0][k]['et'] for k in ks)/len(ks),sum(D[0][k]['xt'] for k in ks),n)
    for f,d in zip(files,D): line+=' | %s %.2f (%3d)'%(f.replace('fl-','').replace('.jsonl',''),sum(d[k]['es'] for k in ks)/len(ks),sum(d[k]['xs'] for k in ks))
    print(line)
