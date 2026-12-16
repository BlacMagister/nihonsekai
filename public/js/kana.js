
(() => {
  const view=document.getElementById('view-kana');
  // Each row pairs a kana with its standard Hepburn romaji reading.
  const basic=[
    ['', ['あ い う え お','a i u e o']],
    ['K',['か き く け こ','ka ki ku ke ko']],
    ['S',['さ し す せ そ','sa shi su se so']],
    ['T',['た ち つ て と','ta chi tsu te to']],
    ['N',['な に ぬ ね の','na ni nu ne no']],
    ['H',['は ひ ふ へ ほ','ha hi fu he ho']],
    ['M',['ま み む め も','ma mi mu me mo']],
    ['Y',['や - ゆ - よ','ya - yu - yo']],
    ['R',['ら り る れ ろ','ra ri ru re ro']],
    ['W',['わ - - - を','wa - - - wo']],
    ['N',['ん - - - -','n - - - -']]
  ];
  const marks=[
    ['G',['が ぎ ぐ げ ご','ga gi gu ge go']],
    ['Z',['ざ じ ず ぜ ぞ','za ji zu ze zo']],
    ['D',['だ ぢ づ で ど','da ji zu de do']],
    ['B',['ば び ぶ べ ぼ','ba bi bu be bo']],
    ['P',['ぱ ぴ ぷ ぺ ぽ','pa pi pu pe po']]
  ];
  const combos=[
    ['K',['きゃ きゅ きょ','kya kyu kyo']],
    ['G',['ぎゃ ぎゅ ぎょ','gya gyu gyo']],
    ['S',['しゃ しゅ しょ','sha shu sho']],
    ['J',['じゃ じゅ じょ','ja ju jo']],
    ['C',['ちゃ ちゅ ちょ','cha chu cho']],
    ['N',['にゃ にゅ にょ','nya nyu nyo']],
    ['H',['ひゃ ひゅ ひょ','hya hyu hyo']],
    ['B',['びゃ びゅ びょ','bya byu byo']],
    ['P',['ぴゃ ぴゅ ぴょ','pya pyu pyo']],
    ['M',['みゃ みゅ みょ','mya myu myo']],
    ['R',['りゃ りゅ りょ','rya ryu ryo']]
  ];
  let script='hira';
  const node=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
  const toKana=text=>script==='hira'?text:[...text].map(c=>String.fromCharCode(c.charCodeAt(0)+0x60)).join('');
  function table(id,rows,columns,caption){
    const t=node('table','','kana-table'+(columns.length===3?' kana-combo':''));
    t.setAttribute('aria-label',caption);
    const head=node('thead'), header=node('tr'), corner=node('th','','kana-rowlabel');
    corner.scope='col';corner.setAttribute('aria-label','Kelompok');header.append(corner);
    for(const label of columns){const th=node('th',label);th.scope='col';header.append(th);} head.append(header);
    const body=node('tbody');
    for(const [group,[kana,romaji]] of rows){
      const tr=node('tr'), th=node('th',group,'kana-rowlabel');th.scope='row';tr.append(th);
      const chars=kana.split(' '), readings=romaji.split(' ');
      chars.forEach((char,i)=>{
        const td=node('td');
        if(char==='-'){td.className='kana-empty';td.setAttribute('aria-hidden','true');}
        else{const cell=node('div','','kana-cell'), glyph=node('strong',toKana(char)), roman=node('small',readings[i]);glyph.lang='ja';cell.append(glyph,roman);td.append(cell);}
        tr.append(td);
      });body.append(tr);
    }t.append(head,body);document.getElementById(id).replaceChildren(t);
  }
  function render(){
    const name=script==='hira'?'Hiragana':'Katakana';
    document.getElementById('kana-description').textContent=script==='hira'?'Hiragana · Aksara untuk kata dan unsur tata bahasa Jepang.':'Katakana · Aksara untuk kata serapan, nama asing, dan penekanan.';
    table('kana-basic',basic.slice(0,10),['a','i','u','e','o'],name+' huruf dasar');
    // N is an independent sound, not a member of the a-column.
    const body=document.querySelector('#kana-basic tbody'), row=node('tr'), th=node('th','N','kana-rowlabel');th.scope='row';row.append(th);
    const td=node('td');td.colSpan=5;const cell=node('div','','kana-cell'), glyph=node('strong',toKana('ん')), roman=node('small','n');glyph.lang='ja';cell.append(glyph,roman);td.append(cell);row.append(td);body.append(row);
    table('kana-marks',marks,['a','i','u','e','o'],name+' dakuten dan handakuten');
    table('kana-combos',combos,['ya','yu','yo'],name+' yōon');
    view.querySelectorAll('[data-kana-script]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kanaScript===script)));
  }
  view.querySelectorAll('[data-kana-script]').forEach(b=>b.addEventListener('click',()=>{if(script!==b.dataset.kanaScript){script=b.dataset.kanaScript;render();}}));
  document.getElementById('kana-romaji').addEventListener('change',e=>view.classList.toggle('kana-hide-romaji',!e.target.checked));
  document.querySelector('[data-tab="kana"]').addEventListener('click',()=>{if(!document.getElementById('kana-basic').firstChild)render();});
})();
