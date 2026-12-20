export function roomChat({room,api,host,uid}){
 const panel=document.createElement('div')
 panel.id='room-chat'
 panel.setAttribute('aria-label','แชตในห้อง')
 panel.innerHTML='<div class="room-log" role="log" aria-live="polite"></div><form><input aria-label="แชตในห้อง" placeholder="แชตในห้อง…" maxlength="300" required><button aria-label="ส่งข้อความ">ส่ง</button>'+(host?'':'<button type="button" class="raise">ยกมือ</button>')+'</form>'
 document.body.append(panel)
 const form=panel.querySelector('form'),input=form.querySelector('input'),log=panel.firstChild
 const segmenter=Intl.Segmenter?new Intl.Segmenter('th',{granularity:'grapheme'}):null
 let audio,cursor=0,pending=false
 function unlock(){
  if(!host||!window.AudioContext)return
  audio??=new AudioContext()
  if(audio.state==='suspended')audio.resume().catch(()=>{})
 }
 if(host)for(const type of ['pointerdown','keydown'])document.addEventListener(type,unlock,{capture:true})
 function ding(){
  if(audio?.state!=='running')return
  for(const [hz,delay] of [[880,0],[1318,.12]]){
   const tone=audio.createOscillator(),gain=audio.createGain(),at=audio.currentTime+delay
   tone.frequency.value=hz
   gain.gain.setValueAtTime(.001,at)
   gain.gain.exponentialRampToValueAtTime(.12,at+.012)
   gain.gain.exponentialRampToValueAtTime(.001,at+.65)
   tone.connect(gain).connect(audio.destination);tone.start(at);tone.stop(at+.7)
  }
 }
 function bubble(name,text,hand=false){
  const item=document.createElement('div'),title=document.createElement('b')
  title.textContent=name
  item.append(title,document.createTextNode('  '+text))
  if(hand)item.className='raised'
  const length=segmenter?[...segmenter.segment(text)].length:Array.from(text).length
  const ms=hand?5000:Math.max(1000,length*100)
  log.append(item)
  while(log.childElementCount>8)log.firstChild.remove()
  item.animate([{opacity:1},{opacity:1,offset:.65},{opacity:0}],{duration:ms,fill:'forwards'})
  setTimeout(()=>item.remove(),ms)
 }
 async function sync(kind='poll',text=''){
  const events=await api('feed',{room,kind,text,after:cursor})
  for(const e of events){
   if(e.id<=cursor)continue
   cursor=e.id
   if(e.kind==='hand'){
    bubble(e.name,host?'ขอยกมือถาม':'แจ้งผู้สอนแล้ว',true)
    if(host)ding()
   }else bubble(e.sender===uid?'คุณ':e.name,e.text)
  }
 }
 form.addEventListener('keydown',e=>e.stopPropagation())
 form.addEventListener('keyup',e=>e.stopPropagation())
 form.onsubmit=async e=>{
  e.preventDefault()
  const text=input.value.trim()
  if(!text||pending)return
  pending=true
  try{await sync('chat',text);if(input.value.trim()===text)input.value=''}
  catch{bubble('ส่งไม่ได้','ลองอีกครั้ง',true)}
  finally{pending=false}
 }
 const hand=form.querySelector('.raise')
 const controls=document.createElement('div')
 controls.className='chat-buttons'
 controls.innerHTML='<button type="button" aria-controls="chat-compose" aria-expanded="false"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z M7 9h10M7 13h6"/></svg>แชต</button>'
 const toggle=controls.firstChild
 form.id='chat-compose'
 form.hidden=true
 if(hand)controls.append(hand)
 panel.append(controls)
 function openChat(open){
  form.hidden=!open
  toggle.setAttribute('aria-expanded',String(open))
  if(open)input.focus()
 }
 toggle.onclick=()=>openChat(form.hidden)
 document.addEventListener('pointerdown',e=>{
  if(!form.hidden&&!panel.contains(e.target))openChat(false)
 },true)
 form.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();openChat(false);toggle.focus()}
 })
 if(hand)hand.onclick=async()=>{
  hand.disabled=true
  try{await sync('hand')}catch{bubble('ยกมือไม่ได้','ลองอีกครั้ง',true)}
  setTimeout(()=>hand.disabled=false,5000)
 }
 // The 3D scene mounts the board asynchronously. Its dialog state is independent of feed latency.
 const observer=new MutationObserver(placeChat)
 let board
 function placeChat(){
  if(!board){
   board=document.getElementById('boardView')
   if(!board)return
   observer.disconnect()
   observer.observe(board,{attributes:true,attributeFilter:['open']})
  }
  const target=board.open?board:document.body
  if(panel.parentNode!==target)target.append(panel)
 }
 observer.observe(document.body,{childList:true})
 placeChat()
 let stopped=false,timer
 async function poll(){
  if(stopped)return
  try{await sync()}catch{}
  if(!stopped)timer=setTimeout(poll,900)
 }
 window.addEventListener('pagehide',()=>{
  stopped=true
  clearTimeout(timer)
  observer.disconnect()
  audio?.close()
 },{once:true})
 poll()
}
