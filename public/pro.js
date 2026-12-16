(() => {
const $=id=>document.getElementById(id), L=$('view-latihan');
const h=(tag,text,props)=>Object.assign(document.createElement(tag),{textContent:text},props);
const btn=(text,fn)=>h('button',text,{className:'ns-b',onclick:fn});
const show=(...n)=>L.replaceChildren(...n);
const big=t=>h('div',t,{className:'ns-big',lang:'ja'});
const today=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*6e4)/864e5);
const blank=()=>({box:{},streak:0,day:0,best:0,hard:[]});
let P=blank(),loaded=false,saved='',version='',cacheKey='',timer,saving=null,sending='',loading=false,blocked=false,base=null;
let retryTimer,activity='home';
const say=text=>{if(!window.speechSynthesis)return showToast('Perangkat ini belum mendukung suara.');const u=new SpeechSynthesisUtterance(text);u.lang='ja-JP';u.rate=.85;speechSynthesis.cancel();speechSynthesis.speak(u);};
const validHard=k=>typeof k==='string'&&(/^(kanji|verb):[1-9]\d*$/.test(k))&&(k.startsWith('kanji:')?Number(k.slice(6))<=kanjiData.length:Number(k.slice(5))<=window.verbData.length);
function normalize(d){
  if(!d||typeof d!=='object'||Array.isArray(d))throw Error('Format progres server belum dapat dibaca.');
  const out={...blank(),...Object.fromEntries(['box','streak','day','best','hard'].filter(k=>Object.hasOwn(d,k)).map(k=>[k,d[k]]))};
  const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
  if(!out.box||typeof out.box!=='object'||Array.isArray(out.box)||!Object.entries(out.box).every(([k,v])=>/^[1-9]\d*$/.test(k)&&int(Number(k),1,kanjiData.length)&&Array.isArray(v)&&v.length===2&&int(v[0],0,5)&&int(v[1],0,100000))||!int(out.streak,0,100000)||!int(out.day,0,100000)||!int(out.best,0,100)||!Array.isArray(out.hard)||!out.hard.every(validHard)||new Set(out.hard).size!==out.hard.length)throw Error('Progres lama membutuhkan pemeriksaan. Data server tidak akan ditimpa.');
  return out;
}
const snapshot=()=>JSON.stringify({box:P.box,streak:P.streak,day:P.day,best:P.best,hard:[...hardCardKeys]});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Keep all unsaved drafts in an account-specific cache. The legacy shared key is never read, written or deleted.
function persist(){if(!cacheKey||!base)return;try{const value=snapshot();if(value===saved){if(!blocked)localStorage.removeItem(cacheKey);}else localStorage.setItem(cacheKey,JSON.stringify({version,base,pending:JSON.parse(value)}));}catch(_){} }
function applyState(d){P={box:JSON.parse(JSON.stringify(d.box)),streak:d.streak,day:d.day,best:d.best};hardCardKeys.clear();d.hard.forEach(k=>hardCardKeys.add(k));updateHardCardCount();syncHardCardButtons();if(document.getElementById('view-review')?.classList.contains('active'))renderReviewCard();if(activity==='home')home();}
// A three-way merge permits independent changes, never silently replaces conflicting card history.
function merge(base,local,remote){
  const next={...remote,box:{...remote.box}}, conflicts=[];
  for(const k of new Set([...Object.keys(base.box),...Object.keys(local.box)])){
    if(same(base.box[k],local.box[k]))continue;
    if(!same(base.box[k],remote.box[k])&&!same(local.box[k],remote.box[k])){conflicts.push(k);continue;}
    if(Object.hasOwn(local.box,k))next.box[k]=local.box[k];else delete next.box[k];
  }
  if(local.day>remote.day){next.day=local.day;next.streak=local.streak;}else if(local.day===remote.day){next.streak=Math.max(local.streak,remote.streak);}
  next.best=Math.max(local.best,remote.best);
  if(same(base.hard,remote.hard)){next.hard=[...local.hard];}
  else {const prior=new Set(base.hard),draft=new Set(local.hard),merged=new Set(remote.hard);for(const k of prior)if(!draft.has(k))merged.delete(k);for(const k of draft)if(!prior.has(k))merged.add(k);next.hard=[...merged];}
  return {next,conflicts};
}
const status=h('div','',{className:'ns-b',hidden:true});status.setAttribute('role','status');status.style.cssText='position:fixed;z-index:90;left:50%;transform:translateX(-50%);bottom:calc(83px + env(safe-area-inset-bottom,0px));width:min(94vw,510px);padding:12px;background:var(--surface,#172542);color:var(--text,#fff);border:1px solid var(--border,#aaa);border-radius:10px;font-size:.8rem;box-shadow:0 8px 30px #0006;';document.body.append(status);
function notice(message,action,label='Coba lagi'){status.replaceChildren(h('p',message));if(action)status.append(btn(label,action));status.hidden=false;}
function clearNotice(){status.hidden=true;status.replaceChildren();}
async function readProgress(){const r=await fetch('/api/progress',{cache:'no-store'});if(!r.ok)throw Error('Progres tidak dapat dimuat.');const tag=r.headers.get('ETag'),account=r.headers.get('X-NS-Account');if(!tag||!account||!/^[a-f0-9]{64}$/.test(account))throw Error('Versi progres tidak tersedia. Muat ulang halaman.');return {state:normalize(await r.json()),tag,key:'ns-progress-v2:'+account};}
async function recoverConflict(){
  const remote=await readProgress();if(remote.key!==cacheKey)throw Error('Akun berubah. Muat ulang halaman.');
  const local=normalize(JSON.parse(snapshot())),result=merge(base,local,remote.state);
  if(result.conflicts.length){blocked=true;persist();notice('Progres di tab lain juga berubah pada kartu yang sama. Draft lokal disimpan terpisah; data server tidak ditimpa.',()=>{if(!confirm('Gunakan versi server? Draft yang belum tersimpan pada browser ini akan dibuang.'))return;version=remote.tag;base=remote.state;saved=JSON.stringify(remote.state);applyState(remote.state);blocked=false;persist();clearNotice();},'Gunakan versi server');return;}
  version=remote.tag;base=remote.state;saved=JSON.stringify(remote.state);applyState(result.next);persist();
}
async function sync(){
  if(!loaded||blocked)return;
  if(saving){const prior=sending;await saving;if(!blocked&&snapshot()!==prior&&snapshot()!==saved)return sync();return;}
  const data=snapshot();if(data===saved){persist();return;}
  sending=data;persist();
  saving=(async()=>{try{
    const r=await fetch('/api/progress',{method:'POST',headers:{'Content-Type':'application/json','If-Match':version,'X-NS-Account':cacheKey.slice('ns-progress-v2:'.length)},body:data,cache:'no-store',keepalive:new TextEncoder().encode(data).length<60000});
    if(r.status===409||r.status===412){await recoverConflict();return;}
    if(!r.ok)throw Error('Progres belum tersimpan.');
    const tag=r.headers.get('ETag');if(!tag)throw Error('Versi simpan belum dikonfirmasi.');
    version=tag;saved=data;base=JSON.parse(data);persist();clearNotice();
  }catch(e){persist();notice(e.message+' Draft lokal tetap disimpan untuk akun ini.',sync);}})();
  try{await saving;}finally{saving=null;sending='';}
}
window.nsProgressReady=()=>loaded;
window.nsStudyProgress=()=>loaded?{known:Object.values(P.box).filter(b=>b[0]>=3).length,hard:hardCardKeys.size}:null;
window.nsProgressChanged=()=>{persist();clearTimeout(retryTimer);retryTimer=setTimeout(sync,700);};
async function load(){
  if(loading||loaded)return;loading=true;
  try{
    const remote=await readProgress();cacheKey=remote.key;version=remote.tag;base=remote.state;saved=JSON.stringify(remote.state);
    let next=remote.state,draft=null;
    try{const raw=localStorage.getItem(cacheKey);if(raw)draft=JSON.parse(raw);}catch(_){}
    if(draft&&draft.base&&draft.pending){
      let prior,pending;
      try{prior=normalize(draft.base);pending=normalize(draft.pending);}catch(_){
        blocked=true;notice('Draft lokal rusak. Progres server tetap aman.',()=>{if(!confirm('Gunakan data server dan buang draft lokal yang rusak?'))return;try{localStorage.removeItem(cacheKey);}catch(_){}blocked=false;clearNotice();},'Gunakan data server');
      }
      if(prior&&pending){const result=merge(prior,pending,next);
      if(result.conflicts.length){
        next=pending;base=prior;version=draft.version;blocked=true;
        notice('Draft lokal dan progres server berbeda pada kartu yang sama. Data server tetap aman.',()=>{if(!confirm('Gunakan versi server dan buang draft lokal yang belum tersimpan?'))return;version=remote.tag;base=remote.state;saved=JSON.stringify(remote.state);applyState(remote.state);blocked=false;persist();clearNotice();},'Gunakan versi server');
      }else next=result.next;}
    }
    applyState(next);loaded=true;window.dispatchEvent(new Event('ns-progress-ready'));if(activity==='home')home();if($('view-quiz')?.classList.contains('active')&&!qzAttempt)renderQuizQuestion();persist();if(!blocked){clearNotice();sync();}
  }catch(e){notice(e.message+' Data server tidak diubah.',load);if(activity==='home')home();}
  finally{loading=false;}
}
const touch=()=>{const t=today();if(P.day!==t){P.streak=P.day===t-1?P.streak+1:1;P.day=t;}window.nsProgressChanged();};
function home(){activity='home';clearInterval(timer);if(!loaded){show(h('h2','Latihan'),h('p','Memuat progres akun…'),btn('Coba muat lagi',load));return;}const known=Object.values(P.box).filter(b=>b[0]>=3).length;show(h('h2','Latihan'),h('p',`🔥 ${P.day>=today()-1?P.streak:0} hari beruntun. Dikuasai ${known} dari ${kanjiData.length}.`),h('progress','',{max:kanjiData.length,value:known}),btn('🧠 Ulangan pintar (20 kartu)',review),btn('📝 Latihan ujian (30 soal, 20 menit)',exam),h('p',`Nilai ujian terbaik: ${P.best}`));}
function review(){if(!loaded||blocked)return;activity='review';const t=today();const deck=shuffle(kanjiData.filter(k=>P.box[k.id]?.[1]<=t)).concat(kanjiData.filter(k=>!P.box[k.id])).slice(0,20);let i=0;
  const grade=ok=>{const k=deck[i++],level=ok?Math.min(5,(P.box[k.id]?.[0]||0)+1):0;P.box[k.id]=[level,t+[0,1,3,7,14,30][level]];touch();next();};
  const next=()=>{const k=deck[i];if(!k){showToast('Ulangan hari ini selesai!');sync();return home();}const answer=h('div','',{hidden:true});answer.append(h('p',`${k.hiragana} (${k.romaji})`),h('p',k.meaning),btn('✅ Ingat',()=>grade(true)),btn('🔁 Lupa',()=>grade(false)));const open=btn('Lihat jawaban',()=>{answer.hidden=false;open.hidden=true;});show(h('p',`${i+1} / ${deck.length}`),big(k.kanji),btn('🔊 Dengar',()=>say(k.hiragana)),open,answer,btn('Berhenti',home));};next();}
function exam(){if(!loaded||blocked)return;activity='exam';clearInterval(timer);const deck=shuffle([...kanjiData]).slice(0,30),wrong=[],end=Date.now()+12e5,clock=h('p','');let i=0,score=0,finished=false;
  const done=()=>{if(finished)return;finished=true;clearInterval(timer);touch();const value=Math.round(score/deck.length*100);P.best=Math.max(P.best,value);show(h('h2',`Nilai: ${value}`),h('p',`Benar ${score} dari ${deck.length}. Jawaban salah masuk Kartu Sulit.`),...wrong.map(k=>h('p',`${k.kanji} (${k.hiragana}): ${k.meaning}`)),btn('Kembali',home));sync();};
  const next=()=>{const k=deck[i];if(!k)return done();const [ask,f]=i%2?['Bagaimana bacanya?','hiragana']:['Apa artinya?','meaning'];const options=shuffle([k,...shuffle(kanjiData.filter(x=>x[f]!==k[f])).slice(0,3)]);show(clock,h('p',`Soal ${i+1}/${deck.length}. ${ask}`),big(k.kanji),...options.map(o=>btn(o[f],()=>{if(finished)return;if(o===k)score++;else{wrong.push(k);saveHardCard('kanji',k.id,true);}i++;next();})),btn('Batal',home));};
  const tick=()=>{const s=Math.max(0,Math.round((end-Date.now())/1000));clock.textContent=`⏱ ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;if(!s)done();};next();tick();timer=setInterval(tick,1000);}
for(const [view,id] of [['view-flashcard','card-hiragana'],['view-verbs','verb-card-hiragana']])$(view).querySelector('[class*="scene"]')?.after(btn('🔊 Dengar bacaan',()=>say($(id).textContent)));
$('view-list').prepend(h('input','',{type:'search',className:'ns-b',placeholder:'Cari kanji, bacaan, atau arti',oninput:e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('#list-tbody tr').forEach(tr=>{tr.hidden=!tr.textContent.toLowerCase().includes(q);});}}));
home();load();window.nsSaveProgress=sync;setInterval(()=>{if(loaded)sync();else if(!loading)load();},5000);document.addEventListener('visibilitychange',()=>{if(document.hidden){persist();sync();}});window.addEventListener('pagehide',()=>{persist();sync();});
})();
