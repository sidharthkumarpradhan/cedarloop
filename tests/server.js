// Tiny static server for the tests: serves ../public and a stub /api/claude.
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..','public');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'};
function start(port=0){return new Promise(res=>{
  const srv=http.createServer((req,resp)=>{
    const u=new URL(req.url,'http://x');let p=u.pathname==='/'?'/index.html':u.pathname;
    const f=path.join(ROOT,path.normalize(p).replace(/^(\.\.[\/\\])+/,''));
    if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){resp.writeHead(404);return resp.end('not found');}
    resp.writeHead(200,{'Content-Type':TYPES[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(resp);
  });
  srv.listen(port,'127.0.0.1',()=>res({srv,base:'http://127.0.0.1:'+srv.address().port}));
});}
module.exports={start};
