// Banc d'essai du classement stratégique : rejoue chaque course et compare le classement stratégique à l'arrivée.
// KEYS=liste de replays, TUNE=réglages JSON. MODE=flag (indicateur de référence : dernier drapeau vert, + contrôle au damier),
// last (dernière neutralisation +2/+5/+10 min), frac (50/75/90 % de la course), during (début et fin de chaque neutralisation).
const {chromium}=require('playwright');const fs=require('fs');const out='/tmp/claude-0/s/398542619120/scratchpad/';
const KEYS=(process.env.KEYS||'').split(',').filter(Boolean);const OFFS=(process.env.OFFS||'120,300,600').split(',').map(Number);
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1300,height:900}});
const idx=fs.readFileSync(process.env.IDX||'/home/user/endurance/index.html','utf8').replace('<script>\n{\n','<script>window.MDS_STANDALONE=true</script>\n<script>\n{\n');
await ctx.route(/ledeclement-collab\.github\.io\/mur-des-stands\//,r=>{let f=new URL(r.request().url()).pathname.replace('/mur-des-stands/','')||'index.html';if(f==='index.html')return r.fulfill({body:idx,contentType:'text/html'});const fp=out+'rt2/'+f;const alt='/home/user/endurance/'+f;const use=fs.existsSync(fp)?fp:fs.existsSync(alt)?alt:null;if(!use)return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(use),contentType:'application/json'})});
const p=await ctx.newPage();const e=[];p.on('pageerror',x=>e.push(x.message));
await p.addInitScript(([t,o,m])=>{window.MDS_TUNE=t;window.__ORACLE=o;window.__MODE=m},[JSON.parse(process.env.TUNE||'{}'),!!process.env.ORACLE,process.env.MODE||'last']);
await p.goto('https://ledeclement-collab.github.io/mur-des-stands/#live');await p.waitForTimeout(800);
for(const k of KEYS){
  try{
  await p.click('[data-src=imsa]');await p.evaluate(k=>{RP.key=k},k);await p.click('[data-src=replay]');await p.waitForFunction(k=>RP.data&&RP.data.key===k,k,{timeout:60000});await p.evaluate(()=>{RP.playing=false});
  const r=await p.evaluate(OFFS=>{const D=RP.data;RP.t=D.dur+120;const fin=rpRead().rows;const finN=fin.map(r=>r.n);
    const lead=fin[0].laps;const ok=new Set(fin.filter(x=>x.laps>=lead-1).map(x=>x.n));const f2=finN.filter(n=>ok.has(n));
    const err=a=>{a=a.filter(n=>ok.has(n));return a.reduce((x,n,i)=>x+Math.abs(f2.indexOf(n)-i),0)/a.length};
    const exact=a=>{a=a.filter(n=>ok.has(n));return a.filter((n,i)=>f2[i]===n).length};
    const fc=D.fcy.filter(f=>f[1]<D.dur-200);const MODE=window.__MODE||'last';
    let pts=[];
    if(MODE==='last'){if(!fc.length)return {skip:'pas de neutralisation'};const lastF=Math.max(...fc.map(f=>f[1]));pts=OFFS.map(o=>[o,Math.min(D.dur-60,lastF+o)])}
    else if(MODE==='flag'){const fz=D.fcy.filter(f=>f[1]<D.dur-60);if(!fz.length)return {skip:'pas de neutralisation'};const lf=Math.max(...fz.map(f=>f[1]));pts=[['drapeau',lf+5],['damier',D.dur-20]]}
    else if(MODE==='frac')pts=[[50,.5*D.dur],[75,.75*D.dur],[90,.9*D.dur]];
    else if(MODE==='during')pts=D.fcy.filter(f=>f[1]-f[0]>150&&f[0]>.25*D.dur&&f[1]<D.dur-120).flatMap(f=>[['n'+(f[2]||'sc')+'-debut',f[0]+60],['n'+(f[2]||'sc')+'-fin',f[0]+.7*(f[1]-f[0])]]);
    if(!pts.length)return {skip:'aucun point'};
    const res=[];let cur=null;
    for(const [off,t0] of pts){
      if(cur==null){rpSeek(t0);cur=t0}else{for(let x=cur;x<t0;){x=Math.min(t0,x+15);RP.t=x;ingest(rpRead())}cur=t0}
      if(window.__ORACLE){window.MDS_TUNE.oracle=Object.fromEntries(D.cars.map(cd=>[cd.n,cd.pits.filter(q=>q[0]>t0+5&&q[0]<D.dur).length]))}
      const vm=liveViewModel();const S=[...vm.cars].sort((a,b)=>a.sPos-b.sPos).map(c=>c.n),Tk=[...vm.cars].sort((a,b)=>a.tPos-b.tPos).map(c=>c.n);
      const pr=vm.cars.filter(c=>ok.has(c.n)).map(c=>{const cd=D.cars.find(x=>x.n===c.n);const real=cd.pits.filter(q=>q[0]>t0+5&&q[0]<D.dur).length;return [c.n,c.needC??c.owe,real,Math.round((c.need||0)*100)/100]});
      const inc=incidentsAfter(D,t0);const okC=new Set([...ok].filter(n=>!inc[n]));const fC=f2.filter(n=>okC.has(n));
      const errC=a=>{a=a.filter(n=>okC.has(n));return a.length?a.reduce((x,n,i)=>x+Math.abs(fC.indexOf(n)-i),0)/a.length:0};const exC=a=>{a=a.filter(n=>okC.has(n));return a.filter((n,i)=>fC[i]===n).length};
      const clean={et2:errC(Tk),es2:errC(S),xt2:exC(Tk),xs2:exC(S),n2:fC.length,inc:Object.entries(inc).filter(([n])=>ok.has(n)).map(([n,w])=>n+': '+w)};
      res.push({...clean,cheap:vm.cars.filter(c=>c.cheapNow).length,pitY:vm.cars.filter(c=>c.pitThisY).length,flag:rpRead().flag,off:String(off)+(MODE==='during'?'@'+Math.round(t0):''),rest:Math.round(D.dur-t0),et:err(Tk),es:err(S),xt:exact(Tk),xs:exact(S),n:f2.length,pr})}
    return {res}},OFFS);
  if(r.skip){console.log(JSON.stringify({k,skip:r.skip}));continue}
  for(const x of r.res)console.log(JSON.stringify({k,...x}));
  }catch(err){console.log(JSON.stringify({k,error:String(err.message||err).slice(0,200)}))}
}
if(e.length)console.log(JSON.stringify({pageerrors:e.slice(0,5)}));await b.close()})();
