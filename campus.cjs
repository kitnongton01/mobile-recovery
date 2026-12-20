const {randomUUID,createHmac,timingSafeEqual}=require('node:crypto')
if(require('node:fs').existsSync('.env'))process.loadEnvFile('.env')
const db=require('./db.cjs')
const {CAMPUS_KEY,NU_ORIGIN='http://localhost:5173'}=process.env
const cookie=process.env.NU_DEMO==='1'?'nu_preview_'+(process.env.PORT||5198)+'=':'nu_guest='
const ttl=30*86400
function sign(value){return createHmac('sha256',CAMPUS_KEY).update('nu-account:'+value).digest('hex')}
function user(req){
 const token=(req.headers.cookie||'').split('; ').find(v=>v.startsWith(cookie))?.slice(cookie.length)
 if(!token||!CAMPUS_KEY)return null
 const [uid,until,mac,kind]=token.split('.')
 if(!/^[a-f0-9]{64}$/.test(mac)||!(Number(until)>Date.now()))return null
 if(!timingSafeEqual(Buffer.from(mac),Buffer.from(sign(uid+'.'+until+(kind==='guest'?'.guest':'')))))return null
 return {uid,guest:kind==='guest'}
}
module.exports={user,async handle(req,res,path){
 const send=(data,status=200)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data))
 if(path.startsWith('/auth/'))return res.writeHead(302,{Location:'/?hall'}).end()
 const set=(value,age)=>res.setHeader('Set-Cookie',cookie+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(NU_ORIGIN.startsWith('https:')?'; Secure':''))
 if(req.method!=='POST'||req.headers['x-nu']!=='1'||req.headers['sec-fetch-site']==='cross-site')return send(null,403)
 try{
  let raw=''
  for await(const chunk of req){raw+=chunk;if(raw.length>(path==='/api/upload'?2800000:4096))return send(null,413)}
  const args=JSON.parse(raw||'{}'),u=user(req)
  const action=path.slice(5)
  const sandbox=process.env.NU_DEMO==='1'
  if(action==='me'){
   const account=u?await db(u.uid,'account'):null
   if(account){account.guest=u.guest;account.role=await db(u.uid,'role');account.tutor=account.role==='tutor';delete account.balance}
   return send({user:account,sandbox,fixtures:sandbox&&process.env.NU_LOCAL_FIXTURES==='1'})
  }
  if(action==='setRole'){
   if(!u||!['student','tutor'].includes(args.role))return send(false,403)
   return send(await db(u.uid,'setRole',{role:args.role}))
  }
  if(sandbox&&process.env.NU_LOCAL_FIXTURES==='1'){
   if(action==='preview'&&!u){
    const id=randomUUID()
    await db(id,'register',{login:'preview:'+id,salt:'',verifier:'',sandbox})
    await db(id,'profile',{display:'Sky',name:'Sky Demo',student:'00000000',faculty:'คณะวิทยาศาสตร์',department:'เคมี',year:'2'})
    await db(id,'avatar',{avatar:0})
    await db(id,'setRole',{role:'tutor'})
    const value=id+'.'+(Date.now()+ttl*1000)
    set(value+'.'+sign(value),ttl)
    return send(true)
   }

  }
  if(action==='guest'&&!u){
   const id=randomUUID()
   await db(id,'register',{login:'guest:'+id,salt:'',verifier:'',sandbox:false})
   await db(id,'profile',{display:'Guest '+id.slice(0,4),name:'Guest',student:'00000',faculty:'คณะวิทยาศาสตร์',department:'เคมี',year:'1'})
   const value=id+'.'+(Date.now()+86400000)+'.guest'
   set(value.split('.').slice(0,2).join('.')+'.'+sign(value)+'.guest',86400)
   return send(true)
  }
  if(u?.guest&&!['lesson','lessonSummary','demoWallet','deposit','withdraw','payments','payConfirm','setRole','create','start','lock','note','live','close','upload','me','avatar','logout','motion','leave','join','friends','feed','reply','state','send','read','files','download','depart'].includes(action))return send(false,403)
  if(action==='login'||action==='register'){
   const login=String(args.login||'').trim().toLowerCase()
   if(!/^[a-z0-9._@-]{3,80}$/.test(login)||typeof args.password!=='string'||args.password.length<8||args.password.length>128)return send(false,400)
   const id=randomUUID()
   const record=action==='login'?await db(id,'credentials',{login}):null
   const salt=record?.salt||randomUUID()
   const verifier=await require('node:util').promisify(require('node:crypto').pbkdf2)(args.password,salt,600000,32,'sha256')
   if(action==='register'){
    try{await db(id,'register',{login,salt,verifier:verifier.toString('hex'),sandbox})}
    catch(e){if(e.message==='23505')return send(false);throw e}
   }else if(!record||!timingSafeEqual(verifier,Buffer.from(record.verifier,'hex')))return send(false)
   const value=(record?.uid||id)+'.'+(Date.now()+ttl*1000)
   set(value+'.'+sign(value),ttl)
   return send(true)
  }
  if(!u)return send(null,401)
  if(action==='profile'){
   const programs=require('./assets/programs.js')
   if(!Object.hasOwn(programs,args.faculty)||!programs[args.faculty].includes(args.department)||!['1','2','3','4','5'].includes(args.year))return send(false,400)
   const fields=['display','name','student','faculty','department','year']
   if(fields.some(k=>typeof args[k]!=='string'||!args[k].trim()||args[k].length>80)||!/^\d{5,15}$/.test(args.student)||!/^\d$/.test(args.year)||args.year==='0')return send(false,400)
   return send(await db(u.uid,'profile',Object.fromEntries(fields.map(k=>[k,args[k].trim()]))))
  }
  if(['wallet','transfer','subscribe','cancelPlan'].includes(action))return send(false,403)
  if(action==='create'){
   if(await db(u.uid,'role')!=='tutor')return send(false,403)
   if(!Number.isInteger(args.price)||args.price<0||args.price>10000)return send(false,400)
  }
  if(action==='start'||action==='join')args.fee=0
  if(action==='upload'){
   if(typeof args.name!=='string'||!/^([^\\/\x00-\x1f]{1,100})\.(pdf|pptx|docx|xlsx|png|jpe?g)$/i.test(args.name)||typeof args.data!=='string'||!args.data||args.data.length>2796204||!/^([a-zA-Z0-9+/]+)={0,2}$/.test(args.data)||Buffer.byteLength(args.data,'base64')>2097152)return send(false,400)
  }

  function stream(topic){
   if(sandbox){
    require('./local-stream.cjs').grant(u.uid,topic)
    return {url:'ws://'+req.headers.host,key:'demo'}
   }
   const key=process.env.SUPABASE_PUBLISHABLE_KEY
   return key?.startsWith('sb_publishable_')?{url:process.env.SUPABASE_URL,key}:null
  }
  if(action==='feed'||action==='lesson'){
   const {room}=args
   if(typeof room!=='string'||!/^[-a-f0-9]{36}$/.test(room))return send(null,400)
   if(action==='feed'){
    const {kind='poll',text=''}=args
    if(!['poll','hand','chat'].includes(kind)||typeof text!=='string'||text.length>300||(kind==='chat'&&!text.trim()))return send(null,400)
    return send(await db(u.uid,'feed',{room,kind,text:text.trim(),after:Number.isSafeInteger(args.after)?args.after:0}))
   }
   const active=(await db(u.uid,'state',{room})).rooms.find(r=>r.id===room)
   if(!active?.joined||!active.link.startsWith('#watch=relay.'))return send(null,404)
   const channel=sign('lesson:'+room+':'+active.link),config=stream(channel)
   return config?send({...config,channel}):send(null,503)
  }
  if(action==='friends'){
   const {op,peer}=args||{}
   if(!['list','request','accept','decline','cancel','remove'].includes(op))return send(null,400)
   if(op!=='list'&&(typeof peer!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(peer)||peer.toLowerCase()===u.uid))return send(null,400)
   try{return send(await db(u.uid,action,op==='list'?{op}:{op,peer}))}
   catch(err){
    if(['22023','23503'].includes(err.message))return send(null,409)
    throw err
   }
  }
  if(action==='motion'||action==='leave'){
   const {zone,tab,pose}=args
   if(typeof zone!=='string'||zone.length>36||!/^[-a-f0-9]{36}$/.test(tab))return send(null,400)
   if(action==='motion'&&(!Array.isArray(pose)||pose.length!==11||!pose.every(Number.isFinite)||Math.abs(pose[0])>32||Math.abs(pose[1])>24||Math.abs(pose[2])>3.15||pose.slice(3).some((n,i)=>!Number.isInteger(n)||n<0||n>[1,1,2,11,2,4,2,2][i])))return send(null,400)
   if(action==='motion')pose.push(Date.now(),tab)
   const result=await db(u.uid,action,{zone,tab,pose})
   if(action==='motion'&&args.stream===true&&!result.full){
    const topic=sign('movement:'+zone),config=stream(topic)
    if(config)result.stream={...config,topic}
   }
   return send(result)
  }
  if(action==='create'||action==='join'){
   const password=args.password??''
   if(typeof password!=='string'||password.length>64||(password&&password.length<4))return send(null,400)
   delete args.proof
   if(password)args.proof=createHmac('sha256',CAMPUS_KEY).update('room-password:'+password).digest('hex')
   delete args.password
  }
  if(action==='lock'&&typeof args.locked!=='boolean')return send(null,400)
  if(action==='note'&&(typeof args.text!=='string'||args.text.length>60))return send(null,400)
  if(!['lessonSummary','demoWallet','deposit','withdraw','payments','payConfirm','files','download','upload','start','join','lock','depart','note','avatar','state','send','create','reply','read','live','close','logout'].includes(action))return send(null,404)
  if(action==='live'&&!/^#watch=[\w-]+\.[\w-]+$/.test(args.link))return send(null,400)
  if(action==='avatar'&&![0,1].includes(args.avatar))return send(null,400)
  if(action==='lessonSummary'){
   if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(args.room))return send(null,400)
   const summary=await db(u.uid,action,{room:args.room})
   return summary?send(summary):send(false,403)
  }
  if(action==='demoWallet'||action==='payments')return send(await db(u.uid,action))
  if(action==='deposit'||action==='withdraw'){
   const {amount,request,fee}=args
   if(!Number.isSafeInteger(amount)||amount<1||amount>10000000||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(request)||!Number.isSafeInteger(fee))return send(false,400)
   return send(await db(u.uid,action,{amount,request,fee}))
  }
  if(action==='payConfirm'){
   if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(args.reference||''))return send(false,400)
   return send(await db(u.uid,'payConfirm',{reference:args.reference}))
  }
  const paymentAction={create:'payCreate',join:'payJoin',close:'payClose'}[action]
  const result=await db(u.uid,paymentAction||action,args)
  if(action==='logout')set('',0)
  return send(result)
 }catch(e){if(e.message==='NW001')return send(false,402);if(e.message==='42501')return send(false,403);if(e.message==='22023')return send(false,409);console.error('Campus request failed',e.name,e.message.slice(0,60));return send(null,503)}
}}
