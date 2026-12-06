// Layout check: no sideways scrolling on phone, tablet, laptop and wide screens.
const {open,World,chromium}=require('./harness');
(async()=>{const b=await chromium.launch();const sizes={phone:{width:375,height:812},tablet:{width:820,height:1180},laptop:{width:1280,height:800},wide:{width:1920,height:1080}};
for(const [nm,vp] of Object.entries(sizes)){const w=new World();const o=await open(w,b,{clock:'2026-12-06T12:00:00',viewport:vp});
 const res=[];
 for(const h of ['home','overview','renewals','recerts','notices','ai','access','unit-7a']){await o.p.evaluate(h=>location.hash=h,h);await o.p.waitForTimeout(300);
  const ov=await o.p.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>W+1&&!e.closest('.tbl')&&!e.closest('nav')&&getComputedStyle(e).position!=='fixed'}).slice(0,3).map(e=>e.tagName+'.'+e.className);return {sw:document.documentElement.scrollWidth,W,bad};});
  res.push(h+':'+(ov.sw>ov.W+1||ov.bad.length?'OVERFLOW '+JSON.stringify(ov):'ok'));
 }
 await o.p.evaluate(()=>location.hash='overview');await o.p.waitForTimeout(200);await o.p.selectOption('#previewSel','4B');await o.p.waitForTimeout(300);
 const ov=await o.p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);res.push('resident:'+(ov>1?'OVERFLOW '+ov:'ok'));
 console.log(nm,res.join('  '));if(res.some(x=>x.includes('OVERFLOW')))process.exitCode=1;await o.ctx.close();
}
await b.close();})();
