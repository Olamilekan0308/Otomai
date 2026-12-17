// OTOM AI Worker — secrets via env only: GEMINI_API_KEY, GROQ_API_KEY, TURNSTILE_SECRET (optional)
// Bindings: DB (D1). Vars: AI_KILL_SWITCH=1 disables AI. No paid fallback ever.
const json=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json',...h}});
const enc=new TextEncoder(), hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function hash(pw,salt){const k=await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},k,256))}
async function session(env,uid){const t=crypto.randomUUID()+crypto.randomUUID();
 const th=hex(await crypto.subtle.digest('SHA-256',enc.encode(t)));
 await env.DB.prepare('INSERT INTO sessions VALUES(?,?,datetime("now","+30 days"))').bind(th,uid).run();
 return `session=${t}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`}
async function user(env,req){const t=(req.headers.get('cookie')||'').match(/session=([^;]+)/)?.[1];if(!t)return null;
 const th=hex(await crypto.subtle.digest('SHA-256',enc.encode(t)));
 return env.DB.prepare('SELECT u.id,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime("now")').bind(th).first()}
async function turnstile(env,token,ip){if(!env.TURNSTILE_SECRET)return true; // env-gated stub until configured
 const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token||''})});
 const d=await r.json();if(!d.success)throw new Error('failed');return true}
async function gemini(env,msg){if(!env.GEMINI_API_KEY)throw new Error('gemini_unconfigured');
 const model=env.GEMINI_MODEL||'gemini-4-hydrogen'; // verify free-tier eligibility before deploy
 const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:'You are OTOM AI, a helpful assistant by OTOM. Answer clearly and warmly. User: '+msg}]}],generationConfig:{maxOutputTokens:800}})});
 if(!r.ok)throw new Error('gemini_'+r.status);const d=await r.json();
 return d.candidates?.[0]?.content?.parts?.map(p=>p.text).join('')||''}
async function groq(env,msg){if(!env.GROQ_API_KEY)throw new Error('groq_unconfigured');
 const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+env.GROQ_API_KEY},body:JSON.stringify({model:env.GROQ_MODEL||'llama-3.1-8b-instant',messages:[{role:'user',content:msg}],max_tokens:800})});
 if(!r.ok)throw new Error('groq_'+r.status);return (await r.json()).choices?.[0]?.message?.content||''}
async function workersai(env,msg){if(!env.AI)throw new Error('workersai_unconfigured');const d=await env.AI.run(env.WORKERS_AI_MODEL||'@cf/meta/llama-3.1-8b-instruct',{messages:[{role:'system',content:'You are OTOM AI by OTOM.'},{role:'user',content:msg}],max_tokens:800});return d.response||''}
async function openaiCompat(url,key,model,msg,label){if(!key)throw new Error(label+'_unconfigured');const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key},body:JSON.stringify({model,messages:[{role:'system',content:'You are OTOM AI by OTOM.'},{role:'user',content:msg}],max_tokens:800})});if(!r.ok)throw new Error(label+'_'+r.status);const d=await r.json();return d.choices?.[0]?.message?.content||''}
const openrouter=(env,msg)=>openaiCompat('https://openrouter.ai/api/v1/chat/completions',env.OPENROUTER_API_KEY,env.OPENROUTER_MODEL||'meta-llama/llama-3.3-70b-instruct:free',msg,'openrouter');
const cerebras=(env,msg)=>openaiCompat('https://api.cerebras.ai/v1/chat/completions',env.CEREBRAS_API_KEY,env.CEREBRAS_MODEL||'llama-3.3-70b',msg,'cerebras');
const mistral=(env,msg)=>openaiCompat('https://api.mistral.ai/v1/chat/completions',env.MISTRAL_API_KEY,env.MISTRAL_MODEL||'mistral-small-latest',msg,'mistral');
export default{async fetch(req,env){const url=new URL(req.url); if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
 try{
  if(url.pathname==='/api/health')return json({ok:true,ai:env.AI_KILL_SWITCH!=='1'});
  if(req.method!=='POST')return json({error:'Not found'},404);
  const b=await req.json().catch(()=>({}));
  if(url.pathname.startsWith('/api/auth/')){
   try{await turnstile(env,b.turnstile)}catch(e){return json({error:'Verification failed'},403)}
   const email=String(b.email||'').toLowerCase().trim(),pw=String(b.password||'');
   if(!email.includes('@')||pw.length<8)return json({error:'Valid email and 8+ character password required'},400);
   if(url.pathname.endsWith('register')){let id,salt=crypto.randomUUID();
    try{const r=await env.DB.prepare('INSERT INTO users(email,password_hash) VALUES(?,?)').bind(email,salt+':'+await hash(pw,salt)).run();id=r.meta.last_row_id}
    catch(e){return json({error:'Register failed: '+e.message},409)}
    await env.DB.prepare('INSERT INTO profiles(user_id,name) VALUES(?,?)').bind(id,String(b.name||'').slice(0,80)).run();
    return json({user:{id,email,name:b.name||''}},200,{'set-cookie':await session(env,id)})}
   if(url.pathname.endsWith('login')){const u=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
    if(!u)return json({error:'Invalid login'},401);const[salt,h]=u.password_hash.split(':');
    if(await hash(pw,salt)!==h)return json({error:'Invalid login'},401);
    return json({user:{id:u.id,email}},200,{'set-cookie':await session(env,u.id)})}
   if(url.pathname.endsWith('logout'))return json({ok:true},200,{'set-cookie':'session=; HttpOnly; Secure; Path=/; Max-Age=0'});
  }
  const u=await user(env,req); if(!u)return json({error:'Please log in first'},401);
  if(url.pathname==='/api/history'){const cs=await env.DB.prepare('SELECT id,title FROM conversations WHERE user_id=? ORDER BY id DESC LIMIT 50').bind(u.id).all();const out=[];for(const c of cs.results){const ms=await env.DB.prepare('SELECT role,content FROM messages WHERE conversation_id=? ORDER BY id').bind(c.id).all();out.push({id:c.id,title:c.title,msgs:ms.results.map(m=>({role:m.role,text:m.content}))})}const day=new Date().toISOString().slice(0,10);const du=await env.DB.prepare('SELECT COALESCE(SUM(count),0)n FROM usage WHERE user_id=? AND day=?').bind(u.id,day).first();return json({convs:out,used:du.n,limit:30})}
  if(url.pathname==='/api/conversations/delete'){await env.DB.prepare('DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE id=? AND user_id=?)').bind(Number(b.id),u.id).run();await env.DB.prepare('DELETE FROM conversations WHERE id=? AND user_id=?').bind(Number(b.id),u.id).run();return json({ok:true})}
  if(url.pathname==='/api/conversations/rename'){await env.DB.prepare('UPDATE conversations SET title=? WHERE id=? AND user_id=?').bind(String(b.title||'').slice(0,80),Number(b.id),u.id).run();return json({ok:true})}
  if(url.pathname==='/api/chat'){
   if(env.AI_KILL_SWITCH==='1')return json({error:'AI temporarily disabled by admin'},503);
   const kill=await env.DB.prepare("SELECT value FROM settings WHERE key='ai_kill_switch'").first();
   if(kill?.value==='1')return json({error:'AI temporarily disabled by admin'},503);
   const msg=String(b.message||'').slice(0,4000); if(!msg)return json({error:'Message required'},400);
   const day=new Date().toISOString().slice(0,10),min=new Date().toISOString().slice(0,16);
   const du=await env.DB.prepare('SELECT COALESCE(SUM(count),0)n FROM usage WHERE user_id=? AND day=?').bind(u.id,day).first();
   const mu=await env.DB.prepare('SELECT COALESCE(SUM(count),0)n FROM usage WHERE user_id=? AND minute=?').bind(u.id,min).first();
   const gu=await env.DB.prepare('SELECT COALESCE(SUM(count),0)n FROM usage WHERE day=?').bind(day).first();
   if(du.n>=30)return json({error:'Daily free beta limit reached (30/day)'},429);
   if(mu.n>=3)return json({error:'Too fast — max 3 requests/minute'},429);
   if(gu.n>=100)return json({error:'Beta daily capacity reached, try tomorrow'},429);
   let reply,provider='gemini';const chain=[['gemini',gemini],['groq',groq],['workers-ai',workersai],['openrouter',openrouter],['cerebras',cerebras],['mistral',mistral]];let errs=[];
   for(const [name,fn] of chain){try{reply=await fn(env,msg);provider=name;break}catch(e){errs.push(name+':'+e.message);if(name==='gemini'){await new Promise(r=>setTimeout(r,1200));try{reply=await gemini(env,msg);provider='gemini';break}catch(e2){errs.push('gemini-retry:'+e2.message)}}}}
   if(!reply)return json({error:'AI unavailable: '+errs.join(' / ')},503)
   await env.DB.prepare('INSERT INTO usage(user_id,day,minute,count) VALUES(?,?,?,1) ON CONFLICT(user_id,day,minute) DO UPDATE SET count=count+1').bind(u.id,day,min).run();
   let cid=b.conversationId?Number(b.conversationId):null; if(cid){const c=await env.DB.prepare('SELECT id FROM conversations WHERE id=? AND user_id=?').bind(cid,u.id).first(); if(!c)cid=null} if(!cid){const r=await env.DB.prepare('INSERT INTO conversations(user_id,title) VALUES(?,?)').bind(u.id,msg.slice(0,42)).run();cid=r.meta.last_row_id}
   await env.DB.prepare('INSERT INTO messages(conversation_id,role,content) VALUES(?,?,?)').bind(cid,'user',msg).run();
   await env.DB.prepare('INSERT INTO messages(conversation_id,role,content) VALUES(?,?,?)').bind(cid,'ai',reply).run();
   return json({reply,provider,used:du.n+1,limit:30,conversationId:cid});
  }
  return json({error:'Not found'},404);
 }catch(e){return json({error:'Server error'},500)}}};
