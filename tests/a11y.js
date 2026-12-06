const {open,World,chromium}=require('./harness');const fs=require('fs');
const AXE=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
(async()=>{const b=await chromium.launch();const out={};
 for(const theme of ['light','dark']){
  const w=new World();
  const pages=[['mgr','home'],['mgr','overview'],['mgr','renewals'],['mgr','recerts'],['mgr','notices'],['mgr','ai'],['mgr','access'],['mgr','unit-7a']];
  const o=await open(w,b,{clock:'2026-12-06T12:00:00'});
  await o.p.evaluate(t=>{document.documentElement.setAttribute('data-theme',t)},theme);
  for(const [m,h] of pages){await o.p.evaluate(h=>location.hash=h,h);await o.p.waitForTimeout(350);
    await o.p.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
    await o.p.addScriptTag({content:AXE});
    const r=await o.p.evaluate(async()=>{const r=await axe.run(document,{runOnly:['wcag2a','wcag2aa']});return r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,ex:v.nodes.map(n=>n.target.join(' ')+' :: '+(n.any[0]?.message||n.all[0]?.message||'')).join(' || ')}));});
    out[theme+':'+h]=r;}
  // resident preview
  await o.p.evaluate(()=>location.hash='overview');await o.p.waitForTimeout(300);await o.p.selectOption('#previewSel','4B');await o.p.waitForTimeout(300);
  await o.p.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
  await o.p.addScriptTag({content:AXE});
  out[theme+':resident']=await o.p.evaluate(async()=>{const r=await axe.run(document,{runOnly:['wcag2a','wcag2aa']});return r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,ex:v.nodes.map(n=>n.target.join(' ')+' :: '+(n.any[0]?.message||n.all[0]?.message||'')).join(' || ')}));});
  await o.ctx.close();
 }
 for(const [k,v] of Object.entries(out)){console.log('##',k,v.length?'':'OK');for(const x of v)console.log('  ',x.impact,x.id,'x'+x.n,'|',x.ex.slice(0,400));}
 await b.close();if(Object.values(out).some(v=>v.length))process.exitCode=1;else console.log('Accessibility: no WCAG A/AA violations');})();
