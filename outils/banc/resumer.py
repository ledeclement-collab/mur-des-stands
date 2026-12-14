import json,sys,collections
def load(f):
    R={}
    for l in open(f):
        d=json.loads(l)
        if 'off' in d: R[(d['k'],d['off'])]=d
        elif 'k' in d: print('  ',f,d)
    return R
files=sys.argv[1:];data=[load(f) for f in files]
keys=sorted(set.intersection(*[set(d) for d in data]))
for off in sorted(set(k[1] for k in keys)):
    for grp in ['imsa','wec','tout']:
        ks=[k for k in keys if k[1]==off and (grp=='tout' or k[0].startswith('h-'+grp))]
        if not ks: continue
        et=sum(data[0][k]['et'] for k in ks)/len(ks)
        line='+%dmin %-5s n=%2d piste %.2f'%(off//60,grp,len(ks),et)
        for f,d in zip(files,data):
            es=sum(d[k]['es'] for k in ks)/len(ks);xs=sum(d[k]['xs'] for k in ks);nn=sum(d[k]['n'] for k in ks)
            line+=' | %s %.2f (%d/%d bonnes)'%(f.replace('.jsonl',''),es,xs,nn)
        print(line)
