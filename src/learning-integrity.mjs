// Pure learning integrity helpers; no production bindings or data.
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const validKey = (k, limit) => /^[1-9]\d*$/.test(k) && integer(Number(k), 1, limit);
export function validateProgress(value, kanjiCount = 613, verbCount = 102) {
  if (!record(value) || !record(value.box) || !Array.isArray(value.hard)) return false;
  if (Object.keys(value).length !== 5 || !['box','streak','day','best','hard'].every(k => Object.hasOwn(value,k))) return false;
  if (!integer(value.streak,0,100000) || !integer(value.day,0,100000) || !integer(value.best,0,100)) return false;
  const box = Object.entries(value.box);
  if (box.length > kanjiCount || !box.every(([k,v]) => validKey(k,kanjiCount) && Array.isArray(v) && v.length===2 && integer(v[0],0,5) && integer(v[1],0,100000))) return false;
  if (value.hard.length > kanjiCount+verbCount || new Set(value.hard).size!==value.hard.length) return false;
  return value.hard.every(k => typeof k==='string' && (/^kanji:/.test(k) ? validKey(k.slice(6),kanjiCount) : /^verb:/.test(k) && validKey(k.slice(5),verbCount)));
}
export function mergeStoredProgress(raw, next) {
  const prior = JSON.parse(raw);
  if (!record(prior)) throw new Error('Invalid stored progress; refusing replacement');
  // Unknown legacy properties survive; only the known, validated fields are replaced.
  return JSON.stringify({...prior,...next});
}
export async function revision(raw) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
  return '"'+Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')+'"';
}
export const isExpired = (until, now) => Number.isFinite(until) && until<=now;
export function activeRanking(rows, settings, now) {
  const byEmail = new Map(settings.map(x=>[x.email,x]));
  return rows.filter(x=>!isExpired(byEmail.get(x.email)?.until,now)).map(x=>({name:byEmail.get(x.email)?.username?'@'+byEmail.get(x.email).username:x.name,best:x.best,...(Number.isSafeInteger(x.points)?{points:x.points}:{})}));
}
export function adminPage(rows, limit=60) {
  const page=rows.slice(0,limit);
  return {page,nextCursor:rows.length>limit?page.at(-1).email:null};
}
function shuffle(values, random) {
  const a=[...values];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
export function buildQuiz(ids, mode, data, random=Math.random) {
  if (!['meaning','kanji'].includes(mode) || !Array.isArray(ids) || ids.length===0 || ids.length>data.length || new Set(ids).size!==ids.length) return null;
  const byId=new Map(data.map(k=>[k.id,k]));
  if (!ids.every(id=>Number.isSafeInteger(id)&&byId.has(id))) return null;
  const field=mode==='meaning'?'meaning':'kanji', prompt=mode==='meaning'?'kanji':'meaning';
  return shuffle(ids,random).map(id=>{
    const card=byId.get(id), labels=new Set([card[field]]), wrong=[];
    for(const candidate of shuffle(data,random)){
      if(candidate.id===id || candidate[prompt]===card[prompt] || labels.has(candidate[field]))continue;
      labels.add(candidate[field]);wrong.push(candidate[field]);if(wrong.length===3)break;
    }
    const options=shuffle([card[field],...wrong],random);
    return {id,options,correct:options.indexOf(card[field])};
  });
}
export function publicQuestions(questions) { return questions.map(({id,options})=>({id,options})); }
export function gradeAnswers(correct, counts, answers) {
  if(!Array.isArray(correct)||!Array.isArray(counts)||!Array.isArray(answers)||!correct.length||correct.length!==counts.length||answers.length!==correct.length)return null;
  if(!correct.every((v,i)=>integer(counts[i],1,4)&&integer(v,0,counts[i]-1)&&integer(answers[i],0,counts[i]-1)))return null;
  return answers.reduce((sum,a,i)=>sum+Number(a===correct[i]),0);
}
export function gradeQuiz(questions, answers) {
  return gradeAnswers(questions.map(q=>q.correct),questions.map(q=>q.options.length),answers);
}
export function liveAttempts(attempts, now) {
  return Array.isArray(attempts)?attempts.filter(a=>a&&Number.isFinite(a.expiresAt)&&a.expiresAt>now):[];
}
export function findAttempt(attempts, sid, id) {
  return attempts.find(a=>a.sid===sid&&a.id===id);
}
