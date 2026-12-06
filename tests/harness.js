// Shared-store mock of the artifact runtime (db, user, sample) across multiple pages.
const {chromium}=require('playwright');
const FILE=()=>(process.env.BASE_URL||'http://127.0.0.1:4173')+'/index.html';
function seed(){
  const S={};
  const U=[["2a","2A","Ana Torres",1,"2026-01-25","2027-01-25","Not Started",1],["4b","4B","Jordan Lee",2,"2026-08-28","2027-08-28","Not Started",2],["7a","7A","Sam Rivera",3,"2026-10-27","2027-10-27","Not Started",3],["9d","9D","Morgan Ellis",2,"2026-02-24","2027-02-24","Not Started",4],["12c","12C","Priya Shah",1,"2025-12-27","2026-12-27","Notice Sent",5]];
  for(const [k,u,r,h,s,e,st,o] of U)S["units/"+k]={unit:u,resident:r,household:h,leaseStart:s,leaseEnd:e,renewalStatus:st,order:o};
  const D={"2A":["2027-02-14",32000,"RRR"],"4B":["2027-01-15",38500,"RQQ"],"7A":["2026-11-26",52000,"RRR"],"9D":["2027-05-30",41000,"QQQ"],"12C":["2027-03-31",29000,"SRR"]};
  const M={R:"Received by Staff",Q:"Requested",S:"Submitted by Resident"},N=["2025 tax return","October 2026 bank statement","November 2026 bank statement"],K=["tax","oct","nov"];
  for(const [u,[due,inc,st]] of Object.entries(D))[...st].forEach((c,i)=>S[`docs/${u.toLowerCase()}-${K[i]}`]={unit:u,name:N[i],status:M[c],due,income:inc,limit:45000,order:i+1});
  return S;
}
class World{
  constructor(store){this.store=store||seed();this.pages=[];this.writes=[];this.prompts=[];}
  colDocs(c){return Object.keys(this.store).filter(k=>k.startsWith(c+'/')&&k.split('/').length===2).sort().map(k=>({id:k.split('/')[1],data:JSON.parse(JSON.stringify(this.store[k]))}));}
  async broadcast(){for(const p of this.pages){try{await p.evaluate(()=>window.__push&&window.__push());}catch(e){}}}
}
async function open(world,b,opts){
  opts=Object.assign({mode:'mgr',sample:'default',hash:'',viewport:{width:1360,height:900},clock:null},opts||{});
  const ctx=await b.newContext({viewport:opts.viewport,deviceScaleFactor:1});
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  const p=await ctx.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/fonts\.g/.test(m.text()+' '+(m.location().url||'')))errs.push(m.text())});
  if(opts.clock)await p.clock.setFixedTime(new Date(opts.clock));
  const allowed=opts.allowed; // for resident: only own residents/{id}
  await p.exposeBinding('__dbread',async(_s,kind,path)=>{
    if(opts.mode==='res'&&!(kind==='doc'&&path==='residents/'+opts.uid))return kind==='doc'?{exists:false}:{docs:[]};
    if(kind==='doc')return {exists:!!world.store[path],data:world.store[path]?JSON.parse(JSON.stringify(world.store[path])):null};
    return {docs:world.colDocs(path)};
  });
  await p.exposeBinding('__dbwrite',async(_s,op,path,data)=>{
    if(opts.mode==='res'&&path!=='residents/'+opts.uid)throw new Error('invalid_argument');
    world.writes.push({by:opts.mode,op,path,data});
    if(op==='set')world.store[path]=data;
    else if(op==='update'){if(!world.store[path])throw new Error('nodoc');world.store[path]=Object.assign({},world.store[path],data);}
    else if(op==='delete')delete world.store[path];
    setTimeout(()=>world.broadcast(),5);return true;
  });
  await p.exposeBinding('__sample',async(_s,content)=>{world.prompts.push(content);
    const f=opts.sample;if(typeof f==='function')return f(content);
    if(/QUESTION:/.test(content))return {text:'**Here** is a summary.'};
    if(/Message from the resident/.test(content))return {text:'Hi Jordan, yes, you can drop documents at the office on weekdays.'};
    return {text:'Hi Jordan, please upload your October 2026 bank statement and November 2026 bank statement by January 15, 2027, or bring them to the office. Thank you!'};});
  await p.addInitScript((o)=>{
    const subs=[];
    window.__push=async()=>{for(const s of subs){const r=await window.__dbread(s.kind,s.path);if(s.kind==='doc')s.next({exists:r.exists,data:()=>r.data,metadata:{fromCache:false}});else s.next({docs:r.docs.map(d=>({id:d.id,data:()=>d.data})),metadata:{fromCache:false}});}};
    const sub=(kind,path,next)=>{const s={kind,path,next};subs.push(s);setTimeout(async()=>{const r=await window.__dbread(kind,path);if(kind==='doc')next({exists:r.exists,data:()=>r.data,metadata:{fromCache:false}});else next({docs:r.docs.map(d=>({id:d.id,data:()=>d.data})),metadata:{fromCache:false}});},0);return()=>{};};
    const db={collection:c=>({onSnapshot:(n)=>sub('col',c,n)}),
      doc:path=>({set:d=>window.__dbwrite('set',path,JSON.parse(JSON.stringify(d))).catch(e=>{throw {code:'invalid_argument',message:'refused'}}),
        update:d=>window.__dbwrite('update',path,JSON.parse(JSON.stringify(d))).catch(e=>{throw {code:'invalid_argument',message:'refused'}}),
        delete:()=>window.__dbwrite('delete',path,null),onSnapshot:(n)=>sub('doc',path,n)})};
    const me=o.mode==='mgr'?{id:'u_mgr',name:'Sidharth Pradhan',avatarUrl:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E',canEdit:true}:o.mode==='res'?{id:o.uid,name:'Resident Person',avatarUrl:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E',canEdit:false}:{id:null,name:'',avatarUrl:'',canEdit:false};
    const user={me:async()=>me,canEdit:async()=>me.canEdit,can:async()=>me.canEdit,profiles:async ids=>Object.fromEntries([].concat(ids).map(i=>[i,{id:i,name:i==='u_jordan'?'Jordan Real':'',avatarUrl:''}])),search:async q=>[{id:'u_jordan',name:'Jordan Real',avatarUrl:'',isMe:false}]};
    const sample=async(m,op)=>{const r=await window.__sample(m[m.length-1].content);if(r.error)throw r.error;op&&op.onText&&op.onText({text:r.text});return r;};
    window.claude={use:async n=>{if(o.mode==='out'&&n!=='sample')return null;return n==='db'?db:n==='user'?user:n==='sample'?(o.sample==='none'?null:sample):null;}};
  },{mode:opts.mode,uid:opts.uid,sample:typeof opts.sample==='string'?opts.sample:'fn'});
  await p.goto(FILE()+(opts.hash?'#'+opts.hash:''),{waitUntil:'domcontentloaded'});
  world.pages.push(p);
  await p.waitForTimeout(400);
  return {p,errs,ctx};
}
module.exports={open,World,seed,chromium};
