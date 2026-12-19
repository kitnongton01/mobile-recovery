const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const code=fs.readFileSync('assets/voice-worklet.js','utf8')
function create(name,sampleRate){
 const registry={}
 vm.runInNewContext(code,{sampleRate,AudioWorkletProcessor:class{port={}},registerProcessor:(key,node)=>registry[key]=node})
 return new registry[name]()
}
for(const rate of [44100,48000]){
 const sender=create('nu-voice',rate),receiver=create('nu-speaker',48000)
 const packets=[]
 sender.port.postMessage=data=>packets.push(data.slice())
 for(let i=0;i<rate*6;i+=128)sender.process([[Float32Array.from({length:128},(_,j)=>.6*Math.sin(2*Math.PI*997*(i+j)/rate))]])
 assert.equal(packets.length,100)
 let n=0,peak=0,delta=0,last=0,zeros=0
 for(let i=0;i<48000*6;i+=128){
  while(n<packets.length&&i>=48000*(n*.06+[.01,.09,.03,.055][n%4]))receiver.port.onmessage({data:packets[n++]})
  const out=new Float32Array(128)
  receiver.process([],[[out]])
  for(const x of out){
   if(i>48000*.4&&x===0&&last===0)zeros++
   peak=Math.max(peak,Math.abs(x));delta=Math.max(delta,Math.abs(x-last));last=x
  }
 }
 assert(peak>.49&&peak<.52&&delta<.08&&zeros===0)
 console.log({rate,peak,delta,zeros})
}
