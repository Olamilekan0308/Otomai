const $=s=>document.querySelector(s);
let state=JSON.parse(localStorage.getItem('otom-ai')||'{"convs":[],"used":0,"day":"","user":null}');
const today=new Date().toISOString().slice(0,10); if(state.day!==today){state.day=today;state.used=0}
let active=state.convs[0]?.id||null;
const save=()=>localStorage.setItem('otom-ai',JSON.stringify(state));
function render(){ $('#used').textContent=state.used+'/30'; $('#left').textContent=Math.max(0,30-state.used)+' requests left · resets daily';
 $('#convs').innerHTML=state.convs.map(c=>`<button class="conv" data-id="${c.id}"><span>${c.title}</span><i data-act="rename">✎</i><i data-act="del">🗑</i></button>`).join('')||'<small>No conversations yet</small>';
 document.querySelectorAll('.conv').forEach(b=>b.onclick=e=>{const c=state.convs.find(x=>x.id==b.dataset.id);
  if(e.target.dataset.act==='del'){api('/api/conversations/delete',{id:c.id}).catch(()=>{});state.convs=state.convs.filter(x=>x!==c);active=state.convs[0]?.id;save();render();show();return}
  if(e.target.dataset.act==='rename'){c.title=prompt('Rename conversation',c.title)||c.title;api('/api/conversations/rename',{id:c.id,title:c.title}).catch(()=>{});save();render();return}
  active=c.id;show();$('#side').classList.remove('open')});
 $('#authBox').innerHTML=state.user?`<p>${state.user.name||state.user.email}</p><button id="logout">Log out</button>`:'<button id="login">Log in / Register</button>';
 const l=$('#login'); if(l)l.onclick=()=>$('#auth').showModal();
 const o=$('#logout'); if(o)o.onclick=async()=>{await api('/api/auth/logout',{}).catch(()=>{});state.user=null;save();render()};}
function show(){const c=state.convs.find(x=>x.id==active); if(!c)return; $('#title').textContent=c.title;
 $('#chat').innerHTML=c.msgs.map(m=>`<div class="msg ${m.role}">${m.text.replace(/</g,'&lt;')}${m.role==='ai'?'<br><button onclick="navigator.clipboard.writeText(this.parentElement.innerText)">Copy</button>':''}</div>`).join('');
 $('#chat').scrollTop=1e9}
async function api(path,body){const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Request failed');return d}
$('#new').onclick=()=>{const c={id:Date.now(),title:'New conversation',msgs:[]};state.convs.unshift(c);active=c.id;save();render();show()};
$('#menu').onclick=()=>$('#side').classList.toggle('open');
document.querySelectorAll('.chips button').forEach(b=>b.onclick=()=>{$('#input').value=b.textContent;$('#input').focus()});
$('#send').onsubmit=async e=>{e.preventDefault();const text=$('#input').value.trim();if(!text)return;
 if(state.used>=30){alert('Daily free beta limit reached (30/day). Try again tomorrow.');return}
 if(!active)$('#new').onclick(); const c=state.convs.find(x=>x.id==active);
 if(!c.msgs.length)c.title=text.slice(0,42); c.msgs.push({role:'user',text});$('#input').value='';save();render();show();
 c.msgs.push({role:'ai',text:'● ● ● typing…'});save();render();show(); try{const d=await api('/api/chat',{message:text,conversationId:String(active)});c.msgs.pop();c.id=d.conversationId||c.id;active=c.id;c.msgs.push({role:'ai',text:''});state.used=d.used??state.used+1;save();render();show();let i=0;const full=d.reply;const iv=setInterval(()=>{i+=4;c.msgs[c.msgs.length-1].text=full.slice(0,i);show();if(i>=full.length)clearInterval(iv)},12)}
 catch(err){c.msgs.pop();c.msgs.push({role:'ai',text:'⚠️ '+err.message});state.used++}
 save();render();show()};
let mode='login';$('#toggle').onclick=()=>{mode=mode==='login'?'register':'login';$('#authTitle').textContent=mode==='login'?'Log in':'Create account'};
$('#authForm').onsubmit=async e=>{e.preventDefault();try{const d=await api('/api/auth/'+mode,{name:$('#name').value,email:$('#email').value,password:$('#pass').value,turnstile:document.querySelector('[name="cf-turnstile-response"]')?.value||''});state.user=d.user;save();render();$('#auth').close()}
 catch(err){$('#authMsg').textContent=err.message}finally{window.turnstile?.reset()}};
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
render(); if(active)show(); if(state.user)api('/api/history',{}).then(d=>{if(d.convs?.length){state.convs=d.convs;active=d.convs[0].id}state.used=d.used??state.used;save();render();show()}).catch(()=>{});

$('#newTop').onclick=()=>$('#new').onclick();$('#plus').onclick=()=>{$('#sheet').hidden=!$('#sheet').hidden};document.querySelectorAll('[data-soon]').forEach(b=>b.onclick=()=>alert('Coming soon in free beta'));let think=false;$('#think').onclick=()=>{think=!think;$('#think').textContent=think?'◐ Think harder ✓':'◐ Think harder';$('#sheet').hidden=true};$('#mic').onclick=()=>alert('Voice coming soon');const oldSend=$('#send').onsubmit;$('#send').onsubmit=e=>{if(think&&$('#input').value.trim())$('#input').value='Think carefully step by step: '+$('#input').value;oldSend(e)};
