(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);
  let me = null, socket, retry, checking, leaving = false, loggingOut = false;
  const HEALTHY_CHECK = 120000, FALLBACK_CHECK = 15000, WAKE_CHECK = 30000;
  const RANK_TTL = 60000;
  let lastCheck = 0, backoff = 1000, expiryTimer, rankAt = 0, rankPending;
  let usernameBusy=false, usernameDirty=false;
  const connected = () => socket?.readyState === WebSocket.OPEN;
  function out(manual = false, expired = false) {
    if (leaving) return;
    leaving = true;
    renderAdminNavigation(false);
    clearTimeout(retry);
    clearTimeout(expiryTimer);
    if (socket) socket.close();
    location.replace(manual ? '/?logout=1' : expired ? '/?expired=1' : '/?keluar=1');
  }
  async function api(p, body) {
    const r = await fetch('/api/' + p, {
      cache: 'no-store', credentials:'same-origin',
      ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    const d = { ...(await r.json().catch(() => ({}))), ok: r.ok, status: r.status };
    if (r.status === 401 && !loggingOut) out(false, d.expired === true);
    return d;
  }
  async function logout() {
    if (leaving || loggingOut) return;
    loggingOut = true;
    const buttons = document.querySelectorAll('[data-logout]');
    buttons.forEach(b => b.disabled = true);
    try {
      // Try to save pending progress first, without delaying logout indefinitely.
      if (window.nsSaveProgress) await Promise.race([window.nsSaveProgress().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1500))]);
      // Revoke on the server before navigating; don't wait for a stalled status check.
      const r = await api('logout', {});
      if (r.ok || r.status === 401) return out(true);
      throw new Error('Logout gagal');
    } catch (_) {
      loggingOut = false;
      buttons.forEach(b => b.disabled = false);
      const message = 'Logout belum berhasil. Periksa koneksi dan coba lagi.';
      if (typeof showToast === 'function') showToast(message); else alert(message);
      check(true);
      if (!socket || socket.readyState === WebSocket.CLOSED) listen();
    }
  }
  const rankView=$('view-rank'), rankButton=$('rank-refresh'), rankStatus=$('rank-status'), rankMotion=$('rank-motion');
  let rankCount=null;
  function rankState(state,message){
    if(rankView)rankView.dataset.state=state;
    if(rankStatus)rankStatus.textContent=message;
    if(rankButton)rankButton.disabled=state==='loading';
    $('rank-list')?.setAttribute('aria-busy',String(state==='loading'));
  }
  async function loadRank(force=false) {
    if(leaving||loggingOut)return;
    if(rankPending)return rankPending;
    if(!force&&rankAt&&Date.now()-rankAt<RANK_TTL)return;
    const list=$('rank-list');if(!list)return;
    rankState('loading',rankCount===null?'Memuat peringkat…':'Memperbarui peringkat…');
    rankPending=(async()=>{
      try{
        const r=await api('top');
        if(leaving||loggingOut)return;
        const pointsMode=r.pointsMode===true;
        const value=u=>pointsMode?u.points:u.best;
        if(!r.ok||!Array.isArray(r.top)||r.top.length>20||!r.top.every(u=>u&&typeof u.name==='string'&&Number.isSafeInteger(value(u))&&value(u)>0))throw Error('Peringkat belum tersedia');
        const description=$('rank-description'), tip=$('rank-tip');
        if(description)description.textContent=pointsMode?'20 anggota dengan total poin tertinggi.':'20 skor terbaik anggota NihonSekai.';
        if(tip)tip.textContent=pointsMode?'Setiap jawaban benar menambah 1 poin. Ulangi kuis, kumpulkan poin lagi.':'Sistem poin menunggu aktivasi. Rekor kuis tetap tercatat.';
        const rows=r.top.map((u,i)=>{
          const row=el('li','',{className:'rank-row rank-arrive'});row.dataset.place=String(i+1);row.style.setProperty('--row',String(Math.min(i,9)));
          const score=el('span',value(u).toLocaleString('id-ID'),{className:'rank-score'});score.append(el('small',pointsMode?'poin':'benar'));
          row.append(el('span',String(i+1),{className:'rank-pos'}),el('span',u.name||'Anggota',{className:'rank-name'}),score);return row;
        });
        list.replaceChildren(...rows);rankCount=rows.length;rankAt=Date.now();
        const summary=$('rank-summary');if(summary)summary.textContent=rankCount?`${rankCount} anggota · ${pointsMode?'total poin':'skor terbaik'}`:'Belum ada skor tercatat';
        rankState(rankCount?'ready':'empty',rankCount?'Peringkat terbaru berhasil dimuat.':(pointsMode?'Belum ada poin kuis. Selesaikan kuis untuk mulai mengumpulkan poin.':'Belum ada skor kuis. Selesaikan kuis untuk mencatat rekor.'));
      }catch(_){rankAt=0;rankState('error',rankCount===null?'Peringkat belum dapat dimuat. Tekan Muat ulang untuk mencoba lagi.':'Gagal memperbarui. Peringkat terakhir tetap ditampilkan.');}
    })();
    try{await rankPending;}finally{rankPending=null;}
  }
  rankButton?.addEventListener('click',()=>loadRank(true));
  rankMotion?.addEventListener('click',()=>{
    const paused=rankMotion.getAttribute('aria-pressed')!=='true';
    rankMotion.setAttribute('aria-pressed',String(paused));rankMotion.textContent=paused?'Putar animasi':'Jeda animasi';
    if(rankView)rankView.dataset.motion=paused?'off':'on';
  });
  function rankVisibility(){if(rankView)rankView.dataset.pageHidden=String(document.hidden);}
  document.addEventListener('visibilitychange',rankVisibility);rankVisibility();
  // Admin controls do not exist in the initial HTML or the member DOM.
  // Only a confirmed, boolean administrator role can insert the two shortcuts.
  function renderAdminNavigation(allowed) {
    const controls = document.querySelectorAll('[data-admin-link]');
    if (!allowed) { controls.forEach(n => n.remove()); return; }
    if (controls.length) return;
    const header = document.querySelector('.ns-header-actions');
    const menu = document.querySelector('#ns-menu aside');
    if (!header || !menu) return; // admin panel itself has different navigation
    const shortcut = el('a', 'Panel admin', {className:'ns-admin-shortcut',href:'/admin'});
    shortcut.dataset.adminLink = '';
    header.prepend(shortcut);
    const group = el('div','',{className:'menu-group'});
    group.dataset.adminLink = '';
    const label = el('span','Administrasi',{className:'menu-label'});
    const link = el('a','',{className:'menu-admin',href:'/admin'});
    const icon=el('span','⚙');icon.setAttribute('aria-hidden','true');
    const arrow=el('span','›');arrow.setAttribute('aria-hidden','true');
    link.append(icon,el('b','Panel admin'),arrow);group.append(label,link);
    const firstGroup=menu.querySelector('.menu-group');
    if(firstGroup)menu.insertBefore(group,firstGroup);else menu.append(group);
  }
  function displayAccount(r) {
    // Role comes only from authenticated server state; the Worker still protects /admin.
    renderAdminNavigation(r.admin === true);
    const set=(id,text)=>{const n=$(id);if(n)n.textContent=text;};
    set('menu-account-name',r.name||'Akun belajar');
    set('account-avatar',String(r.name||'?').trim().charAt(0).toUpperCase()||'?');
    const handle=$('account-username'), field=$('username-input'), profile=$('username-card');
    if(handle){handle.hidden=!r.username;handle.textContent=r.username?'@'+r.username:'';}
    if(profile)profile.hidden=r.admin===true||!Object.hasOwn(r,'username');
    if(field&&!usernameDirty&&!usernameBusy&&document.activeElement!==field)field.value=r.username||'';
    if($('username-save'))$('username-save').disabled=usernameBusy||!me||r.admin===true||!Object.hasOwn(r,'username');
    set('account-name',r.name||'Anggota');set('account-role',r.admin===true?'Administrator':'Anggota NihonSekai');
    const end=r.expiresAt;
    const account=$('view-account'), ready=$('account-load-status');
    if(account&&ready){
      set('account-devices',r.admin===true?'Maks. 2 perangkat':'Maks. 1 perangkat');
      set('account-access-state',r.admin===true?'Akses admin':'Akses aktif');
      ready.hidden=true;
      account.dataset.ready='true';
    }
    if(r.admin===true||end==null){set('account-expiry',r.admin===true?'Akses administrator':'Tanpa batas');set('account-remaining','');}
    else if(Number.isFinite(end)){set('account-expiry',new Date(end*1000).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'})+' WIB');set('account-remaining',`Sisa ${Math.max(0, Math.ceil((end-Date.now()/1000)/86400))} hari`);}
  }
  const usernameForm=$('username-form');
  if(usernameForm){
    const field=$('username-input'), button=$('username-save'), status=$('username-status');
    const notice=(message,bad=false,state='idle')=>{status.textContent=message;status.classList.toggle('bad',bad);status.dataset.state=bad?'error':state;};
    field.addEventListener('input',()=>{usernameDirty=true;notice('');});
    usernameForm.addEventListener('submit',async e=>{
      e.preventDefault();if(usernameBusy||!me||me.admin===true||leaving||loggingOut)return;
      const username=field.value.trim().toLowerCase();
      if(!/^[a-z0-9_]{3,24}$/.test(username)){notice('Gunakan 3–24 huruf, angka, atau garis bawah.',true);return;}
      usernameBusy=true;button.disabled=true;field.disabled=true;notice('Menyimpan…',false,'busy');
      try{
        if(checking)await checking;
        if(leaving||loggingOut)return;
        const r=await api('username',{username});
        if(!r.ok){notice(r.error||'Username belum berhasil disimpan.',true);return;}
        me={...me,username:r.username};usernameDirty=false;field.value=r.username;displayAccount(me);rankAt=0;notice('Username berhasil disimpan.',false,'ok');
      }catch(_){notice('Koneksi bermasalah. Coba lagi.',true);}
      finally{usernameBusy=false;field.disabled=false;button.disabled=leaving||loggingOut;}
    });
  }
  function accountLoadError(){const n=$('account-load-status');if(n){n.hidden=false;n.textContent='Akun belum dapat dimuat. Periksa koneksi; sistem akan mencoba lagi.';}}
  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    if (!me || me.admin===true || !Number.isFinite(me.expiresAt)) return;
    const delay=me.expiresAt*1000-Date.now();
    if(delay>2147483000) return; // next ordinary check will schedule it within timer range
    expiryTimer=setTimeout(()=>check(true), Math.max(1000, delay+250));
  }
  async function check(force=false, minimum=connected()?HEALTHY_CHECK:FALLBACK_CHECK) {
    if (leaving || loggingOut) return null;
    if (checking) return checking;
    if (!force && Date.now()-lastCheck<minimum) return !!me;
    lastCheck=Date.now();
    checking = (async () => {
      try {
        const r = await api('me');
        if (r.status === 401) return false;
        if (!r.ok || leaving) { lastCheck=0; if(!me&&!leaving)accountLoadError(); return null; }
        me=r;displayAccount(me);scheduleExpiry();return true;
      } catch (_) { lastCheck=0; if(!me&&!leaving)accountLoadError(); return null; }
    })();
    try { return await checking; } finally { checking=null; }
  }
  function scheduleReconnect() {
    if (leaving || loggingOut || document.hidden || retry) return;
    const delay=backoff+Math.floor(Math.random()*500);
    backoff=Math.min(backoff*2,60000);
    retry=setTimeout(()=>{retry=null;listen();},delay);
  }
  function listen() {
    if (leaving || loggingOut || document.hidden || (socket && socket.readyState < WebSocket.CLOSING)) return;
    clearTimeout(retry);retry=null;
    try { socket=new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`); }
    catch (_) {scheduleReconnect();return;}
    const current=socket;
    current.onopen=()=>{if(current===socket){backoff=1000;clearTimeout(retry);retry=null;}};
    current.onclose=async e=>{
      if(current!==socket||leaving||loggingOut)return;
      if(e.code===4001){
        // A revocation must never be throttled. Wait for any older in-flight check,
        // then confirm against the server to avoid logging out a newer valid login.
        if(checking)await checking;
        if(leaving||loggingOut||current!==socket)return;
        const valid=await check(true);
        // A timeout or temporary server error is not proof of revocation.
        if(valid===false&&!leaving&&!loggingOut)out();
      }else if(!document.hidden){await check();}
      if(!leaving&&!loggingOut&&current===socket)scheduleReconnect();
    };
  }
  function wake(){
    if(document.hidden||leaving||loggingOut)return;
    const nearExpiry=me&&Number.isFinite(me.expiresAt)&&me.expiresAt*1000<=Date.now();
    check(!!nearExpiry, connected()?WAKE_CHECK:FALLBACK_CHECK);
    if(!retry)listen();
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-logout]')) logout();
  });
  window.nsRefreshRank = () => {rankAt=0;if(document.getElementById('view-rank')?.classList.contains('active'))loadRank();};
  document.querySelector('[data-tab="rank"]')?.addEventListener('click',()=>loadRank());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();else{clearTimeout(retry);retry=null;}});
  window.addEventListener('focus',wake);
  window.addEventListener('pageshow',wake);
  window.addEventListener('online',wake);
  setInterval(()=>{if(!document.hidden){check();if(!retry)listen();}},FALLBACK_CHECK);
  check(true);
  listen();
})();






