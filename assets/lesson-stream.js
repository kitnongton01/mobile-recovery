// One signed broadcast per frame, independent of the number of subscribers.
const algorithm={name:'ECDSA',namedCurve:'P-256'},signature={name:'ECDSA',hash:'SHA-256'}
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const bytes=s=>new TextEncoder().encode(s)
export function lessonStream({host,room,board,paint,say,ui,screen}){
 let socket,ready=false,closed=false,keys,topic,ref=0,serial=0,source,processor,audio,output,moduleReady,muted=false
 let sending=Promise.resolve(),receiving=Promise.resolve()
 let dirty=true,encoding=false,playing=false,heartbeat,retry,videoTimer,lastFrame=0, mic=false,voiceSeq=0,painting=0
 const live=()=>ready&&socket?.readyState===1
 function write(topic,event,payload){
  if(socket?.readyState===1)socket.send(JSON.stringify({topic,event,payload,ref:String(++ref)}))
 }
 function send(event,payload){write(topic,'broadcast',{type:'broadcast',event,payload})}
 async function publish(kind,data){
  if(!live()||!host)return
  const body=JSON.stringify([kind,++serial,data])
  const signed=crypto.subtle.sign(signature,keys.privateKey,bytes(body))
  const ws=socket
  sending=sending.then(async()=>{
   const sig=encode(await signed)
   if(ws===socket&&live())send('media',{body,sig})
  }).catch(()=>{})
  return sending
 }
 function frame(){
  if(!live()||encoding||(!dirty&&!screen())||socket.bufferedAmount>(mic?12000:190000))return
  dirty=false;encoding=true
  board.toBlob(async blob=>{
   try{
    if(!blob)return
    const reader=new FileReader()
    const url=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})
    if(url.length<900000)await publish('image',url.split(',')[1])
    else dirty=true
   }finally{encoding=false}
  },'image/jpeg',screen()?.68:.86)
 }
 function prepare(){
  if(!audio||audio.state==='closed'){
   audio=new AudioContext({latencyHint:'interactive'})
   moduleReady=audio.audioWorklet.addModule('/assets/voice-worklet.js?v=2')
  }
  return Promise.all([audio.resume(),moduleReady])
 }
 async function listen(){
  muted=false
  try{
   await prepare()
   if(!output&&!closed){
    output=new AudioWorkletNode(audio,'nu-speaker',{numberOfInputs:0,outputChannelCount:[1]})
    output.connect(audio.destination)
   }
  }catch{say('แตะฟังเสียงเพื่ออนุญาตเสียงจากห้องเรียน')}
  ui()
 }
 function sound(data){
  if(muted||audio?.state!=='running'||!output)return
  const samples=new Int16Array(decode(data).buffer)
  if(samples.length===1440||samples.length===1280)output.port.postMessage(samples,[samples.buffer])
 }
 async function receive({body,sig}){
  if(typeof body!=='string'||body.length>910000||typeof sig!=='string'||sig.length>120)return
  if(!await crypto.subtle.verify(signature,keys,decode(sig),bytes(body))||closed)return
  const [kind,n,data]=JSON.parse(body)
  if(kind==='image'&&n>lastFrame){
   lastFrame=n
   createImageBitmap(new Blob([decode(data)],{type:'image/jpeg'})).then(img=>{
    if(!closed&&n>painting){painting=n;paint(img)}
    img.close()
   }).catch(()=>{})
  }else if(kind==='voice'&&n>voiceSeq){
   voiceSeq=n
   const on=!!data
   if(on!==playing){
    playing=on;ui()
    say(on?(audio?.state==='running'&&!muted?'ติวเตอร์เปิดไมค์แล้ว':'ติวเตอร์เปิดไมค์แล้ว · แตะฟังเสียง'):'ติวเตอร์ปิดไมค์แล้ว')
   }
   if(on)sound(data);else output?.port.postMessage(null)
  }
 }
 async function connect(){
  if(closed)return
  const res=await fetch('/api/lesson',{method:'POST',headers:{'X-NU':'1','Content-Type':'application/json'},body:JSON.stringify({room})})
  if(!res.ok)throw Error('room')
  const {url,key,channel}=await res.json()
  if(closed)return
  topic='realtime:'+channel
  const ws=socket=new WebSocket(url.replace(/^https:/,'wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(key)+'&vsn=1.0.0')
  const timeout=setTimeout(()=>{if(!ready)ws.close()},10000)
  ws.onopen=()=>write(topic,'phx_join',{config:{broadcast:{self:false,ack:false},presence:{enabled:false},postgres_changes:[],private:false}})
  ws.onmessage=async e=>{
   if(closed||socket!==ws)return
   const m=JSON.parse(e.data)
   if(m.topic!==topic)return
   if(m.event==='phx_error'||m.event==='phx_close')return ws.close()
   if(m.event==='phx_reply'){
    if(m.payload.status!=='ok')return ws.close()
    ready=true;clearTimeout(timeout)
    heartbeat=setInterval(()=>write('phoenix','heartbeat',{}),18000)
    if(host){dirty=true;videoTimer=setInterval(frame,120)}
    else send('sync',{})
    ui();say(host?'พร้อมส่งกระดานและเสียง':'เชื่อมต่อห้องเรียนแล้ว')
   }else if(m.event==='broadcast'){
    if(host&&m.payload.event==='sync'){dirty=true;if(!mic)publish('voice',null)}
    if(!host&&m.payload.event==='media')receiving=receiving.then(()=>receive(m.payload.payload)).catch(()=>{})
   }
  }
  ws.onclose=()=>{
   clearTimeout(timeout);clearInterval(heartbeat);clearInterval(videoTimer)
   ready=false;playing=false;ui()
   if(!closed){say('กำลังเชื่อมต่อห้องเรียนอีกครั้ง');schedule()}
  }
 }
 function schedule(){clearTimeout(retry);if(!closed)retry=setTimeout(()=>connect().catch(schedule),2000)}
 async function start(){
  if(host){
   keys=await crypto.subtle.generateKey(algorithm,true,['sign','verify'])
   const pub=encode(await crypto.subtle.exportKey('raw',keys.publicKey))
   await window.nuLive('#watch=relay.'+pub)
  }else keys=await crypto.subtle.importKey('raw',decode(location.hash.split('.')[1]),algorithm,true,['verify'])
  connect().catch(schedule)
 }
 function stopMic(){
  mic=false;processor?.disconnect();source?.disconnect()
  if(processor)processor.port.onmessage=null
  processor=source=null
  if(host)publish('voice',null)
 }
 return {start,dirty(){dirty=true},get ready(){return ready},get audible(){return !muted&&audio?.state==='running'},get playing(){return playing},
  listen, toggle(){if(this.audible){muted=true;output?.port.postMessage(null);audio.suspend();ui()}else listen()},
  async mic(stream){
   await prepare()
   if(!processor){
    if(closed||!stream.active)return
    processor=new AudioWorkletNode(audio,'nu-voice')
    source=audio.createMediaStreamSource(stream)
    processor.port.onmessage=e=>{if(mic&&live()&&socket.bufferedAmount<260000)publish('voice',encode(e.data.buffer))}
    const high=audio.createBiquadFilter()
    high.type='highpass';high.frequency.value=75;high.Q.value=.707
    let node=source.connect(high)
    for(const q of [.5412,1.3066]){
     const filter=audio.createBiquadFilter()
     filter.type='lowpass';filter.frequency.value=Math.min(9500,audio.sampleRate*.44);filter.Q.value=q
     node=node.connect(filter)
    }
    node.connect(processor);processor.connect(audio.destination);mic=true
   }
  },stopMic,close(){closed=true;clearTimeout(retry);stopMic();socket?.close();audio?.close()}
 }
}
