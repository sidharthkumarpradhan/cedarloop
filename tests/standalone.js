// End-to-end tests of the public demo build: real runtime.js (no mocks),
// demo sign-in, privacy rules, Claude endpoint (stubbed at the network layer), reset.
const {chromium}=require('playwright');
const R=[];const T=(n,ok,d)=>R.push({n,ok:!!ok,d:d||''});
const BASE=process.env.BASE_URL;
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1360,height:900}});
 await ctx.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 const prompts=[];let reply='Hi Jordan, please send your October 2026 bank statement and November 2026 bank statement by the due date. You can upload them or bring them to the office.';
 await ctx.route('**/api/claude',async route=>{const body=JSON.parse(route.request().postData()||'{}');prompts.push(body);
   if(reply==='429')return route.fulfill({status:429,contentType:'application/json',body:JSON.stringify({error:'busy'})});
   const last=body.messages.at(-1).content;const text=/eligible to stay/.test(last)?'Needs Staff Review':reply;
   route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({text,truncated:false})});});
 const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{const u=m.location().url||'';if(m.type()==='error'&&!/fonts\.g/.test(u)&&!(/api\/claude/.test(u)&&/429/.test(m.text())))errs.push(m.text()+' '+u)});
 await p.goto(BASE+'/',{waitUntil:'domcontentloaded'});await p.waitForTimeout(500);
 let t=await p.innerText('#root');
 T('Landing shows demo sign-in (no claude.ai wording)',/Sign in as Compliance Manager/.test(t)&&!/claude\.ai/.test(t));
 T('runtime.js loaded and standalone flag set',await p.evaluate(()=>window.CEDARLOOP_STANDALONE===true));
 // signed-out visitor can read nothing
 T('Signed-out visitor cannot read any data',await p.evaluate(async()=>{const db=await claude.use('db');const s=await db.collection('units').get();const d=await db.doc('docs/4b-tax').get();return s.size===0&&!d.exists;}));
 // manager login
 await p.click('[data-act="demoLogin"][data-role="manager"]');await p.waitForLoadState();await p.waitForTimeout(600);
 t=await p.innerText('#content');
 T('Manager login lands on dashboard',/Signed in as\s*Compliance Manager/.test(t)&&/5 files need attention/.test(t));
 T('Seeded dates relative to today (55 / 75 days for 2A)',/Ana Torres\s+\S+ \d+, \d{4}\s+55 days\s+\S+ \d+, \d{4}\s+75 days/.test(t),t.match(/Ana Torres[^\n]*/)?.[0]);
 T('Residents & Access hidden in demo',await p.locator('a[href="#access"]').count()===0);
 await p.evaluate(()=>location.hash='renewals');await p.waitForTimeout(500);
 T('Renewal drafts created (3)',await p.locator('[data-act="approveNotice"]').count()===3);
 await p.locator('.notice',{hasText:'Priya Shah'}).locator('[data-act="approveNotice"]').click();await p.waitForTimeout(300);
 // AI follow-up
 await p.evaluate(()=>location.hash='ai');await p.waitForTimeout(400);
 await p.locator('tr',{hasText:'Jordan Lee'}).locator('[data-act="draftFU"]').click();await p.waitForTimeout(600);
 const pr=prompts.at(-1)?.messages?.at(-1)?.content||'';
 T('Follow-up request goes to /api/claude with spec prompt and no income',pr.startsWith('You are the follow-up assistant')&&!/38,?500|45,?000/.test(pr.split('---')[1]||''));
 T('Draft saved for review',/Waiting for your review/.test(await p.innerText('#content'))&&await p.locator('.notice',{hasText:'Jordan Lee'}).count()>=1);
 const fuId=await p.locator('.notice',{hasText:'Missing documents follow-up'}).locator('[data-act="approveNotice"]').getAttribute('data-id');
 await p.fill('#ta-'+fuId+'-message','Hi Jordan, friendly reminder from the Cedar Loop office: please send both bank statements.');
 await p.click('[data-act="approveNotice"][data-id="'+fuId+'"]');await p.waitForTimeout(300);
 await p.fill('#rq','Hi, this is Jordan in 4B. My hours went up this month. Am I still eligible to stay?');await p.click('[data-act="draftReply"]');await p.waitForTimeout(600);
 T('Eligibility question → Needs Staff Review, no reply',await p.locator('.notice.nsr').count()===1&&/Eligibility question: staff must decide\./.test(await p.innerText('.notice.nsr')));
 reply='429';await p.locator('tr',{hasText:'Morgan Ellis'}).locator('[data-act="draftFU"]').click();await p.waitForTimeout(500);
 T('Rate-limit from server shows friendly message',/busy/i.test(await p.innerText('#toast')));reply='ok';
 // resident login: Jordan
 await p.click('[data-act="demoLogout"]');await p.waitForLoadState();await p.waitForTimeout(400);
 await p.selectOption('#demoRes','4B');await p.click('[data-act="demoLogin"][data-role="resident"]');await p.waitForLoadState();await p.waitForTimeout(600);
 t=await p.innerText('#root');
 T('Resident login shows own home',/Welcome home, Jordan/.test(t));
 T('Resident sees approved follow-up only',/friendly reminder from the Cedar Loop office/.test(t)&&!/Needs Staff Review|eligible|Eligibility/.test(t));
 T('Resident page has no income, limits or other residents',!/\$|income|limit|Ana|Priya|Sam Rivera|Morgan/i.test(t));
 const leak=await p.evaluate(async()=>{const db=await claude.use('db');const out={};for(const c of ['units','docs','notices','files','residents'])out[c]=(await db.collection(c).get()).size;out.other=(await db.doc('residents/demo-2a').get()).exists;out.own=(await db.doc('residents/demo-4b').get()).data();
   let w1='ok';try{await db.doc('docs/4b-oct').update({status:'Received by Staff'});w1='WROTE';}catch(e){w1='refused'}
   let w2='ok';try{await db.doc('residents/demo-2a').update({requests:['2a-tax']});w2='WROTE';}catch(e){w2='refused'}return {out,w1,w2};});
 T('Resident cannot list staff collections',Object.entries(leak.out).filter(([k])=>k!=='other'&&k!=='own').every(([k,v])=>v===0),JSON.stringify(leak.out));
 T('Resident cannot read another resident record',leak.out.other===false);
 T('Resident record has no income/limit/drafts',!/income|limit|Draft|Needs Staff|staffNote/i.test(JSON.stringify(leak.out.own)),JSON.stringify(leak.out.own).slice(0,200));
 T('Resident cannot change staff data or others',leak.w1==='refused'&&leak.w2==='refused');
 await p.evaluate(()=>location.hash='my-docs');await p.waitForTimeout(300);
 await p.locator('.item',{hasText:'November 2026'}).locator('[data-act="resSubmit"]').click();await p.waitForTimeout(400);
 T('Resident Mark as Submitted works',/Submitted\. The office is reviewing it\./.test(await p.locator('.item',{hasText:'November 2026'}).innerText()));
 for(const h of ['overview','recerts','ai','unit-2a']){await p.evaluate(h=>location.hash=h,h);await p.waitForTimeout(250);}
 T('Resident cannot open staff pages by URL',/Welcome home, Jordan/.test(await p.innerText('#content')));
 // Priya sees her approved renewal notice; Ana sees none
 await p.click('[data-act="demoLogout"]');await p.waitForLoadState();await p.waitForTimeout(300);
 await p.selectOption('#demoRes','12C');await p.click('[data-act="demoLogin"][data-role="resident"]');await p.waitForLoadState();await p.waitForTimeout(500);
 T('Priya sees her approved 30-day renewal notice',/Renewal 30 Day/.test(await p.innerText('#root')));
 await p.click('[data-act="demoLogout"]');await p.waitForLoadState();await p.waitForTimeout(300);
 await p.selectOption('#demoRes','2A');await p.click('[data-act="demoLogin"][data-role="resident"]');await p.waitForLoadState();await p.waitForTimeout(500);
 T('Ana (draft only) sees no notices',/No notices right now/.test(await p.innerText('#root')));
 // manager sees Jordan's submission applied
 await p.click('[data-act="demoLogout"]');await p.waitForLoadState();await p.waitForTimeout(300);
 await p.click('[data-act="demoLogin"][data-role="manager"]');await p.waitForLoadState();await p.waitForTimeout(900);
 await p.evaluate(()=>location.hash='recerts');await p.waitForTimeout(400);
 T('Manager sees resident submission',/Submitted by Resident/.test(await p.locator('.card',{hasText:'Jordan Lee'}).first().innerText()));
 const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('cedarloop-demo-data-v1')).docs['docs/4b-nov'].status);
 T('Submission saved to the document record',stored==='Submitted by Resident',stored);
 // reset
 await p.click('.side [data-act="demoReset"]');await p.waitForTimeout(700);
 const after=await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('cedarloop-demo-data-v1')).docs;return {nov:d['docs/4b-nov'].status,notices:Object.keys(d).filter(k=>k.startsWith('notices/')).map(k=>d[k].status)};});
 T('Reset restores sample data and re-creates fresh drafts',after.nov==='Requested'&&after.notices.length===0||after.notices.every(s=>s==='Draft'),JSON.stringify(after));
 // persistence across reload
 await p.reload();await p.waitForTimeout(600);T('Login persists across reload',/Compliance Manager/.test(await p.innerText('#root')));
 // second tab sees live changes
 const p2=await ctx.newPage();await p2.goto(BASE+'/#renewals',{waitUntil:'domcontentloaded'});await p2.waitForTimeout(700);
 await p.evaluate(()=>location.hash='renewals');await p.waitForTimeout(500);
 await p.selectOption('select[data-code="9D"]','Renewed');await p.waitForTimeout(600);
 T('Change in one tab appears in another',await p2.locator('select[data-code="9D"]').inputValue()==='Renewed');
 T('No runtime/console errors',errs.length===0,errs.slice(0,3).join(' | '));
 await b.close();
 const fail=R.filter(x=>!x.ok);for(const x of R)console.log((x.ok?'PASS':'FAIL')+' '+x.n+(x.ok?'':'  :: '+x.d));
 console.log(`\nStandalone: ${R.length-fail.length}/${R.length} passed`);if(fail.length)process.exitCode=1;
})().catch(e=>{console.error('CRASH',e);process.exit(1)});
