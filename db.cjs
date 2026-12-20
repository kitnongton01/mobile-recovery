const {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,CAMPUS_KEY}=process.env
module.exports=async function db(actor,action,args={}){
 const res=await fetch(SUPABASE_URL+'/rest/v1/rpc/'+(['lessonSummary','demoWallet','deposit','withdraw'].includes(action)?'nu_demo_wallet':['files','upload','download'].includes(action)?'nu_room_documents':['payCreate','payJoin','payClose','payments','payConfirm'].includes(action)?'nu_demo_payment':['role','setRole'].includes(action)?'nu_account_role':['register','credentials','account','profile'].includes(action)?'nu_login_api':action==='friends'?'nu_friends':action==='feed'?'nu_room_feed':['motion','leave'].includes(action)?'nu_motion':'nu_campus_api'),{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'x-campus-key':CAMPUS_KEY,'Content-Type':'application/json'},body:JSON.stringify({actor,action,args}),signal:AbortSignal.timeout(9000)})
 if(!res.ok){const {code}=await res.json();throw Error(code||String(res.status))}
 return res.json()
}
