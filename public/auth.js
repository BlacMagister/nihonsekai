(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);
  let me = null, socket, retry, checking, leaving = false, loggingOut = false;
  function out(manual = false, expired = false) {
    if (leaving) return;
    leaving = true;
    renderAdminNavigation(false);
    clearTimeout(retry);
    if (socket) socket.close();
    location.replace(manual ? '/?logout=1' : expired ? '/?expired=1' : '/?keluar=1');
  }
  async function api(p, body) {
    const r = await fetch('/api/' + p, {
      cache: 'no-store',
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
      const r = await api('logout', {});
      if (r.ok || r.status === 401) return out(true);
      throw new Error('Logout gagal');
    } catch (_) {
      loggingOut = false;
      buttons.forEach(b => b.disabled = false);
      const message = 'Logout belum berhasil. Periksa koneksi dan coba lagi.';
      if (typeof showToast === 'function') showToast(message); else alert(message);
      check();
      if (!socket || socket.readyState === WebSocket.CLOSED) listen();
    }
  }
  async function loadRank() {
    const list = $('rank-list'); if (!list) return;
    try {
      const r = await api('top');
      if (!r.ok || !Array.isArray(r.top)) throw Error('Peringkat belum tersedia');
      list.replaceChildren(...r.top.map((u,i)=>{
        const item=el('li','',{className:'rank-row'});
        item.append(el('span',String(i+1),{className:'rank-pos'}),el('span',u.name||'Anggota',{className:'rank-name'}),el('span',`${u.best} benar`,{className:'rank-score'}));return item;
      }));
      if(!r.top.length)list.replaceChildren(el('li','Belum ada skor kuis.',{className:'rank-message'}));
    } catch (_) {list.replaceChildren(el('li','Peringkat belum dapat dimuat. Buka kembali menu ini untuk mencoba lagi.',{className:'rank-message'}));}
  }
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
    set('account-name',r.name||'Anggota');set('account-role',r.admin===true?'Administrator':'Anggota NihonSekai');
    const end=r.expiresAt;
    if(r.admin===true||end==null){set('account-expiry',r.admin===true?'Akses administrator':'Tanpa batas');set('account-remaining','');}
    else if(Number.isFinite(end)){set('account-expiry',new Date(end*1000).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'})+' WIB');set('account-remaining',`Sisa ${Math.max(0, Math.ceil((end-Date.now()/1000)/86400))} hari`);}
  }
  async function check() {
    if (leaving || loggingOut || checking) return checking;
    checking = (async () => {
      try {
        const r = await api('me');
        if (!r.ok || leaving) { renderAdminNavigation(false); return; }
        me = r;displayAccount(me);
      } catch (_) { renderAdminNavigation(false); }
    })();
    try { await checking; } finally { checking = null; }
  }
  function listen() {
    if (leaving || loggingOut || (socket && socket.readyState < WebSocket.CLOSING)) return;
    clearTimeout(retry);
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`);
    socket.onclose = async e => {
      if (leaving || loggingOut) return;
      if (e.code === 4001) {
        // Verify server state: a delayed close cannot log out a newer valid session.
        await check();
        if (leaving) return;
      } else await check();
      if (!leaving && !loggingOut) retry = setTimeout(listen, 3000);
    };
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-logout]')) logout();
  });
  const finish = window.showResult;
  if (typeof finish === 'function') {
    window.showResult = async (...args) => {
      finish(...args);
      try { await api('score', { score: qzCorrect }); loadRank(); } catch (_) {}
    };
  }
  document.querySelector('[data-tab="rank"]')?.addEventListener('click', loadRank);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); listen(); } });
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  setInterval(() => { if (!document.hidden) check(); }, 15000);
  check();
  listen();
})();



