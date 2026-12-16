// All quiz metrics come from the authenticated endpoint; mastery comes from
// the existing account-scoped progress. No fictional or shared-browser totals.
const safe=n=>Number.isSafeInteger(n)&&n>=0;
export function model(data,progress=null){
 if(!data||!safe(data.day)||!safe(data.best)||!(data.points===null||safe(data.points))||!Array.isArray(data.days)||data.days.length>30)throw Error('Statistik belum valid.');
 const map=new Map();
 for(const r of data.days){
  if(!r||!safe(r.day)||r.day<data.day-29||r.day>data.day||map.has(r.day)||!['quizzes','answers','correct'].every(k=>safe(r[k]))||r.correct>r.answers)throw Error('Riwayat belum valid.');
  map.set(r.day,r);
 }
 const zero=day=>({day,quizzes:0,answers:0,correct:0}),today=map.get(data.day)||zero(data.day);
 const week=Array.from({length:7},(_,i)=>map.get(data.day-6+i)||zero(data.day-6+i));
 const total=[...map.values()].reduce((a,r)=>({quizzes:a.quizzes+r.quizzes,answers:a.answers+r.answers,correct:a.correct+r.correct}),zero(data.day));
 let streak=0,d=map.get(data.day)?.quizzes?data.day:data.day-1;
 while(map.get(d)?.quizzes){streak++;d--;}
 const known=safe(progress?.known)?progress.known:null,hard=safe(progress?.hard)?progress.hard:null;
 const level=data.points===null?null:1+Math.floor(data.points/250);
 return {today,week,total,streak,known,hard,points:data.points,best:data.best,level,levelProgress:data.points===null?null:data.points%250,
 missions:[{name:'Jawab 30 soal dengan benar',value:today.correct,target:30},{name:'Selesaikan 3 kuis',value:today.quizzes,target:3}],
 stamps:[{mark:'初',name:'Langkah awal',earned:total.quizzes>0},{mark:'七',name:'7 hari kuis beruntun',earned:streak>=7},{mark:'百',name:'100 kanji dikuasai',earned:known!==null&&known>=100},{mark:'千',name:'1.000 poin',earned:data.points!==null&&data.points>=1000},{mark:'万',name:'10.000 poin',earned:data.points!==null&&data.points>=10000},{mark:'極',name:'613 kanji dikuasai',earned:known===613}]};
}
export function initStudy(){
 const $=id=>document.getElementById(id),view=$('view-study');if(!view)return;
 const node=(t,v='',c='')=>{const n=document.createElement(t);n.textContent=v;if(c)n.className=c;return n;};
 const fmt=n=>n===null?'—':n.toLocaleString('id-ID');
 let loading=false,last=null;
 function render(){
  if(!last)return;
  const m=model(last,window.nsStudyProgress?.()??null);
  $('study-points').textContent=fmt(m.points);$('study-level').textContent=m.level===null?'Level menunggu aktivasi poin':'Level '+fmt(m.level);
  $('study-level-progress').value=m.levelProgress??0;
  $('study-level-note').textContent=m.level===null?'Poin kumulatif belum aktif.':fmt(m.levelProgress)+' / 250 poin menuju level berikutnya';
  $('study-streak').textContent=fmt(m.streak)+' hari';$('study-known').textContent=fmt(m.known)+' / 613';$('study-hard').textContent=fmt(m.hard);$('study-best').textContent=fmt(m.best);
  $('study-accuracy').textContent=m.total.answers?Math.round(100*m.total.correct/m.total.answers)+'%':'—';
  $('study-attempts').textContent=fmt(m.total.quizzes);
  const max=Math.max(1,...m.week.map(r=>r.correct));
  $('study-chart').replaceChildren(...m.week.map(r=>{
   const d=new Date(r.day*86400000),label=d.toLocaleDateString('id-ID',{weekday:'short',timeZone:'UTC'}),col=node('div','','study-day');
   const track=node('div','','study-track'),bar=node('div','','study-bar');bar.style.height=(r.correct/max*100)+'%';track.append(bar);
   col.append(node('strong',fmt(r.correct)),track,node('small',label));col.setAttribute('aria-label',label+' '+r.correct+' jawaban benar');return col;
  }));
  $('study-missions').replaceChildren(...m.missions.map(r=>{
   const row=node('div','','study-mission'),head=node('div','','study-mission-head'),progress=node('progress');progress.max=r.target;progress.value=Math.min(r.value,r.target);progress.setAttribute('aria-label',r.name);
   head.append(node('b',r.name),node('span',fmt(r.value)+' / '+r.target));row.append(head,progress,node('small',r.value>=r.target?'Misi selesai':'Lanjutkan belajar'));return row;
  }));
  $('study-stamps').replaceChildren(...m.stamps.map(r=>{const n=node('div','','study-stamp'+(r.earned?' earned':'')),mark=node('span',r.mark);mark.lang='ja';mark.setAttribute('aria-hidden','true');n.append(mark,node('b',r.name),node('small',r.earned?'Tercapai':'Belum tercapai'));return n;}));
 }
 async function refresh(){
  if(loading)return;loading=true;$('study-refresh').disabled=true;$('study-status').textContent='Memuat statistik…';
  try{const r=await fetch('/api/study-stats',{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('Statistik belum dapat dimuat.');const d=await r.json();model(d);last=d;render();$('study-status').textContent='Riwayat kuis terverifikasi · 30 hari terakhir · WIB';}
  catch(e){$('study-status').textContent=e.message+(last?' Data terakhir tetap ditampilkan.':'');}
  finally{loading=false;$('study-refresh').disabled=false;}
 }
 $('study-refresh').addEventListener('click',refresh);
 document.querySelector('[data-tab="study"]').addEventListener('click',refresh);
 $('study-practice').addEventListener('click',()=>document.querySelector('[data-tab="quiz"]').click());
 window.nsRefreshStudy=()=>{if(view.classList.contains('active'))refresh();};
 window.addEventListener('ns-progress-ready',()=>{if(view.classList.contains('active'))render();});
}
if(typeof document!=='undefined')initStudy();
