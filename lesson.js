import {lessonStream} from './assets/lesson-stream.js'
let relay
const roomId=new URLSearchParams(location.search).get('id')
import {appAudience, openAppShare, showAppStream, closeAppStream, appShareIsOpen, positionAppStream} from './app-share.js'
import {notebook} from './notebook.js'
let book
const board=document.createElement('canvas')
board.width=1440;board.height=776
const ctx=board.getContext('2d',{alpha:false})
let texture,video,active,viewer,bar,dialog,notice
const occupied=[null,null],saved=new WeakMap()
function paint(image){
  ctx.fillStyle='white';ctx.fillRect(0,0,board.width,board.height)
  if(image){
    const w=image.videoWidth||image.width,h=image.videoHeight||image.height
    const k=Math.min(board.width/w,board.height/h)
    ctx.drawImage(image,(board.width-w*k)/2,(board.height-h*k)/2,w*k,h*k)
  }
  if(texture)texture.needsUpdate=true
  if(window.nuHosting)relay?.dirty()
}
export function attachBoard(Texture){
  texture=new Texture(board);texture.colorSpace='srgb';texture.generateMipmaps=false;texture.minFilter=1006
  paint();return texture
}
const target=location.hash.match(/^#watch=([\w-]+)\.([\w-]+)$/)
const listeners=new Map(),sources={},incoming={},speaker=new Audio()
const ink=document.createElement('canvas')
ink.width=board.width;ink.height=board.height
const pen=ink.getContext('2d')
let peer,secret,link,remote,toastTimer,drawTimer,frame,nonce=0
const $=s=>bar.querySelector('.'+s)
function say(text){
  if(!text)return
  clearTimeout(toastTimer)
  ;(dialog?.open?dialog:document.body).append(notice)
  notice.textContent=text;notice.hidden=false
  toastTimer=setTimeout(()=>notice.hidden=true,4200)
}
let page=null,pageData=null,pageVersion=0
const canCapture=typeof navigator.mediaDevices?.getDisplayMedia==='function'
function sendPage(to){
  for(const c of to?[to]:listeners.values())if(c.open)c.send({page:pageData})
}
async function setPage(data,local=false){
  const version=++pageVersion
  const img=data?await createImageBitmap(new Blob([data],{type:'image/jpeg'})):null
  if(version!==pageVersion){img?.close();return}
  page?.close?.();page=img;pageData=data
  if(local){
    if(img)stop('screen',true)
    sendPage()
    dialog.querySelector('.removePage').hidden=!img
    say(img?'แสดงภาพบนกระดานแล้ว':'นำภาพออกแล้ว')
  }
  redraw()
}
async function selectPage(input){
  const file=input.files[0];input.value=''
  if(!file)return
  try{
    const img=await createImageBitmap(file)
    const tmp=document.createElement('canvas')
    const scale=Math.min(1,1440/img.width,1440/img.height)
    tmp.width=Math.max(1,Math.round(img.width*scale));tmp.height=Math.max(1,Math.round(img.height*scale))
    const g=tmp.getContext('2d');g.fillStyle='white';g.fillRect(0,0,tmp.width,tmp.height)
    g.drawImage(img,0,0,tmp.width,tmp.height);img.close()
    const blob=await new Promise(resolve=>tmp.toBlob(resolve,'image/jpeg',.88))
    await setPage(await blob.arrayBuffer(),true)
  }catch{say('เปิดภาพไม่ได้ ลองเลือกไฟล์ PNG หรือ JPEG')}
}
function redraw(){
  paint(video ? (video.readyState>=2 ? video : null) : page)
  if(!video)ctx.drawImage(ink,0,0)
}
function showVideo(stream){
  clearInterval(frame)
  if(video){video.pause();video.srcObject=null;video=null}
  if(stream){
    video=document.createElement('video');video.muted=true;video.playsInline=true
    video.srcObject=stream
    video.play().catch(()=>say('แตะดูจอเพื่อเริ่มเล่นภาพ'))
    frame=setInterval(redraw,65)
  }
  redraw()
}
function ui(){
  const mic=!!sources.mic,screen=!!sources.screen
  $('mic').textContent=mic?'ปิดไมค์':'เปิดไมค์'
  $('send').hidden=!!viewer||!canCapture
  const boardShare = dialog.querySelector('.boardShare')
  boardShare.hidden = !!viewer || !canCapture
  boardShare.textContent = screen ? 'หยุดแชร์หน้าจอ' : 'แชร์หน้าจอ'
  boardShare.classList.toggle('live', screen)
  dialog.classList.toggle('sharingScreen', screen)
  $('view').textContent=viewer?'ดูจอ':'กระดาน · PDF'
  const voice=dialog.querySelector('.voice')
  voice.hidden=!!viewer&&!speaker.srcObject
  voice.textContent=viewer?(speaker.paused?'ฟังเสียง':'ปิดเสียง'):$('mic').textContent
  voice.classList.toggle('live',mic)
  $('send').textContent=screen?'หยุดแชร์':'แชร์หน้าจอ'
  $('mic').classList.toggle('live',mic);$('send').classList.toggle('live',screen)
  $('end').hidden=!peer||!!viewer
  $('invite').textContent=link?'คัดลอกลิงก์ · '+listeners.size:peer?'กำลังเชื่อมต่อ…':'สร้างลิงก์'
  $('invite').disabled=!!peer&&!link
  $('preview').hidden=!link
  if(link)$('preview').href=link
  else $('preview').removeAttribute('href')
  $('listen').hidden=!viewer||!speaker.srcObject
  $('listen').textContent=speaker.paused?'ฟังเสียง':'ปิดเสียง'
  $('retry').hidden=appAudience||!viewer||!!peer
  dialog.querySelector('.tools').hidden=!!viewer
  if(relay){
    $('end').hidden=!window.nuHosting
    $('retry').hidden=true
    $('invite').hidden=!window.nuHosting
    $('invite').disabled=false
    $('invite').textContent='คัดลอกลิงก์'
    if(viewer){
      voice.hidden=$('listen').hidden=false
      voice.textContent=$('listen').textContent=relay.audible?'ปิดเสียง':'ฟังเสียง'
      $('listen').classList.toggle('live',relay.playing&&!relay.audible)
    }
  }
}
let inkSequence=0,received=0
function sendInk(to){
  const seq=++inkSequence
  ink.toBlob(async blob=>{
    if(!blob)return
    const data={ink:await blob.arrayBuffer(),seq}
    for(const c of to?[to]:listeners.values())if(c.open)c.send(data)
  })
}
function queueInk(){
  if(!listeners.size||drawTimer)return
  drawTimer=setTimeout(()=>{drawTimer=null;sendInk()},125)
}
function publish(c,kind){
  if(!sources[kind]||!c.open)return
  c.calls[kind]?.close()
  const call=peer.call(c.peer,sources[kind],{metadata:{kind,secret}})
  if(call){c.calls[kind]=call;call.on('error',()=>say('ส่งสัญญาณไม่ได้ ให้ผู้เรียนเข้าห้องอีกครั้ง'))}
}
function stop(kind,silent=false){
  const stream=sources[kind]
  if(!stream)return
  if(kind==='mic')relay?.stopMic()
  delete sources[kind]
  stream.getTracks().forEach(t=>t.stop())
  for(const c of listeners.values()){
    if(c.open)c.send({stop:kind})
    c.calls[kind]?.close();delete c.calls[kind]
  }
  if(kind==='screen')showVideo(null)
  if(!silent)say(kind==='screen'?'หยุดแชร์หน้าจอแล้ว':'ปิดไมค์แล้ว')
  ui()
}
function silence(kind){
  const old=incoming[kind];delete incoming[kind];old?.close()
  if(kind==='mic'){speaker.pause();speaker.srcObject=null}
  else showVideo(null)
  ui()
}
function end(message,keepNotes=false){
  nonce++
  if(!keepNotes){book?.reset();setPage(null);dialog.querySelector('.removePage').hidden=true}
  const old=peer;peer=null;link=null;remote=null
  stop('screen',true);stop('mic',true)
  listeners.clear();old?.destroy()
  silence('screen');silence('mic')
  if(!keepNotes)pen.clearRect(0,0,ink.width,ink.height)
  redraw();ui()
  if(message)say(message)
}
async function listen(){
  try{await speaker.play()}catch{say('แตะ “ฟังเสียง” เพื่อฟังติวเตอร์')}
  ui()
}
function join(p){
  received=0
  const c=remote=p.connect(viewer,{reliable:true,metadata:{secret}})
  c.on('open',()=>{if(p===peer)say('เชื่อมต่อห้องติวแล้ว')})
  c.on('close',()=>{if(p===peer)end('ติวเตอร์ออกหรือการเชื่อมต่อสิ้นสุดแล้ว')})
  c.on('data',async data=>{
    if(c!==remote)return
    if(Object.hasOwn(data,'page')){await setPage(data.page);return}
    if(data.stop==='screen'||data.stop==='mic'){
      silence(data.stop);say(data.stop==='mic'?'ติวเตอร์ปิดไมค์':'ติวเตอร์หยุดแชร์แล้ว')
    }else if(data.ink){
      if(data.seq&&data.seq<=received)return
      received=data.seq||0
      const ticket=++nonce
      const img=await createImageBitmap(new Blob([data.ink],{type:'image/png'}))
      if(ticket===nonce){pen.clearRect(0,0,ink.width,ink.height);pen.drawImage(img,0,0);redraw()}
      img.close()
    }
  })
  setTimeout(()=>{if(c===remote&&!c.open)end('เข้าห้องไม่ได้ ตรวจลิงก์หรือลองเปลี่ยนเครือข่าย')},18000)
}
function start(){
  if(peer||relay)return
  if(!window.Peer||!window.RTCPeerConnection)return say('อุปกรณ์นี้ไม่รองรับการเชื่อมต่อสด')
  secret=target?.[2]||crypto.randomUUID()
  const p=peer=new Peer(crypto.randomUUID(),{secure:true})
  ui()
  p.on('open',id=>{
    if(p!==peer)return
    if(viewer)return join(p)
    link=location.origin+'/?room#watch='+id+'.'+secret
    window.nuLive?.('#watch='+id+'.'+secret)
    ui();say('ห้องพร้อมแล้ว · กดคัดลอกลิงก์เพื่อเชิญผู้เรียน')
  })
  p.on('connection',c=>{
    if(viewer||c.metadata?.secret!==secret||p!==peer){c.close();return}
    c.calls={}
    c.on('open',()=>{
      if(p!==peer)return c.close()
      listeners.set(c.peer,c);if(pageData)sendPage(c);sendInk(c)
      for(const kind of Object.keys(sources))publish(c,kind)
      ui();say('ผู้เรียนเข้าห้อง · '+listeners.size+' คน')
    })
    c.on('close',()=>{
      if(p!==peer||listeners.get(c.peer)!==c)return
      listeners.delete(c.peer);Object.values(c.calls).forEach(call=>call.close())
      ui();say('ผู้เรียนออกจากห้อง · เหลือ '+listeners.size+' คน')
    })
  })
  p.on('call',call=>{
    const kind=call.metadata?.kind
    if(p!==peer||!viewer||call.peer!==viewer||call.metadata?.secret!==secret||!['mic','screen'].includes(kind))return call.close()
    silence(kind);incoming[kind]=call
    call.on('stream',stream=>{
      if(incoming[kind]!==call)return
      if(kind==='mic'){speaker.srcObject=stream;listen();say('ติวเตอร์เปิดไมค์แล้ว')}
      else{showVideo(stream);say('ติวเตอร์เริ่มแชร์หน้าจอ')}
      ui()
    })
    call.on('close',()=>{if(incoming[kind]===call)silence(kind)})
    call.answer()
  })
  p.on('error',err=>{
    if(p!==peer)return
    if(!viewer&&err.type==='peer-unavailable')return say('ผู้เรียนตัดการเชื่อมต่อ')
    end(viewer?'ห้องไม่พร้อมหรือหมดอายุ ลองเชื่อมต่อใหม่':'เชื่อมต่อห้องสดไม่ได้ ลองอีกครั้ง',!viewer)
  })
  p.on('disconnected',()=>{if(peer===p&&!p.destroyed)end('ขาดการเชื่อมต่อ · หยุดส่งภาพและเสียงแล้ว',!viewer)})
}
async function capture(kind){
  if(sources[kind])return stop(kind)
  const mic=kind==='mic',btn=$(mic?'mic':'send')
  if(!mic&&!canCapture)return openBoard()

  const boardShare = dialog.querySelector('.boardShare')
  btn.disabled=true
  if(!mic)boardShare.disabled=true
  try{
    start()
    const p=peer
    if(!p&&!relay)return
    const s=await (mic?navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:false,channelCount:1},video:false}):navigator.mediaDevices.getDisplayMedia({video:{frameRate:20},audio:false}))
    if(p!==peer){s.getTracks().forEach(t=>t.stop());return}
    if(mic&&relay){
      try{await relay.mic(s)}catch(err){s.getTracks().forEach(t=>t.stop());throw err}
    }
    sources[kind]=s
    s.getTracks()[0].onended=()=>{if(sources[kind]===s)stop(kind)}
    if(!mic)showVideo(s)
    for(const c of listeners.values())publish(c,kind)
    ui();say(mic?'เปิดไมค์แล้ว · ผู้มีลิงก์ห้องจะได้ยินเสียง':'เริ่มแชร์หน้าจอแล้ว · ผู้มีลิงก์ห้องจะเห็นภาพ')
  }catch(err){say(mic?({NotAllowedError:'กรุณาอนุญาตไมโครโฟนในการตั้งค่าเว็บไซต์',NotFoundError:'ไม่พบไมโครโฟน',NotReadableError:'ไมโครโฟนถูกใช้งานอยู่ ลองปิดแอปอื่น'}[err.name]||'เปิดไมค์ไม่ได้ ลองใช้เบราว์เซอร์รุ่นล่าสุด'):'ยกเลิกหรือไม่ได้รับสิทธิ์แชร์หน้าจอ')}
  finally{
    btn.disabled=false
    if(!mic)boardShare.disabled=false
  }
}
async function invite(){
  if(relay)link=location.origin+'/?room&id='+roomId
  if(!link)return start()
  try{await navigator.clipboard.writeText(link);say('คัดลอกลิงก์แล้ว · ส่งเฉพาะผู้เรียนที่ไว้ใจ')}
  catch{prompt('ลิงก์ผู้ชม',link)}
}
function nearest(){
  if(!active)return null
  if(active.positions[active.id].z < -3.08)return null
  const {id,positions,seats}=active,p=positions[id]
  return seats.filter(s=>!occupied.some(o=>o?.seat===s)).map(seat=>({seat,d:Math.hypot(p.x-seat[0],p.z-seat[1])})).sort((a,b)=>a.d-b.d)[0]
}
function sit(){
  const {id,positions}=active,p=positions[id],o=occupied[id]
  if(o){
    const other=positions[1-id]
    if(Math.hypot(o.start.x-other.x,o.start.z-other.z)<1.03)return say('ให้เพื่อนขยับออกจากจุดลุกก่อน')
    p.copy(o.start);occupied[id]=null
  }else{
    const n=nearest()
    if(!n||n.d>2.05)return say('เดินเข้าใกล้เก้าอี้ว่างแล้วกด E')
    occupied[id]={seat:n.seat,start:p.clone()}
    p.set(n.seat[0],0,n.seat[1])
  }

  refresh()
}
function openBoard(){
  if(dialog.open)dialog.close()
  else {dialog.showModal();if(video)video.play().catch(()=>{});if(!viewer)say(relay?.ready?'กำลังส่งกระดานให้ผู้เรียน':link?'ทุกคนในห้องเห็นรูปและลายเส้นที่แชร์':'กดสร้างลิงก์ในหน้าห้องเพื่อเชิญผู้เรียน')}
}
function interact(){
  if(appShareIsOpen())return
  if(dialog.open)return dialog.close()
  if(!active||active.blocked)return
  if(occupied[active.id]||nearest()?.d<=2.05)sit()
  else if(appAudience)showAppStream(say)
  else openBoard()
}
function refresh(){
  if(!bar||!active)return
  bar.hidden=active.blocked
  const state=occupied[active.id]?'ลุก':nearest()?.d<=2.05?'นั่ง':'ดูจอ'
  const action=bar.querySelector('.use')
  if(action.textContent!=='E · '+state)action.textContent='E · '+state
  bar.querySelector('.view').hidden=!appAudience&&!!viewer&&state==='ดูจอ'
}
function setup(){
  viewer=target?.[1]||window.nuWaiting || appAudience
  bar=document.createElement('div');bar.id='lesson'
  bar.innerHTML='<button class="use"></button><button class="view">ดูจอ</button><button class="mic">เปิดไมค์</button><button class="send">แชร์หน้าจอ</button><button class="appShare">แชร์ผ่านแอป</button><button class="invite">สร้างลิงก์</button><a class="preview" target="_blank" rel="noopener noreferrer" hidden>ลองดู</a><button class="end">จบห้อง</button><button class="listen">ฟังเสียง</button><button class="retry">เชื่อมต่อใหม่</button>'
  notice=document.createElement('output');notice.id='toast';notice.hidden=true
  dialog=document.createElement('dialog');dialog.id='boardView'
  dialog.innerHTML='<div class="toolbar"><div class="tools"><button data-ink="#1b469c" class="picked">น้ำเงิน</button><button data-ink="#e53c45">แดง</button><button data-ink="erase">ยางลบ</button><button class="clear">ล้างหมึก</button><button class="addPage">แชร์รูป</button><input hidden type="file" accept="image/png,image/jpeg,image/webp"><button class="removePage" hidden>เอารูปออก</button></div><button class="boardShare" hidden>แชร์หน้าจอ</button><button class="voice"></button><button class="close">ปิด · E</button></div>'
  dialog.append(board);document.body.append(bar,dialog,notice)
  dialog.onclose=()=>document.body.append(notice)
  dialog.querySelector('.close').onclick=openBoard
  $('use').onclick=interact;$('view').onclick=appAudience ? ()=>showAppStream(say) : openBoard
  $('appShare').hidden=!!viewer
  $('appShare').onclick=()=>openAppShare(message=>{stop('mic',true);stop('screen',true);say(message)})
  $('mic').onclick=()=>capture('mic');$('send').onclick=()=>capture('screen')
  $('invite').onclick=invite;$('retry').onclick=start
  $('end').onclick=()=>window.nuHosting?window.nuExit():end('จบห้องแล้ว · ปิดไมค์และหยุดแชร์')
  $('listen').onclick=()=>{if(relay)return relay.toggle();if(speaker.paused)listen();else{speaker.pause();ui()}}
  for(const k of ['mic','send','invite'])$(k).hidden=!!viewer
  book=notebook({dialog,board,ink,redraw,queueInk,say,viewer,background:(canvas,bytes)=>{
    if(canvas)stop('screen',true)
    pageVersion++;page?.close?.();page=canvas;pageData=bytes
    dialog.querySelector('.removePage').hidden=true
    if(bytes||!canvas)sendPage()
  }})
  const picker=dialog.querySelector('.imageFile')||dialog.querySelector('input')
  picker.onchange=()=>selectPage(picker)
  dialog.querySelector('.addPage').onclick=()=>picker.click()
  dialog.querySelector('.removePage').onclick=()=>setPage(null,true)
  dialog.querySelector('.boardShare').onclick=()=>capture('screen')
  dialog.querySelector('.voice').onclick=()=>viewer?$('listen').click():$('mic').click()
  ui()
  if(appAudience)say('กดดูจอเพื่อเข้าร่วมห้องที่ติวเตอร์แชร์ผ่านแอป')
  else if(location.hash.startsWith('#class='))say('ลิงก์ห้องผ่านแอปไม่ถูกต้อง')
  else if(!viewer&&!canCapture)say('ใช้ปุ่มแชร์ผ่านแอปเพื่อส่งจอมือถือหรือแท็บเล็ต')
  window.addEventListener('keydown',e=>{
    if(appShareIsOpen()){e.stopImmediatePropagation();return}
    if(e.code==='KeyE'){e.preventDefault();if(!e.repeat)interact()}
    if(dialog.open)e.stopImmediatePropagation()
  },true)
  document.querySelector('.travel')?.addEventListener('click',e=>{
    e.stopPropagation();end();sessionStorage.setItem('leftLesson','1');location.href='/?hall'
  },true)
  window.addEventListener('pagehide',()=>{closeAppStream();relay?.close();end()})
  if(roomId&&!appAudience&&(window.nuHosting||target?.[1]==='relay')){
    relay=lessonStream({host:window.nuHosting,room:roomId,board,paint,say,ui,screen:()=>!!sources.screen})
    ui()
    relay.start().catch(()=>say('เริ่มห้องเรียนไม่ได้ กรุณาโหลดหน้าใหม่'))
    if(viewer)document.addEventListener('pointerdown',e=>{
      if(!e.target.closest('.listen,.voice'))relay.listen()
    },{once:true})
    return
  }
  if((viewer||window.nuHosting)&&!window.nuWaiting&&!appAudience)start()
}
if(!new URLSearchParams(location.search).has('room')&&sessionStorage.getItem('leftLesson')){
  sessionStorage.removeItem('leftLesson')
  notice=document.createElement('output');notice.id='toast';document.body.append(notice)
  say('ออกจากห้องเรียนแล้ว · ปิดการเชื่อมต่อแล้ว')
}
export function isSeated(id){return occupied[id]}
export function releaseSeat(id){
 if(occupied[id]&&active){active.positions[id].copy(occupied[id].start);occupied[id]=null;say('ที่นั่งนี้มีคนแล้ว')}
}
export function sitting(id){return appShareIsOpen()||!!occupied[id]||dialog?.open}
export function pose(id,isActive,positions,seats,root,model,blocked,V,Q,camera){
  if(isActive){
    positionAppStream(camera,V)
    active={id,positions,seats,blocked}
    if(!bar)setup()
    refresh()
  }
  seatPose(root,model,blocked&&isActive?null:occupied[id],V,Q,0)
}
export function seatPose(root,model,o,V,Q,y){
  let rig=saved.get(model)
  if(!rig){
    const bones={}
    model.traverse(n=>{if(n.isBone)bones[n.name.replace(/^mixamorig:?/,'')]=n})
    rig={bones,legs:['Left','Right'].map((s,i)=>{
      const side=i?'R':'L'
      return [bones[s+'UpLeg']||bones['Thigh'+side],bones[s+'Leg']||bones['Knee'+side],bones[s+'Foot']||bones['Foot'+side]]
    }),base:new Map()}
    saved.set(model,rig)
  }
  if(!o){
    for(const [bone,q] of rig.base)bone.quaternion.copy(q)
    rig.base.clear();return
  }
  const a=o.seat[2]+Math.PI
  root.rotation.y=a
  const pos=b=>b.getWorldPosition(new V())
  const hips=rig.bones.Hips
  if(!hips)return
  root.position.y+=y+1.06-pos(hips).y
  function aim(b,end,direction){
    if(!rig.base.has(b))rig.base.set(b,b.quaternion.clone())
    const from=pos(end).sub(pos(b)).normalize()
    const delta=new Q().setFromUnitVectors(from,direction.normalize())
    const world=b.getWorldQuaternion(new Q())
    b.quaternion.copy(b.parent.getWorldQuaternion(new Q()).invert().multiply(delta).multiply(world))
  }
  for(const [thigh,knee,foot] of rig.legs){
    if(!thigh||!knee||!foot)continue
    aim(thigh,knee,new V(Math.sin(a),-.12,Math.cos(a)))
    aim(knee,foot,new V(Math.sin(a)*.14,-1,Math.cos(a)*.14))
  }
}
