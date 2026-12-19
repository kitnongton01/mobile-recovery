const {randomUUID,createHmac,timingSafeEqual}=require('node:crypto')
if(require('node:fs').existsSync('.env'))process.loadEnvFile('.env')
const db=require('./db.cjs')
const {CAMPUS_KEY,NU_ORIGIN='http://localhost:5173'}=process.env
const ttl=30*86400
function sign(value){return createHmac('sha256',CAMPUS_KEY).update('nu-session:'+value).digest('hex')}
function user(req){
 const token=(req.headers.cookie||'').split('; ').find(v=>v.startsWith('nu_guest='))?.slice(9)
 if(!token||!CAMPUS_KEY)return null
 const [uid,until,mac,role]=token.split('.')
 if(!/^[a-f0-9]{64}$/.test(mac)||!(Number(until)>Date.now()))return null
 if(!timingSafeEqual(Buffer.from(mac),Buffer.from(sign(uid+'.'+until+(role?'.'+role:'')))))return null
 return {uid,role:role==='tutor'?'tutor':'student'}
}
module.exports={user,async handle(req,res,path){
 const send=(data,status=200)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data))
 if(path.startsWith('/auth/'))return res.writeHead(302,{Location:'/?hall'}).end()
 const set=(value,age)=>res.setHeader('Set-Cookie','nu_guest='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(NU_ORIGIN.startsWith('https:')?'; Secure':''))
 if(req.method!=='POST'||req.headers['x-nu']!=='1'||req.headers['sec-fetch-site']==='cross-site')return send(null,403)
 try{
  let raw=''
  for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(null,413)}
  const args=JSON.parse(raw||'{}'),u=user(req)
  if(path==='/api/me')return send({user:u?{...await db(u.uid,'guest'),role:u.role}:null})
  if(path==='/api/demo'){
   const uid=u?.uid||randomUUID()
   await db(uid,'guest')
   const value=uid+'.'+(Date.now()+ttl*1000)
   set(value+'.'+sign(value),ttl)
   return send(true)
  }
  if(!u)return send(null,401)
  const action=path.slice(5)
  if(action==='role'){
   if(!['student','tutor'].includes(args.role))return send(null,400)
   const value=u.uid+'.'+(Date.now()+ttl*1000)
   set(value+'.'+sign(value+'.'+args.role)+'.'+args.role,ttl)
   return send(true)
  }
  if(u.role!=='tutor'&&(action==='create'||action==='live'||(action==='send'&&args.room!=null)))return send(null,403)
  if(action==='lesson'){
   const {room}=args
   if(typeof room!=='string'||!/^[-a-f0-9]{36}$/.test(room))return send(null,400)
   const state=await db(u.uid,'state',{room})
   const active=state.rooms.find(r=>r.id===room)
   if(!active||!active.link.startsWith('#watch=relay.'))return send(null,404)
   const key=process.env.SUPABASE_PUBLISHABLE_KEY
   if(!key?.startsWith('sb_publishable_'))return send(null,503)
   return send({key,url:process.env.SUPABASE_URL,channel:sign('lesson:'+room+':'+active.link)})
  }
  if(action==='name'){
   if(typeof args.name!=='string'||args.name.trim().length<2||args.name.trim().length>24||/[<>\x00-\x1f]/.test(args.name))return send(null,400)
   return send(await db(u.uid,'name',{name:args.name.trim()}))
  }
  if(action==='motion'||action==='leave'){
   const {zone,tab,pose}=args
   if(typeof zone!=='string'||zone.length>36||!/^[-a-f0-9]{36}$/.test(tab))return send(null,400)
   if(action==='motion'&&(!Array.isArray(pose)||pose.length!==11||!pose.every(Number.isFinite)||Math.abs(pose[0])>32||Math.abs(pose[1])>24||Math.abs(pose[2])>3.15||pose.slice(3).some((n,i)=>!Number.isInteger(n)||n<0||n>[1,1,2,2,2,4,2,2][i])))return send(null,400)
   if(action==='motion'){
    pose.push(Date.now(),tab)
    const result=await db(u.uid,action,{zone,tab,pose})
    if(args.stream===true&&!result.full&&process.env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')){
     result.stream={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY,topic:sign('movement:'+zone)}
    }
    return send(result)
   }
   return send(await db(u.uid,action,{zone,tab,pose}))
  }
  if(!['avatar','state','send','create','reply','read','live','close','logout'].includes(action))return send(null,404)
  if(action==='live'&&!/^#watch=[\w-]+\.[\w-]+$/.test(args.link))return send(null,400)
  if(action==='avatar'&&![0,1].includes(args.avatar))return send(null,400)
  const result=await db(u.uid,action,args)
  if(action==='logout')set('',0)
  return send(result)
 }catch(e){console.error('Campus request failed',e.name,e.message.slice(0,60));return send(null,503)}
}}
