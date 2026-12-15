import json,sys,collections
MINE={'sebring','daytona','petit','glen','longbeach'}
for f in sys.argv[1:]:
    R=[json.loads(l) for l in open(f)];E=[r for r in R if 'error' in r or 'pageerrors' in r];R=[r for r in R if 'et' in r]
    G=collections.defaultdict(list)
    for r in R:
        s='imsa' if ('imsa' in r['k'] or r['k'] in MINE) else 'wec'
        y='avec neutralisation' if r['y'] else 'sans neutralisation'
        for g in [('tout',''),(s,''),('tout',y),(s,y)]: G[g].append(r)
    print('==',f,'erreurs:',E[:2])
    for g in sorted(G):
        v=G[g];m=lambda k:sum(r[k] for r in v)/len(v);sm=lambda k:sum(r[k] for r in v)
        print('  %-5s %-20s points %4d | piste %.2f (%d/%d bonnes) | stratégique %.2f (%d) | gain %+.0f %%'%(g[0],g[1],len(v),m('et'),sm('xt'),sm('n'),m('es'),sm('xs'),100*(m('et')-m('es'))/m('et')))
