const {PGlite}=require('@electric-sql/pglite')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const fs=require('node:fs')
require('node:test')('demo wallet settlement, retries, ownership and withdrawal fees',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec('create role anon; create role authenticated')
 const dir='supabase/migrations/'
 for(const f of fs.readdirSync(dir).sort().filter(f=>/backend|login_profiles|account_role|demo_promptpay|demo_wallet/.test(f)))await db.exec(fs.readFileSync(dir+f,'utf8'))
 const [student,tutor,room,reference]=Array.from({length:4},()=>randomUUID())
 await db.exec(`insert into nu_campus.access_key values (sha256(convert_to('test','UTF8')));
 insert into nu_campus.players(id,name) values ('${student}','Student'),('${tutor}','Tutor');
 insert into nu_campus.login_profiles(uid,login,salt,verifier,role) values ('${student}','s','','','student'),('${tutor}','t','','','tutor');
 insert into nu_campus.demo_lessons values ('${room}','${tutor}','Physics',200,now());
 insert into nu_campus.demo_attendance(room,student,reference) values ('${room}','${student}','${reference}');
 set role anon; set request.headers='{"x-campus-key":"test"}'`)
 const call=async (id,op='demoWallet',amount,fee=0,request=randomUUID())=>{
  const fn=op==='payConfirm'?'nu_demo_payment':op==='setRole'?'nu_account_role':'nu_demo_wallet'
  return (await db.query('select public.'+fn+'($1,$2,$3) v',[id,op,{reference,amount,request,fee,role:'student'}])).rows[0].v
 }
 const fails=(p,code)=>assert.rejects(p,e=>e.code===code)
 await fails(call(tutor,'payConfirm'),'42501')
 await fails(call(student,'payConfirm'),'NW001')
 const key=randomUUID()
 await call(student,'deposit',30000,0,key)
 await fails(call(student,'deposit',30000,0,key),'22023')
 await call(student,'payConfirm')
 await call(student,'payConfirm')
 assert.equal((await call(student)).balance,10000)
 assert.equal((await call(tutor)).balance,20000)
 await fails(call(student,'withdraw',10001),'NW001')
 assert.equal((await call(student,'withdraw',10000)).fee,0)
 await fails(call(tutor,'withdraw',10000),'22023')
 assert.equal((await call(tutor,'withdraw',10000,800)).fee,800)
 await call(tutor,'setRole')
 await fails(call(tutor,'withdraw',10000),'22023')
 assert.equal((await call(tutor,'withdraw',10000,800)).balance,0)
})
