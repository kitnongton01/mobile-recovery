// Broadcast only transient motion. Membership, outfits and seats come from the server.
export function movement(tab,peers,apply){
 let socket,ready=false,retry=0,heartbeat,last=0,seq=0,previous,ref=0
 function open({url,key,topic}){
  if(socket||!url||!key||performance.now()<retry)return
  const channel='realtime:'+topic
  const ws=socket=new WebSocket(url.replace(/^https:/,'wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(key)+'&vsn=1.0.0')
  const write=(topic,event,payload)=>ws.send(JSON.stringify({topic,event,payload,ref:String(++ref)}))
  const deadline=setTimeout(()=>{if(!ready)ws.close()},8000)
  ws.onopen=()=>{
   write(channel,'phx_join',{config:{broadcast:{self:false,ack:false},presence:{enabled:false},postgres_changes:[],private:false}})
   heartbeat=setInterval(()=>{if(ws.readyState===1)write('phoenix','heartbeat',{})},20000)
  }
  ws.onclose=()=>{clearTimeout(deadline);clearInterval(heartbeat);socket=null;ready=false;retry=performance.now()+6000}
  ws.onmessage=e=>{
   if(typeof e.data!=='string'||e.data.length>2048)return
   let msg
   try{msg=JSON.parse(e.data)}catch{return}
   if(msg.topic!==channel)return
   if(msg.event==='phx_reply'){ready=msg.payload.status==='ok';if(!ready)ws.close();return}
   if(msg.event==='phx_error'||msg.event==='phx_close'){ws.close();return}
   const data=msg.payload?.payload
   if(msg.event!=='broadcast'||msg.payload.event!=='walk'||!Array.isArray(data)||data.length!==7)return
   const [sender,n,t,x,z,yaw,move]=data
   if(!data.slice(1).every(Number.isFinite)||Math.abs(x)>32||Math.abs(z)>24||Math.abs(yaw)>3.15||![0,1,2].includes(move))return
   for(const p of peers.values())if(p.tab===sender&&!p.sat&&n>(p.seq||0)){
    p.seq=n;p.live=performance.now()
    apply(p,x,z,yaw,0,move,t,true)
    break
   }
  }
  ws.publish=data=>write(channel,'broadcast',{type:'broadcast',event:'walk',payload:data})
 }
 addEventListener('pagehide',()=>socket?.close())
 return {open,get needed(){return !socket&&performance.now()>=retry},send([x,z,yaw,sat,,move]){
  if(!ready||socket?.readyState!==1||socket.bufferedAmount>4096||sat||!peers.size)return
  const now=performance.now()
  if(now-last<Math.max(50,peers.size*12)||(!move&&!previous&&now-last<500))return
  socket.publish([tab,++seq,now,x,z,yaw,move])
  last=now;previous=move
 }}
}
