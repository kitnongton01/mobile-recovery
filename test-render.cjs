// Run the actual hot paths in isolation, without WebGL or a live room.
const fs=require('node:fs'),assert=require('node:assert/strict')
class Vector {
 constructor(...args){this.set(...args)}
 set(x,y,z){Object.assign(this,{x,y,z});return this}
 project(camera){return this.set(this.x+camera.dx,this.y-2.95,this.z)}
}
const lesson=fs.readFileSync('lesson.js','utf8')
const action={style:{}},bar={querySelector:()=>action},occupied=[null,null]
const {nearest,refresh}=new Function('bar','occupied','innerWidth','innerHeight',
 lesson.slice(lesson.indexOf('function nearest('),lesson.indexOf('function setup('))+
 'let active;return {nearest:a=>{active=a;return nearest()},refresh}') (bar,occupied,800,600)
const a=[-1,0],b=[1,0],pos={x:0,z:0}
const actor={id:0,seats:[a,b],positions:[pos],blocked:false,V:Vector,camera:{dx:0}}
assert.equal(nearest(actor).seat,a)
occupied[1]={seat:a}
assert.equal(nearest(actor).seat,b)
actor.seats=[]
assert.equal(nearest(actor),undefined)
pos.z=-4
assert.equal(nearest(actor),null)
pos.z=0
actor.seats=[[2.05,0]]
nearest(actor);refresh()
assert.equal(action.hidden,false)
assert.equal(action.style.left,'704px')
actor.seats[0][0]=2.06;refresh()
assert.equal(action.hidden,true)
occupied[0]={seat:b};refresh()
assert.equal(action.hidden,false)
assert.match(action.textContent,/ลุก/)
actor.blocked=true;refresh()
assert.equal(action.hidden,true)
const source=fs.readFileSync('assets/friends.js','utf8')
const doc={body:{append(){}},createElement:()=>({style:{},append(){},remove(){}})}
const {tag,removeTag,labels}=new Function('document','window','innerWidth','innerHeight',
 source.slice(source.indexOf('let layer,')).replaceAll('export ','')+';return {tag,removeTag,labels}')(doc,{},800,600)
const root={position:{x:0,y:0,z:0}}
tag('1','A',root,{dx:0},Vector)
const label=labels.get('1')
assert.equal(label.style.display,'')
assert.match(label.style.transform,/400px,300px/)
tag('1','B',root,{dx:2},Vector)
assert.equal(label.style.display,'none')
assert.equal(label.textContent,'B')
tag('1','B',root,{dx:0},Vector)
assert.equal(label.style.display,'')
removeTag('1')
assert.equal(labels.size,0)
console.log('PASS seat selection, prompt visibility, tag projection and removal')
