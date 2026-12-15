(() => {
const $ = id => document.getElementById(id), L = $('view-latihan');
const h = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);
const btn = (text, fn) => h('button', text, { className: 'ns-b', onclick: fn });
const show = (...n) => L.replaceChildren(...n);
const big = t => h('div', t, { className: 'ns-big', lang: 'ja' });
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);
let P = { box: {}, streak: 0, day: 0, best: 0 }, loaded = false, saved = '', timer, saving = null, sending = ''; 
const say = text => {
  if (!window.speechSynthesis) return showToast('Perangkat ini belum mendukung suara.');
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = .85;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
};
const snapshot=()=>JSON.stringify({ ...P, hard: [...hardCardKeys] });
async function sync() {
  if(!loaded)return;
  // Serialize writes so overlapping saves cannot overwrite a newer progress snapshot.
  if(saving){const prior=sending;await saving;if(snapshot()!==prior&&snapshot()!==saved)return sync();return;}
  const data=snapshot();
  if(data===saved)return;
  sending=data;
  saving=(async()=>{
    try{const r=await fetch('/api/progress',{method:'POST',body:data,keepalive:true});if(r.ok)saved=data;}catch(_){}
  })();
  try{await saving;}finally{saving=null;sending='';}
}
const touch = () => { const t = today(); if (P.day !== t) { P.streak = P.day === t - 1 ? P.streak + 1 : 1; P.day = t; } };
function home() {
  clearInterval(timer);
  const known = Object.values(P.box).filter(b => b[0] >= 3).length;
  show(h('h2', 'Latihan'), h('p', `🔥 ${P.day >= today() - 1 ? P.streak : 0} hari beruntun. Dikuasai ${known} dari ${kanjiData.length}.`),
    h('progress', '', { max: kanjiData.length, value: known }), btn('🧠 Ulangan pintar (20 kartu)', review),
    btn('📝 Latihan ujian (30 soal, 20 menit)', exam), h('p', `Nilai ujian terbaik: ${P.best}`));
}
function review() {
  const t = today();
  const deck = shuffle(kanjiData.filter(k => P.box[k.id]?.[1] <= t)).concat(kanjiData.filter(k => !P.box[k.id])).slice(0, 20);
  let i = 0;
  const grade = ok => {
    const k = deck[i++], level = ok ? Math.min(5, (P.box[k.id]?.[0] || 0) + 1) : 0;
    P.box[k.id] = [level, t + [0, 1, 3, 7, 14, 30][level]]; touch(); next();
  };
  const next = () => {
    const k = deck[i];
    if (!k) { showToast('Ulangan hari ini selesai!'); sync(); return home(); }
    const answer = h('div', '', { hidden: true });
    answer.append(h('p', `${k.hiragana} (${k.romaji})`), h('p', k.meaning), btn('✅ Ingat', () => grade(true)), btn('🔁 Lupa', () => grade(false)));
    const open = btn('Lihat jawaban', () => { answer.hidden = false; open.hidden = true; });
    show(h('p', `${i + 1} / ${deck.length}`), big(k.kanji), btn('🔊 Dengar', () => say(k.hiragana)), open, answer, btn('Berhenti', home));
  };
  next();
}
function exam() {
  clearInterval(timer);
  const deck = shuffle([...kanjiData]).slice(0, 30), wrong = [], end = Date.now() + 12e5, clock = h('p', '');
  let i = 0, score = 0;
  const done = () => {
    clearInterval(timer); touch();
    const value = Math.round(score / 30 * 100); P.best = Math.max(P.best, value);
    show(h('h2', `Nilai: ${value}`), h('p', `Benar ${score} dari 30. Jawaban salah masuk Kartu Sulit.`),
      ...wrong.map(k => h('p', `${k.kanji} (${k.hiragana}): ${k.meaning}`)), btn('Kembali', home));
    sync();
  };
  const next = () => {
    const k = deck[i];
    if (!k) return done();
    const [ask, f] = i % 2 ? ['Bagaimana bacanya?', 'hiragana'] : ['Apa artinya?', 'meaning'];
    const options = shuffle([k, ...shuffle(kanjiData.filter(x => x[f] !== k[f])).slice(0, 3)]);
    show(clock, h('p', `Soal ${i + 1}/30. ${ask}`), big(k.kanji), ...options.map(o => btn(o[f], () => {
      if (o === k) score++; else { wrong.push(k); saveHardCard('kanji', k.id, true); }
      i++; next();
    })), btn('Batal', home));
  };
  const tick = () => {
    const s = Math.max(0, Math.round((end - Date.now()) / 1000));
    clock.textContent = `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (!s) done();
  };
  next(); tick(); timer = setInterval(tick, 1000);
}
for (const [view, id] of [['view-flashcard', 'card-hiragana'], ['view-verbs', 'verb-card-hiragana']])
  $(view).querySelector('[class*="scene"]')?.after(btn('🔊 Dengar bacaan', () => say($(id).textContent)));
$('view-list').prepend(h('input', '', { type: 'search', className: 'ns-b', placeholder: 'Cari kanji, bacaan, atau arti', oninput: e => {
  const q = e.target.value.toLowerCase();
  document.querySelectorAll('#list-tbody tr').forEach(tr => { tr.hidden = !tr.textContent.toLowerCase().includes(q); });
} }));
home();
fetch('/api/progress').then(r => r.ok ? r.json() : null).then(d => {
  if (!d) return;
  if (d.box) {
    const { hard = [], ...rest } = d; P = { ...P, ...rest };
    hardCardKeys.clear(); hard.forEach(k => hardCardKeys.add(k));
    updateHardCardCount(); syncHardCardButtons(); home();
    saved=snapshot();
  }
  loaded = true;
});
window.nsSaveProgress = sync;
setInterval(sync, 5000);
document.addEventListener('visibilitychange', () => { if (document.hidden) sync(); });
window.addEventListener('pagehide',sync);
})();

