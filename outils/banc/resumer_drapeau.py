import json,sys,collections
MINE={'sebring','daytona','petit','glen','longbeach'}
def load(f):
    return {json.loads(l)['k']:json.loads(l) for l in open(f) if '"drapeau"' in l}
files=sys.argv[1:];D=[load(f) for f in files];keys=sorted(set.intersection(*[set(d) for d in D]))
ser=lambda k:'imsa' if ('imsa' in k or k in MINE) else 'wec'
def b(r):
    s=r['rest'];return '1) < 20 min' if s<1200 else '2) 20-60 min' if s<3600 else '3) 1-3 h' if s<10800 else '4) > 3 h'
G=collections.defaultdict(list)
for k in keys:
    r=D[0][k];G[('série',ser(k))].append(k);G[('tout','')].append(k);G[('reste',b(r))].append(k)
    if k in MINE: G[('tes 5 courses','')].append(k)
r0=D[0]
print('voitures retirées pour incident :',sum(len(r0[k]['inc']) for k in keys),'sur',sum(r0[k]['n'] for k in keys))
for g in sorted(G):
    ks=G[g];m=lambda d,f:sum(d[k][f] for k in ks)/len(ks);s=lambda d,f:sum(d[k][f] for k in ks)
    line='%-14s %-12s %2d courses | piste %.2f → sans incidents %.2f (%d/%d)'%(g[0],g[1],len(ks),m(r0,'et'),m(r0,'et2'),s(r0,'xt2'),s(r0,'n2'))
    for f,d in zip(files,D): line+=' | %s %.2f → %.2f (%d)'%(f.replace('fi-','').replace('.jsonl',''),m(d,'es'),m(d,'es2'),s(d,'xs2'))
    print(line)
