const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const form={querySelector:()=>({}),addEventListener(){}}
const panel={setAttribute(){},querySelector:()=>form}
const body={append(node){node.parentNode=this}}
const board={...body,open:false}
let current,hide
const observers=new Set()
class Observer{
 constructor(fn){this.fn=fn}
 observe(target){this.target=target;observers.add(this)}
 disconnect(){observers.delete(this)}
}
function notify(target){
 for(const obs of [...observers])if(obs.target===target)obs.fn()
}
const document={
 body,addEventListener(){},createElement:()=>({firstChild:{},append(){},...panel}),
 querySelector:sel=>sel==='#boardView[open]'&&!current?.open?null:current,
 getElementById:()=>current
}
let chat
const append=body.append
body.append=function(node){chat=node;append.call(this,node)}
const window={addEventListener(type,fn){if(type==='pagehide')hide=fn}}
const source=fs.readFileSync(__dirname+'/assets/room-chat.js','utf8')
const roomChat=vm.runInNewContext(source.replace('export function roomChat','function roomChat')+'\nroomChat',{document,window,clearTimeout,MutationObserver:Observer})
roomChat({host:false,api:()=>new Promise(()=>{})})
assert.equal(chat.parentNode,body)
current=board
notify(body)
board.open=true
notify(board)
assert.ok(chat.parentNode===board,'chat must move into the board while the feed stalls')
board.open=false
notify(board)
assert.ok(chat.parentNode===body,'chat must return immediately after closing')
hide()
assert.equal(observers.size,0)
console.log('PASS stalled feed, late whiteboard mount, open, close and observer cleanup')
