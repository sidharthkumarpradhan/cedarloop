// Runs every CedarLoop test: API unit tests, the full functional suite, the
// public-demo end-to-end test, accessibility (axe, WCAG A/AA) and layout checks.
const {start}=require('./server');const {spawn}=require('child_process');
const run=(f,env)=>new Promise(res=>{const c=spawn(process.execPath,[f],{cwd:__dirname,env,stdio:'inherit'});c.on('exit',code=>res(code));});
(async()=>{
  const {srv,base}=await start();
  const env=Object.assign({},process.env,{BASE_URL:base});
  let failed=0;
  for(const f of ['api.test.js','suite.js','standalone.js','a11y.js','resp.js']){
    console.log('\n=== '+f+' ===');
    if(await run(f,env)!==0){failed++;console.log('>>> '+f+' FAILED');}
  }
  srv.close();
  console.log(failed?`\n${failed} test file(s) failed`:'\nAll test files passed');
  process.exit(failed?1:0);
})();
