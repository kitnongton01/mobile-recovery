import {footsteps} from './game-audio.js'
import {resting} from './character.js'
import {movement} from './movement.js'
import {hall,hallWalk,hallPresence,currentSeat,level} from './hall.js'
import {indoor,walk} from '/classroom.js'
import {seatPose,isSeated,releaseSeat} from '/lesson.js'
const zone=hall?'hall':indoor?new URLSearchParams(location.search).get('id'):'plaza'
const tab=crypto.randomUUID(),peers=new Map()
let latest,started=false,first=true,lastOk=0,notify=()=>{},leaving=false
const slots=['Hair','Face','Top','Bottom','Shoes']
export function cloneRig(source){
 const copy=source.clone(true),nodes=new Map()
 function pair(a,b){nodes.set(a,b);a.children.forEach((child,i)=>pair(child,b.children[i]))}
 pair(source,copy)
 for(const [a,b] of nodes)if(a.isSkinnedMesh){
  b.skeleton=a.skeleton.clone()
  b.skeleton.bones=a.skeleton.bones.map(bone=>nodes.get(bone))
  b.bind(b.skeleton,a.bindMatrix)
 }
 return copy
}
export function subscribe(fn){notify=fn;fn([...peers.values()]);return ()=>{notify=()=>{}}}
function receive(rows){
 const ids=new Set()
 let changed=false
 for(const row of rows){
  const [id,x,z,yaw,sat,avatar,move,...rest]=row,colors=rest.slice(0,5),name=window.nuPeople?.[id]||"ผู้เล่น"
  ids.add(id)
  const key=id+':'+avatar+':'+colors.join(',')
  let p=peers.get(id)
  if(!p||p.key!==key){
   // Pack hat and hair into the existing appearance field to preserve timestamps.
   const Hat=Math.floor(colors[0]/3);colors[0]%=3
   p={id,key,avatar,outfit:{Hat:0,...Object.fromEntries(slots.map((k,i)=>[k,colors[i]]))},x,z,yaw}
   peers.set(id,p);changed=true
  }
  const now=performance.now()
  p.seen=now
  const stamp=rest[5]??now
  if(p.tab!==rest[6]){p.tab=rest[6];p.seq=0;p.live=-Infinity;p.fast=false}
  if(stamp===p.serverStamp)continue
  p.serverStamp=stamp
  if(!sat&&!p.sat&&now-p.live<420)continue
  applyMotion(p,x,z,yaw,sat,move,stamp,false)
 }
 for(const id of peers.keys())if(!ids.has(id)&&performance.now()-peers.get(id).seen>1200){peers.delete(id);removeTag(id);changed=true}
 if(changed)notify([...peers.values()])
}
const stream=movement(tab,peers,applyMotion)
function applyMotion(p,x,z,yaw,sat,move,stamp,fast){
 const now=performance.now(),dx=x-p.tx,dz=z-p.tz,distance=Math.hypot(dx,dz)
 const elapsed=(stamp-p.stamp)/1000
 const jump=p.sat!==sat||distance>6||now-p.at>1200
 if(jump){p.x=x;p.z=z;p.yaw=yaw}
 const moving=move&&!jump&&p.fast===fast&&elapsed>0&&elapsed<1&&distance>0
 const scale=moving?Math.min(1/elapsed,(move===2?5.3:2.94)/distance):0
 const mix=moving&&p.move===move&&dx*p.vx+dz*p.vz>0?.35:0
 const vx=scale?dx*scale*(1-mix)+p.vx*mix:0
 const vz=scale?dz*scale*(1-mix)+p.vz*mix:0
 Object.assign(p,{tx:x,tz:z,angle:yaw,sat,move,stamp,at:now,vx,vz,fast})
}
export function follow(p,root,model,mixer,clips,action,dt,V,Q){
 const age=(performance.now()-p.at)/1000
 const ahead=Math.min(p.fast?.14:.32,age+(p.fast?.022:.045))
 const blend=1-Math.exp(-14*dt)
 p.x+=(p.tx+p.vx*ahead-p.x)*blend
 p.z+=(p.tz+p.vz*ahead-p.z)*blend
 p.yaw+=Math.atan2(Math.sin(p.angle-p.yaw),Math.cos(p.angle-p.yaw))*blend
 const y=hall?level(p.x,p.z):0
 root.position.set(p.x,y,p.z);root.rotation.y=p.yaw
 const name=p.sat||age>.55?'Idle':['Idle','Walk','Run'][p.move]
 const clip=name==='Idle'?resting(clips.find(c=>c.name==='Idle'),V,Q):clips.find(c=>c.name===name)||clips.find(c=>c.name==='Idle')
 if(clip&&action.current?.getClip()!==clip){
  action.current?.fadeOut(.12);action.current=mixer.clipAction(clip).reset().fadeIn(.12).play()
 }
 mixer.update(dt)
 seatPose(root,model,p.sat?{seat:[p.x,p.z,p.angle-Math.PI]}:null,V,Q,y)
}
const send=(action,pose)=>fetch('/api/'+action,{method:'POST',headers:{'X-NU':'1','Content-Type':'application/json'},body:JSON.stringify({tab,zone,pose,stream:stream.needed}),keepalive:action==='leave',signal:AbortSignal.timeout(5000)})
let timer,busy=false
addEventListener('visibilitychange',()=>{
 if(started&&!document.hidden&&!busy){clearTimeout(timer);sync()}
})
async function sync(){
 if(leaving||document.hidden)return
 busy=true
 const {pose,seat,id,b}=latest
 const start=performance.now()
 let delay=120
 try{
  const r=await send('motion',pose)
  if(!r.ok)throw Error()
  const data=await r.json()
  if(data.full){delay=3000;receive([]);hallPresence([],'ห้องเต็ม · รอเข้า');return}
  if(data.stream)stream.open(data.stream)
  lastOk=Date.now()
  if(data.seatTaken&&indoor&&seat&&seat===isSeated(id))releaseSeat(id)
  if(hall)hallPresence(data.all,'ออนไลน์ '+(1+data.all.length)+' / 100',data.seatTaken?seat:null)
  if(first&&!seat&&!pose[5]){
   const clear=(x,z)=>data.all.every(([,a,c])=>Math.hypot(x-a,z-c)>1.25)
   for(let i=1;i<=100&&!clear(b.x,b.z);i++){
    const x=pose[0]+(i%2?1:-1)*Math.ceil((i%10)/2)*1.45,z=pose[1]+Math.floor(i/10)*1.5
    if((hall?hallWalk(x,z):indoor?walk(x,z):Math.abs(x)<4&&z<6)&&clear(x,z)){b.x=x;b.z=z}
   }
  }
  first=false;receive(data.all)
  if(!data.all.length&&!pose[5])delay=850
 }catch{
  delay=1600
  if(Date.now()-lastOk>6000){receive([]);if(hall)hallPresence([],'ออฟไลน์')}
 }finally{busy=false;timer=setTimeout(sync,Math.max(10,delay-(performance.now()-start)))}
}
export function broadcast(b,root,id,move,outfit,V){
 if(!zone)return
 const d=new V(0,0,1).applyQuaternion(root.quaternion)
 const seat=hall?currentSeat():indoor?isSeated(id):null
 footsteps(b.x,b.z,move,!!seat,indoor)
 const pose=[b.x,b.z,Math.atan2(d.x,d.z),+!!seat,id,seat?0:move,...slots.map(k=>k==="Hair"?outfit.Hair||0:outfit[k]||0)].map(v=>Math.round(v*100)/100)
 latest={pose,seat,id,b}
 if(!document.hidden)stream.send(pose)
 if(!started){started=true;sync()}
}
addEventListener('pagehide',()=>{leaving=true;if(started)send('leave').catch(()=>{})})
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})

let layer,labels=new Map(),tagPoint
export function tag(key,name,root,camera,V){
 if(!root||!camera)return
 if(!layer){layer=document.createElement('div');layer.className='player-tags';document.body.append(layer)}
 let label=labels.get(key)
 if(!label){label=document.createElement(key==='self'?'span':'button');if(key!=='self')label.onclick=()=>{const p=peers.get(key);if(p)window.nuPlayerMenu?.(key,window.nuPeople?.[key]||p.name)};layer.append(label);labels.set(key,label)}
 name=key==="self"?name:(window.nuPeople?.[key]||name)
 if(label.textContent!==name)label.textContent=name
 const p=(tagPoint??=new V()).set(root.position.x,root.position.y+2.95,root.position.z).project(camera)
 const display=p.z>1||Math.abs(p.x)>1||Math.abs(p.y)>1?'none':''
 if(label.style.display!==display)label.style.display=display
 const x=Math.round((p.x+1)*innerWidth/2),y=Math.round((1-p.y)*innerHeight/2)
 if(label._x!==x||label._y!==y){label.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-100%)';label._x=x;label._y=y}
}
export function removeTag(key){labels.get(key)?.remove();labels.delete(key)}
