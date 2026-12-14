// Banc d'essai du classement stratégique : rejoue chaque course jusqu'à la dernière neutralisation (+2, +5, +10 min)
// et compare le classement stratégique à l'arrivée. KEYS=liste de replays, TUNE=réglages JSON.
const {chromium}=require('playwright');const fs=require('fs');const out='/tmp/claude-0/s/398542619120/scratchpad/';
const KEYS=(process.env.KEYS||'').split(',').filter(Boolean);const OFFS=(process.env.OFFS||'120,300,600').split(',').map(Number);
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1300,height:900}});
const idx=fs.readFileSync(process.env.IDX||'/home/user/endurance/index.html','utf8').replace('<script>\n{\n','<script>window.MDS_STANDALONE=true</script>\n<script>\n{\n');
await ctx.route(/ledeclement-collab\.github\.io\/mur-des-stands\//,r=>{let f=new URL(r.request().url()).pathname.replace('/mur-des-stands/','')||'index.html';if(f==='index.html')return r.fulfill({body:idx,contentType:'text/html'});const fp=out+'rt2/'+f;const alt='/home/user/endurance/'+f;const use=fs.existsSync(fp)?fp:fs.existsSync(alt)?alt:null;if(!use)return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(use),contentType:'application/json'})});
const p=await ctx.newPage();const e=[];p.on('pageerror',x=>e.push(x.message));
await p.addInitScript(([t,o])=>{window.MDS_TUNE=t;window.__ORACLE=o},[JSON.parse(process.env.TUNE||'{}'),!!process.env.ORACLE]);
await p.goto('https://ledeclement-collab.github.io/mur-des-stands/#live');await p.waitForTimeout(800);
for(const k of KEYS){
  try{
  await p.click('[data-src=imsa]');await p.evaluate(k=>{RP.key=k},k);await p.click('[data-src=replay]');await p.waitForFunction(k=>RP.data&&RP.data.key===k,k,{timeout:60000});await p.evaluate(()=>{RP.playing=false});
  const r=await p.evaluate(OFFS=>{const D=RP.data;RP.t=D.dur+120;const fin=rpRead().rows;const finN=fin.map(r=>r.n);
    const lead=fin[0].laps;const ok=new Set(fin.filter(x=>x.laps>=lead-1).map(x=>x.n));const f2=finN.filter(n=>ok.has(n));
    const err=a=>{a=a.filter(n=>ok.has(n));return a.reduce((x,n,i)=>x+Math.abs(f2.indexOf(n)-i),0)/a.length};
    const exact=a=>{a=a.filter(n=>ok.has(n));return a.filter((n,i)=>f2[i]===n).length};
    const fc=D.fcy.filter(f=>f[1]<D.dur-200);if(!fc.length)return {skip:'pas de neutralisation'};
    const lastF=Math.max(...fc.map(f=>f[1]));const res=[];let cur=null;
    for(const off of OFFS){const t0=Math.min(D.dur-60,lastF+off);
      if(cur==null){rpSeek(t0);cur=t0}else{for(let x=cur;x<t0;){x=Math.min(t0,x+15);RP.t=x;ingest(rpRead())}cur=t0}
      if(window.__ORACLE){window.MDS_TUNE.oracle=Object.fromEntries(D.cars.map(cd=>[cd.n,cd.pits.filter(q=>q[0]>t0+5&&q[0]<D.dur).length]))}
      const vm=liveViewModel();const S=[...vm.cars].sort((a,b)=>a.sPos-b.sPos).map(c=>c.n),Tk=[...vm.cars].sort((a,b)=>a.tPos-b.tPos).map(c=>c.n);
      const pr=vm.cars.filter(c=>ok.has(c.n)).map(c=>{const cd=D.cars.find(x=>x.n===c.n);const real=cd.pits.filter(q=>q[0]>t0+5&&q[0]<D.dur).length;return [c.n,c.needC??c.owe,real,Math.round((c.need||0)*100)/100]});
      res.push({off,rest:Math.round(D.dur-t0),et:err(Tk),es:err(S),xt:exact(Tk),xs:exact(S),n:f2.length,pr})}
    return {res}},OFFS);
  if(r.skip){console.log(JSON.stringify({k,skip:r.skip}));continue}
  for(const x of r.res)console.log(JSON.stringify({k,...x}));
  }catch(err){console.log(JSON.stringify({k,error:String(err.message||err).slice(0,200)}))}
}
if(e.length)console.log(JSON.stringify({pageerrors:e.slice(0,5)}));await b.close()})();
