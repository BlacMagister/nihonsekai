
/* ═══ DATA ═══ */


/* ═══ STATE ═══ */
let fcDeck    = [...kanjiData];
let fcIndex   = 0;
let fcFlipped = false;
let fcAutoTimer = null;
let fcAutoOn    = false;

let qzDeck    = shuffle([...kanjiData]);
let qzIndex   = 0;
let qzCorrect = 0;
let qzMode    = 'meaning';
let qzLocked  = false;

/* ═══ HARD-CARD REVIEW ═══ */
let hardCardKeys = new Set();
let reviewIndex = 0;
let reviewFlipped = false;
const reviewCardScene = document.getElementById('review-card-scene');
const reviewCardInner = document.getElementById('review-card-inner');

function hardCardKey(type, id) {
  return type + ':' + id;
}

function getHardCardEntries() {
  return Array.from(hardCardKeys).map(key => {
    const [type, rawId] = key.split(':');
    const id = Number(rawId);
    if (type === 'kanji') {
      const item = kanjiData.find(card => card.id === id);
      return item ? { ...item, key, type: 'Kanji', meta: 'Kanji JFT · #' + item.id, label: '#' + item.id } : null;
    }
    const item = window.verbData.find(card => card.id === id);
    return item ? {
      key,
      type: 'Kata kerja',
      meta: 'Kata kerja · Bab ' + item.chapter,
      label: '#' + item.id + ' · Bab ' + item.chapter,
      kanji: item.kanji,
      hiragana: item.hiragana,
      romaji: '',
      meaning: item.meaning,
    } : null;
  }).filter(Boolean);
}

function updateHardCardCount() {
  const count = getHardCardEntries().length;
  document.getElementById('review-count').textContent = count + ' kartu';
  return count;
}

function syncHardCardButtons() {
  const currentKanji = fcDeck[fcIndex];
  const currentVerb = verbDeck[verbIndex];
  [
    { id: 'btn-hard-toggle', key: currentKanji && hardCardKey('kanji', currentKanji.id) },
    { id: 'verb-hard-toggle', key: currentVerb && hardCardKey('verb', currentVerb.id) },
  ].forEach(({ id, key }) => {
    const button = document.getElementById(id);
    if (!button) return;
    const marked = Boolean(key && hardCardKeys.has(key));
    button.classList.toggle('active', marked);
    button.setAttribute('aria-pressed', String(marked));
    button.textContent = marked ? '📌 Ditandai sulit' : '📌 Tandai sulit';
  });
}

function renderReviewCard(preferredKey) {
  const entries = getHardCardEntries();
  updateHardCardCount();
  const empty = entries.length === 0;
  document.getElementById('review-empty').classList.toggle('review-hidden', !empty);
  document.getElementById('review-progress-wrap').classList.toggle('review-hidden', empty);
  reviewCardScene.classList.toggle('review-hidden', empty);
  document.getElementById('review-controls').classList.toggle('review-hidden', empty);
  if (empty) {
    reviewIndex = 0;
    return;
  }
  if (preferredKey) {
    const preferredIndex = entries.findIndex(item => item.key === preferredKey);
    if (preferredIndex >= 0) reviewIndex = preferredIndex;
  }
  reviewIndex = Math.min(reviewIndex, entries.length - 1);
  const item = entries[reviewIndex];
  document.getElementById('review-card-num').textContent = item.label;
  document.getElementById('review-card-meta').textContent = item.meta;
  document.getElementById('review-card-kanji').textContent = item.kanji;
  document.getElementById('review-card-hiragana').textContent = item.hiragana;
  document.getElementById('review-card-romaji').textContent = item.romaji || '';
  document.getElementById('review-card-romaji').style.display = item.romaji ? '' : 'none';
  document.getElementById('review-card-meaning').textContent = item.meaning;
  reviewFlipped = false;
  reviewCardInner.classList.remove('flipped');
  document.getElementById('review-progress-bar').style.width =
    ((reviewIndex + 1) / entries.length * 100).toFixed(1) + '%';
  document.getElementById('review-progress-label').textContent =
    (reviewIndex + 1) + ' / ' + entries.length;
}

function saveHardCard(type, id, shouldMark) {
  if (!window.nsProgressReady?.()) return false;
  const key = hardCardKey(type, id);
  if (shouldMark === undefined) shouldMark = !hardCardKeys.has(key);
  const wasMarked = hardCardKeys.has(key);
  if (shouldMark) hardCardKeys.add(key);
  else hardCardKeys.delete(key);
  if (wasMarked === shouldMark) return false;
  window.nsProgressChanged?.();
  syncHardCardButtons();
  const activeReviewKey = getHardCardEntries()[reviewIndex]?.key;
  renderReviewCard(activeReviewKey);
  return true;
}

/* ═══ UTILS ═══ */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

function trigAnim(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 600);
}

/* ═══ VERB FLASHCARDS ═══ */
if (!Array.isArray(window.verbData) || window.verbData.length !== 102) {
  throw new Error('Data kata kerja tidak lengkap atau gagal dimuat.');
}

let verbSourceDeck = [];
let verbDeck = [];
let verbIndex = 0;
let verbFlipped = false;
const verbCardScene = document.getElementById('verb-card-scene');
const verbCardInner = document.getElementById('verb-card-inner');

function getSelectedVerbSource() {
  const chapter = document.getElementById('verb-chapter').value;
  const selected = chapter === 'all'
    ? window.verbData
    : window.verbData.filter(item => item.chapter === Number(chapter));
  return selected.map((item, index) => ({ ...item, number: index + 1 }));
}

function updateVerbTotal() {
  document.getElementById('verb-total').textContent =
    'Total ' + verbSourceDeck.length + ' kata · dipilih ' + verbDeck.length;
}

function renderVerbCard() {
  const item = verbDeck[verbIndex];
  if (!item) return;
  document.getElementById('verb-card-num').textContent =
    '#' + item.number + ' · Bab ' + item.chapter;
  document.getElementById('verb-section-tag').textContent = item.section;
  document.getElementById('verb-card-kanji').textContent = item.kanji;
  document.getElementById('verb-card-hiragana').textContent = item.hiragana;
  document.getElementById('verb-card-group').textContent = 'Golongan ' + item.group;
  document.getElementById('verb-card-meaning').textContent = item.meaning;
  verbFlipped = false;
  verbCardInner.classList.remove('flipped');
  document.getElementById('verb-progress-bar').style.width =
    ((verbIndex + 1) / verbDeck.length * 100).toFixed(1) + '%';
  document.getElementById('verb-progress-label').textContent =
    (verbIndex + 1) + ' / ' + verbDeck.length;
  trigAnim(verbCardScene, 'anim-slidein');
  syncHardCardButtons();
}

function resetVerbSource() {
  verbSourceDeck = getSelectedVerbSource();
  if (!verbSourceDeck.length) throw new Error('Bab ini tidak memiliki data kata kerja.');
  const fromInput = document.getElementById('verb-from');
  const toInput = document.getElementById('verb-to');
  fromInput.min = '1';
  fromInput.max = String(verbSourceDeck.length);
  toInput.min = '1';
  toInput.max = String(verbSourceDeck.length);
  fromInput.value = '1';
  toInput.value = String(verbSourceDeck.length);
  verbDeck = [...verbSourceDeck];
  verbIndex = 0;
  updateVerbTotal();
  renderVerbCard();
}

function applyVerbRange() {
  const from = Number(document.getElementById('verb-from').value);
  const to = Number(document.getElementById('verb-to').value);
  if (!Number.isInteger(from) || !Number.isInteger(to) ||
      from < 1 || to > verbSourceDeck.length) {
    showToast('Masukkan nomor dari 1 sampai ' + verbSourceDeck.length + '.');
    return;
  }
  if (from > to) {
    showToast('Nomor awal tidak boleh lebih besar dari nomor akhir.');
    return;
  }
  verbDeck = verbSourceDeck.filter(item => item.number >= from && item.number <= to);
  verbIndex = 0;
  updateVerbTotal();
  renderVerbCard();
}

document.getElementById('verb-chapter').addEventListener('change', resetVerbSource);
document.getElementById('verb-apply').addEventListener('click', applyVerbRange);
document.getElementById('verb-from').addEventListener('keydown', e => {
  if (e.key === 'Enter') applyVerbRange();
});
document.getElementById('verb-to').addEventListener('keydown', e => {
  if (e.key === 'Enter') applyVerbRange();
});
verbCardScene.addEventListener('click', () => {
  verbFlipped = !verbFlipped;
  verbCardInner.classList.toggle('flipped', verbFlipped);
});
verbCardScene.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    verbCardScene.click();
  }
});
document.getElementById('verb-prev').addEventListener('click', () => {
  if (verbIndex > 0) {
    verbIndex--;
    renderVerbCard();
  }
});
document.getElementById('verb-next').addEventListener('click', () => {
  if (verbIndex < verbDeck.length - 1) {
    verbIndex++;
    renderVerbCard();
  } else {
    showToast('🎉 Kamu sudah menyelesaikan semua kata kerja!');
  }
});
document.getElementById('verb-shuffle').addEventListener('click', () => {
  verbDeck = shuffle([...verbDeck]);
  verbIndex = 0;
  renderVerbCard();
  showToast('🔀 Kata kerja diacak!');
});
document.getElementById('verb-hard-toggle').addEventListener('click', () => {
  if (!window.nsProgressReady?.()) {showToast('Tunggu sampai progres akun selesai dimuat.');return;}
  const item = verbDeck[verbIndex];
  if (!item) return;
  const marked = saveHardCard('verb', item.id);
  showToast(marked ? '📌 Kata kerja masuk Kartu Sulit.' : 'Kata kerja dihapus dari Kartu Sulit.');
});
resetVerbSource();

/* ═══ TABS ═══ */
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed','false'); });
    document.querySelectorAll('[data-go]').forEach(b => { const active=b.dataset.go===btn.dataset.tab; b.classList.toggle('current',active); if(active) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    btn.setAttribute('aria-pressed','true');
    if (btn.dataset.tab !== 'flashcard') stopAutoFlip();
    document.getElementById('view-' + btn.dataset.tab).classList.add('active');
    const names={flashcard:'Flashcard',verbs:'Kata kerja',list:'Kosakata',kana:'Hiragana & Katakana',review:'Kartu sulit',quiz:'Kuis',latihan:'Latihan',rank:'Peringkat',study:'Buku belajar',account:'Akun'};
    document.getElementById('ns-current-name').textContent=names[btn.dataset.tab];
    const order={flashcard:'01',verbs:'02',list:'03',kana:'04',review:'05',quiz:'06',latihan:'07',rank:'08',study:'09',account:'10'};
    document.getElementById('ns-current-no').textContent=order[btn.dataset.tab];
    document.getElementById('ns-open').classList.toggle('current',btn.hidden);
    // The other views already have a title; keep only the compact label on the flashcard/list/quiz views.
    document.getElementById('ns-current').hidden=!['flashcard','quiz','list','latihan'].includes(btn.dataset.tab);
    nsHeadMotion();
    window.scrollTo({top:0,behavior:'auto'});
    if (btn.dataset.tab === 'review') renderReviewCard();
    if (btn.dataset.tab === 'quiz' && !qzAttempt) renderQuizQuestion();
  });
});

/* ═══ RANGE ═══ */
function getRange(fromId, toId) {
  const from = Math.max(1, Math.min(613, parseInt(document.getElementById(fromId).value) || 1));
  const to   = Math.max(from, Math.min(613, parseInt(document.getElementById(toId).value) || 613));
  return kanjiData.filter(k => k.id >= from && k.id <= to);
}

function applyRangeFC() {
  const deck = getRange('fc-from', 'fc-to');
  if (!deck.length) return;
  fcDeck  = [...deck];
  fcIndex = 0;
  document.getElementById('fc-range-info').textContent = 'Menampilkan ' + deck.length + ' kartu';
  stopAutoFlip();
  renderCard();
}

function applyRangeQZ() {
  const deck = getRange('qz-from', 'qz-to');
  if (!deck.length) return;
  qzDeck = shuffle([...deck]);
  document.getElementById('qz-range-info').textContent = 'Menampilkan ' + deck.length + ' kartu';
  restartQuiz();
}

/* ═══ FLASHCARD ═══ */
const cardScene = document.getElementById('card-scene');
const cardInner = document.getElementById('card-inner');

function renderCard() {
  const k = fcDeck[fcIndex];
  document.getElementById('card-num').textContent      = '#' + k.id;
  document.getElementById('card-kanji').textContent    = k.kanji;
  document.getElementById('card-hiragana').textContent = k.hiragana;
  document.getElementById('card-romaji').textContent   = k.romaji;
  document.getElementById('card-meaning').textContent  = k.meaning;

  fcFlipped = false;
  cardInner.classList.remove('flipped');

  const pct = ((fcIndex + 1) / fcDeck.length * 100).toFixed(1);
  document.getElementById('fc-progress-bar').style.width = pct + '%';
  document.getElementById('fc-progress-label').textContent = (fcIndex + 1) + ' / ' + fcDeck.length;

  trigAnim(cardScene, 'anim-slidein');
  syncHardCardButtons();
}

cardScene.addEventListener('click', () => {
  fcFlipped = !fcFlipped;
  cardInner.classList.toggle('flipped', fcFlipped);
});

document.getElementById('btn-prev').addEventListener('click', () => {
  if (fcIndex > 0) { fcIndex--; renderCard(); }
});

document.getElementById('btn-next').addEventListener('click', () => {
  if (fcIndex < fcDeck.length - 1) {
    fcIndex++;
    renderCard();
  } else {
    showToast('🎉 Kamu sudah menyelesaikan semua kartu!');
  }
});

document.getElementById('btn-shuffle').addEventListener('click', () => {
  fcDeck  = shuffle([...fcDeck]);
  fcIndex = 0;
  renderCard();
  showToast('🔀 Kartu diacak!');
});
document.getElementById('btn-hard-toggle').addEventListener('click', () => {
  if (!window.nsProgressReady?.()) {showToast('Tunggu sampai progres akun selesai dimuat.');return;}
  const item = fcDeck[fcIndex];
  if (!item) return;
  const marked = saveHardCard('kanji', item.id);
  showToast(marked ? '📌 Kanji masuk Kartu Sulit.' : 'Kanji dihapus dari Kartu Sulit.');
});

reviewCardScene.addEventListener('click', () => {
  reviewFlipped = !reviewFlipped;
  reviewCardInner.classList.toggle('flipped', reviewFlipped);
});
reviewCardScene.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    reviewCardScene.click();
  }
});
document.getElementById('review-prev').addEventListener('click', () => {
  const count = getHardCardEntries().length;
  if (count) {
    reviewIndex = (reviewIndex - 1 + count) % count;
    renderReviewCard();
  }
});
document.getElementById('review-next').addEventListener('click', () => {
  const count = getHardCardEntries().length;
  if (count) {
    reviewIndex = (reviewIndex + 1) % count;
    renderReviewCard();
  }
});
document.getElementById('review-shuffle').addEventListener('click', () => {
  if (!window.nsProgressReady?.()) {showToast('Tunggu sampai progres akun selesai dimuat.');return;}
  const items = shuffle(getHardCardEntries());
  hardCardKeys = new Set(items.map(item => item.key));
  reviewIndex = 0;
  window.nsProgressChanged?.();
  renderReviewCard();
  showToast('🔀 Urutan Kartu Sulit diacak!');
});
document.getElementById('review-mastered').addEventListener('click', () => {
  if (!window.nsProgressReady?.()) {showToast('Tunggu sampai progres akun selesai dimuat.');return;}
  const item = getHardCardEntries()[reviewIndex];
  if (!item) return;
  hardCardKeys.delete(item.key);
  window.nsProgressChanged?.();
  syncHardCardButtons();
  renderReviewCard();
  showToast('✅ Kartu ditandai sudah hafal!');
});
document.getElementById('review-start-quiz').addEventListener('click', () => {
  document.querySelector('.tab-btn[data-tab="quiz"]').click();
});

function stopAutoFlip() {
  if (fcAutoTimer) { clearInterval(fcAutoTimer); fcAutoTimer = null; }
  fcAutoOn = false;
  const btn = document.getElementById('btn-autoflip');
  btn.classList.remove('active');
  btn.textContent = '⏱ Auto-flip';
}

document.getElementById('btn-autoflip').addEventListener('click', () => {
  if (fcAutoOn) { stopAutoFlip(); return; }
  fcAutoOn = true;
  document.getElementById('btn-autoflip').classList.add('active');
  document.getElementById('btn-autoflip').textContent = '⏹ Stop';
  fcAutoTimer = setInterval(() => {
    if (!fcFlipped) {
      fcFlipped = true;
      cardInner.classList.add('flipped');
    } else {
      if (fcIndex < fcDeck.length - 1) {
        fcIndex++;
        renderCard();
      } else {
        stopAutoFlip();
        showToast('🎉 Kamu sudah menyelesaikan semua kartu!');
      }
    }
  }, 3000);
});

/* Keyboard shortcuts */
document.addEventListener('keydown', e => {
  const activeTab = document.querySelector('.tab-btn.active').dataset.tab;
  if (activeTab !== 'flashcard' || e.target.closest('input,button,a') || document.querySelector('#ns-menu.open, #popup-overlay.show')) return;
  if (e.key === 'ArrowLeft')  { e.preventDefault(); document.getElementById('btn-prev').click(); }
  if (e.key === 'ArrowRight') { e.preventDefault(); document.getElementById('btn-next').click(); }
  if (e.key === ' ')          { e.preventDefault(); cardScene.click(); }
});

/* Custom card-scene anim (override transforms) */
const styleEl = document.createElement('style');
styleEl.textContent = `
  @keyframes cardSlideIn {
    from { opacity: 0; transform: translateY(20px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  .card-scene.anim-slidein { animation: cardSlideIn 0.38s ease both; }
`;
document.head.appendChild(styleEl);

/* Server-issued quizzes; a raw browser score never updates the leaderboard. */
let qzTimer = null, qzGeneration = 0, qzAttempt = null, qzQuestions = [], qzAnswers = [], qzStarting = false;
const qzCards = new Map(kanjiData.map(k => [k.id,k]));
const quizAPI = async (path, data) => {
  const r = await fetch('/api/quiz/'+path, {method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(data)});
  const d = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(d.error || 'Koneksi bermasalah. Coba lagi.');
  return d;
};
const quizNotice = (message, retry) => {
  const container=document.getElementById('quiz-options');
  const p=document.createElement('p');p.textContent=message;p.setAttribute('role','status');
  const b=document.createElement('button');b.type='button';b.className='opt-btn';b.textContent='Coba lagi';b.onclick=retry;
  container.replaceChildren(p,b);
};
document.querySelectorAll('.quiz-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.quiz-tab').forEach(b => {b.classList.remove('active');b.setAttribute('aria-pressed','false');});
    btn.classList.add('active');btn.setAttribute('aria-pressed','true');
    qzMode=btn.dataset.qmode;restartQuiz();
  });
});
function restartQuiz() {
  clearTimeout(qzTimer);qzGeneration++;qzAttempt=null;qzQuestions=[];qzAnswers=[];qzStarting=false;
  qzIndex=0;qzCorrect=0;qzLocked=true;
  document.getElementById('qz-correct').textContent=0;
  document.getElementById('qz-total').textContent=0;
  document.getElementById('quiz-result').classList.remove('show');
  document.getElementById('quiz-active').style.display='';
  renderQuizQuestion();
}
async function startQuiz() {
  if(qzStarting || qzAttempt) return;
  if(!window.nsProgressReady?.()){quizNotice('Memuat progres akun. Coba lagi setelah progres siap.',startQuiz);return;}
  const generation=qzGeneration;qzStarting=true;qzLocked=true;
  const container=document.getElementById('quiz-options');
  container.textContent='Menyiapkan soal dari server…';
  try {
    const d=await quizAPI('start',{ids:qzDeck.map(k=>k.id),mode:qzMode});
    if(generation!==qzGeneration)return;
    if(typeof d.attempt!=='string'||!Array.isArray(d.questions)||d.questions.length!==qzDeck.length||!d.questions.every(q=>qzCards.has(q.id)&&Array.isArray(q.options)&&q.options.every(v=>typeof v==='string')))throw Error('Soal tidak valid.');
    qzAttempt=d.attempt;qzQuestions=d.questions;qzDeck=d.questions.map(q=>qzCards.get(q.id));renderQuizQuestion();
  } catch(e){if(generation===qzGeneration)quizNotice(e.message,startQuiz);}
  finally{if(generation===qzGeneration)qzStarting=false;}
}
function renderQuizQuestion() {
  clearTimeout(qzTimer);
  if(!qzAttempt){if(document.getElementById('view-quiz').classList.contains('active'))startQuiz();return;}
  const cur=qzDeck[qzIndex], question=qzQuestions[qzIndex];if(!cur||!question)return;
  const qCard=document.getElementById('quiz-question');qCard.classList.remove('anim-shake');
  document.getElementById('q-label').textContent=qzMode==='meaning'?'Apa arti kanji ini?':'Pilih kanji yang berarti:';
  const qMain=document.getElementById('q-main');qMain.className=qzMode==='meaning'?'q-kanji':'q-meaning';qMain.textContent=qzMode==='meaning'?cur.kanji:cur.meaning;
  const container=document.getElementById('quiz-options');container.replaceChildren();
  question.options.forEach((label,index)=>{const b=document.createElement('button');b.type='button';b.className='opt-btn';b.textContent=label;b.onclick=()=>handleAnswer(b,index);container.append(b);});
  qzLocked=false;
}
function handleAnswer(btn, choice) {
  if(qzLocked||!qzAttempt)return;qzLocked=true;qzAnswers.push(choice);
  const cur=qzDeck[qzIndex], label=qzMode==='meaning'?cur.meaning:cur.kanji;
  const isCorrect=qzQuestions[qzIndex].options[choice]===label;
  document.querySelectorAll('.opt-btn').forEach(b=>b.disabled=true);
  if(isCorrect){btn.classList.add('correct');qzCorrect++;document.getElementById('qz-correct').textContent=qzCorrect;}
  else {btn.classList.add('wrong');saveHardCard('kanji',cur.id,true);document.querySelectorAll('.opt-btn').forEach(b=>{if(b.textContent===label)b.classList.add('correct');});const c=document.getElementById('quiz-question');c.classList.remove('anim-shake');void c.offsetWidth;c.classList.add('anim-shake');}
  document.getElementById('qz-total').textContent=qzIndex+1;
  const generation=qzGeneration;
  qzTimer=setTimeout(()=>{if(generation!==qzGeneration)return;qzIndex++;if(qzIndex>=qzDeck.length)showResult();else renderQuizQuestion();},1500);
}
function showResult() {
  document.getElementById('quiz-active').style.display='none';
  const result=document.getElementById('quiz-result'), sub=document.getElementById('result-sub'), award=document.getElementById('quiz-points-award');
  award.hidden=true;award.replaceChildren();
  const pct=Math.round(qzCorrect/qzDeck.length*100);document.getElementById('result-pct').textContent=pct+'%';
  sub.textContent='Benar '+qzCorrect+' dari '+qzDeck.length+' soal · menunggu verifikasi server.';
  document.getElementById('result-emoji').textContent=pct>=80?'🏆':pct>=50?'🌟':'💪';result.classList.add('show');
  const generation=qzGeneration, attempt=qzAttempt, answers=[...qzAnswers], retry=document.createElement('button');
  retry.type='button';retry.className='opt-btn';retry.textContent='Coba simpan poin lagi';retry.hidden=true;sub.append(retry);
  let saving=false;
  const finish=async()=>{
    if(saving||generation!==qzGeneration)return;saving=true;retry.hidden=true;
    try{const d=await quizAPI('finish',{attempt,answers});if(generation!==qzGeneration)return;
      if(!Number.isInteger(d.score)||d.score<0||d.score>answers.length)throw Error('Hasil tidak valid.');
      const hasPoints=Object.hasOwn(d,'pointsTotal')||Object.hasOwn(d,'pointsEarned');
      if(hasPoints&&(!Number.isSafeInteger(d.pointsTotal)||d.pointsTotal<0||!Number.isSafeInteger(d.pointsEarned)||d.pointsEarned<0||d.pointsEarned>d.score||(!d.legacy&&d.pointsEarned!==d.score)))throw Error('Hasil poin belum terkonfirmasi.');
      qzCorrect=d.score;const p=Math.round(d.score/answers.length*100);document.getElementById('result-pct').textContent=p+'%';document.getElementById('result-emoji').textContent=p>=80?'🏆':p>=50?'🌟':'💪';sub.textContent='Benar '+d.score+' dari '+answers.length+' soal · hasil terverifikasi.';
      if(hasPoints){const earned=document.createElement('strong'),balance=document.createElement('span');earned.textContent='+'+d.pointsEarned.toLocaleString('id-ID')+' poin';balance.textContent='Total '+d.pointsTotal.toLocaleString('id-ID')+' poin'+(d.legacy?' · hasil sebelum sistem poin':'');award.replaceChildren(earned,balance);award.hidden=false;}
      else sub.textContent+=' Sistem poin belum aktif; rekor kuis tetap tercatat.';
      window.nsRefreshRank?.();window.nsRefreshStudy?.();
    }catch(e){if(generation===qzGeneration){sub.textContent='Hasil lokal: '+qzCorrect+' / '+answers.length+' · poin belum terkonfirmasi. '+e.message+' ';sub.append(retry);retry.hidden=false;}}
    finally{saving=false;}
  };
  retry.onclick=finish;finish();
}

/* ═══ LIST ═══ */
(function buildList() {
  const tbody = document.getElementById('list-tbody');
  kanjiData.forEach(k => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="td-no">${k.id}</td>
      <td class="td-kanji">${k.kanji}</td>
      <td class="td-hira">${k.hiragana}</td>
      <td class="td-ro">${k.romaji}</td>
      <td>${k.meaning}</td>`;
    tr.addEventListener('click', () => openPopup(k));
    tbody.appendChild(tr);
  });
})();

/* ═══ POPUP ═══ */
function openPopup(k) {
  document.getElementById('pop-no').textContent      = 'No. ' + k.id;
  document.getElementById('pop-kanji').textContent   = k.kanji;
  document.getElementById('pop-hira').textContent    = k.hiragana;
  document.getElementById('pop-ro').textContent      = k.romaji;
  document.getElementById('pop-meaning').textContent = k.meaning;
  document.getElementById('popup-overlay').classList.add('show');
}

document.getElementById('popup-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('popup-overlay'))
    document.getElementById('popup-overlay').classList.remove('show');
});
document.getElementById('pop-close').addEventListener('click', () => {
  document.getElementById('popup-overlay').classList.remove('show');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.getElementById('popup-overlay').classList.remove('show');
});

/* ═══ MENU ═══ */
const nsMenu = document.getElementById('ns-menu'), nsOpen = document.getElementById('ns-open');
function setMenu(open) {
  if (!open) nsOpen.focus({preventScroll:true});
  nsMenu.classList.toggle('open', open);
  nsMenu.inert = !open;
  nsMenu.setAttribute('aria-hidden', String(!open));
  nsOpen.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('menu-open',open);
  document.documentElement.classList.toggle('ns-menu-open',open);
  if(open) {
    nsMenu.querySelector('aside').scrollTop=0;
    const active=document.querySelector('.tab-btn.active')?.dataset.tab;
    nsMenu.querySelectorAll('[data-go]').forEach(b=>{b.classList.toggle('current', b.dataset.go===active); if(b.dataset.go===active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    document.getElementById('ns-close').focus({preventScroll:true});
  }
}
nsOpen.onclick = () => setMenu(true);
nsMenu.onclick = e => {
  const go = e.target.closest('[data-go]')?.dataset.go;
  if (go) { setMenu(false); document.querySelector(`.tab-btn[data-tab="${go}"]`).click(); }
  else if(e.target===nsMenu || e.target.closest('#ns-close') || e.target.closest('a')) setMenu(false);
};
document.addEventListener('keydown', e => {
  if(!nsMenu.classList.contains('open'))return;
  if(e.key==='Escape'){setMenu(false);return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
    const rows=[...nsMenu.querySelectorAll('.menu-group button,.menu-group a[href]')].filter(n=>!n.disabled&&n.getClientRects().length);
    if(rows.length){
      const i=rows.indexOf(document.activeElement);
      const t=e.key==='Home'?0:e.key==='End'?rows.length-1:e.key==='ArrowDown'?(i+1)%rows.length:(i<=0?rows.length-1:i-1);
      e.preventDefault();rows[t].focus();
    }
    return;
  }
  if(e.key==='Tab'){
    const items=[...nsMenu.querySelectorAll('button:not(:disabled),a[href]')].filter(n=>n.getClientRects().length);
    const first=items[0],last=items.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  }
});
/* Gerak navigasi: running head berganti bab, angka Kartu sulit, penanda siap. */
const nsReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function nsHeadMotion(wait = 0) {
  if (nsReduced() || !Element.prototype.animate) return;
  const head = document.getElementById('ns-current');
  if (!head || head.hidden) return;
  const ease = 'cubic-bezier(.2,.8,.2,1)';
  head.querySelectorAll('.ns-current-no,b').forEach((n, i) => n.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}], {duration:360,delay:wait+i*60,easing:ease,fill:'backwards'}));
  head.querySelector('.ns-current-line')?.animate([{transform:'scaleX(0)'},{transform:'none'}], {duration:620,delay:wait+120,easing:ease,fill:'backwards'});
}
(function () {
  const src = document.getElementById('review-count'), tag = document.getElementById('menu-hard-count');
  if (!src || !tag) return;
  let last = null;
  const sync = () => {
    const n = parseInt(src.textContent, 10) || 0;
    tag.hidden = n === 0;
    tag.textContent = String(n);
    if (last !== null && n !== last && n > 0 && !nsReduced() && tag.animate)
      tag.animate([{transform:'scale(1)'},{transform:'scale(1.45)'},{transform:'scale(1)'}], {duration:380,easing:'cubic-bezier(.34,1.56,.64,1)'});
    last = n;
  };
  new MutationObserver(sync).observe(src, {childList:true,characterData:true,subtree:true});
  sync();
})();
nsHeadMotion(420);
setTimeout(() => document.documentElement.classList.add('ns-ready'), 1800);
['fc', 'qz'].forEach(p => ['from', 'to'].forEach(s => document.getElementById(`${p}-${s}`).addEventListener('keydown', e => {
  if (e.key === 'Enter') (p === 'fc' ? applyRangeFC : applyRangeQZ)();
})));

/* ═══ INIT ═══ */
renderCard();
renderQuizQuestion();
