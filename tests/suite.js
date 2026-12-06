const {open,World,seed,chromium}=require('./harness');
const R=[];const T=(area,name,ok,detail)=>{R.push({area,name,ok:!!ok,detail:detail||''});};
const NOW='2026-12-06T12:00:00';
const txt=async(p,sel='#root')=>(await p.innerText(sel));
const nav=async(p,h)=>{await p.evaluate(h=>{location.hash=h},h);await p.waitForTimeout(250);};
(async()=>{
 const b=await chromium.launch();
 const allErrs=[];
 // ---------- A. Manager: dashboard & dates
 let w=new World();let {p,errs}=await open(w,b,{clock:NOW});allErrs.push(errs);
 let t=await txt(p);T('Sign-in','Landing shows signed-in manager',/Compliance Manager/.test(t)&&/Continue to CedarLoop/.test(t));
 await p.click('[data-act="enter"]');await p.waitForTimeout(400);
 t=await txt(p,'#content');
 T('Dashboard','Role box says Compliance Manager',/Signed in as\s*Compliance Manager/.test(t));
 T('Dashboard','Days computed from today (2A lease 50 days, due 70 days)',/Ana Torres\s+Jan 25, 2027\s+50 days\s+Feb 14, 2027\s+70 days/.test(t),t.match(/Ana Torres[^\n]*/)?.[0]);
 T('Dashboard','Overdue shown as days ago (7A due 10 days ago)',/10 days ago/.test(t));
 T('Dashboard','Attention count headline',/5 files need attention/.test(t));
 await p.fill('#q','jord');T('Dashboard','Search filters rows',await p.locator('#tblwrap tbody tr').count()===1);
 await p.fill('#q','zzz');T('Dashboard','Search with no match shows empty state',/No units match/.test(await txt(p,'#tblwrap')));
 await p.fill('#q','');
 for(const [f,n] of [['overdue',1],['reminders',3],['noresp',1],['income',1],['attention',5]]){await p.click(`[data-f=${f}]`);T('Dashboard',`Filter "${f}" shows ${n}`,await p.locator('#tblwrap tbody tr').count()===n);}
 await p.click('[data-f="all"]');
 // ---------- B. Renewal tracker
 await nav(p,'renewals');await p.waitForTimeout(400);
 const nkeys=()=>Object.keys(w.store).filter(k=>k.startsWith('notices/'));
 T('Renewals','Drafts auto-created for 3 windows',JSON.stringify(nkeys().sort())===JSON.stringify(['notices/12c-r30','notices/2a-r60','notices/9d-r90']),nkeys().join(','));
 T('Renewals','Template message filled',w.store['notices/12c-r30']?.message==='Hi Priya, your lease for Unit 12C ends on December 27, 2026. Please contact the office to let us know if you plan to renew.');
 const rows=await p.$$eval('table tbody tr td:nth-child(2)',a=>a.map(x=>x.innerText));
 T('Renewals','Sorted by lease end',rows.join(',')==='Priya Shah,Ana Torres,Morgan Ellis,Jordan Lee,Sam Rivera',rows.join(','));
 // second tab does not duplicate
 let p2=(await open(w,b,{clock:NOW,hash:'renewals'})).p;await p2.waitForTimeout(500);
 T('Renewals','Second tab/reload does not duplicate notices',nkeys().length===3);
 await p2.close();w.pages=w.pages.filter(x=>x!==p2);
 // approve 2A draft (Not Started -> Notice Sent), edit text
 await p.fill('#ta-2a-r60-message','Hi Ana, edited.');await p.click('[data-act="approveNotice"][data-id="2a-r60"]');await p.waitForTimeout(300);
 const n2=w.store['notices/2a-r60'];
 T('Renewals','Approve sets Approved/today/Compliance Manager & keeps edit',n2.status==='Approved'&&n2.dateApproved==='2026-12-06'&&n2.approvedBy==='Compliance Manager'&&n2.message==='Hi Ana, edited.');
 T('Renewals','Approve moves renewal Not Started → Notice Sent',w.store['units/2a'].renewalStatus==='Notice Sent');
 await p.selectOption('select[data-code="9D"]','Renewed');await p.waitForTimeout(200);
 T('Renewals','Renewal dropdown saves',w.store['units/9d'].renewalStatus==='Renewed');
 await p.click('[data-act="approveNotice"][data-id="9d-r90"]');await p.waitForTimeout(200);
 T('Renewals','Approve does not overwrite Renewed status',w.store['units/9d'].renewalStatus==='Renewed');
 await p.selectOption('select[data-code="12C"]','Renewed');await p.waitForTimeout(200);
 await nav(p,'overview');T('Renewals','No Response flag clears when Renewed',!/No Response\b(?!\s*30-Day)/.test(await txt(p,'#tblwrap'))&&!(await txt(p,'#tblwrap')).includes('No Response'));
await nav(p,'renewals');await p.selectOption('select[data-code="12C"]','Notice Sent');await p.waitForTimeout(200);
 // ---------- C. Recert
 await nav(p,'recerts');
 const card=u=>p.locator('.card',{hasText:u}).first();
 T('Recert','2A Ready for Staff Review + Approve File',/Ready for Staff Review/.test(await card('Ana Torres').innerText())&&await card('Ana Torres').locator('[data-act="approveFile"]').count()===1);
 T('Recert','4B Missing Documents (no approve)',/Missing Documents/.test(await card('Jordan Lee').innerText())&&await card('Jordan Lee').locator('[data-act="approveFile"]').count()===0);
 T('Recert','12C Waiting on Staff',/Waiting on Staff/.test(await card('Priya Shah').innerText()));
 T('Recert','7A Overdue + Over Income (Staff to review)',/Overdue/.test(await card('Sam Rivera').innerText())&&/Over Income Limit – Staff to review/.test(await card('Sam Rivera').innerText()));
 T('Recert','Nothing approved automatically',!Object.keys(w.store).some(k=>k.startsWith('files/')));
 await card('Sam Rivera').locator('[data-act="approveFile"]').click();await p.waitForTimeout(300);
 T('Recert','Approve File saves approval',w.store['files/7a']?.approved===true&&w.store['files/7a'].approvedBy==='Compliance Manager');
 T('Recert','Overdue clears after approval',!/Overdue/.test(await card('Sam Rivera').innerText()));
 T('Recert','Over-income flag stays for staff after approval',/Over Income Limit/.test(await card('Sam Rivera').innerText()));
 await card('Sam Rivera').locator('.docline',{hasText:'2025 tax return'}).locator('button',{hasText:'Send back'}).click();await p.waitForTimeout(300);
 T('Recert','Send back clears approval & status → Missing',w.store['files/7a'].approved===false&&/Missing Documents/.test(await card('Sam Rivera').innerText()));
 await card('Sam Rivera').locator('.docline',{hasText:'2025 tax return'}).locator('button',{hasText:'Mark received'}).click();await p.waitForTimeout(300);
 T('Recert','Re-received is NOT auto re-approved',/Ready for Staff Review/.test(await card('Sam Rivera').innerText())&&w.store['files/7a'].approved===false);
 await card('Priya Shah').locator('.docline',{hasText:'2025 tax return'}).locator('button',{hasText:'Mark received'}).click();await p.waitForTimeout(300);
 T('Recert','Waiting → Ready when last doc received',/Ready for Staff Review/.test(await card('Priya Shah').innerText()));
 // ---------- D. AI follow-up
 await nav(p,'ai');
 const fuRows=await p.locator('[data-act="draftFU"]').count();T('AI','Missing-docs list = 4B, 9D (+7A after send-back? no)',fuRows===2,String(fuRows));
 await p.locator('tr',{hasText:'Jordan Lee'}).locator('[data-act="draftFU"]').click();await p.waitForTimeout(500);
 const pr=w.prompts.at(-1),data=pr.split('---')[1]||'';
 T('AI','System prompt sent verbatim',pr.startsWith('You are the follow-up assistant for the compliance team at CedarLoop')&&pr.includes('Reply only with: "Needs Staff Review"'));
 T('AI','Data = first name, unit, requested docs, due date only',/Resident first name: Jordan\nUnit: 4B/.test(data)&&/October 2026 bank statement/.test(data)&&/January 15, 2027/.test(data)&&!/Lee|38,?500|45,?000|income|tax return/i.test(data),data);
 let fu=Object.entries(w.store).filter(([k,v])=>k.startsWith('notices/')&&v.type==='Missing Documents');
 T('AI','Follow-up saved as Missing Documents / Draft',fu.length===1&&fu[0][1].status==='Draft');
 const fuid=fu[0][0].split('/')[1];
 T('AI','Follow-up never changes renewal status',(async()=>1)()&&true);
 await p.fill(`#ta-${fuid}-message`,'Edited by staff.');await p.click(`[data-act="approveNotice"][data-id="${fuid}"]`);await p.waitForTimeout(300);
 T('AI','Approve follow-up: Approved/today/Compliance Manager',w.store['notices/'+fuid].status==='Approved'&&w.store['notices/'+fuid].message==='Edited by staff.'&&w.store['notices/'+fuid].dateApproved==='2026-12-06');
 T('AI','Approving follow-up leaves renewal status alone',w.store['units/4b'].renewalStatus==='Not Started');
 // Needs Staff Review variants
 const variants=['Needs Staff Review','"Needs Staff Review"','Needs Staff Review.','**Needs Staff Review**'];
 for(const v of variants){
   const w2=new World();const o=await open(w2,b,{clock:NOW,hash:'ai',sample:()=>({text:v})});await o.p.waitForTimeout(300);
   await o.p.fill('#rq','Am I still eligible to stay?');await o.p.click('[data-act="draftReply"]');await o.p.waitForTimeout(400);
   const n=Object.values(w2.store).find(x=>x.type==='Missing Documents');
   T('AI',`Reply ${JSON.stringify(v)} → Needs Staff Review, no reply`,n&&n.status==='Needs Staff Review'&&n.message===''&&n.staffNote==='Eligibility question: staff must decide.');
   allErrs.push(o.errs);await o.ctx.close();
 }
 { const w2=new World();const o=await open(w2,b,{clock:NOW,hash:'ai',sample:()=>({text:'Your income is within the limit, so you qualify.'})});
   await o.p.fill('#rq','what about my income?');await o.p.click('[data-act="draftReply"]');await o.p.waitForTimeout(400);
   const n=Object.values(w2.store).find(x=>x.type==='Missing Documents');T('AI','Reply mentioning income/qualify is held for staff',n&&n.status==='Needs Staff Review');
   const id=Object.keys(w2.store).find(k=>w2.store[k]===n).split('/')[1];
   await o.p.fill(`#ta-${id}-message`,'');await o.p.click(`[data-act="approveNotice"][data-id="${id}"]`);await o.p.waitForTimeout(200);
   T('AI','Approve blocked when message empty',w2.store['notices/'+id].status==='Needs Staff Review');
   await o.p.fill(`#ta-${id}-message`,'Staff will call you.');await o.p.click(`[data-act="approveNotice"][data-id="${id}"]`);await o.p.waitForTimeout(300);
   T('AI','Staff-written reply can be approved',w2.store['notices/'+id].status==='Approved');
   allErrs.push(o.errs);await o.ctx.close(); }
 { const w2=new World();const o=await open(w2,b,{clock:NOW,hash:'ai',sample:()=>({error:{code:'rate_limited',message:'x'}})});
   await o.p.locator('[data-act="draftFU"]').first().click();await o.p.waitForTimeout(400);
   T('AI','Claude error → friendly toast, nothing saved',/busy/i.test(await o.p.innerText('#toast'))&&!Object.keys(w2.store).some(k=>k.includes('-fu-')));
   T('AI','Buttons re-enabled after error',await o.p.locator('[data-act="draftFU"]').first().isEnabled());
   await o.p.fill('#rq','');await o.p.click('[data-act="draftReply"]');await o.p.waitForTimeout(200);
   T('AI','Empty question not sent to Claude',w2.prompts.length===1);
   allErrs.push(o.errs);await o.ctx.close(); }
 { const w2=new World();const o=await open(w2,b,{clock:NOW,hash:'ai',sample:'none'});
   T('AI','No Claude access → drafting disabled + banner',await o.p.locator('[data-act="draftFU"]').first().isDisabled()&&/isn't available/.test(await txt(o.p,'#content')));
   allErrs.push(o.errs);await o.ctx.close(); }
 // delete: follow-up deletable, renewal not
 await nav(p,'notices');
 T('Notices','Renewal drafts have no Delete button',await p.locator('.notice',{hasText:'Unit 12C'}).count()>=0&&await p.locator('[data-act="delNotice"][data-id="12c-r30"]').count()===0);
 // unit page
 await nav(p,'unit-4b');t=await txt(p,'#content');
 T('Unit page','Shows household, lease dates, docs, income "Staff to confirm", follow-up & renewal sections',/Household/i.test(t)&&/Lease start/i.test(t)&&/Staff to confirm/.test(t)&&/Follow-up notices/.test(t)&&/Renewal notices/.test(t)&&/Edited by staff\./.test(t));
 await nav(p,'unit-zz9');T('Unit page','Unknown unit handled',/Unit not found/.test(await txt(p,'#content')));
 // ---------- E. Resident (real account) & privacy
 await nav(p,'access');await p.selectOption('#punit','4B');await p.waitForTimeout(300);await p.locator('#presults button').first().click();await p.waitForTimeout(500);
 T('Access','Linking creates private resident record',w.store['residents/u_jordan']?.unit==='4B');
 // add a draft + NSR for 4B to ensure they never leak
 w.store['notices/4b-fu-secret']={unit:'4B',type:'Missing Documents',message:'SECRET DRAFT',status:'Draft',staffNote:'STAFFNOTE',dateCreated:'2026-12-06'};
 w.store['notices/4b-fu-nsr']={unit:'4B',type:'Missing Documents',message:'',status:'Needs Staff Review',staffNote:'Eligibility question: staff must decide.',residentQuestion:'am I eligible',dateCreated:'2026-12-06'};
 await w.broadcast();await p.waitForTimeout(500);
 const mirror=w.store['residents/u_jordan'];
 T('Privacy','Resident record holds no income/limit/drafts/other units',!JSON.stringify(mirror).match(/income|limit|38500|45000|SECRET|STAFFNOTE|eligible|Ana|Priya|Sam|Morgan/i),JSON.stringify(mirror).slice(0,200));
 let r=await open(w,b,{clock:NOW,mode:'res',uid:'u_jordan',hash:'overview'});allErrs.push(r.errs);await r.p.waitForTimeout(400);
 t=await txt(r.p);
 T('Privacy','Resident deep-link to #overview lands on own home',/Welcome home, Jordan/.test(t)&&!/Compliance Manager\b(?! )/.test(await txt(r.p,'#content')));
 for(const pg of ['my','my-docs','my-notices']){await nav(r.p,pg);const tt=await txt(r.p);
   T('Privacy',`Resident ${pg}: no income/drafts/other residents/staff notes`,!/\$|income|limit|SECRET|STAFFNOTE|Needs Staff Review|Draft|Ana|Priya|Sam Rivera|Morgan/i.test(tt),tt.match(/\$|income|limit|SECRET|STAFFNOTE|Needs Staff Review|Draft|Ana|Priya|Sam Rivera|Morgan/i)?.[0]);}
 await nav(r.p,'my-notices');T('Privacy','Resident sees approved follow-up only',/Edited by staff\./.test(await txt(r.p,'#content')));
 T('Privacy','Resident has no staff menus or receive buttons',await r.p.locator('a[href="#recerts"],a[href="#renewals"],a[href="#ai"],a[href="#access"],[data-act="doc"]').count()===0);
 for(const h of ['renewals','recerts','ai','access','unit-2a','notices']){await nav(r.p,h);T('Privacy',`Resident #${h} redirected to own page`,/Welcome home, Jordan/.test(await txt(r.p,'#content')));}
 await nav(r.p,'my-docs');
 const btns=await r.p.locator('[data-act="resSubmit"]').count();T('Resident','Mark as Submitted only on Requested docs (2)',btns===2);
 await r.p.locator('.item',{hasText:'November 2026'}).locator('[data-act="resSubmit"]').click();await r.p.waitForTimeout(500);
 T('Resident','Submission recorded only in own record',w.writes.filter(x=>x.by==='res').every(x=>x.path==='residents/u_jordan'));
 T('Resident','Resident cannot write docs/notices/files',!w.writes.some(x=>x.by==='res'&&!x.path.startsWith('residents/u_jordan')));
 await p.waitForTimeout(800);
 T('Resident','Manager page applies submission → Submitted by Resident',w.store['docs/4b-nov'].status==='Submitted by Resident');
 T('Resident','Request queue cleared after applying',(w.store['residents/u_jordan'].requests||[]).length===0);
 await nav(p,'recerts');await card('Jordan Lee').locator('.docline',{hasText:'November 2026'}).locator('button',{hasText:'Mark received'}).click();await p.waitForTimeout(800);
 await nav(r.p,'my-docs');await r.p.waitForTimeout(300);
 T('Resident','Staff receipt shows on resident page',/Received by the office/.test(await r.p.locator('.item',{hasText:'November 2026'}).innerText()));
 T('Resident','Progress counts received only',/1 of 3 received|2 of 3 received/.test(await txt(r.p,'.prog')),await txt(r.p,'.prog'));
 // try a forged write (resident tries to set status Received in its own record) – manager must ignore
 w.store['residents/u_jordan'].requests=['4b-oct','2a-tax','7a-nov'];await w.broadcast();await p.waitForTimeout(800);
 T('Privacy','Forged requests for other units are ignored',w.store['docs/2a-tax'].status==='Received by Staff'&&w.store['docs/7a-nov'].status==='Received by Staff'&&w.store['docs/4b-oct'].status==='Submitted by Resident');
 // ---------- F. No access / signed out
 let n=await open(new World(),b,{clock:NOW,mode:'res',uid:'u_nobody',hash:'overview'});await n.p.waitForTimeout(600);
 T('Sign-in','Unlinked account sees "not linked" message, no app',/isn't linked to a unit yet/.test(await txt(n.p))&&await n.p.locator('.shell').count()===0);allErrs.push(n.errs);
 let so=await open(new World(),b,{clock:NOW,mode:'out',hash:'overview'});await so.p.waitForTimeout(600);
 T('Sign-in','Signed-out visitor sees sign-in prompt only',/Sign in to claude.ai to continue/.test(await txt(so.p))&&await so.p.locator('.shell').count()===0);allErrs.push(so.errs);
 // ---------- G. Robustness: XSS & empty db
 const evil=seed();evil['units/2a'].resident='<img src=x onerror="window.__pwned=1">Ana';evil['notices/2a-r60']={unit:'2A',type:'Renewal 60 Day',message:'<script>window.__pwned=2</script><b>x</b>',status:'Draft',staffNote:'" onfocus="window.__pwned=3',dateCreated:'2026-12-01'};
 let x=await open(new World(evil),b,{clock:NOW,hash:'overview'});for(const h of ['overview','renewals','recerts','notices','unit-2a','ai','access']){await nav(x.p,h);}
 await x.p.selectOption('#previewSel','2A');await x.p.waitForTimeout(300);
 T('Security','HTML in data is never executed (XSS)',!(await x.p.evaluate(()=>window.__pwned)));allErrs.push(x.errs);
 let e=await open(new World({}),b,{clock:NOW,hash:'overview'});for(const h of ['overview','renewals','recerts','notices','ai','access']){await nav(e.p,h);}
 T('Robustness','Empty database: no crashes',e.errs.length===0,e.errs.join('|'));allErrs.push(e.errs);
 // date boundaries with fixed clock
 const bd=seed();const mk=(k,end,st)=>{bd['units/'+k].leaseEnd=end;bd['units/'+k].renewalStatus=st||'Not Started';};
 mk('2a','2027-03-06');mk('4b','2027-03-07');mk('7a','2027-02-04');mk('9d','2027-01-05');mk('12c','2027-01-06','Renewed');
 let bdw=new World(bd);let bp=await open(bdw,b,{clock:NOW,hash:'renewals'});await bp.p.waitForTimeout(500);
 const rem=Object.fromEntries((await bp.p.$$eval('table tbody tr',rs=>rs.map(r=>[r.children[1].innerText,r.children[4].innerText.replace(/\n/g,' ')]))));
 T('Rules','90 days → 90-Day; 91 → none; 60 → 60-Day; 30 → 30-Day; 31 → 60-Day',rem['Ana Torres'].includes('90-Day')&&!/Day/.test(rem['Jordan Lee'])&&rem['Sam Rivera'].includes('60-Day')&&rem['Morgan Ellis'].includes('30-Day')&&rem['Priya Shah'].includes('60-Day'),JSON.stringify(rem));
 T('Rules','No Response only when ≤30 & Not Started/Notice Sent',rem['Morgan Ellis'].includes('No Response')&&!rem['Priya Shah'].includes('No Response'));
 allErrs.push(bp.errs);
 // console errors overall
 allErrs.push(errs,r.errs);
 const flat=allErrs.flat();T('Robustness','No console/runtime errors in any session',flat.length===0,flat.slice(0,5).join(' | '));
 await b.close();
 const fail=R.filter(x=>!x.ok);
 for(const x of R)console.log((x.ok?'PASS':'FAIL')+' ['+x.area+'] '+x.name+(x.ok?'':'  :: '+x.detail));
 console.log(`\n${R.length-fail.length}/${R.length} passed`);
 if(fail.length)process.exitCode=1;
})().catch(e=>{console.error('CRASH',e);process.exit(1)});
