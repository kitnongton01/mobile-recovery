const {test}=require('node:test')
const assert=require('node:assert/strict')
const source=require('fs').readFileSync('assets/campus.js','utf8')
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)))
function harness(tutor=false){
 const pop={dataset:{},open:false,showModal(){this.open=true},close(){this.open=false},contains(){return true}}
 const badge={},ui={},user={uid:'me',tutor}
 const el=s=>({'#nu-invite':pop,'#unread':badge,'#query':{}})[s]
 const code=`
 let state={rooms:[],messages:[]},current,panel='',invite,html='',next
 const window={},social=()=>false,esc=s=>s,btn=a=>a,list=()=>{},modal=(_,v)=>html=v
 ${slice('let roomsById', 'async function game()')}
 ${slice('function rooms()', 'async function enter')}
 ${slice('ui.onclick=','if(!user&&fixtures')}
 return {update,rooms:()=>{rooms();return html},click:act=>ui.onclick({target:{closest:()=>({dataset:{act}})}})}
 `
 const replies=[]
 let snapshot
 const app=new Function('user','ui','el','api','fixtures','toast',code)(user,ui,el,async(a,data)=>{
  if(a==='reply')return replies.push(data.id)
  return snapshot
 },false,msg=>{throw Error(msg)})
 return {...app,pop,badge,replies,async poll(ids,delay){
  snapshot={people:[],rooms:ids.map(id=>({id})),messages:['A','B'].map(id=>({id,room:id,sender:'Tutor'+id,text:id,status:'pending',to:'me'}))}
  if(delay){const captured=snapshot;snapshot=delay.then(()=>captured)}
  await app.update()
 }}
}
test('only Tutors see room creation',()=>{
 assert.ok(!harness().rooms().includes('new'))
 assert.ok(harness(true).rooms().includes('new'))
})
test('invitation and unread count follow live rooms',async()=>{
 const app=harness()
 await app.poll(['A','B'])
 assert.match(app.pop.innerHTML,/TutorA/)
 assert.equal(app.badge.textContent,2)
 await app.poll(['B'])
 assert.equal(app.badge.textContent,1)
 assert.match(app.pop.innerHTML,/TutorB/)
 await Promise.all([app.click('declined'),app.click('declined')])
 assert.deepEqual(app.replies,['B'])
 await app.poll([])
 assert.equal(app.pop.open,false)
})

test('slow older poll cannot restore an expired invitation',async()=>{
 const app=harness()
 let release
 const older=app.poll(['A'],new Promise(resolve=>{release=resolve}))
 await app.poll(['B'])
 release()
 await older
 assert.match(app.pop.innerHTML,/TutorB/)
})
