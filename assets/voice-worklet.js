// Mono PCM at 24 kHz. Filter before resampling in the capture graph.
class VoiceInput extends AudioWorkletProcessor {
 constructor(){
  super()
  this.block=new Int16Array(1440)
  this.index=0;this.phase=0;this.previous=0
 }
 process(inputs){
  const channel=inputs[0]?.[0]
  if(channel)for(const sample of channel){
   this.phase+=24000
   while(this.phase>=sampleRate){
    this.phase-=sampleRate
    const value=sample+(this.previous-sample)*this.phase/24000
    // Leave headroom and soften unusually loud peaks.
    const level=Math.abs(value)*.85
    const gain=level<=.72?level:.72+.23*Math.tanh((level-.72)/.23)
    this.block[this.index++]=Math.round(32767*Math.sign(value)*gain)
    if(this.index===this.block.length){this.port.postMessage(this.block);this.index=0}
   }
   this.previous=sample
  }
  return true
 }
}
registerProcessor('nu-voice',VoiceInput)

// Keep a single playback clock even when network messages arrive in bursts.
class VoiceOutput extends AudioWorkletProcessor {
 constructor(){
  super()
  this.ring=new Float32Array(48000)
  this.read=this.write=this.level=this.last=0
  this.running=false
  this.port.onmessage=({data})=>{
   if(!data){this.read=this.write=0;this.running=false;return}
   const rate=data.length===1280?16000:24000
   if(this.rate!==rate){this.read=this.write=0;this.rate=rate;this.running=false}
   for(const v of data)this.ring[this.write++%this.ring.length]=v/32768
   if(this.write-this.read>rate*.85){
    this.read=this.write-rate*.24;this.running=false
   }
  }
 }
 process(inputs,outputs){
  const out=outputs[0][0],rate=this.rate||24000
  if(!this.running&&this.write-this.read>=rate*.18)this.running=true
  const backlog=(this.write-this.read)/rate
  const step=rate/sampleRate*(backlog>.4?1.015:backlog<.06?.995:1)
  const fade=1/(sampleRate*.005)
  for(let i=0;i<out.length;i++){
   if(this.read+1>=this.write)this.running=false
   if(this.running){
    const j=Math.floor(this.read),a=this.ring[j%this.ring.length],b=this.ring[(j+1)%this.ring.length]
    this.last=a+(b-a)*(this.read-j)
    this.read+=step
    this.level=Math.min(1,this.level+fade)
   }else this.level=Math.max(0,this.level-fade)
   out[i]=this.last*this.level
  }
  return true
 }
}
registerProcessor('nu-speaker',VoiceOutput)
