import {soundControl} from './game-audio.js'
import {hallMenu} from './hall-menu.js'
import {ask} from './confirm.js'
import {roomControls} from './room-controls.js'
import {roomChat} from './room-chat.js'
import './programs.js'
import {friendPanel} from './social.js'
import {pushPanel} from './motion.js'
const el=s=>document.querySelector(s),params=new URLSearchParams(location.search)
const ui=document.createElement('div');ui.id='campus';document.body.append(ui)
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const paths={room:'M3 5h18v13H3z M8 22h8 M12 18v4',mail:'M3 5h18v14H3z M3 6l9 7 9-7',exit:'M10 4H4v16h6 M10 12h11m-4-4 4 4-4 4',close:'M6 6l12 12M6 18 18 6',user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',plus:'M12 4v16M4 12h16',next:'M4 12h16m-6-6 6 6-6 6',logo:'M2 9l10-5 10 5-10 5z M6 12v5q6 5 12 0v-5 M22 9v8'}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'
const brand='<div class="brand"><i>'+icon('logo')+'</i>NU Connect</div>'
const btn=(a,t,k='',c='')=>'<button type="button" class="'+c+'" data-act="'+a+'">'+(k?icon(k):'')+t+'</button>'
async function api(a,data={}){
 const r=await fetch('/api/'+a,{method:'POST',headers:{'X-NU':'1','Content-Type':'application/json'},body:JSON.stringify(data)})
 if(r.status===401)location.replace('/')
 if(r.status===402)throw Error('ยอดเงินไม่เพียงพอ กรุณาเติมเงิน')
 if(!r.ok)throw Error('ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง')
 return r.json()
}
const {user,sandbox,fixtures}=await api('me').catch(()=>({user:null}))
let state={rooms:[],people:[],messages:[]},panel='',current=params.get('id'),invite,selected=user?.avatar,toastTimer
const go=url=>location.assign(url)
function toast(t){
 let box=el('#nu-toast')
 if(!box){box=document.createElement('div');box.id='nu-toast';(el('#nu-dialog[open]')||ui).append(box)}
 box.textContent=t;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.remove(),3800)
}
function gate(body){
 ui.innerHTML='<div class="gate"><div class="scene">'+brand+'<div class="caption">CAMPUS WORLD <span>02 / ห้องโถงกลาง</span></div></div><div class="access">'+body+'</div></div>'
}
const fields={display:'ชื่อที่แสดง',name:'ชื่อและนามสกุล',student:'รหัสนิสิต',faculty:'คณะ',department:'สาขาวิชา',year:'ชั้นปี'}
function login(register=false){
 gate('<small>NU CONNECT · '+(sandbox?'DEMO':'CAMPUS')+'</small><h1>'+(register?'สร้างบัญชี':'เข้าสู่ระบบ')+'</h1><p class="welcome">'+(register?'สร้างโปรไฟล์เพื่อเริ่มเรียนกับเพื่อน':'กลับมาเจอเพื่อนในห้องโถง NU Connect')+'</p><form id="'+(register?'register':'login')+'"><label>ชื่อผู้ใช้<input name="login" autocomplete="username" required pattern="[a-zA-Z0-9._@\\-]{3,80}" placeholder="อย่างน้อย 3 ตัวอักษรภาษาอังกฤษ"></label><label>รหัสผ่าน<input name="password" type="password" autocomplete="'+(register?'new':'current')+'-password" minlength="8" maxlength="128" placeholder="อย่างน้อย 8 ตัวอักษร" required></label><button class="primary wide">'+(register?'สมัครสมาชิก':'เข้าสู่ระบบ')+'</button></form>'+btn(register?'login':'register',register?'กลับไปเข้าสู่ระบบ':'สร้างบัญชีใหม่','','wide')+(sandbox?'<p class="note">โหมดทดลอง · ใช้ข้อมูลสมมติเท่านั้น ไม่มีการเรียกเก็บเงินจริง</p>':''))
 if(!register)el('.access').insertAdjacentHTML('beforeend',btn('guest','เข้าเล่นแบบ Guest','','wide'))
 const scene=el(".scene")
 scene.classList.add("greeting")
 scene.insertAdjacentHTML('beforeend', '<div class="ledge"></div><img class="mali-wave" alt="" fetchpriority="high" src="/assets/mali-poster-hd.webp">')
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const poster=scene.querySelector('.mali-wave')
  const makeVideo=(src,loop=false)=>{
   const video=document.createElement('video')
   video.className='mali-video'
   video.muted=true;video.playsInline=true;video.preload='auto';video.loop=loop
   video.setAttribute('aria-hidden','true');video.src=src
   scene.append(video)
   return video
  }
  const intro=makeVideo('/assets/mali-intro-hd.mp4')
  const wave=makeVideo('/assets/mali-wave-hd.mp4',true)
  const fallback=()=>{intro.remove();wave.remove();poster.hidden=false}
  intro.addEventListener('error',fallback,{once:true})
  wave.addEventListener('error',fallback,{once:true})
  const playIntro=()=>intro.play().then(()=>intro.classList.add('playing')).catch(fallback)
  if(intro.readyState>=2)playIntro()
  else intro.addEventListener('loadeddata',playIntro,{once:true})
  intro.addEventListener('ended',()=>{
   wave.play().then(()=>{wave.classList.add('playing');intro.remove()}).catch(fallback)
  },{once:true})
  document.addEventListener('visibilitychange',()=>{
   const active=wave.classList.contains('playing')?wave:intro
   if(!active.isConnected)return
   if(document.hidden)active.pause()
   else active.play().catch(()=>{})
  })
 }
}
function details(edit=false){
 const values=user.profile||{}
 const input=(k,attrs='')=>'<label>'+fields[k]+'<input name="'+k+'" required maxlength="80" value="'+esc(values[k])+'" '+attrs+'></label>'
 const select=k=>'<label>'+fields[k]+'<select required name="'+k+'"></select></label>'
 const body='<form id="details">'+input('display')+input('name')+input('student','inputmode="numeric" pattern="[0-9]{5,15}" placeholder="5–15 หลัก"')+select('faculty')+select('department')+select('year')+'<button class="primary wide">'+(edit?'บันทึกข้อมูล':'ถัดไป · เลือกตัวละคร')+'</button></form>'
 if(edit)modal('แก้ไขโปรไฟล์',body+btn('backProfile','ยกเลิก','','wide'))
 else gate('<small>01 / 02 · STUDENT</small><h1>ข้อมูลนิสิต</h1>'+body+btn('logout','ออกจากระบบ','','wide'))
 const form=el('#details').elements
 function options(k,items,value){
  const box=form[k]
  box.replaceChildren(new Option('เลือก'+fields[k],''))
  for(const v of items)box.add(new Option(k==='year'?(v==='5'?'5–8 ปี':'ปี '+v):v,v))
  box.value=items.includes(value)?value:''
  box.disabled=!items.length
 }
 options('faculty',Object.keys(window.nuPrograms),values.faculty)
 const majors=v=>options('department',window.nuPrograms[form.faculty.value]||[],v)
 majors(values.department)
 form.faculty.onchange=()=>majors('')
 options('year',['1','2','3','4','5'],Number(values.year)>=5?'5':values.year)
}

function logoutPrompt(){
 if(el('#signout'))return
 const dialog=document.createElement('dialog')
 dialog.id='signout'
 dialog.setAttribute('aria-labelledby','signout-title')
 dialog.innerHTML='<i>'+icon('exit')+'</i><h2 id="signout-title">ออกจากระบบ?</h2><p>'+(window.nuHosting?'ห้องที่คุณเปิดจะปิดลงและไฟล์ในห้องจะถูกลบ':'คุณสามารถเข้าสู่ระบบอีกครั้งด้วยบัญชีเดิม')+'</p><div class="actions">'+btn('stay','ยกเลิก','','wide')+btn('signout','ออกจากระบบ','','primary wide')+'</div><div role="alert"></div>'
 dialog.onclose=()=>dialog.remove()
 ui.append(dialog)
 dialog.showModal()
}
function refreshRoleMenu(){
 if(params.has('room'))return
 const nav=el('.dock')
 if(!nav)return
 const create=nav.querySelector('[data-act=new]')
 if(user.tutor&&!create){
  nav.querySelector('[data-act=rooms]')?.insertAdjacentHTML('beforebegin',btn('new','สร้างห้อง','plus','primary'))
 }else if(!user.tutor)create?.remove()
 hallMenu(nav)
}
const notifiedPayments=new Set()
const baht=satang=>'฿'+(satang/100).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2})
let walletBusy=false
async function paymentPage(){
 const [wallet,rows]=await Promise.all([api('demoWallet'),api('payments')])
 const due=rows.filter(p=>!p.paid)
 const bill=p=>'<article class="wallet-bill"><strong>'+esc(p.title)+'</strong><span>'+baht(p.price*100)+'</span>'+
  (p.paid?'':p.price*100>wallet.balance?btn('deposit','เติมเงินเพิ่มอีก '+baht(p.price*100-wallet.balance),'','wide'):btn('payDemo/'+p.reference,'จ่ายจากยอดเงินในแอป','','primary wide'))+'</article>'
 modal('การชำระเงิน','<div class="wallet-card">ยอดเงินคงเหลือ<strong>'+baht(wallet.balance)+'</strong>เงินจำลอง · ไม่มีการโอนเงินจริง</div>'+
  '<div class="wallet-buttons">'+btn('deposit','เติมเงิน','plus','primary')+btn('withdraw','ถอนเงิน')+'</div>'+
  '<p>'+(wallet.tutor?'ถอนเงินในบทบาทติวเตอร์ มีค่าธรรมเนียม 8%':wallet.earnings?'ถอนรายได้จากการติวก่อน โดยหัก 8% เฉพาะส่วนรายได้ติว':'นักเรียนถอนเงินได้โดยไม่มีค่าธรรมเนียม')+'</p>'+
  '<h3>ค่าเรียนรอชำระ</h3>'+(due.map(bill).join('')||'<p>ไม่มีรายการรอชำระ</p>')+
  (rows.some(p=>p.paid)?'<h3>ชำระแล้ว</h3>'+rows.filter(p=>p.paid).map(bill).join(''):'')+btn('backProfile','กลับไปบัญชีของฉัน','','wide'))
}
async function walletForm(action){
 const wallet=await api('demoWallet'),withdraw=action==='withdraw',label=withdraw?'ถอนเงิน':'เติมเงิน'
 modal(label,'<p>ยอดเงินคงเหลือ '+baht(wallet.balance)+'</p><label>จำนวนเงิน (บาท)<input id="wallet-amount" inputmode="decimal" maxlength="9" placeholder="0.00"></label><p id="wallet-summary" aria-live="polite"></p>'+
  btn('walletSubmit','ยืนยัน'+label+'จำลอง','','primary wide')+btn('payments','กลับไปการชำระเงิน','','wide'))
 const input=el('#wallet-amount'),submit=el('[data-act=walletSubmit]'),summary=el('#wallet-summary')
 const request=crypto.randomUUID()
 input.oninput=()=>{
  const amount=Math.round(Number(input.value)*100)
  const fee=withdraw?Math.round((wallet.tutor?amount:Math.min(wallet.earnings,amount))*8/100):0
  const valid=/^\d+(\.\d{1,2})?$/.test(input.value)&&amount>0&&amount<=10000000
  submit.disabled=!valid||(withdraw&&amount>wallet.balance)||walletBusy
  summary.textContent=!valid?'ระบุ 0.01 ถึง 100,000 บาท':withdraw&&amount>wallet.balance?'ยอดเงินไม่เพียงพอ':withdraw?'ค่าธรรมเนียม '+(wallet.tutor||wallet.earnings?'8%':'0%')+' · '+baht(fee)+'  รับสุทธิ '+baht(amount-fee):'ยอดหลังเติม '+baht(wallet.balance+amount)
  submit.onclick=async e=>{
   e.stopPropagation()
   if(walletBusy||submit.disabled)return
   walletBusy=submit.disabled=true
   input.disabled=true
   try{
    await api(action,{amount,fee,request})
    if(input.isConnected){await paymentPage();toast(label+'สำเร็จ '+baht(amount-fee))}
   }catch(err){summary.textContent=err.message+' กรุณากลับไปตรวจสอบยอดเงิน'}
   finally{walletBusy=false}
  }
 }
 input.oninput()
 input.focus()
}
let summaryRoom,paidStudents
async function refreshSummary(){
 const box=el('#lesson-summary')
 if(!summaryRoom||!box||!box.closest('dialog').open)return
 try{
  const {title,price,students,minutes}=await api('lessonSummary',{room:summaryRoom})
  if(!box.isConnected||!box.closest('dialog').open)return
  const paid=students.filter(s=>s.paid),pending=students.length-paid.length
  const money=n=>baht(n*price*100)
  const row=(label,value)=>'<dt>'+label+'</dt><dd>'+value+'</dd>'
  const html='<h3>'+esc(title)+'</h3><p>นักเรียน '+students.length+' คน'+(minutes==null?'':' · เปิดห้อง '+minutes+' นาที')+'</p>'+
   '<div class="wallet-card">ยอดเข้ากระเป๋าจากห้องนี้<strong>'+money(paid.length)+'</strong>'+(price?'หักค่าธรรมเนียม 8% ตอนถอนเท่านั้น':'ห้องเรียนฟรี')+'</div>'+
   (price?'<dl>'+row('ค่าเรียนต่อคน',money(1))+row('ค่าเรียนทั้งหมด',money(students.length))+row('ชำระแล้ว '+paid.length+' คน',money(paid.length))+row('รอชำระ '+pending+' คน',money(pending))+'</dl>':'')
  if(box.dataset.count!==String(paid.length)){box.innerHTML=html;box.dataset.count=paid.length}
  if(paidStudents){
   const fresh=paid.filter(s=>!paidStudents.has(s.id))
   if(fresh.length)toast((fresh.length===1?fresh[0].name:fresh.length+' คน')+' ชำระค่าเรียนแล้ว +'+money(fresh.length))
  }
  paidStudents=new Set(paid.map(s=>s.id))
  if(!pending||!price)summaryRoom=null
  el('#summary-status').textContent=summaryRoom?'อัปเดตทุก 3 วินาที · เงินจำลอง':'สรุปยอดเงินจำลอง'
 }catch{
  if(box.isConnected)el('#summary-status').textContent='โหลดสรุปไม่ได้ กำลังลองอีกครั้ง'
 }
}
let lastPaymentCheck=0
async function checkPayments(){
 if(Date.now()-lastPaymentCheck<15000)return
 lastPaymentCheck=Date.now()
 const rows=await api('payments')
 const fresh=rows.filter(p=>!p.paid&&!notifiedPayments.has(p.reference))
 if(fresh.length&&!ui.querySelector('dialog[open]')){
  await paymentPage()
  fresh.forEach(p=>notifiedPayments.add(p.reference))
 }
}
async function account(){
 const {user:p}=await api('me')
 modal('บัญชีของฉัน','<div class="identity"><img id="account-face" alt="ตัวละครของฉัน"><div><strong>'+esc(p.profile.display)+'</strong></div>'+btn('editProfile','แก้ไข')+'</div><dl>'+Object.entries(fields).map(([k,label])=>'<dt>'+label+'</dt><dd>'+esc(k==='year'&&Number(p.profile[k])>=5?'5–8 ปี':p.profile[k])+'</dd>').join('')+'</dl><label>บทบาท<select id="account-role"><option value="student" '+(!p.tutor?'selected':'')+'>นักเรียน</option><option value="tutor" '+(p.tutor?'selected':'')+'>ติวเตอร์</option></select></label>'+btn('saveRole','บันทึกบทบาท','','wide primary')+btn('payments','การชำระเงิน','next','wide')+btn('change','เลือกตัวละคร','user','wide')+btn('logout','ออกจากระบบ','exit','wide'))
 const sound=document.createElement('button')
 sound.className='wide'
 sound.type='button'
 el('#nu-dialog .identity').after(sound)
 soundControl(sound)
}
function phase(r){return r.phase==='prepare'?'Prepare · รอเริ่ม':'Ongoing · กำลังสอน'}
async function files(){
 const list=await api('files',{room:current})
 modal('เอกสารประกอบ',list.map(f=>btn('save/'+f.id,esc(f.name)+' · '+esc(f.name.split('.').pop().toUpperCase())+' ↓','','wide')).join('')||'<p>ยังไม่มีเอกสาร</p>')
 if(window.nuHosting)el('#nu-dialog').insertAdjacentHTML('beforeend','<form id="upload"><label>แนบไฟล์ · สูงสุด 8 ไฟล์ ไฟล์ละ 2 MB<input type="file" required name="file" accept=".pdf,.pptx,.docx,.xlsx,.png,.jpg,.jpeg"></label><button class="primary wide">อัปโหลด</button></form>')
 el('#nu-dialog').insertAdjacentHTML('beforeend','<p>ระบบจะลบเอกสารเมื่อจบห้อง</p>')
}
async function download(file){
 const f=await api('download',{room:current,file})
 if(!f)return toast('ไม่พบไฟล์')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data),c=>c.charCodeAt(0))],{type:'application/octet-stream'}))
 a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function upload(file){
 if(file.size>2097152||!file.size)return toast('เลือกไฟล์ขนาดไม่เกิน 2 MB')
 const reader=new FileReader()
 const data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)})
 if(!await api('upload',{room:current,name:file.name,data}))return toast('ไฟล์ครบจำนวนแล้ว')
 await files()
}

function choose(){
 gate('<small>YOUR AVATAR</small><h1>เลือกตัวละคร</h1><p>สวัสดี '+esc(user.name)+' เลือกตัวละครเพื่อเข้าโลก NU Connect</p><div class="choices">'+[0,1].map(i=>btn('pick'+i,'<i></i>'+(i?'มะลิ · หญิง':'เหนือ · ชาย'),'','avatar '+(selected===i?'chosen':''))).join('')+'</div>'+btn('enter','เข้าสู่ห้องโถง','next','primary wide')+btn('logout','ออกจากระบบ','','text'))
 import('./showcase.js').then(m=>m.showcase(el('.choices'))).catch(console.warn)
 el('[data-act=enter]').disabled=selected==null
}
function modal(title,body){
 const previous=panel
 panel=title
 const d=el('#nu-dialog')
 d.innerHTML='<div class="heading"><h2>'+title+'</h2><button aria-label="ปิด" data-act="close">'+icon('close')+'</button></div>'+body
 if(sandbox&&!fixtures&&location.hostname==='127.0.0.1'&&['หาห้อง','เพื่อน','กล่องข้อความ','สมาชิก Tutor'].includes(title)){
  d.insertAdjacentHTML('beforeend','<a class="old-demo" href="http://127.0.0.1:5203/?preview">เปิดเดโมใหม่พร้อมข้อมูลตัวอย่าง ↗</a>')
 }
 if(!d.open)d.showModal()
 else if(previous!==title)pushPanel(d)
}
function close(){panel='';el('#nu-dialog').close()}
const join=r=>go('/?room&id='+r.id+(r.owner===user.uid?'':r.link))
function list(){
 const q=el('#query').value.trim().toLowerCase()
 const rooms=state.rooms.filter(r=>(r.name+' '+r.tutor+' '+r.id.slice(0,6)).toLowerCase().includes(q))
 el('#results').innerHTML=rooms.map(r=>{
  const deny=!r.joined&&(r.locked||!r.eligible)
  const label=r.joined?'กลับเข้าห้อง':r.locked?'ล็อกแล้ว':!r.eligible?'เฉพาะเพื่อน':r.password?'ใส่รหัสผ่าน':'เข้าห้อง'
  return '<article><div class="roomMeta">'+icon('room')+'<span>'+Number(r.count)+' คน</span></div><strong>'+esc(r.name)+'</strong><div>ผู้สอน · '+esc(r.tutor)+'</div><small>#'+esc(r.id.slice(0,6))+'</small><div>'+phase(r)+'</div><div class="limits">'+[r.friends?'เฉพาะเพื่อน':'',r.password?'มีรหัส':'',r.locked?'ล็อก':''].filter(Boolean).join(' · ').replace(/^$/,'สาธารณะ')+'</div><button class="primary" data-act="join/'+esc(r.id)+'" '+(deny?'disabled':'')+'>'+label+'</button></article>'
 }).join('')||'<p class="empty">'+(q?'ไม่พบห้อง ลองค้นหาด้วยชื่อผู้สอน':'ยังไม่มีห้องเปิดอยู่')+'</p>'
}
function rooms(){
 modal('หาห้อง','<input id="query" placeholder="ชื่อห้อง ผู้สอน หรือรหัสห้อง" aria-label="ค้นหาห้อง"><div id="results"></div>'+(user.tutor?btn('new','สร้างห้องติว','plus','primary wide'):''))
 list();el('#query').oninput=list
}
async function enter(id,password){
 const r=roomsById.get(id)
 if(!r)return rooms()
 if(r.joined)return join(r)
 if(r.password&&password===undefined)return modal('ห้องมีรหัสผ่าน','<form id="unlock"><input type="hidden" name="room" value="'+esc(id)+'"><label>'+esc(r.name)+'<input type="password" name="password" required minlength="4" maxlength="64" autocomplete="off" placeholder="รหัสผ่าน"></label><button class="primary wide">เข้าห้อง</button></form>'+btn('rooms','กลับไปหาห้อง','','wide'))
 if(!await ask('เข้าห้องเรียน',r.name+' — '+phase(r)+'\nยืนยันเข้าห้อง?','เข้าห้อง'))return
 if(await api('join',{room:id,password,phase:r.phase,fee:0}))go('/?room&id='+id)
 else modal('เข้าห้องไม่ได้','<p>ตรวจสอบสถานะห้อง รหัสผ่าน และสิทธิ์อีกครั้ง</p>'+btn('rooms','กลับไปหาห้อง','','wide'))
}
function avatar(name,id){
 if(id===user.uid)return '<img id="account-face" class="portrait chat-face" alt="'+esc(name)+'">'
 const face=state.faces?.[id]
 if(Number.isInteger(face))return '<img class="portrait chat-face" src="/assets/face-'+face+'.png" alt="'+esc(name)+'">'
 return '<i class="portrait">'+esc(Array.from(name.replace(/^[เแโใไ]/,''))[0]||'?')+'</i>'
}
const drafts=new Map()
let chatting
function inbox(){
 modal('กล่องข้อความ','<div id="notes"></div><div class="heading"><strong>แชตล่าสุด</strong>'+btn('write','เขียนข้อความ','plus')+'</div><div id="threads"></div>'+btn('friends','ดูรายชื่อเพื่อน','user','wide'))
 refreshInbox()
}
function refreshInbox(){
 const notes=(state.notes||[]).filter(n=>n.expires>Date.now())
 const mine=notes.find(n=>n.id===user.uid)
 const scroll=el('#notes').scrollLeft
 el('#notes').innerHTML=[mine||{id:user.uid,text:'＋ เพิ่มโน้ต'},...notes.filter(n=>n!==mine)].map(n=>{
  const own=n.id===user.uid
  return '<button class="noteChip" data-act="note/'+esc(n.id)+'"><span>'+esc(n.text)+'</span>'+avatar(own?user.name:n.name,n.id)+'<b>'+esc(own?'โน้ตของคุณ':n.name)+'</b></button>'
 }).join('')
 el('#notes').scrollLeft=scroll
 const seen=new Set()
 el('#threads').innerHTML=[...state.messages].reverse().map(m=>{
  const mine=m.from===user.uid,id=mine?m.to:m.from,name=mine?m.recipient:m.sender
  if(seen.has(id))return ''
  seen.add(id)
  return '<button class="thread" data-act="thread/'+esc(id)+'">'+avatar(name,id)+'<span><b>'+esc(name)+'</b><span>'+esc((mine?'คุณ · ':'')+(m.room?'คำเชิญ · ':'')+m.text)+'</span></span><time>'+new Date(m.time).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'})+'</time></button>'
 }).join('')||'<p class="empty">เริ่มแชตกับเพื่อนคนแรก</p>'
 api('read').catch(()=>{})
}
function note(id){
 const n=(state.notes||[]).find(x=>x.id===id&&x.expires>Date.now())
 const own=id===user.uid
 if(!own&&!n)return inbox()
 const info=n?'<p>หมดอายุ '+new Date(n.expires).toLocaleString('th-TH')+'</p>':''
 modal(own?'โน้ตของคุณ':'โน้ตจากเพื่อน',(own?'<form id="note"><label>เพื่อนเห็นได้ 24 ชั่วโมง<textarea name="text" maxlength="60" required placeholder="วันนี้อยากบอกอะไรเพื่อน?">'+esc(n?.text)+'</textarea></label><button class="primary wide">แชร์โน้ต</button></form>'+(n?btn('deleteNote','ลบโน้ต','','wide'):''):'<div data-expiry="'+n.expires+'"><b>'+esc(n.name)+'</b><p>'+esc(n.text)+'</p>'+btn('thread/'+id,'ตอบกลับส่วนตัว','mail','wide primary')+'</div>')+info)
}
function thread(id,display){
 const m=state.messages.find(x=>x.from===id||x.to===id)
 const name=display||state.notes.find(n=>n.id===id)?.name||(m?.from===id?m.sender:m?.recipient)
 chatting=id
 modal('แชตส่วนตัว','<div class="feed" role="log" id="history"></div><form id="replyChat"><textarea rows="1" aria-label="ข้อความ" placeholder="ส่งข้อความ..." name="text" required maxlength="500">'+esc(drafts.get(id))+'</textarea><button aria-label="ส่งข้อความ" class="primary"><svg viewBox="0 0 24 24"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4Z"/></svg></button></form>')
 const header=el('#nu-dialog>.heading')
 header.querySelector('h2').outerHTML=btn('messages','<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>','','dm-back')+avatar(name,id)+'<strong>'+esc(name)+'</strong>'
 header.querySelector('.dm-back').setAttribute('aria-label','กลับไปที่ข้อความ')
 const field=el('#replyChat textarea')
 field.oninput=()=>{drafts.set(id,field.value);field.style.height='auto';field.style.height=field.scrollHeight+'px'}
 field.oninput()
 historyRows()
}
function historyRows(){
 const feed=el('#history')
 feed.innerHTML=state.messages.filter(m=>m.from===chatting||m.to===chatting).map(m=>'<div class="bubble '+(m.from===user.uid?'own':'')+'">'+esc((m.room?'คำเชิญ · ':'')+m.text)+'</div>').join('')
 if(!feed.children.length)feed.innerHTML='<p class="empty">เริ่มบทสนทนาได้เลย</p>'
 feed.scrollTop=feed.scrollHeight
}
let previousFriends=new Map(),friendVersion=0
async function friendApi(action,data){
 if(action!=='friends')return api(action,data)
 const version=++friendVersion
 const links=await api(action,data)
 if(version!==friendVersion)return links
 const incoming=links.filter(p=>p.status==='incoming')
 const badge=el('#friendCount')
 if(badge)badge.textContent=incoming.length||''
 const fresh=incoming.filter(p=>previousFriends.get(p.id)!=='incoming')
 const accepted=links.find(p=>p.status==='friend'&&previousFriends.get(p.id)==='outgoing')
 previousFriends=new Map(links.map(p=>[p.id,p.status]))
 if(data.op==='request')toast('ส่งคำขอเป็นเพื่อนแล้ว')
 else if(data.op==='accept')toast('เพิ่มเพื่อนแล้ว')
 else if(fresh.length)toast(fresh.length===1?fresh[0].name+' ส่งคำขอเป็นเพื่อนถึงคุณ':'มีคำขอเป็นเพื่อนใหม่ '+fresh.length+' รายการ')
 else if(accepted)toast(accepted.name+' รับคำขอเป็นเพื่อนแล้ว')
 return links
}
const social=friendPanel({api:friendApi,modal,btn,esc,avatar,thread,online:()=>state.people,compose,dialog:()=>el('#nu-dialog')})
function compose(inviting,recipient){
 const people=(recipient?[recipient]:state.people).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')
 modal(inviting?'เชิญเข้าห้อง':'เขียนข้อความ',people?'<form id="send"><label>ผู้รับ<select name="to">'+people+'</select></label>'+(inviting?'':'<textarea name="text" required maxlength="500" placeholder="พิมพ์ข้อความ"></textarea>')+'<button class="primary wide">'+(inviting?'ส่งคำเชิญ':'ส่งข้อความ')+'</button></form>':'<p class="empty">ยังไม่มีเพื่อนออนไลน์</p>')
}
let roomsById=new Map()
let requested=0,applied=0
async function loadState(){
 const sequence=++requested
 const next=await api('state',{room:current})
 if(sequence<applied)return false
 applied=sequence
 next.notes=Array.isArray(next.notes)?next.notes:[]
 state=next
 window.nuPeople=Object.fromEntries(state.people.map(p=>[p.id,p.name]))
 roomsById=new Map(state.rooms.map(room=>[room.id,room]))
 return true
}
async function update(){
 const prev=state
 if(!await loadState())return
 const lock=el('[data-act=lock]')
 const active=roomsById.get(current)
 if(active&&el('#phase'))el('#phase').textContent=phase(active)
 if(active?.phase==='ongoing'){
  el('[data-act=start]')?.remove()
  window.nuStarted?.()
 }
 if(lock)lock.textContent=roomsById.get(current)?.locked?'ปลดล็อก':'ล็อกห้อง'
 const unread=state.messages.filter(m=>m.to===user.uid&&!m.read&&(!m.room||roomsById.has(m.room)))
 el('#unread').textContent=unread.length||''
 if(panel==='หาห้อง'&&JSON.stringify(prev.rooms)!==JSON.stringify(state.rooms))list()
 const changed=(panel==='กล่องข้อความ'||panel==='แชตส่วนตัว')&&JSON.stringify(prev.messages)!==JSON.stringify(state.messages)
 if(panel==='กล่องข้อความ'&&(changed||JSON.stringify(prev.faces)!==JSON.stringify(state.faces)||JSON.stringify(prev.notes)!==JSON.stringify(state.notes)))refreshInbox()
 if(panel==='แชตส่วนตัว'&&changed)historyRows()
 if(el('[data-expiry]')&&!state.notes.some(n=>String(n.expires)===el('[data-expiry]').dataset.expiry))inbox()
 invite=unread.find(m=>m.status==='pending'&&roomsById.has(m.room))
 const pop=el('#nu-invite')
 if(invite&&(!pop.open||pop.dataset.invite!==String(invite.id))){
  pop.dataset.invite=String(invite.id)
  pop.innerHTML='<small>คำเชิญจากติวเตอร์</small><h2>'+esc(invite.sender)+' เชิญคุณเข้าห้อง</h2><p>'+esc(invite.text)+'</p><div class="actions">'+btn('declined','ยกเลิก')+btn('accepted','ยืนยัน','next','primary')+'</div>'
  if(!pop.open)pop.showModal()
 }else if(!invite&&pop.open)pop.close()
}
async function game(){
 await loadState()
 const r=roomsById.get(current)
 if(params.has('room')&&!current)return location.replace('/?hall')
 if(current&&!r?.joined)return location.replace('/?hall&find='+encodeURIComponent(current))
 window.nuName=user.name
 window.nuPlayerMenu=id=>{if(window.nuPeople[id])social('person/'+id)}
 window.nuPlayer=user.uid
 window.nuAvatar=user.avatar
 window.nuHosting=!!r&&r.owner===user.uid
 window.nuWaiting=!!r&&!window.nuHosting&&!r.link
 const ready=r?.phase==='prepare'?new Promise(resolve=>{window.nuStarted=resolve}):Promise.resolve()
 window.nuLive=async link=>{
  if(!current)return
  for(let i=0;i<3;i++){
   try{await api('live',{room:current,link});return ready}catch{await new Promise(resolve=>setTimeout(resolve,1000))}
  }
  toast('เชื่อมต่อห้องไม่ได้')
  throw Error('live')
 }
 let exiting=false
 window.nuExit=async()=>{
  if(exiting)return
  if(window.nuHosting&&!await ask('จบห้องเรียน?','ผู้เรียนจะออกจากห้อง และไฟล์ที่แนบไว้จะถูกลบ','จบห้อง'))return
  exiting=true
  try{
   if(current)await api(window.nuHosting?'close':'depart',{room:current})
   go(window.nuHosting?'/?hall&summary='+encodeURIComponent(current):'/?hall')
  }catch(err){exiting=false;throw err}
 }
 if(r&&!window.nuHosting&&location.hash!==r.link)history.replaceState(null,'',location.pathname+location.search+r.link)
 ui.innerHTML='<div class="dock">'+(params.has('room')?btn('home',window.nuHosting?'จบห้อง':'ออก','exit')+btn('files',window.nuHosting?'แนบไฟล์':'เอกสาร')+(window.nuHosting&&r.phase==='prepare'?btn('start','เริ่มสอน','','primary'):'')+'<span id="phase">'+phase(r)+'</span>':(user.tutor?btn('new','สร้างห้อง','plus','primary'):'')+btn('rooms','หาห้อง','room')+btn('payments','ชำระเงิน','next'))+(window.nuHosting?btn('invite','เชิญเพื่อน','plus')+btn('lock','ล็อกห้อง'):'')+btn('friends','เพื่อน<b id="friendCount"></b>','user')+btn('messages','ข้อความ<b id="unread"></b>','mail')+btn('profile','บัญชี','user')+'</div><dialog id="nu-dialog"></dialog><dialog id="nu-invite"></dialog>'
 if(current)roomControls(el('.dock'))
 else if(!params.has('room'))hallMenu(el('.dock'))
 el('#nu-dialog').oncancel=()=>panel=''
 el('#nu-invite').oncancel=e=>{e.preventDefault();el('[data-act=declined]').click()}
 window.addEventListener('keydown',e=>{
  if(!ui.querySelector('dialog[open]'))return
  if(e.target.matches?.('#replyChat textarea')&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
   e.preventDefault()
   if(!e.repeat)e.target.form.requestSubmit()
  }
  e.stopImmediatePropagation()
 },true)
 if(window.nuWaiting)toast('กำลังรอการเชื่อมต่อกับติวเตอร์')
 ;(await import('./index-CeRBcmkp.js')).mountGame()
 if(current)roomChat({room:current,api,host:window.nuHosting,uid:user.uid})
 let busy=false
 const poll=async()=>{if(busy)return;busy=true;try{
  await update()
  friendApi('friends',{op:'list'}).catch(()=>{})
  await checkPayments().catch(()=>{})
  await refreshSummary()
  if(current){
   const live=roomsById.get(current)
   if(!exiting&&!live?.joined)return location.replace('/?hall')
   if(!window.nuHosting&&live.link&&location.hash!==live.link){history.replaceState(null,'',location.search+live.link);location.reload()}
  }
 }catch{toast('กำลังเชื่อมต่ออีกครั้ง')}finally{busy=false}}
 if(params.has('find')){rooms();el('#query').value=params.get('find').slice(0,6);list()}
 if(!current&&params.has('summary')){
  summaryRoom=params.get('summary')
  history.replaceState(null,'','/?hall')
  modal('สรุปรายได้การสอน','<div id="lesson-summary">กำลังตรวจสอบยอดเงิน…</div><p id="summary-status" role="status"></p>'+btn('payments','ดูกระเป๋าเงิน','next','primary wide')+btn('close','กลับห้องโถง','','wide'))
 }
 poll();setInterval(poll,3000)
}
ui.onsubmit=async e=>{
 e.preventDefault()
 const form=e.target,data=Object.fromEntries(new FormData(form))
 try{
  if(['login','register'].includes(form.id)){
  if(!await api(form.id,data))return toast('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือชื่อผู้ใช้นี้ถูกใช้แล้ว')
  return location.reload()
 }
 if(form.id==='details'){await api('profile',data);if(!user.profile)return location.reload();user.profile=data;window.nuName=user.name=data.display;return await account()}
 if(form.id==='upload'){const b=form.querySelector('button');if(b.disabled)return;b.disabled=true;b.textContent='กำลังอัปโหลด…';try{await upload(data.file)}finally{b.disabled=false;b.textContent='อัปโหลด'}return}
 if(form.id==='unlock')return await enter(data.room,data.password)
  if(form.id==='note'){
   const text=data.text.trim()
   if(!text||form.dataset.busy)return
   form.dataset.busy='1'
   const submit=form.querySelector('button');submit.disabled=true
   try{
    if(!await api('note',{text}))throw Error('บันทึกโน้ตไม่สำเร็จ')
    await update()
    if(form.isConnected){
     inbox()
     if(!state.notes?.some(n=>n.id===user.uid&&n.text===text))throw Error('ยังโหลดโน้ตไม่สำเร็จ กรุณาเปิดกล่องข้อความอีกครั้ง')
     toast('แชร์โน้ตแล้ว')
    }
   }finally{delete form.dataset.busy;submit.disabled=false}
   return
  }
  if(form.id==='replyChat'){
   const id=chatting
   if(!data.text.trim()||form.dataset.busy)return
   form.dataset.busy='1'
   try{
    await api('send',{to:id,text:data.text})
    if(drafts.get(id)===data.text){drafts.delete(id);form.reset();form.elements.text.value='';form.elements.text.style.height='auto';form.elements.text.focus()}
    await update()
   }finally{delete form.dataset.busy}
   return
  }
  if(form.id==='create'&&user.tutor)return join(await api('create',{...data,price:Number(data.price)}))
  await api('send',{...data,room:panel==='เชิญเข้าห้อง'?current:null});close();toast('ส่งเรียบร้อยแล้ว');await update()
 }catch(err){toast(err.message)}
}
ui.onclick=async e=>{
 const a=e.target.closest('button')?.dataset.act
 if(!a)return
 try{
 if(social(a))return
 if(a==='guest'){
  const button=el('[data-act=guest]');if(button.disabled)return
  button.disabled=true
  try{if(await api('guest'))location.replace('/?avatar')}finally{button.disabled=false}
  return
 }
 if(a==='login'||a==='register')return login(a==='register')
 if(a==='editProfile')return details(true)
 if(a==='payments')return await paymentPage()
 if(a==='deposit'||a==='withdraw')return await walletForm(a)
 if(a.startsWith('payDemo/')){
  if(walletBusy)return
  const bill=e.target.closest('article')
  if(!await ask('ยืนยันชำระค่าเรียน',bill.querySelector('strong').textContent+' · '+bill.querySelector('span').textContent+' จากยอดเงินจำลองในแอป','ชำระเงิน'))return
  walletBusy=true
  try{
   await api('payConfirm',{reference:a.slice(8)})
   await paymentPage()
   toast('ชำระค่าเรียนแล้ว')
  }finally{walletBusy=false}
  return
 }
 if(a==='saveRole'){
  const role=el('#account-role').value
  if(await api('setRole',{role})){user.tutor=role==='tutor';user.role=role;refreshRoleMenu();await account();toast('บันทึกบทบาทแล้ว')}
  return
 }
 if(a==='start'&&await ask('เริ่มสอน?','ยืนยันเริ่มการเรียนในห้องนี้','เริ่มสอน')){
  await api('start',{room:current});await update()
 }
 if(a==='logout')return logoutPrompt()
 if(a==='stay')return el('#signout').close()
 if(a==='signout'){
  const dialog=el('#signout')
  dialog.oncancel=event=>event.preventDefault()
  dialog.querySelectorAll('button').forEach(b=>b.disabled=true)
  try{await api('logout');sessionStorage.removeItem('destination');go('/')}
  catch(err){
   dialog.oncancel=null
   dialog.querySelectorAll('button').forEach(b=>b.disabled=false)
   dialog.querySelector('[role=alert]').textContent=err.message
  }
  return
 }
 if(a.startsWith('pick')){selected=Number(a.at(-1))
  ui.querySelectorAll('.avatar').forEach((item,i)=>item.classList.toggle('chosen',i===selected))
  el('[data-act=enter]').disabled=false}
 if(a==='enter'){
  await api('avatar',{avatar:selected})
  const dest=sessionStorage.getItem('destination');sessionStorage.removeItem('destination');go(dest||'/?hall')
 }
 if(a==='files')return await files()
 if(a.startsWith('save/'))return await download(a.slice(5))
 if(a==='home')await window.nuExit()
 if(a==='close')close()

 if(a==='profile'||a==='backProfile')return await account()
 if(a==='change')go('/?avatar')
 if(a==='rooms'){await update();rooms()}
 if(a==='messages')inbox()
 if(a.startsWith('note/'))note(a.slice(5))
 if(a.startsWith('thread/'))thread(a.slice(7))
 if(a==='deleteNote'){await api('note',{text:''});await update();if(panel==='โน้ตของคุณ')inbox()}
 if(a==='lock'){
  const room=roomsById.get(current)
  if(room&&await api('lock',{room:current,locked:!room.locked})){await update();toast(room.locked?'เปิดรับผู้เรียนแล้ว':'ล็อกห้องแล้ว ผู้เรียนเดิมยังอยู่ได้')}
 }
 if(a==='write'||a==='invite'){await update();compose(a==='invite')}
 if(a==='new'&&user.tutor)modal('สร้างห้องติว','<form id="create"><label>ชื่อห้อง<input name="name" required maxlength="60" placeholder="เช่น ฟิสิกส์พื้นฐาน"></label><label>ค่าเรียนจำลอง (บาท)<input type="number" name="price" min="0" max="10000" step="1" value="100" required></label><label class="friendsOnly"><input type="checkbox" name="friends" value="true"> เฉพาะเพื่อนของฉัน</label><label>รหัสผ่าน (ไม่บังคับ)<input name="password" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="อย่างน้อย 4 ตัวอักษร"></label><button class="primary wide">เปิดห้อง</button></form>')
 if(a.startsWith('join/'))await enter(a.slice(5))
 if(a==='accepted'||a==='declined'){
  const m=invite,pop=el('#nu-invite')
  if(!m||!pop.open||!pop.contains(e.target)||pop.dataset.invite!==String(m.id)||pop.dataset.busy)return
  pop.dataset.busy='1'
  try{
   await api('reply',{id:m.id,status:a})
   if(pop.dataset.invite===String(m.id))pop.close()
  }finally{delete pop.dataset.busy}
  if(a==='accepted')await enter(m.room)
 }
 }catch(err){toast(err.message)}
}
if(!user&&fixtures&&params.has('preview')){
 await api('preview')
 location.replace('/?hall')
}else if(!user){
 if(params.has('room'))sessionStorage.setItem('destination',location.search+location.hash)
 login()
}else if(!user.profile)details()
else if(user.avatar===null||params.has('avatar'))choose()
else if(!params.has('hall')&&!params.has('room'))location.replace('/?hall')
else await game()
