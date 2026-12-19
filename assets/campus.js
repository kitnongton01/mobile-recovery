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
 if(!r.ok)throw Error('ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง')
 return r.json()
}
const {user}=await api('me').catch(()=>({user:null}))
let state={rooms:[],people:[],messages:[]},panel='',current=params.get('id'),invite,selected=user?.avatar,toastTimer
const go=url=>location.assign(url)
function toast(t){
 let box=el('#nu-toast')
 if(!box){box=document.createElement('div');box.id='nu-toast';ui.append(box)}
 box.textContent=t;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.remove(),3800)
}
function gate(body){
 ui.innerHTML='<div class="gate"><div class="scene">'+brand+'<div class="caption">CAMPUS WORLD <span>01 / ลานน้ำพุ</span></div></div><div class="access">'+body+'</div></div>'
}
function choose(){
 gate('<small>YOUR AVATAR</small><h1>เลือกตัวละคร</h1><p>สวัสดี '+esc(user.name)+' เลือกตัวละครเพื่อเข้าโลก NU Connect</p><div class="choices">'+[0,1].map(i=>btn('pick'+i,'<i></i>'+(i?'มะลิ · หญิง':'เหนือ · ชาย'),'','avatar '+(selected===i?'chosen':''))).join('')+'</div>'+btn('enter','เข้าสู่ห้องโถง','next','primary wide')+btn('logout','ออกจากระบบ','','text'))
 el('[data-act=enter]').disabled=selected==null
}
function modal(title,body){
 panel=title
 const d=el('#nu-dialog')
 d.className=title==='ค้นหาห้อง'?'room-browser':title==='กล่องข้อความ'?'inbox':''
 d.innerHTML='<div class="heading"><h2>'+title+'</h2><button aria-label="ปิด" data-act="close">'+icon('close')+'</button></div>'+body
 if(!d.open)d.showModal()
}
function close(){panel='';el('#nu-dialog').close()}
const join=r=>go('/?room&id='+r.id+(r.owner===user.uid?'':r.link))
const tutor=()=>user.role==='tutor'
const portrait=(name,id)=>'<i class="portrait tone'+(parseInt(id[0],16)%4)+'">'+esc(Array.from(name.replace(/^ผู้เล่น /,''))[0]?.toUpperCase())+'</i>'
const roomArt=`<svg viewBox="0 0 100 100" aria-hidden="true" class="room-art"><path fill="#fff4dd" d="M6 24 37 10 94 24V76L62 92 6 76Z"/><path fill="#e6ad70" d="m6 76 31-16 57 16-32 16Z"/><path fill="#ffda9d" d="M37 10v50L6 76V24Z"/><path fill="#4e91bc" d="m11 29 20-10v34L11 63Z"/><path stroke="white" stroke-width="2" d="M21 24v35M11 46l20-10"/><path fill="currentColor" d="m43 21 43 10v25L43 46Z"/><path stroke="white" stroke-width="2" d="m50 30 19 4m-19 3 29 7"/><ellipse fill="#a76544" cx="48" cy="71" rx="6" ry="10"/><ellipse fill="#ffc36b" cx="48" cy="64" rx="24" ry="9"/><path fill="currentColor" d="M21 63q0-8 12-3v11l-12-2Zm39 11q0-8 13-4v10l-13-1Z"/></svg>`
function list(){
 const q=el('#query').value.trim().toLowerCase()
 const rooms=state.rooms.filter(r=>(r.name+' '+r.tutor+' '+r.id.slice(0,6)).toLowerCase().includes(q))
 el('#results').innerHTML=rooms.map(r=>`<article class="room-card tone${parseInt(r.id[0],16)%4}">${roomArt}<div><small>ROOM · ${r.id.slice(0,6).toUpperCase()}</small><strong>${esc(r.name)}</strong><span>ติวเตอร์ ${esc(r.tutor)}</span>${btn('join/'+r.id,'เข้าห้อง','next','primary')}</div></article>`).join('')||'<p class="empty">'+(q?'ไม่พบห้องที่ค้นหา':'ยังไม่มีห้องเปิดอยู่')+'</p>'
}
function rooms(){
 modal('ค้นหาห้อง','<div class="room-tools"><input id="query" placeholder="ชื่อห้อง ติวเตอร์ หรือรหัสห้อง" aria-label="ค้นหาห้อง">'+(tutor()?btn('new','สร้างห้องติว','plus','primary'):'')+'</div><div id="results"></div>')
 list();el('#query').oninput=list
}
function inbox(){
 const people=state.people.map(p=>btn('direct/'+p.id,portrait(p.name,p.id)+'<span>'+esc(p.name)+'</span>','','contact')).join('')
 const body=state.messages.slice().reverse().map(m=>{
  const mine=m.from===user.uid,name=mine?m.recipient:m.sender,id=mine?m.to:m.from
  const status=m.room?({pending:state.rooms.some(r=>r.id===m.room)?'รอตอบรับ':'ห้องปิดแล้ว',accepted:'ตอบรับแล้ว',declined:'ปฏิเสธแล้ว'})[m.status]:''
  return `<article class="letter">${portrait(name,id)}<div><time>${new Date(m.time).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'})}</time><strong>${mine?'ถึง ':''}${esc(name)}</strong><div>${esc((m.room?'คำเชิญเข้าห้อง · ':'')+m.text)}</div>${status?'<small>'+status+'</small>':''}</div>${state.people.some(p=>p.id===id)?btn('direct/'+id,'ตอบ','','reply'):''}</article>`
 }).join('')
 const scroll=el('.feed')?.scrollTop||0,left=el('.contacts')?.scrollLeft||0
 modal('กล่องข้อความ','<section class="online"><strong>ออนไลน์ · '+state.people.length+'</strong>'+btn('write','เขียนข้อความ','plus','primary')+'</section><div class="contacts">'+(people||'ยังไม่มีเพื่อนออนไลน์')+'</div><div class="feed">'+(body||'<p class="empty">ยังไม่มีข้อความ</p>')+'</div>')
 el('.feed').scrollTop=scroll;el('.contacts').scrollLeft=left
 if(state.messages.some(m=>m.to===user.uid&&!m.room&&!m.read))api('read').catch(()=>{})
}
function compose(inviting,recipient){
 const people=state.people.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')
 modal(inviting?'เชิญเข้าห้อง':'เขียนข้อความ',people?'<form id="send"><label>ผู้เล่นออนไลน์<select name="to">'+people+'</select></label>'+(inviting?'':'<textarea name="text" required maxlength="500" placeholder="พิมพ์ข้อความ"></textarea>')+'<button class="primary wide">'+(inviting?'ส่งคำเชิญ':'ส่งข้อความ')+'</button></form>':'<p class="empty">ยังไม่มีเพื่อนออนไลน์</p>')
}
async function update(){
 const prev=state
 state=await api('state',{room:current})
 window.nuPeople=Object.fromEntries(state.people.map(p=>[p.id,p.name]))
 const unread=state.messages.filter(m=>m.to===user.uid&&!m.read&&(!m.room||state.rooms.some(r=>r.id===m.room)))
 el('#unread').textContent=unread.length||''
 if(panel==='ค้นหาห้อง'&&JSON.stringify(prev.rooms)!==JSON.stringify(state.rooms))list()
 if(panel==='กล่องข้อความ'&&(JSON.stringify(prev.messages)!==JSON.stringify(state.messages)||JSON.stringify(prev.people)!==JSON.stringify(state.people)))inbox()
 invite=unread.find(m=>m.status==='pending'&&state.rooms.some(r=>r.id===m.room))
 const pop=el('#nu-invite')
 if(invite&&(!pop.open||pop.dataset.id!==invite.id)){
  pop.dataset.id=invite.id
  pop.innerHTML='<small>คำเชิญจากติวเตอร์</small><h2>'+esc(invite.sender)+' เชิญคุณเข้าห้อง</h2><p>'+esc(invite.text)+'</p><div class="actions">'+btn('declined','ยกเลิก')+btn('accepted','ยืนยัน','next','primary')+'</div>'
  if(!pop.open)pop.showModal()
 }else if(!invite&&pop.open)pop.close()
}
async function game(){
 state=await api('state',{room:current})
 window.nuPeople=Object.fromEntries(state.people.map(p=>[p.id,p.name]))
 const r=state.rooms.find(r=>r.id===current)
 if(current&&!r)return location.replace('/?hall')
 window.nuName=user.name
 window.nuAvatar=user.avatar
 window.nuHosting=!!r&&r.owner===user.uid&&tutor()
 window.nuWaiting=!!r&&!window.nuHosting&&!r.link
 window.nuLive=async link=>{
  if(!current)return
  for(let i=0;i<3;i++){
   try{return await api('live',{room:current,link})}catch{await new Promise(resolve=>setTimeout(resolve,1000))}
  }
  toast('เชื่อมต่อห้องไม่ได้')
  if(link.startsWith('#watch=relay.'))throw Error('live')
 }
 window.nuExit=async()=>{if(window.nuHosting)await api('close',{room:current});go('/?hall')}
 if(r&&!window.nuHosting&&location.hash!==r.link)history.replaceState(null,'',location.pathname+location.search+r.link)
 ui.innerHTML='<div class="dock">'+(params.has('room')?btn('home','ห้องโถง','exit'):btn('rooms','หาห้อง','room','primary'))+(window.nuHosting?btn('invite','เชิญเพื่อน','plus'):'')+btn('messages','ข้อความ<b id="unread"></b>','mail')+btn('profile','บัญชี','user')+'</div><dialog id="nu-dialog"></dialog><dialog id="nu-invite"></dialog>'
 window.nuPlayerMenu=async(id,name)=>{
  await update()
  modal(esc(name),btn('direct/'+id,'ส่งข้อความ','mail','wide')+(window.nuHosting?btn('call/'+id,'เชิญเข้าห้อง','plus','wide'):''))
 }
 el('#nu-dialog').oncancel=()=>panel=''
 el('#nu-invite').oncancel=e=>{e.preventDefault();el('[data-act=declined]').click()}
 window.addEventListener('keydown',e=>{if(ui.querySelector('dialog[open]'))e.stopImmediatePropagation()},true)
 if(window.nuWaiting)toast('กำลังรอการเชื่อมต่อกับติวเตอร์')
 await import('./index-CeRBcmkp.js')
 let busy=false
 const poll=async()=>{if(busy)return;busy=true;try{
  await update()
  if(current&&!window.nuHosting){
   const live=state.rooms.find(v=>v.id===current)
   if(!live)return location.replace('/?hall')
   if(live.link&&location.hash!==live.link){history.replaceState(null,'',location.search+live.link);location.reload()}
  }
 }catch{toast('กำลังเชื่อมต่ออีกครั้ง')}finally{busy=false}}
 poll();setInterval(poll,1800)
}
ui.onsubmit=async e=>{
 e.preventDefault()
 const form=e.target,data=Object.fromEntries(new FormData(form))
 try{
  if(form.id==='rename'){
   if(data.role&&data.role!==user.role){await api('role',{role:data.role});user.role=data.role}
   await api('name',{name:data.name});user.name=data.name.trim();window.nuName=user.name;close();toast('บันทึกบัญชีแล้ว · '+(tutor()?'ติวเตอร์':'นักเรียน'));return}
  if(form.id==='create')return join(await api('create',data))
  await api('send',{...data,room:panel==='เชิญเข้าห้อง'?current:null});close();toast('ส่งเรียบร้อยแล้ว');await update()
 }catch(err){toast(err.message)}
}
ui.onclick=async e=>{
 const a=e.target.closest('button')?.dataset.act
 if(!a)return
 try{
 if(a==='demo'){await api('demo');location.reload()}
 if(a==='logout'){if(!confirm('เมื่อออกจากระบบจะกลับมาใช้ผู้เล่นและข้อความเดิมไม่ได้ ต้องการออกจากระบบหรือไม่'))return;await api('logout');sessionStorage.removeItem('destination');go('/')}
 if(a.startsWith('pick')){selected=Number(a.at(-1));choose()}
 if(a==='enter'){
  await api('avatar',{avatar:selected})
  const dest=sessionStorage.getItem('destination');sessionStorage.removeItem('destination');go(dest||'/?hall')
 }
 if(a==='home')await window.nuExit()
 if(a==='close')close()
 if(a==='world')go(params.has('hall')?'/':'/?hall')
 if(a==='profile')modal('บัญชีของฉัน','<form id="rename"><label>ชื่อผู้เล่น<input name="name" minlength="2" maxlength="24" required value="'+esc(user.name)+'"></label><label>บทบาท<select name="role" '+(window.nuHosting?'disabled':'')+'><option value="student">นักเรียน</option><option value="tutor" '+(tutor()?'selected':'')+'>ติวเตอร์</option></select></label><small class="role-note">'+(window.nuHosting?'จบห้องก่อนเปลี่ยนบทบาท':'ติวเตอร์สร้างห้องและเชิญผู้เล่นได้')+'</small><button class="primary wide">บันทึก</button></form>'+btn('world',params.has('hall')?'ลานน้ำพุ':'ห้องโถง','room','wide')+btn('change','เลือกตัวละคร','user','wide')+btn('logout','ออกจากระบบ','exit','wide'))
 if(a==='change')go('/?avatar')
 if(a==='rooms'){await update();rooms()}
 if(a.startsWith('direct/')||a.startsWith('call/')){
  const [kind,id]=a.split('/');compose(kind==='call')
  const select=el('#send select');if(select)select.value=id
 }
 if(a==='messages')inbox()
 if(a==='write'||a==='invite'){await update();compose(a==='invite')}
 if(a==='new'&&tutor())modal('สร้างห้องติว','<form id="create"><label>ชื่อห้อง<input name="name" required maxlength="60" placeholder="เช่น ฟิสิกส์พื้นฐาน"></label><p>คุณจะเป็นติวเตอร์ ทุกคนในโถงค้นหาและเข้าร่วมได้</p><button class="primary wide">เปิดห้อง</button></form>')
 if(a.startsWith('join/'))join(state.rooms.find(r=>r.id===a.slice(5)))
 if(a==='accepted'||a==='declined'){
  const m=invite;await api('reply',{id:m.id,status:a});el('#nu-invite').close()
  if(a==='accepted')join(state.rooms.find(r=>r.id===m.room));else await update()
 }
 }catch(err){toast(err.message)}
}
if(!user){
 if(params.has('room'))sessionStorage.setItem('destination',location.search+location.hash)
 gate('<small>NARESUAN UNIVERSITY</small><h1>ยินดีต้อนรับ</h1><p>พบเพื่อนในมหาวิทยาลัย เลือกห้องติว<br>และเรียนไปด้วยกันที่ NU Connect</p>'+btn('demo','เข้าเล่นในฐานะผู้เยี่ยมชม','next','primary wide')+'<p class="note">ใช้ตัวละครเดิมได้ในเบราว์เซอร์นี้ 30 วัน<br>หากออกจากระบบ จะกลับเข้าบัญชีผู้เยี่ยมชมเดิมไม่ได้</p>')
}else if(user.avatar===null||params.has('avatar'))choose()
else await game()
