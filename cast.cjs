// One current JPEG per live lesson, in memory only. Separate read/write capabilities.
const {randomBytes}=require('node:crypto')
const rooms=new Map()
const token=()=>randomBytes(24).toString('hex')
function expire(){
  for(const [id,r] of rooms)if(Date.now()-r.time>20000)rooms.delete(id)
}
setInterval(expire,5000).unref()
module.exports=function cast(req,res,path){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const end=(code,data)=>{res.writeHead(code);res.end(data)}
  if(req.headers.origin && !['http://'+req.headers.host,'https://'+req.headers.host].includes(req.headers.origin))return end(403)
  if(req.headers['x-lesson']!=='1')return end(403)
  expire()
  if(path==='/cast'&&req.method==='POST'){
    if(rooms.size>=16)return end(429)
    const id=token(),key=token()
    rooms.set(id,{key,time:Date.now(),seq:0})
    return end(201,JSON.stringify({id,key,lan:Object.values(require("node:os").networkInterfaces()).flat().find(a=>a.family==="IPv4"&&!a.internal&&/^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(a.address))?.address}))
  }
  const id=path.slice(6),r=rooms.get(id)
  if(!r)return end(404)
  if(req.method==='GET'){
    if(!r.frame||req.headers['x-seq']===String(r.seq))return end(204)
    res.setHeader('Content-Type','image/jpeg')
    res.setHeader('X-Seq',r.seq)
    return end(200,r.frame)
  }
  if(req.headers.authorization!=='Bearer '+r.key)return end(403)
  if(req.method==='DELETE'){rooms.delete(id);return end(204)}
  if(req.method!=='PUT'||req.headers['content-type']!=='image/jpeg')return end(400)
  const n=Number(req.headers['content-length'])
  if(!n||n>1500000)return end(413)
  const parts=[]
  req.on('data',b=>parts.push(b))
  req.on('end',()=>{
    const b=Buffer.concat(parts)
    if(b[0]!==255||b[1]!==216)return end(400)
    r.frame=b;r.seq++;r.time=Date.now();end(204)
  })
}
