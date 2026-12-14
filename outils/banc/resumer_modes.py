import json,sys,collections
# résumé par mode : moyenne sur tous les points, IMSA / WEC
def load(f):
    R={}
    for l in open(f):
        d=json.loads(l)
        if 'off' in d: R[(d['k'],d['off'])]=d
    return R
files=sys.argv[1:];data=[load(f) for f in files];keys=sorted(set.intersection(*[set(d) for d in data]))
def grp(k):
    o=k[1].split('@')[0];return ('SC ' if o.startswith('nsc') else 'FCY ')+o.split('-')[1] if o.startswith('n') else o+('%' if o in('50','75','90') else 's')
G=collections.defaultdict(list)
for k in keys: G[(grp(k),'imsa' if 'imsa' in k[0] else 'wec')].append(k); G[(grp(k),'tout')].append(k)
for g in sorted(G):
    ks=G[g];line='%-12s %-5s n=%3d piste %.2f'%(g[0],g[1],len(ks),sum(data[0][k]['et'] for k in ks)/len(ks))
    for f,d in zip(files,data): line+=' | %s %.2f'%(f.replace('.jsonl','')[-14:],sum(d[k]['es'] for k in ks)/len(ks))
    print(line)
