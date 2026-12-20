const campus=require('./campus.cjs')
const hall=require("./hall.cjs")
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const types = {'.mp4':'video/mp4','.webp':'image/webp','.woff2':'font/woff2','.mjs':'text/javascript','.wasm':'application/wasm','.png':'image/png','.pdf':'application/pdf','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.glb':'model/gltf-binary'};
const server = http.createServer((req,res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url,'http://localhost').pathname); }
  catch { res.writeHead(400).end(); return; }
  if(url.startsWith('/api/')||url.startsWith('/auth/'))return campus.handle(req,res,url)
  if(url.startsWith('/hall/')&&!campus.user(req))return res.writeHead(401).end()
  if(url==="/hall/sync" ||url==="/hall/leave")return hall(req,res,url)
  if(!/^\/assets\/pdf\/(?:[a-z_]+\/)?[a-zA-Z0-9_.-]+$/.test(url)&&!["/","/index.html","/classroom.js","/lesson.js","/lesson.css","/notebook.js","/app-share.js"].includes(url)&&!/^\/assets\/[a-zA-Z0-9_.-]+\.(js|png|webp|mp4|css|woff2|glb|txt|pdf)$/.test(url)){res.writeHead(404).end();return;}
  const file = path.resolve(root, '.' + (url === '/' ? '/index.html' : url));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file,(err,data)=>{
    if(err){res.writeHead(404).end('Not found');return;}
    res.writeHead(200,{'Content-Type':types[path.extname(file)] || 'application/octet-stream'});
    res.end(data);
  });
});
if(process.env.NU_DEMO==='1')require('./local-stream.cjs').attach(server,campus)
const port = Number(process.env.PORT || 5173);
server.listen(port,process.env.NU_DEMO==='1'?'127.0.0.1':'0.0.0.0',()=>console.log('NU Connect: http://localhost:'+port));
