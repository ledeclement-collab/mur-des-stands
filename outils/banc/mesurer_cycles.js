// Test « cycle » : classement stratégique à t comparé à l'ordre en piste une fois que chaque voiture a fait son prochain arrêt.
const process_env=process.env;const {chromium}=require('playwright');const fs=require('fs');const out='/tmp/claude-0/s/398542619120/scratchpad/';
const KEYS=(process.env.KEYS||'').split(',').filter(Boolean);
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1300,height:900}});
const idx=fs.readFileSync('/home/user/endurance/index.html','utf8').replace('<script>\n{\n','<script>window.MDS_STANDALONE=true</script>\n<script>\n{\n');
await ctx.route(/ledeclement-collab\.github\.io\/mur-des-stands\//,r=>{let f=new URL(r.request().url()).pathname.replace('/mur-des-stands/','')||'index.html';if(f==='index.html')return r.fulfill({body:idx,contentType:'text/html'});const fp=out+'rt2/'+f;const alt='/home/user/endurance/'+f;const use=fs.existsSync(fp)?fp:fs.existsSync(alt)?alt:null;if(!use)return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(use),contentType:'application/json'})});
const p=await ctx.newPage();const e=[];p.on('pageerror',x=>e.push(x.message));
await p.addInitScript(t=>{window.MDS_TUNE=t},JSON.parse(process.env.TUNE||'{}'));
await p.goto('https://ledeclement-collab.github.io/mur-des-stands/#live');await p.waitForTimeout(800);
for(const k of KEYS){try{
  await p.click('[data-src=imsa]');await p.evaluate(k=>{RP.key=k},k);await p.click('[data-src=replay]');await p.waitForFunction(k=>RP.data&&RP.data.key===k,k,{timeout:60000});await p.evaluate(()=>{RP.playing=false});
  const res=await p.evaluate(()=>{const D=RP.data;const out=[];let cur=null;
    const orderAt=t=>{const keep=RP.t;RP.t=t;const r=rpRead().rows;RP.t=keep;return r};
    const yIn=(a,b)=>D.fcy.some(f=>f[1]>a-60&&f[0]<b);
    // cycles d'arrêts : à partir de c0, chaque voiture s'arrête exactement une fois avant c1 ; on mesure quand la moitié s'est arrêtée
    const pts=[];const seen=new Set();
    for(let c0=.1*D.dur;c0<.9*D.dur;c0+=300){
      const rows0=orderAt(c0);const ids0=rows0.map(r=>r.n);let ins=[],c1=c0,lim=Infinity,okc=true;
      for(const c of D.cars){if(!ids0.includes(c.n))continue;const nx=c.pits.filter(q=>q[0]>c0);if(!nx.length){okc=false;break}ins.push(nx[0][0]);c1=Math.max(c1,nx[0][1]+60);if(nx[1])lim=Math.min(lim,nx[1][0])}
      if(!okc||c1>=lim-30||c1-c0>5400||c1>D.dur-60)continue;
      ins.sort((a,b)=>a-b);const t=Math.round(ins[Math.floor(ins.length/2)]-1);
      if(D.fcy.some(f=>f[1]>c0-60&&f[0]<c1))continue;     // cycle sous drapeau vert seulement
      const key=Math.round(c1/60);if(seen.has(key))continue;seen.add(key);pts.push([t,c1])}
    pts.sort((a,b)=>a[0]-b[0]);
    for(const [t,tEnd] of pts){
      const rows=orderAt(t);const ids=rows.map(r=>r.n);
      if(cur==null||t<cur){rpSeek(t)}else{for(let x=cur;x<t;){x=Math.min(t,x+15);RP.t=x;ingest(rpRead())}}cur=t;
      const vm=liveViewModel();
      const fin=orderAt(tEnd);const lead=fin[0].laps;const inc=incidentsAfter(D,t,tEnd);
      const ok=fin.filter(r=>r.laps>=lead-1&&!inc[r.n]&&ids.includes(r.n)).map(r=>r.n);const okS=new Set(ok);
      const err=a=>{a=a.filter(n=>okS.has(n));return a.reduce((x,n,i)=>x+Math.abs(ok.indexOf(n)-i),0)/a.length};
      const ex=a=>{a=a.filter(n=>okS.has(n));return a.filter((n,i)=>ok[i]===n).length};
      const S=[...vm.cars].sort((a,b)=>a.sPos-b.sPos).map(c=>c.n),P=[...vm.cars].sort((a,b)=>a.tPos-b.tPos).map(c=>c.n);
      const L=vm.loss||60;const pitted=new Set(D.cars.filter(c=>c.pits.some(q=>q[0]>t-3600&&q[0]<=t&&q[0]>=Math.min(...D.cars.map(cc=>{const z=cc.pits.find(q=>q[0]>t-3600&&q[1]>=t-3600);return z?z[0]:1e18})))).map(c=>c.n));
      const byNet=f=>[...vm.cars].sort((a,b)=>f(a)-f(b)).map(c=>c.n);
      const hind=new Set(D.cars.filter(c=>{const nx=c.pits.find(q=>q[0]>t);return nx&&nx[0]<tEnd}).map(c=>c.n)); // voitures qui doivent encore s'arrêter dans ce cycle (connu après coup)
      const extra={eH:err(byNet(c=>c.gap+(hind.has(c.n)?L:0)+(c.inPit?c.pitRemain||0:0))),eC:err(byNet(c=>c.gap+(c.cycExtra?L:0)+(c.inPit?c.pitRemain||0:0))),eHr:err(byNet(c=>{const r=rows.find(x=>x.n===c.n);return (r?gapToSecs(r.gap,vm.cars[0].pace):c.gap)+(hind.has(c.n)?L:0)})),agree:vm.cars.filter(c=>!!c.cycExtra===hind.has(c.n)).length/vm.cars.length,L};
      const exact=(()=>{const st=D.cars.map(c=>{const k=rpCount(c.end,t);return {n:c.n,k,cr:k?c.end[k-1]:0}}).filter(x=>x.k);st.sort((a,b)=>b.k-a.k||a.cr-b.cr);const L0=D.cars.find(c=>c.n===st[0].n);return Object.fromEntries(st.map(x=>[x.n,x.cr-L0.end[x.k-1]]))})();
      extra.eX=err(byNet(c=>(exact[c.n]??c.gap)+(hind.has(c.n)?L:0)));extra.eXC=err(byNet(c=>(exact[c.n]??c.gap)+(c.cycExtra?L:0)+(c.inPit?c.pitRemain||0:0)));
      extra.lapped=vm.cars.filter(c=>c.lapsDown).length;
      extra.grp=vm.cars.map(c=>{const cd=D.cars.find(x=>x.n===c.n);const lastOut=cd?Math.max(0,...cd.pits.filter(q=>q[1]<=t).map(q=>q[1])):0;return [c.n,+(+c.tyre||0).toFixed(1),+(c.lapsLeft||0).toFixed(1),c.stint,c.inPit?1:0,c.unk?1:0,c.cycExtra||0,hind.has(c.n)?1:0,Math.round(t-lastOut),c.pace]});extra.ser=D.ser||'imsa';
      out.push({...extra,det:true?[...vm.cars].sort((a,b)=>a.sPos-b.sPos).map(c=>c.n+' P'+c.tPos+' gap'+Math.round(c.gap)+' left'+Math.round(c.lapsLeft)+' st'+c.stint+' need'+(c.need||0).toFixed(2)+' needC'+(c.needC??0).toFixed?.(2)+' net'+Math.round(c.net)+(c.inPit?' STAND':'')).join(' | '):undefined,fin:true?ok.join(' '):undefined,t:Math.round(t),h:Math.round(tEnd-t),y:false,et:err(P),es:err(S),xt:ex(P),xs:ex(S),n:ok.length,ninc:Object.keys(inc).length})}
    return out});
  for(const r of res)console.log(JSON.stringify({k,...r}));
}catch(err){console.log(JSON.stringify({k,error:String(err.message||err).slice(0,200)}))}}
if(e.length)console.log(JSON.stringify({pageerrors:e.slice(0,5)}));await b.close()})();
